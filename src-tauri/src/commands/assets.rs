use crate::{
    db::DbState,
    types::{
        Asset, AssetCategory, AssetFilters, AssetLink, AssetLinkInput, AssetSortOrder,
        AssetStatusFilter, BoothShopFilter, CreateAssetInput, Model, Tag, UpdateAssetInput,
    },
};
use rusqlite::{
    params, params_from_iter, types::Value, Connection, OptionalExtension, Row, Transaction,
};
use serde::{Deserialize, Serialize};
#[cfg(any(target_os = "windows", unix))]
use std::process::Command;
use std::{
    collections::{BTreeMap, HashSet},
    fs, io,
    path::{Component, Path, PathBuf},
};
use tauri::{Emitter, State};

use super::{
    booth, connection, db_error, ensure_affected,
    import_files::{
        is_visible_name, overlap, path_key, place, zip_entry_name, Overlap, PlacedFile,
    },
    models::list_models_for_asset,
    normalize_optional, require_trimmed,
    tags::list_tags_for_asset,
    CommandResult,
};

const SQL_PARAM_BATCH_SIZE: usize = 900;
const ASSET_SEARCH_PARAM_COUNT: usize = 7;
pub(crate) const LIBRARY_SETTINGS_ID: i64 = 1;
const SOURCE_CONTENT_PREVIEW_LIMIT: usize = 200;
const LIBRARY_IN_SOURCE: &str = "素材庫就在這個資料夾裡面，不能整個加入";
const BOOTH_SHOP_BACKFILL_PROGRESS_EVENT: &str = "booth-shop-backfill-progress";
type AssetGroups<T> = BTreeMap<i64, Vec<T>>;

const ASSET_LIST_BASE_SQL: &str = "SELECT a.id, a.name, a.display_name, a.category, a.file_path, a.booth_url, a.booth_shop_name, a.booth_shop_url, a.thumbnail_url, a.note, a.created_at, a.updated_at
         FROM assets a
         WHERE 1 = 1";

#[derive(Debug)]
struct AssetBase {
    id: i64,
    name: String,
    display_name: Option<String>,
    category: AssetCategory,
    file_path: String,
    booth_url: Option<String>,
    booth_shop_name: Option<String>,
    booth_shop_url: Option<String>,
    thumbnail_url: Option<String>,
    note: Option<String>,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetHealthIssue {
    pub asset_id: i64,
    pub name: String,
    pub display_name: Option<String>,
    pub file_path: String,
    pub status: String,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetHealthSummary {
    pub total: usize,
    pub ok: usize,
    pub missing: usize,
    pub unreadable: usize,
    pub empty_files: usize,
    pub empty_directories: usize,
    pub unsupported: usize,
    pub issues: Vec<AssetHealthIssue>,
}

struct AssetRelationFilter<'a> {
    table: &'static str,
    column: &'static str,
    ids: &'a [i64],
}

struct AssetListQuery {
    sql: String,
    values: Vec<Value>,
}

enum HealthStatus {
    Missing,
    Unreadable,
    EmptyFile,
    EmptyDirectory,
    Unsupported,
}

impl HealthStatus {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Missing => "missing",
            Self::Unreadable => "unreadable",
            Self::EmptyFile => "emptyFile",
            Self::EmptyDirectory => "emptyDirectory",
            Self::Unsupported => "unsupported",
        }
    }
}

impl AssetListQuery {
    fn new(filters: &AssetFilters) -> Self {
        let mut query = Self {
            sql: String::from(ASSET_LIST_BASE_SQL),
            values: Vec::new(),
        };

        query.push_search(filters.search.as_deref());
        query.push_category_filter(filters.category);
        query.push_relation_filter(AssetRelationFilter {
            table: "asset_models",
            column: "model_id",
            ids: &filters.model_ids,
        });
        query.push_relation_filter(AssetRelationFilter {
            table: "asset_tags",
            column: "tag_id",
            ids: &filters.tag_ids,
        });
        query.push_shop_filters(&filters.shop_filters);
        query.push_status_filters(&filters.status_filters);
        query.push_sort_order(filters.sort_order);
        query
    }

    fn into_parts(self) -> (String, Vec<Value>) {
        (self.sql, self.values)
    }

    fn push_search(&mut self, search: Option<&str>) {
        let Some(search) = search.map(str::trim).filter(|value| !value.is_empty()) else {
            return;
        };

        self.sql.push_str(
            " AND (
                CONTAINS_TEXT(COALESCE(a.display_name, a.name), ?)
                OR CONTAINS_TEXT(a.file_path, ?)
                OR CONTAINS_TEXT(a.note, ?)
                OR CONTAINS_TEXT(a.booth_shop_name, ?)
                OR CONTAINS_TEXT(a.booth_shop_url, ?)
                OR a.id IN (
                    SELECT asset_id
                    FROM asset_links
                    WHERE CONTAINS_TEXT(label, ?) OR CONTAINS_TEXT(url, ?)
                )
            )",
        );

        for _ in 0..ASSET_SEARCH_PARAM_COUNT {
            self.values.push(Value::Text(search.to_lowercase()));
        }
    }

    fn push_category_filter(&mut self, category: Option<AssetCategory>) {
        let Some(category) = category else {
            return;
        };

        self.sql.push_str(" AND a.category = ?");
        self.values.push(Value::Text(category.as_str().to_string()));
    }

    fn push_relation_filter(&mut self, filter: AssetRelationFilter<'_>) {
        if filter.ids.is_empty() {
            return;
        }

        let placeholders = asset_id_placeholders(filter.ids);
        let table = filter.table;
        let column = filter.column;
        self.sql.push_str(&format!(
            " AND a.id IN (
                SELECT asset_id
                FROM {table}
                WHERE {column} IN ({placeholders})
                GROUP BY asset_id
                HAVING COUNT(DISTINCT {column}) = ?
            )"
        ));
        self.values
            .extend(filter.ids.iter().map(|id| Value::Integer(*id)));
        self.values.push(Value::Integer(filter.ids.len() as i64));
    }

    fn push_shop_filters(&mut self, filters: &[BoothShopFilter]) {
        if filters.is_empty() {
            return;
        }

        let mut clauses = Vec::new();
        for filter in filters {
            let name = filter.name.trim();
            if name.is_empty() {
                continue;
            }

            match filter
                .url
                .as_deref()
                .map(str::trim)
                .filter(|url| !url.is_empty())
            {
                Some(url) => {
                    clauses.push(
                        "(a.booth_shop_name = ? AND COALESCE(a.booth_shop_url, '') = ?)"
                            .to_string(),
                    );
                    self.values.push(Value::Text(name.to_string()));
                    self.values.push(Value::Text(url.to_string()));
                }
                None => {
                    clauses.push("(a.booth_shop_name = ? AND (a.booth_shop_url IS NULL OR TRIM(a.booth_shop_url) = ''))".to_string());
                    self.values.push(Value::Text(name.to_string()));
                }
            }
        }

        if !clauses.is_empty() {
            self.sql
                .push_str(&format!(" AND ({})", clauses.join(" OR ")));
        }
    }

    fn push_status_filters(&mut self, filters: &[AssetStatusFilter]) {
        for filter in filters {
            match filter {
                AssetStatusFilter::MissingFile => {}
                AssetStatusFilter::MissingBoothUrl => self
                    .sql
                    .push_str(" AND (a.booth_url IS NULL OR TRIM(a.booth_url) = '')"),
                AssetStatusFilter::MissingThumbnail => self
                    .sql
                    .push_str(" AND (a.thumbnail_url IS NULL OR TRIM(a.thumbnail_url) = '')"),
                AssetStatusFilter::MissingRelatedLinks => self.sql.push_str(
                    " AND NOT EXISTS (
                        SELECT 1 FROM asset_links al WHERE al.asset_id = a.id
                    )",
                ),
                AssetStatusFilter::MissingModels => self.sql.push_str(
                    " AND NOT EXISTS (
                        SELECT 1 FROM asset_models am WHERE am.asset_id = a.id
                    )",
                ),
                AssetStatusFilter::MissingTags => self.sql.push_str(
                    " AND NOT EXISTS (
                        SELECT 1 FROM asset_tags at WHERE at.asset_id = a.id
                    )",
                ),
                AssetStatusFilter::MissingNote => self
                    .sql
                    .push_str(" AND (a.note IS NULL OR TRIM(a.note) = '')"),
            }
        }
    }

    fn push_sort_order(&mut self, sort_order: AssetSortOrder) {
        let order_by = match sort_order {
            AssetSortOrder::UpdatedDesc => " ORDER BY a.updated_at DESC, a.id DESC",
            AssetSortOrder::CreatedDesc => " ORDER BY a.created_at DESC, a.id DESC",
            AssetSortOrder::NameAsc => {
                " ORDER BY LOWER(COALESCE(NULLIF(TRIM(a.display_name), ''), a.name)) COLLATE NOCASE ASC, a.id ASC"
            }
            AssetSortOrder::NameDesc => {
                " ORDER BY LOWER(COALESCE(NULLIF(TRIM(a.display_name), ''), a.name)) COLLATE NOCASE DESC, a.id DESC"
            }
        };

        self.sql.push_str(order_by);
    }
}

fn asset_link_from_row(row: &Row<'_>) -> rusqlite::Result<AssetLink> {
    Ok(AssetLink {
        id: row.get(0)?,
        label: row.get(1)?,
        url: row.get(2)?,
        sort_order: row.get(3)?,
    })
}

fn asset_base_from_row(row: &Row<'_>) -> rusqlite::Result<AssetBase> {
    let category_text: String = row.get(3)?;
    Ok(AssetBase {
        id: row.get(0)?,
        name: row.get(1)?,
        display_name: row.get(2)?,
        category: category_text.parse().unwrap_or_default(),
        file_path: row.get(4)?,
        booth_url: row.get(5)?,
        booth_shop_name: row.get(6)?,
        booth_shop_url: row.get(7)?,
        thumbnail_url: row.get(8)?,
        note: row.get(9)?,
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySettings {
    pub root_path: Option<String>,
    pub avatar_folder: String,
    pub accessory_folder: String,
    pub world_folder: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLibrarySettingsInput {
    pub root_path: Option<String>,
    pub avatar_folder: String,
    pub accessory_folder: String,
    pub world_folder: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ImportOperation {
    Move,
    Copy,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ArchiveStrategy {
    KeepArchive,
    Extract,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ConflictStrategy {
    Cancel,
    Rename,
    Overwrite,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ImportSourceKind {
    Folder,
    Zip,
    UnityPackage,
    Unsupported,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSourceInfo {
    pub source_path: String,
    pub name: String,
    pub kind: ImportSourceKind,
    pub supported: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTargetPreview {
    pub source_path: String,
    pub target_path: Option<String>,
    pub conflict: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceContentEntry {
    pub path: String,
    pub is_directory: bool,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZipContentList {
    pub source_path: String,
    pub file_count: usize,
    pub paths: Vec<String>,
    pub entries: Vec<SourceContentEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceContentList {
    pub source_path: String,
    pub kind: ImportSourceKind,
    pub file_count: usize,
    pub paths: Vec<String>,
    pub entries: Vec<SourceContentEntry>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedImportItemInput {
    pub source_path: String,
    pub category: AssetCategory,
    pub operation: ImportOperation,
    #[serde(default)]
    pub archive_strategy: Option<ArchiveStrategy>,
    #[serde(default)]
    pub conflict_strategy: Option<ConflictStrategy>,
    pub display_name: Option<String>,
    pub booth_url: Option<String>,
    pub booth_shop_name: Option<String>,
    pub booth_shop_url: Option<String>,
    pub thumbnail_url: Option<String>,
    pub note: Option<String>,
    #[serde(default)]
    pub model_ids: Vec<i64>,
    #[serde(default)]
    pub tag_ids: Vec<i64>,
    #[serde(default)]
    pub related_links: Vec<AssetLinkInput>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedImportBatchInput {
    #[serde(default)]
    pub items: Vec<ManagedImportItemInput>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ImportFailureStage {
    Preflight,
    FileOperation,
    DbRecord,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedImportItemResult {
    pub source_path: String,
    pub success: bool,
    pub asset: Option<Asset>,
    pub final_path: Option<String>,
    /// Something the user still has to do although the asset is there.
    pub warning: Option<String>,
    pub operation: String,
    pub failure_stage: Option<ImportFailureStage>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedImportBatchReport {
    pub total: usize,
    pub succeeded: usize,
    pub failed: usize,
    pub results: Vec<ManagedImportItemResult>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoothShopOption {
    pub key: String,
    pub name: String,
    pub url: Option<String>,
    pub asset_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoothShopBackfillReport {
    pub total_candidates: usize,
    pub updated: usize,
    pub skipped: usize,
    pub failed: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoothShopBackfillProgress {
    pub total: usize,
    pub current: usize,
    pub updated: usize,
    pub skipped: usize,
    pub failed: usize,
}

#[derive(Debug)]
struct BoothShopBackfillCandidate {
    id: i64,
    booth_url: String,
    booth_shop_name: Option<String>,
    booth_shop_url: Option<String>,
}

fn normalize_asset_links(links: &[AssetLinkInput]) -> Vec<AssetLinkInput> {
    links
        .iter()
        .filter_map(|link| {
            let url = link.url.trim().to_string();
            if url.is_empty() {
                return None;
            }

            let label = link.label.trim();
            Some(AssetLinkInput {
                label: if label.is_empty() {
                    url.clone()
                } else {
                    label.to_string()
                },
                url,
            })
        })
        .collect()
}

fn asset_name_from_path(file_path: &str) -> String {
    Path::new(file_path)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or(file_path)
        .to_string()
}

fn list_links_for_asset(conn: &Connection, asset_id: i64) -> rusqlite::Result<Vec<AssetLink>> {
    let mut stmt = conn.prepare(
        "SELECT id, label, url, sort_order
         FROM asset_links
         WHERE asset_id = ?
         ORDER BY sort_order ASC, id ASC",
    )?;

    let rows = stmt.query_map(params![asset_id], asset_link_from_row)?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
}

fn asset_id_placeholders(asset_ids: &[i64]) -> String {
    vec!["?"; asset_ids.len()].join(", ")
}

fn collect_asset_rows<T>(
    conn: &Connection,
    asset_ids: &[i64],
    sql_for_ids: impl Fn(&str) -> String,
    mut row_mapper: impl FnMut(&Row<'_>) -> rusqlite::Result<(i64, T)>,
) -> rusqlite::Result<AssetGroups<T>> {
    let mut groups: AssetGroups<T> = BTreeMap::new();

    for asset_ids in asset_ids.chunks(SQL_PARAM_BATCH_SIZE) {
        let placeholders = asset_id_placeholders(asset_ids);
        let sql = sql_for_ids(&placeholders);
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params_from_iter(asset_ids.iter()), |row| row_mapper(row))?;

        for row in rows {
            let (asset_id, value) = row?;
            groups.entry(asset_id).or_default().push(value);
        }
    }

    Ok(groups)
}

fn model_for_asset_from_row(row: &Row<'_>) -> rusqlite::Result<(i64, Model)> {
    Ok((
        row.get(0)?,
        Model {
            id: row.get(1)?,
            name: row.get(2)?,
            display_name: row.get(3)?,
            sort_order: row.get(4)?,
            created_at: row.get(5)?,
        },
    ))
}

fn tag_for_asset_from_row(row: &Row<'_>) -> rusqlite::Result<(i64, Tag)> {
    Ok((
        row.get(0)?,
        Tag {
            id: row.get(1)?,
            name: row.get(2)?,
            color: row.get(3)?,
            sort_order: row.get(4)?,
        },
    ))
}

fn link_for_asset_from_row(row: &Row<'_>) -> rusqlite::Result<(i64, AssetLink)> {
    Ok((
        row.get(0)?,
        AssetLink {
            id: row.get(1)?,
            label: row.get(2)?,
            url: row.get(3)?,
            sort_order: row.get(4)?,
        },
    ))
}

fn booth_shop_option_from_row(row: &Row<'_>) -> rusqlite::Result<BoothShopOption> {
    let name: String = row.get(0)?;
    let url: Option<String> = row.get(1)?;
    let key = booth_shop_key(&name, url.as_deref());

    Ok(BoothShopOption {
        key,
        name,
        url,
        asset_count: row.get(2)?,
    })
}

fn booth_shop_key(name: &str, url: Option<&str>) -> String {
    format!("{}|{}", name.trim(), url.unwrap_or("").trim())
}

fn booth_shop_backfill_candidate_from_row(
    row: &Row<'_>,
) -> rusqlite::Result<BoothShopBackfillCandidate> {
    Ok(BoothShopBackfillCandidate {
        id: row.get(0)?,
        booth_url: row.get(1)?,
        booth_shop_name: row.get(2)?,
        booth_shop_url: row.get(3)?,
    })
}

fn list_models_for_assets(
    conn: &Connection,
    asset_ids: &[i64],
) -> rusqlite::Result<AssetGroups<Model>> {
    collect_asset_rows(
        conn,
        asset_ids,
        |placeholders| {
            format!(
                "SELECT am.asset_id, m.id, m.name, m.display_name, m.sort_order, m.created_at
             FROM asset_models am
             INNER JOIN models m ON m.id = am.model_id
             WHERE am.asset_id IN ({placeholders})
             ORDER BY am.asset_id, m.sort_order ASC, COALESCE(m.display_name, m.name) COLLATE NOCASE"
            )
        },
        model_for_asset_from_row,
    )
}

fn list_tags_for_assets(
    conn: &Connection,
    asset_ids: &[i64],
) -> rusqlite::Result<AssetGroups<Tag>> {
    collect_asset_rows(
        conn,
        asset_ids,
        |placeholders| {
            format!(
                "SELECT at.asset_id, t.id, t.name, t.color, t.sort_order
             FROM asset_tags at
             INNER JOIN tags t ON t.id = at.tag_id
             WHERE at.asset_id IN ({placeholders})
             ORDER BY at.asset_id, t.sort_order ASC, t.name COLLATE NOCASE"
            )
        },
        tag_for_asset_from_row,
    )
}

fn list_links_for_assets(
    conn: &Connection,
    asset_ids: &[i64],
) -> rusqlite::Result<AssetGroups<AssetLink>> {
    collect_asset_rows(
        conn,
        asset_ids,
        |placeholders| {
            format!(
                "SELECT asset_id, id, label, url, sort_order
             FROM asset_links
             WHERE asset_id IN ({placeholders})
             ORDER BY asset_id, sort_order ASC, id ASC"
            )
        },
        link_for_asset_from_row,
    )
}

fn hydrate_asset(conn: &Connection, base: AssetBase) -> rusqlite::Result<Asset> {
    let models = list_models_for_asset(conn, base.id)?;
    let tags = list_tags_for_asset(conn, base.id)?;
    let related_links = list_links_for_asset(conn, base.id)?;
    let file_exists = Path::new(&base.file_path).exists();

    Ok(Asset {
        id: base.id,
        name: base.name,
        display_name: base.display_name,
        category: base.category,
        file_path: base.file_path,
        booth_url: base.booth_url,
        booth_shop_name: base.booth_shop_name,
        booth_shop_url: base.booth_shop_url,
        thumbnail_url: base.thumbnail_url,
        note: base.note,
        created_at: base.created_at,
        updated_at: base.updated_at,
        models,
        tags,
        related_links,
        file_exists,
    })
}

fn hydrate_assets(conn: &Connection, bases: Vec<AssetBase>) -> rusqlite::Result<Vec<Asset>> {
    let asset_ids = bases.iter().map(|base| base.id).collect::<Vec<_>>();
    let mut models = list_models_for_assets(conn, &asset_ids)?;
    let mut tags = list_tags_for_assets(conn, &asset_ids)?;
    let mut links = list_links_for_assets(conn, &asset_ids)?;
    let mut assets = Vec::with_capacity(bases.len());

    for base in bases {
        let file_exists = Path::new(&base.file_path).exists();
        assets.push(Asset {
            id: base.id,
            name: base.name,
            display_name: base.display_name,
            category: base.category,
            file_path: base.file_path,
            booth_url: base.booth_url,
            booth_shop_name: base.booth_shop_name,
            booth_shop_url: base.booth_shop_url,
            thumbnail_url: base.thumbnail_url,
            note: base.note,
            created_at: base.created_at,
            updated_at: base.updated_at,
            models: models.remove(&base.id).unwrap_or_default(),
            tags: tags.remove(&base.id).unwrap_or_default(),
            related_links: links.remove(&base.id).unwrap_or_default(),
            file_exists,
        });
    }

    Ok(assets)
}

fn push_health_issue(
    summary: &mut AssetHealthSummary,
    base: &AssetBase,
    status: &str,
    message: impl Into<String>,
) {
    summary.issues.push(AssetHealthIssue {
        asset_id: base.id,
        name: base.name.clone(),
        display_name: base.display_name.clone(),
        file_path: base.file_path.clone(),
        status: status.to_string(),
        message: message.into(),
    });
}

fn record_health_issue(
    summary: &mut AssetHealthSummary,
    base: &AssetBase,
    status: HealthStatus,
    message: impl Into<String>,
) {
    match status {
        HealthStatus::Missing => summary.missing += 1,
        HealthStatus::Unreadable => summary.unreadable += 1,
        HealthStatus::EmptyFile => summary.empty_files += 1,
        HealthStatus::EmptyDirectory => summary.empty_directories += 1,
        HealthStatus::Unsupported => summary.unsupported += 1,
    }

    push_health_issue(summary, base, status.as_str(), message);
}

fn scan_regular_file(summary: &mut AssetHealthSummary, base: &AssetBase, path: &Path, len: u64) {
    if fs::File::open(path).is_err() {
        record_health_issue(
            summary,
            base,
            HealthStatus::Unreadable,
            "File cannot be opened",
        );
        return;
    }

    if len == 0 {
        record_health_issue(summary, base, HealthStatus::EmptyFile, "File is empty");
        return;
    }

    summary.ok += 1;
}

fn scan_directory(summary: &mut AssetHealthSummary, base: &AssetBase, path: &Path) {
    match fs::read_dir(path) {
        Ok(mut entries) => {
            if entries.next().is_none() {
                record_health_issue(
                    summary,
                    base,
                    HealthStatus::EmptyDirectory,
                    "Directory is empty",
                );
            } else {
                summary.ok += 1;
            }
        }
        Err(error) => {
            record_health_issue(summary, base, HealthStatus::Unreadable, error.to_string())
        }
    }
}

fn scan_asset_path(summary: &mut AssetHealthSummary, base: &AssetBase) {
    let path = Path::new(&base.file_path);

    if !path.exists() {
        record_health_issue(summary, base, HealthStatus::Missing, "Path does not exist");
        return;
    }

    let metadata = match fs::metadata(path) {
        Ok(metadata) => metadata,
        Err(error) => {
            record_health_issue(summary, base, HealthStatus::Unreadable, error.to_string());
            return;
        }
    };

    if metadata.is_file() {
        scan_regular_file(summary, base, path, metadata.len());
        return;
    }

    if metadata.is_dir() {
        scan_directory(summary, base, path);
        return;
    }

    record_health_issue(
        summary,
        base,
        HealthStatus::Unsupported,
        "Path exists but is not a regular file or directory",
    );
}

fn get_asset_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Asset> {
    let base = conn.query_row(
        "SELECT id, name, display_name, category, file_path, booth_url, booth_shop_name, booth_shop_url, thumbnail_url, note, created_at, updated_at
         FROM assets
         WHERE id = ?",
        params![id],
        asset_base_from_row,
    )?;

    hydrate_asset(conn, base)
}

fn insert_asset_models(
    tx: &Transaction<'_>,
    asset_id: i64,
    model_ids: &[i64],
) -> rusqlite::Result<()> {
    let mut stmt =
        tx.prepare("INSERT OR IGNORE INTO asset_models (asset_id, model_id) VALUES (?, ?)")?;
    for model_id in model_ids {
        stmt.execute(params![asset_id, model_id])?;
    }
    Ok(())
}

fn insert_asset_tags(tx: &Transaction<'_>, asset_id: i64, tag_ids: &[i64]) -> rusqlite::Result<()> {
    let mut stmt =
        tx.prepare("INSERT OR IGNORE INTO asset_tags (asset_id, tag_id) VALUES (?, ?)")?;
    for tag_id in tag_ids {
        stmt.execute(params![asset_id, tag_id])?;
    }
    Ok(())
}

fn insert_asset_links(
    tx: &Transaction<'_>,
    asset_id: i64,
    links: &[AssetLinkInput],
) -> rusqlite::Result<()> {
    let cleaned_links = normalize_asset_links(links);
    let mut stmt = tx.prepare(
        "INSERT INTO asset_links (asset_id, label, url, sort_order)
         VALUES (?, ?, ?, ?)",
    )?;

    for (index, link) in cleaned_links.iter().enumerate() {
        stmt.execute(params![asset_id, &link.label, &link.url, index as i64 + 1])?;
    }

    Ok(())
}

fn replace_asset_relations(
    tx: &Transaction<'_>,
    asset_id: i64,
    model_ids: &[i64],
    tag_ids: &[i64],
    related_links: &[AssetLinkInput],
) -> rusqlite::Result<()> {
    tx.execute(
        "DELETE FROM asset_models WHERE asset_id = ?",
        params![asset_id],
    )?;
    tx.execute(
        "DELETE FROM asset_tags WHERE asset_id = ?",
        params![asset_id],
    )?;
    tx.execute(
        "DELETE FROM asset_links WHERE asset_id = ?",
        params![asset_id],
    )?;
    insert_asset_models(tx, asset_id, model_ids)?;
    insert_asset_tags(tx, asset_id, tag_ids)?;
    insert_asset_links(tx, asset_id, related_links)?;
    Ok(())
}

/// May ask the website, so it runs before files are touched and while the database is free.
fn resolve_thumbnail(booth_url: &Option<String>, thumbnail_url: Option<String>) -> Option<String> {
    match (
        normalize_optional(thumbnail_url),
        normalize_optional(booth_url.clone()),
    ) {
        (Some(thumbnail), _) => Some(thumbnail),
        (None, Some(url)) => booth::fetch_thumbnail_url(&url).ok().flatten(),
        (None, None) => None,
    }
}

fn list_asset_bases(
    conn: &Connection,
    sql: &str,
    values: &[Value],
) -> CommandResult<Vec<AssetBase>> {
    let mut stmt = conn.prepare(sql).map_err(db_error)?;
    let rows = stmt
        .query_map(params_from_iter(values.iter()), asset_base_from_row)
        .map_err(db_error)?;

    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn library_settings_from_row(row: &Row<'_>) -> rusqlite::Result<LibrarySettings> {
    Ok(LibrarySettings {
        root_path: row.get(0)?,
        avatar_folder: row.get(1)?,
        accessory_folder: row.get(2)?,
        world_folder: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

fn get_library_settings_from_conn(conn: &Connection) -> rusqlite::Result<LibrarySettings> {
    conn.query_row(
        "SELECT root_path, avatar_folder, accessory_folder, world_folder, updated_at
         FROM library_settings
         WHERE id = ?",
        params![LIBRARY_SETTINGS_ID],
        library_settings_from_row,
    )
}

fn category_folder_name(settings: &LibrarySettings, category: AssetCategory) -> &str {
    match category {
        AssetCategory::Avatar => &settings.avatar_folder,
        AssetCategory::Accessory => &settings.accessory_folder,
        AssetCategory::World => &settings.world_folder,
    }
}

fn require_library_root(settings: &LibrarySettings) -> CommandResult<PathBuf> {
    let Some(root_path) = settings
        .root_path
        .as_deref()
        .map(str::trim)
        .filter(|path| !path.is_empty())
    else {
        return Err("請先設定素材庫根目錄".to_string());
    };

    Ok(PathBuf::from(root_path))
}

fn ensure_category_folders(root: &Path, settings: &LibrarySettings) -> CommandResult<()> {
    for folder in [
        &settings.avatar_folder,
        &settings.accessory_folder,
        &settings.world_folder,
    ] {
        fs::create_dir_all(root.join(require_folder_name(folder)?)).map_err(db_error)?;
    }

    Ok(())
}

fn normalize_folder_name(value: &str, fallback: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

/// The folder of a kind lies inside the library, whatever its name looks like.
pub(crate) fn require_folder_name(value: &str) -> CommandResult<&str> {
    let inside = Path::new(value)
        .components()
        .all(|component| matches!(component, Component::Normal(_)));
    if inside && !value.trim().is_empty() {
        Ok(value)
    } else {
        Err(format!("「{value}」不能當資料夾名稱"))
    }
}

fn normalized_library_settings_input(
    input: UpdateLibrarySettingsInput,
) -> CommandResult<UpdateLibrarySettingsInput> {
    let input = UpdateLibrarySettingsInput {
        root_path: input
            .root_path
            .and_then(|path| normalize_optional(Some(path))),
        avatar_folder: normalize_folder_name(&input.avatar_folder, "素體"),
        accessory_folder: normalize_folder_name(&input.accessory_folder, "素體配件"),
        world_folder: normalize_folder_name(&input.world_folder, "世界"),
    };
    for folder in [
        &input.avatar_folder,
        &input.accessory_folder,
        &input.world_folder,
    ] {
        require_folder_name(folder)?;
    }

    Ok(input)
}

fn source_kind(path: &Path) -> ImportSourceKind {
    if path.is_dir() {
        return ImportSourceKind::Folder;
    }

    if !path.is_file() {
        return ImportSourceKind::Unsupported;
    }

    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.to_ascii_lowercase())
        .as_deref()
    {
        Some("zip") => ImportSourceKind::Zip,
        Some("unitypackage") => ImportSourceKind::UnityPackage,
        _ => ImportSourceKind::Unsupported,
    }
}

fn looks_like_url(value: &str) -> bool {
    let trimmed = value.trim();
    reqwest::Url::parse(trimmed)
        .ok()
        .and_then(|url| url.scheme().starts_with("http").then_some(()))
        .is_some()
}

fn unsupported_source_message(path: &Path) -> String {
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| extension.to_ascii_lowercase());

    match extension.as_deref() {
        Some("7z") | Some("rar") => {
            ".7z / .rar 是未來預定支援的格式；目前第一版只支援資料夾、.zip、.unitypackage"
                .to_string()
        }
        Some(_) if path.is_file() => {
            "第一版不接受一般單檔作為素材；請拖入資料夾、.zip 或 .unitypackage".to_string()
        }
        _ => "第一版只支援資料夾、.zip、.unitypackage".to_string(),
    }
}

fn import_source_info_for(path: &Path) -> ImportSourceInfo {
    let kind = source_kind(path);
    let source_path = path.to_string_lossy().to_string();
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or(&source_path)
        .to_string();
    let supported = kind != ImportSourceKind::Unsupported;
    let message = if looks_like_url(&source_path) {
        Some("拖曳的 URL 不會當作素材；請拖入資料夾、.zip 或 .unitypackage 檔案".to_string())
    } else if path.exists() {
        match kind {
            ImportSourceKind::Unsupported => Some(unsupported_source_message(path)),
            _ => None,
        }
    } else {
        Some("來源路徑不存在".to_string())
    };

    ImportSourceInfo {
        source_path,
        name,
        kind,
        supported: supported && path.exists(),
        message,
    }
}

fn archive_strategy_for(
    kind: &ImportSourceKind,
    strategy: Option<ArchiveStrategy>,
) -> ArchiveStrategy {
    if *kind == ImportSourceKind::Zip {
        strategy.unwrap_or(ArchiveStrategy::KeepArchive)
    } else {
        ArchiveStrategy::KeepArchive
    }
}

fn target_name_for(path: &Path, kind: &ImportSourceKind, strategy: ArchiveStrategy) -> String {
    let (name, fallback) = if *kind == ImportSourceKind::Zip && strategy == ArchiveStrategy::Extract
    {
        (path.file_stem(), "extracted-zip")
    } else {
        (path.file_name(), "asset")
    };

    // Dots and spaces at the end are not part of a name on Windows, and only dots are a way out.
    name.and_then(|name| name.to_str())
        .map(|name| name.trim_end_matches(['.', ' ']))
        .filter(|name| !name.trim().is_empty())
        .unwrap_or(fallback)
        .to_string()
}

fn base_target_path(
    settings: &LibrarySettings,
    source: &Path,
    category: AssetCategory,
    strategy: ArchiveStrategy,
) -> CommandResult<PathBuf> {
    let root = require_library_root(settings)?;
    let kind = source_kind(source);
    let folder = require_folder_name(category_folder_name(settings, category))?;
    Ok(root
        .join(folder)
        .join(target_name_for(source, &kind, strategy)))
}

fn unique_target_path(path: &Path) -> CommandResult<PathBuf> {
    let parent = path.parent().unwrap_or_else(|| Path::new(""));
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("asset");
    let extension = path.extension().and_then(|value| value.to_str());

    for index in 1..10_000 {
        let file_name = match extension {
            Some(extension) if !extension.is_empty() => format!("{stem} ({index}).{extension}"),
            _ => format!("{stem} ({index})"),
        };
        let candidate = parent.join(file_name);
        if !candidate.exists() {
            return Ok(candidate);
        }
    }

    Err("同名的檔案太多了，請先改檔名".to_string())
}

fn target_for_conflict(
    path: PathBuf,
    strategy: ConflictStrategy,
    overlap: Overlap,
    written: &HashSet<PathBuf>,
) -> CommandResult<PathBuf> {
    if overlap == Overlap::SamePlace || !path.exists() {
        return Ok(path);
    }

    match strategy {
        ConflictStrategy::Cancel => Err("目標路徑已存在，請選擇覆蓋、改名或取消".to_string()),
        ConflictStrategy::Rename => unique_target_path(&path),
        ConflictStrategy::Overwrite if overlap == Overlap::SourceInTarget => {
            Err("這個檔案就在要蓋掉的資料夾裡面，請換個名字加入".to_string())
        }
        ConflictStrategy::Overwrite if written.contains(&path_key(&path)) => {
            Err("這次加入的另一個檔案也叫這個名字，請換個名字加入".to_string())
        }
        ConflictStrategy::Overwrite => Ok(path),
    }
}

fn managed_import_operation_label(
    kind: &ImportSourceKind,
    archive_strategy: ArchiveStrategy,
    operation: ImportOperation,
) -> String {
    if *kind == ImportSourceKind::Zip && archive_strategy == ArchiveStrategy::Extract {
        return "extract".to_string();
    }

    match operation {
        ImportOperation::Move => "move",
        ImportOperation::Copy => "copy",
    }
    .to_string()
}

struct KnownAsset {
    id: i64,
    name: String,
    file_path: PathBuf,
}

fn list_known_assets(conn: &Connection) -> CommandResult<Vec<KnownAsset>> {
    let mut stmt = conn
        .prepare("SELECT id, COALESCE(NULLIF(TRIM(display_name), ''), name), file_path FROM assets ORDER BY id")
        .map_err(db_error)?;
    let rows = stmt
        .query_map([], |row| {
            Ok(KnownAsset {
                id: row.get(0)?,
                name: row.get(1)?,
                file_path: path_key(Path::new(&row.get::<_, String>(2)?)),
            })
        })
        .map_err(db_error)?;

    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

/// The asset that would lose its file if this path went away.
fn asset_below(conn: &Connection, path: &Path) -> CommandResult<Option<KnownAsset>> {
    let path = path_key(path);
    Ok(list_known_assets(conn)?
        .into_iter()
        .find(|asset| asset.file_path.starts_with(&path)))
}

fn already_known_message(asset: &KnownAsset) -> String {
    format!("這個檔案已經是素材「{}」", asset.name)
}

/// A file that takes the place of an older one belongs to the asset that is already there.
fn record_import(conn: &mut Connection, input: CreateAssetInput) -> CommandResult<Asset> {
    let path = path_key(Path::new(&input.file_path));
    let known = list_known_assets(conn)?
        .into_iter()
        .find(|asset| asset.file_path == path);
    match known {
        Some(asset) => complete_asset_record(conn, asset.id, input),
        None => insert_asset_record(conn, input),
    }
}

/// Fills in what is new and keeps everything the asset had.
fn complete_asset_record(
    conn: &mut Connection,
    id: i64,
    input: CreateAssetInput,
) -> CommandResult<Asset> {
    let known = get_asset_by_id(conn, id).map_err(db_error)?;
    let note = match (
        normalize_optional(known.note),
        normalize_optional(input.note),
    ) {
        (Some(old), Some(new)) if !old.contains(&new) => Some(format!("{old}\n\n{new}")),
        (Some(old), _) => Some(old),
        (None, new) => new,
    };
    let related_links = known
        .related_links
        .iter()
        .map(|link| AssetLinkInput {
            label: link.label.clone(),
            url: link.url.clone(),
        })
        .chain(input.related_links.into_iter().filter(|link| {
            known
                .related_links
                .iter()
                .all(|known| known.url != link.url.trim())
        }))
        .collect::<Vec<_>>();
    let model_ids = known.models.iter().map(|model| model.id);
    let tag_ids = known.tags.iter().map(|tag| tag.id);

    let tx = conn.transaction().map_err(db_error)?;
    tx.execute(
        "UPDATE assets
         SET category = ?, display_name = ?, booth_url = ?, booth_shop_name = ?, booth_shop_url = ?, thumbnail_url = ?, note = ?, updated_at = datetime('now')
         WHERE id = ?",
        params![
            input.category.as_str(),
            normalize_optional(input.display_name).or(known.display_name),
            normalize_optional(input.booth_url).or(known.booth_url),
            normalize_optional(input.booth_shop_name).or(known.booth_shop_name),
            normalize_optional(input.booth_shop_url).or(known.booth_shop_url),
            normalize_optional(input.thumbnail_url).or(known.thumbnail_url),
            note,
            id
        ],
    )
    .map_err(db_error)?;
    replace_asset_relations(
        &tx,
        id,
        &model_ids.chain(input.model_ids).collect::<Vec<_>>(),
        &tag_ids.chain(input.tag_ids).collect::<Vec<_>>(),
        &related_links,
    )
    .map_err(db_error)?;
    tx.commit().map_err(db_error)?;

    get_asset_by_id(conn, id).map_err(db_error)
}

fn insert_asset_record(conn: &mut Connection, input: CreateAssetInput) -> CommandResult<Asset> {
    let file_path = require_trimmed(&input.file_path, "File path is required")?;
    let name = asset_name_from_path(&file_path);
    let display_name = normalize_optional(input.display_name);
    let booth_url = normalize_optional(input.booth_url);
    let booth_shop_name = normalize_optional(input.booth_shop_name);
    let booth_shop_url = normalize_optional(input.booth_shop_url);
    let thumbnail_url = normalize_optional(input.thumbnail_url);
    let note = normalize_optional(input.note);

    let tx = conn.transaction().map_err(db_error)?;
    tx.execute(
        "INSERT INTO assets (name, display_name, category, file_path, booth_url, booth_shop_name, booth_shop_url, thumbnail_url, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        params![
            name,
            display_name,
            input.category.as_str(),
            file_path,
            booth_url,
            booth_shop_name,
            booth_shop_url,
            thumbnail_url,
            note
        ],
    )
    .map_err(db_error)?;

    let id = tx.last_insert_rowid();
    insert_asset_models(&tx, id, &input.model_ids).map_err(db_error)?;
    insert_asset_tags(&tx, id, &input.tag_ids).map_err(db_error)?;
    insert_asset_links(&tx, id, &input.related_links).map_err(db_error)?;
    tx.commit().map_err(db_error)?;

    get_asset_by_id(conn, id).map_err(db_error)
}

#[tauri::command]
pub fn get_assets(filters: AssetFilters, db: State<'_, DbState>) -> CommandResult<Vec<Asset>> {
    let conn = connection(&db)?;
    let (sql, values) = AssetListQuery::new(&filters).into_parts();
    let bases = list_asset_bases(&conn, &sql, &values)?;
    let mut assets = hydrate_assets(&conn, bases).map_err(db_error)?;
    if filters
        .status_filters
        .contains(&AssetStatusFilter::MissingFile)
    {
        assets.retain(|asset| !asset.file_exists);
    }
    Ok(assets)
}

#[tauri::command]
pub fn get_booth_shop_options(db: State<'_, DbState>) -> CommandResult<Vec<BoothShopOption>> {
    let conn = connection(&db)?;
    let mut stmt = conn
        .prepare(
            "SELECT booth_shop_name, booth_shop_url, COUNT(*) AS asset_count
             FROM assets
             WHERE booth_shop_name IS NOT NULL
               AND TRIM(booth_shop_name) != ''
             GROUP BY booth_shop_name, COALESCE(booth_shop_url, '')
             ORDER BY LOWER(booth_shop_name) COLLATE NOCASE ASC, LOWER(COALESCE(booth_shop_url, '')) COLLATE NOCASE ASC",
        )
        .map_err(db_error)?;
    let rows = stmt
        .query_map([], booth_shop_option_from_row)
        .map_err(db_error)?;

    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn booth_shop_backfill_candidates(
    conn: &Connection,
) -> CommandResult<Vec<BoothShopBackfillCandidate>> {
    let mut stmt = conn
        .prepare(
            "SELECT id, booth_url, booth_shop_name, booth_shop_url
             FROM assets
             WHERE booth_url IS NOT NULL
               AND TRIM(booth_url) != ''
               AND (
                    booth_shop_name IS NULL
                    OR TRIM(booth_shop_name) = ''
                    OR booth_shop_url IS NULL
                    OR TRIM(booth_shop_url) = ''
               )
             ORDER BY id",
        )
        .map_err(db_error)?;
    let rows = stmt
        .query_map([], booth_shop_backfill_candidate_from_row)
        .map_err(db_error)?;

    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(db_error)
}

fn update_booth_shop_metadata(
    conn: &Connection,
    candidate: &BoothShopBackfillCandidate,
    shop_name: Option<String>,
    shop_url: Option<String>,
) -> CommandResult<bool> {
    // The page took a while: the asset may have been edited, given another product or deleted.
    let Some(current) = conn
        .query_row(
            "SELECT id, booth_url, booth_shop_name, booth_shop_url
             FROM assets WHERE id = ? AND booth_url = ?",
            params![candidate.id, candidate.booth_url],
            booth_shop_backfill_candidate_from_row,
        )
        .optional()
        .map_err(db_error)?
    else {
        return Ok(false);
    };
    let next_shop_name = merge_booth_shop_field(current.booth_shop_name.clone(), shop_name);
    let next_shop_url = merge_booth_shop_field(current.booth_shop_url.clone(), shop_url);

    if next_shop_name == current.booth_shop_name && next_shop_url == current.booth_shop_url {
        return Ok(false);
    }

    conn.execute(
        "UPDATE assets
         SET booth_shop_name = ?, booth_shop_url = ?, updated_at = datetime('now')
         WHERE id = ?",
        params![next_shop_name, next_shop_url, candidate.id],
    )
    .map_err(db_error)?;

    Ok(true)
}

fn merge_booth_shop_field(existing: Option<String>, fetched: Option<String>) -> Option<String> {
    normalize_optional(existing).or_else(|| normalize_optional(fetched))
}

#[tauri::command(async)]
pub fn backfill_booth_shop_metadata(
    app: tauri::AppHandle,
    db: State<'_, DbState>,
) -> CommandResult<BoothShopBackfillReport> {
    let candidates = {
        let conn = connection(&db)?;
        booth_shop_backfill_candidates(&conn)?
    };
    let mut report = BoothShopBackfillReport {
        total_candidates: candidates.len(),
        updated: 0,
        skipped: 0,
        failed: 0,
    };
    let emit_progress = |report: &BoothShopBackfillReport, current: usize| {
        let _ = app.emit(
            BOOTH_SHOP_BACKFILL_PROGRESS_EVENT,
            BoothShopBackfillProgress {
                total: report.total_candidates,
                current,
                updated: report.updated,
                skipped: report.skipped,
                failed: report.failed,
            },
        );
    };

    emit_progress(&report, 0);

    for (index, candidate) in candidates.into_iter().enumerate() {
        match booth::fetch_product_info(&candidate.booth_url) {
            Ok(Some(info)) => {
                let shop_name = normalize_optional(info.shop_name);
                let shop_url = normalize_optional(info.shop_url);
                let conn = connection(&db)?;
                if update_booth_shop_metadata(&conn, &candidate, shop_name, shop_url)? {
                    report.updated += 1;
                } else {
                    report.skipped += 1;
                }
            }
            Ok(None) => {
                report.skipped += 1;
            }
            Err(_) => {
                report.failed += 1;
            }
        }
        emit_progress(&report, index + 1);
    }

    Ok(report)
}

#[tauri::command]
pub fn get_library_settings(db: State<'_, DbState>) -> CommandResult<LibrarySettings> {
    let conn = connection(&db)?;
    get_library_settings_from_conn(&conn).map_err(db_error)
}

#[tauri::command]
pub fn configure_library_root(
    root_path: String,
    db: State<'_, DbState>,
) -> CommandResult<LibrarySettings> {
    let root_path = require_trimmed(&root_path, "素材庫根目錄是必填欄位")?;

    let conn = connection(&db)?;
    conn.execute(
        "UPDATE library_settings
         SET root_path = ?, updated_at = datetime('now')
         WHERE id = ?",
        params![root_path, LIBRARY_SETTINGS_ID],
    )
    .map_err(db_error)?;

    get_library_settings_from_conn(&conn).map_err(db_error)
}

#[tauri::command]
pub fn update_library_settings(
    input: UpdateLibrarySettingsInput,
    db: State<'_, DbState>,
) -> CommandResult<LibrarySettings> {
    let input = normalized_library_settings_input(input)?;
    let conn = connection(&db)?;
    conn.execute(
        "UPDATE library_settings
         SET root_path = ?, avatar_folder = ?, accessory_folder = ?, world_folder = ?, updated_at = datetime('now')
         WHERE id = ?",
        params![
            input.root_path,
            input.avatar_folder,
            input.accessory_folder,
            input.world_folder,
            LIBRARY_SETTINGS_ID
        ],
    )
    .map_err(db_error)?;

    get_library_settings_from_conn(&conn).map_err(db_error)
}

#[tauri::command]
pub fn inspect_import_sources(paths: Vec<String>) -> Vec<ImportSourceInfo> {
    paths
        .iter()
        .map(|path| import_source_info_for(Path::new(path)))
        .collect()
}

#[tauri::command]
pub fn preview_managed_import_target(
    source_path: String,
    category: AssetCategory,
    archive_strategy: Option<ArchiveStrategy>,
    db: State<'_, DbState>,
) -> CommandResult<ImportTargetPreview> {
    let conn = connection(&db)?;
    let settings = get_library_settings_from_conn(&conn).map_err(db_error)?;
    let source = PathBuf::from(&source_path);
    let info = import_source_info_for(&source);
    if !info.supported {
        return Ok(ImportTargetPreview {
            source_path,
            target_path: None,
            conflict: false,
            message: info.message,
        });
    }

    let strategy = archive_strategy_for(&info.kind, archive_strategy);
    let target = base_target_path(&settings, &source, category, strategy)?;
    let overlap = overlap(&source, &target);
    if overlap == Overlap::TargetInSource {
        return Ok(ImportTargetPreview {
            source_path,
            target_path: None,
            conflict: false,
            message: Some(LIBRARY_IN_SOURCE.to_string()),
        });
    }

    let in_place = overlap == Overlap::SamePlace;
    let message = asset_below(&conn, &source)?
        .map(|asset| already_known_message(&asset))
        .or_else(|| in_place.then(|| "檔案已經在素材庫的資料夾裡，會留在原位".to_string()));
    Ok(ImportTargetPreview {
        source_path,
        conflict: !in_place && target.exists(),
        target_path: Some(target.to_string_lossy().to_string()),
        message,
    })
}

#[tauri::command]
pub fn list_zip_contents(source_path: String) -> CommandResult<ZipContentList> {
    let path = PathBuf::from(&source_path);
    if source_kind(&path) != ImportSourceKind::Zip {
        return Err("只有 .zip 可以列出內容".to_string());
    }

    let file = fs::File::open(&path).map_err(db_error)?;
    let mut archive = zip::ZipArchive::new(file).map_err(db_error)?;
    let mut entries = Vec::new();
    for index in 0..archive.len() {
        // The list needs no content, so it also works for a ZIP with a password.
        let file = archive.by_index_raw(index).map_err(db_error)?;
        let name = zip_entry_name(file.name_raw()).replace('\\', "/");
        if name.ends_with('/') || !name.split('/').all(is_visible_name) {
            continue;
        }
        entries.push(SourceContentEntry {
            path: name,
            is_directory: false,
            size_bytes: Some(file.size()),
        });
    }
    entries.sort_by(|left, right| left.path.cmp(&right.path));
    let paths = entries
        .iter()
        .map(|entry| entry.path.clone())
        .collect::<Vec<_>>();

    Ok(ZipContentList {
        source_path,
        file_count: paths.len(),
        paths,
        entries,
    })
}

fn directory_entry_label(root: &Path, path: &Path, is_dir: bool) -> Option<String> {
    let relative = path.strip_prefix(root).ok()?;
    let mut label = relative.to_string_lossy().replace('\\', "/");
    if is_dir && !label.ends_with('/') {
        label.push('/');
    }
    (!label.is_empty()).then_some(label)
}

fn collect_directory_contents(
    root: &Path,
    current: &Path,
    entries: &mut Vec<SourceContentEntry>,
) -> io::Result<bool> {
    let mut directory_entries = fs::read_dir(current)?.collect::<Result<Vec<_>, _>>()?;
    directory_entries.sort_by_key(|entry| entry.file_name());

    for entry in directory_entries {
        let path = entry.path();
        let file_type = entry.file_type()?;
        if let Some(label) = directory_entry_label(root, &path, file_type.is_dir()) {
            let size_bytes = if file_type.is_dir() {
                None
            } else {
                entry.metadata().ok().map(|metadata| metadata.len())
            };
            entries.push(SourceContentEntry {
                path: label,
                is_directory: file_type.is_dir(),
                size_bytes,
            });
            if entries.len() >= SOURCE_CONTENT_PREVIEW_LIMIT {
                return Ok(true);
            }
        }

        if file_type.is_dir() && collect_directory_contents(root, &path, entries)? {
            return Ok(true);
        }
    }

    Ok(false)
}

#[tauri::command]
pub fn list_import_source_contents(source_path: String) -> CommandResult<SourceContentList> {
    let path = PathBuf::from(&source_path);
    let kind = source_kind(&path);

    match kind {
        ImportSourceKind::Folder => {
            let mut entries = Vec::new();
            let truncated =
                collect_directory_contents(&path, &path, &mut entries).map_err(db_error)?;
            let paths = entries
                .iter()
                .map(|entry| entry.path.clone())
                .collect::<Vec<_>>();
            Ok(SourceContentList {
                source_path,
                kind,
                file_count: paths.len(),
                paths,
                entries,
                truncated,
            })
        }
        ImportSourceKind::Zip => {
            let contents = list_zip_contents(source_path)?;
            Ok(SourceContentList {
                source_path: contents.source_path,
                kind,
                file_count: contents.file_count,
                paths: contents.paths,
                entries: contents.entries,
                truncated: false,
            })
        }
        ImportSourceKind::UnityPackage => {
            Err(".unitypackage 會作為受管理檔案，不解析內容".to_string())
        }
        ImportSourceKind::Unsupported => Err("第一版只支援檢視資料夾與 .zip 內容".to_string()),
    }
}

struct ImportedAsset {
    asset: Asset,
    final_path: String,
    warning: Option<String>,
}

fn managed_import_item(
    db: &State<'_, DbState>,
    settings: &LibrarySettings,
    item: ManagedImportItemInput,
    written: &mut HashSet<PathBuf>,
) -> ManagedImportItemResult {
    let source = PathBuf::from(item.source_path.trim());
    let source_path = source.to_string_lossy().to_string();
    let mut operation_label = match item.operation {
        ImportOperation::Move => "move",
        ImportOperation::Copy => "copy",
    }
    .to_string();

    let run = || -> Result<ImportedAsset, (String, Option<String>, ImportFailureStage)> {
        let preflight = |message| (message, None, ImportFailureStage::Preflight);
        let info = import_source_info_for(&source);
        if !info.supported {
            return Err((
                info.message
                    .unwrap_or_else(|| "不支援的導入來源".to_string()),
                None,
                ImportFailureStage::Preflight,
            ));
        }

        let root = require_library_root(settings).map_err(preflight)?;
        ensure_category_folders(&root, settings).map_err(preflight)?;
        let strategy = archive_strategy_for(&info.kind, item.archive_strategy);
        operation_label = managed_import_operation_label(&info.kind, strategy, item.operation);
        let base_target =
            base_target_path(settings, &source, item.category, strategy).map_err(preflight)?;
        let overlap = overlap(&source, &base_target);
        if overlap == Overlap::TargetInSource {
            return Err(preflight(LIBRARY_IN_SOURCE.to_string()));
        }
        if overlap == Overlap::SamePlace || item.operation == ImportOperation::Move {
            let known = connection(db)
                .and_then(|conn| asset_below(&conn, &source))
                .map_err(preflight)?;
            if let Some(asset) = known {
                return Err(preflight(already_known_message(&asset)));
            }
        }
        let conflict_strategy = item.conflict_strategy.unwrap_or(ConflictStrategy::Cancel);
        let final_target = target_for_conflict(base_target, conflict_strategy, overlap, written)
            .map_err(preflight)?;

        let extract = info.kind == ImportSourceKind::Zip && strategy == ArchiveStrategy::Extract;
        let thumbnail_url = resolve_thumbnail(&item.booth_url, item.thumbnail_url);
        let placed = if overlap == Overlap::SamePlace {
            None
        } else {
            let placed = place(&source, &final_target, item.operation, extract)
                .map_err(|message| (message, None, ImportFailureStage::FileOperation))?;
            Some(placed)
        };

        let final_path = final_target.to_string_lossy().to_string();
        let recorded = connection(db).and_then(|mut conn| {
            record_import(
                &mut conn,
                CreateAssetInput {
                    display_name: item.display_name,
                    category: item.category,
                    file_path: final_path.clone(),
                    booth_url: item.booth_url,
                    booth_shop_name: item.booth_shop_name,
                    booth_shop_url: item.booth_shop_url,
                    thumbnail_url,
                    note: item.note,
                    model_ids: item.model_ids,
                    tag_ids: item.tag_ids,
                    related_links: item.related_links,
                },
            )
        });

        match recorded {
            Ok(asset) => {
                written.insert(path_key(&final_target));
                Ok(ImportedAsset {
                    asset,
                    final_path,
                    warning: placed.and_then(PlacedFile::finish),
                })
            }
            Err(message) => Err(match placed.map_or(Ok(()), PlacedFile::undo) {
                Ok(()) => (
                    format!("素材資料存不進去，檔案已經放回原位：{message}"),
                    None,
                    ImportFailureStage::DbRecord,
                ),
                Err(_) => (
                    format!("檔案已處理，但資料庫記錄建立失敗：{message}"),
                    Some(final_path),
                    ImportFailureStage::DbRecord,
                ),
            }),
        }
    };

    match run() {
        Ok(imported) => ManagedImportItemResult {
            source_path,
            success: true,
            asset: Some(imported.asset),
            final_path: Some(imported.final_path),
            warning: imported.warning,
            operation: operation_label,
            failure_stage: None,
            message: "導入完成".to_string(),
        },
        Err((message, final_path, failure_stage)) => ManagedImportItemResult {
            source_path,
            success: false,
            asset: None,
            final_path,
            warning: None,
            operation: operation_label,
            failure_stage: Some(failure_stage),
            message,
        },
    }
}

#[tauri::command(async)]
pub fn managed_import_batch(
    input: ManagedImportBatchInput,
    db: State<'_, DbState>,
) -> CommandResult<ManagedImportBatchReport> {
    let settings = {
        let conn = connection(&db)?;
        get_library_settings_from_conn(&conn).map_err(db_error)?
    };
    let total = input.items.len();
    let mut written = HashSet::new();
    let results = input
        .items
        .into_iter()
        .map(|item| managed_import_item(&db, &settings, item, &mut written))
        .collect::<Vec<_>>();
    let succeeded = results.iter().filter(|result| result.success).count();

    Ok(ManagedImportBatchReport {
        total,
        succeeded,
        failed: total.saturating_sub(succeeded),
        results,
    })
}

#[tauri::command(async)]
pub fn scan_asset_health(db: State<'_, DbState>) -> CommandResult<AssetHealthSummary> {
    let conn = connection(&db)?;
    let bases = {
        let mut stmt = conn
            .prepare(
                "SELECT id, name, display_name, category, file_path, booth_url, booth_shop_name, booth_shop_url, thumbnail_url, note, created_at, updated_at
                 FROM assets
                 ORDER BY id",
            )
            .map_err(db_error)?;
        let rows = stmt.query_map([], asset_base_from_row).map_err(db_error)?;
        rows.collect::<rusqlite::Result<Vec<_>>>()
            .map_err(db_error)?
    };

    let mut summary = AssetHealthSummary {
        total: bases.len(),
        ok: 0,
        missing: 0,
        unreadable: 0,
        empty_files: 0,
        empty_directories: 0,
        unsupported: 0,
        issues: Vec::new(),
    };

    for base in &bases {
        scan_asset_path(&mut summary, base);
    }

    Ok(summary)
}

#[tauri::command(async)]
pub fn create_asset(mut input: CreateAssetInput, db: State<'_, DbState>) -> CommandResult<Asset> {
    input.thumbnail_url = resolve_thumbnail(&input.booth_url, input.thumbnail_url);
    let mut conn = connection(&db)?;
    insert_asset_record(&mut conn, input)
}

#[tauri::command(async)]
pub fn update_asset(
    id: i64,
    input: UpdateAssetInput,
    db: State<'_, DbState>,
) -> CommandResult<Asset> {
    let file_path = require_trimmed(&input.file_path, "File path is required")?;
    let name = asset_name_from_path(&file_path);
    let display_name = normalize_optional(input.display_name);
    let booth_url = normalize_optional(input.booth_url);
    let booth_shop_name = normalize_optional(input.booth_shop_name);
    let booth_shop_url = normalize_optional(input.booth_shop_url);
    let thumbnail_url = resolve_thumbnail(&booth_url, input.thumbnail_url);
    let note = normalize_optional(input.note);

    let mut conn = connection(&db)?;
    let tx = conn.transaction().map_err(db_error)?;
    let affected = tx
        .execute(
            "UPDATE assets
             SET name = ?, display_name = ?, category = ?, file_path = ?, booth_url = ?, booth_shop_name = ?, booth_shop_url = ?, thumbnail_url = ?, note = ?, updated_at = datetime('now')
             WHERE id = ?",
            params![
                name,
                display_name,
                input.category.as_str(),
                file_path,
                booth_url,
                booth_shop_name,
                booth_shop_url,
                thumbnail_url,
                note,
                id
            ],
        )
        .map_err(db_error)?;

    ensure_affected(affected, "Asset was not found")?;

    replace_asset_relations(
        &tx,
        id,
        &input.model_ids,
        &input.tag_ids,
        &input.related_links,
    )
    .map_err(db_error)?;
    tx.commit().map_err(db_error)?;

    get_asset_by_id(&conn, id).map_err(db_error)
}

#[tauri::command]
pub fn delete_asset(id: i64, db: State<'_, DbState>) -> CommandResult<()> {
    let conn = connection(&db)?;
    conn.execute("DELETE FROM assets WHERE id = ?", params![id])
        .map_err(db_error)?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn open_folder(path: &Path) -> CommandResult<()> {
    Command::new("explorer")
        .arg(path.as_os_str())
        .spawn()
        .map_err(db_error)?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn open_folder(path: &Path) -> CommandResult<()> {
    Command::new("open")
        .arg(path.as_os_str())
        .spawn()
        .map_err(db_error)?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_folder(path: &Path) -> CommandResult<()> {
    Command::new("xdg-open")
        .arg(path.as_os_str())
        .spawn()
        .map_err(db_error)?;
    Ok(())
}

#[cfg(not(any(target_os = "windows", unix)))]
fn open_folder(_path: &Path) -> CommandResult<()> {
    Err("Opening folders is not supported on this platform".to_string())
}

#[tauri::command]
pub fn open_file_location(path: String) -> CommandResult<()> {
    let target = PathBuf::from(path);
    let open_target = if target.is_dir() {
        target
    } else if let Some(parent) = target.parent().filter(|parent| parent.exists()) {
        parent.to_path_buf()
    } else {
        return Err("The folder path does not exist".to_string());
    };

    open_folder(&open_target)
}

#[cfg(test)]
#[path = "assets_tests.rs"]
mod tests;
