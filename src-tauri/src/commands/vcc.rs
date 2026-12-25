use crate::{
    db::{DbState, VCC_CURATED_URL, VCC_OFFICIAL_URL},
    types::{
        AddVccProjectInput, AddVccRepositoryInput, VccPackage, VccProject, VccProjectSnapshot,
        VccRepository,
    },
};
use rusqlite::{params, Connection, Row};
use serde::Serialize;
use serde_json::{Map, Value};
use std::{
    cmp::Ordering,
    collections::BTreeMap,
    env, fs,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::State;

use super::{
    connection, db_error, normalize_optional, require_trimmed, CommandResult, HTTP_USER_AGENT,
};

/// After this time a list that VCC has downloaded may miss new versions.
const CACHED_LIST_LIFETIME: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Clone, Serialize)]
pub(crate) struct RepositorySource {
    name: String,
    url: String,
}

fn project_from_row(row: &Row<'_>) -> rusqlite::Result<VccProject> {
    Ok(VccProject {
        id: row.get(0)?,
        name: row.get(1)?,
        path: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

fn repository_from_row(row: &Row<'_>) -> rusqlite::Result<VccRepository> {
    Ok(VccRepository {
        id: row.get(0)?,
        name: row.get(1)?,
        url: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

fn get_project_by_id(conn: &Connection, id: i64) -> rusqlite::Result<VccProject> {
    conn.query_row(
        "SELECT id, name, path, created_at, updated_at
         FROM vcc_projects
         WHERE id = ?",
        params![id],
        project_from_row,
    )
}

fn path_display(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn project_name_from_path(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or("VCC Project")
        .to_string()
}

fn normalize_project_path(path: &str) -> CommandResult<PathBuf> {
    let path = PathBuf::from(require_trimmed(path, "Project path is required")?);
    if !path.is_dir() {
        return Err("Project folder does not exist".to_string());
    }

    let packages_path = path.join("Packages");
    if !packages_path.is_dir() {
        return Err("Selected folder does not look like a Unity project".to_string());
    }

    Ok(path)
}

fn read_json_if_exists(path: &Path) -> Result<Option<Value>, String> {
    if !path.exists() {
        return Ok(None);
    }

    let json = fs::read_to_string(path).map_err(db_error)?;
    serde_json::from_str(&json).map(Some).map_err(db_error)
}

fn string_field(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| {
        value
            .get(*key)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|text| !text.is_empty())
            .map(ToString::to_string)
    })
}

fn dependency_version(value: &Value) -> Option<String> {
    value
        .as_str()
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(ToString::to_string)
        .or_else(|| string_field(value, &["version", "requiredVersion", "resolvedVersion"]))
}

fn dependency_source(value: &Value) -> Option<String> {
    value
        .as_object()
        .and_then(|_| string_field(value, &["source", "url", "repository", "repo"]))
}

fn repository_name_from_url(url: &str) -> String {
    url.trim()
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("VPM Repository")
        .to_string()
}

/// VCC writes down where the lists of VRChat come from today, not the address they are known by.
fn normalize_repository_url(url: &str) -> Option<String> {
    match url.trim() {
        "" => None,
        "https://vrchat.github.io/packages/index.json" => Some(VCC_OFFICIAL_URL.to_string()),
        "https://vrchat-community.github.io/vpm-listing-curated/index.json" => {
            Some(VCC_CURATED_URL.to_string())
        }
        url => Some(url.to_string()),
    }
}

fn repository_root(manifest: &Value) -> &Value {
    manifest.get("repo").unwrap_or(manifest)
}

fn repository_source_from_value(value: &Value) -> Option<RepositorySource> {
    let repo = repository_root(value);
    let url = string_field(repo, &["url"]).or_else(|| string_field(value, &["url"]))?;
    let url = normalize_repository_url(&url)?;
    let name = string_field(repo, &["name", "displayName", "id"])
        .or_else(|| string_field(value, &["name", "displayName", "id"]))
        .unwrap_or_else(|| repository_name_from_url(&url));

    Some(RepositorySource { name, url })
}

fn vcc_app_data_dir() -> Option<PathBuf> {
    env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|path| path.join("VRChatCreatorCompanion"))
}

fn push_repository_source(
    repositories: &mut BTreeMap<String, RepositorySource>,
    source: RepositorySource,
) {
    if let Some(url) = normalize_repository_url(&source.url) {
        repositories.entry(url.clone()).or_insert(RepositorySource {
            name: source.name,
            url,
        });
    }
}

pub(crate) fn discover_vcc_repository_sources() -> Vec<RepositorySource> {
    let mut repositories = BTreeMap::new();
    let Some(app_data_dir) = vcc_app_data_dir() else {
        return Vec::new();
    };

    let settings_path = app_data_dir.join("settings.json");
    if let Ok(Some(settings)) = read_json_if_exists(&settings_path) {
        if let Some(user_repos) = settings.get("userRepos").and_then(Value::as_array) {
            for repo in user_repos {
                if let Some(source) = repository_source_from_value(repo) {
                    push_repository_source(&mut repositories, source);
                }
            }
        }
    }

    let repos_dir = app_data_dir.join("Repos");
    if let Ok(entries) = fs::read_dir(repos_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|extension| extension.to_str()) != Some("json") {
                continue;
            }

            if let Ok(Some(manifest)) = read_json_if_exists(&path) {
                if let Some(source) = repository_source_from_value(&manifest) {
                    push_repository_source(&mut repositories, source);
                }
            }
        }
    }

    repositories.into_values().collect()
}

fn compare_version_segment(a: &str, b: &str) -> Ordering {
    match (a.parse::<u64>(), b.parse::<u64>()) {
        (Ok(left), Ok(right)) => left.cmp(&right),
        _ => a.cmp(b),
    }
}

fn compare_versions(a: &str, b: &str) -> Ordering {
    let a_core = a.split(['-', '+']).next().unwrap_or(a);
    let b_core = b.split(['-', '+']).next().unwrap_or(b);
    let mut a_parts = a_core.split('.');
    let mut b_parts = b_core.split('.');

    loop {
        match (a_parts.next(), b_parts.next()) {
            (Some(left), Some(right)) => {
                let ordering = compare_version_segment(left, right);
                if ordering != Ordering::Equal {
                    return ordering;
                }
            }
            (Some(left), None) => {
                let ordering = compare_version_segment(left, "0");
                if ordering != Ordering::Equal {
                    return ordering;
                }
            }
            (None, Some(right)) => {
                let ordering = compare_version_segment("0", right);
                if ordering != Ordering::Equal {
                    return ordering;
                }
            }
            (None, None) => break,
        }
    }

    match (prerelease(a), prerelease(b)) {
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (left, right) => {
            compare_prereleases(left.unwrap_or(""), right.unwrap_or("")).then_with(|| a.cmp(b))
        }
    }
}

fn prerelease(version: &str) -> Option<&str> {
    let version = version.split('+').next().unwrap_or(version);
    version.split_once('-').map(|(_, prerelease)| prerelease)
}

/// Part by part, so that `beta.10` comes after `beta.2`; the longer one wins when all else is equal.
fn compare_prereleases(a: &str, b: &str) -> Ordering {
    a.split('.')
        .zip(b.split('.'))
        .map(|(left, right)| compare_version_segment(left, right))
        .find(|ordering| *ordering != Ordering::Equal)
        .unwrap_or_else(|| a.split('.').count().cmp(&b.split('.').count()))
}

/// The version to offer: a beta only counts where nothing has been released.
fn newest_version<'a>(versions: impl Iterator<Item = &'a String>) -> Option<&'a String> {
    versions.max_by(|left, right| {
        prerelease(left)
            .is_none()
            .cmp(&prerelease(right).is_none())
            .then_with(|| compare_versions(left, right))
    })
}

/// Package names come from other people's lists and become folder names below `Packages`,
/// so only plain names count.
fn is_plain_package_id(package_id: &str) -> bool {
    (1..=214).contains(&package_id.len())
        && !package_id.starts_with('.')
        && !package_id.ends_with('.')
        && package_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
}

fn package_dir(packages_dir: &Path, package_id: &str) -> Option<PathBuf> {
    is_plain_package_id(package_id).then(|| packages_dir.join(package_id))
}

fn packages_from_repository_manifest(
    source_name: &str,
    manifest: &Value,
) -> Result<Vec<VccPackage>, String> {
    let repository = repository_root(manifest);
    let packages = repository
        .get("packages")
        .and_then(Value::as_object)
        .ok_or_else(|| format!("Repository {} has no packages field", source_name))?;

    Ok(packages
        .iter()
        .filter(|(package_id, _)| is_plain_package_id(package_id))
        .filter_map(|(package_id, package)| {
            let versions = package.get("versions").and_then(Value::as_object)?;
            let latest = newest_version(versions.keys())?.clone();
            let latest_manifest = versions.get(&latest).unwrap_or(package);

            Some(VccPackage {
                package_id: package_id.clone(),
                display_name: string_field(latest_manifest, &["displayName", "name"])
                    .or_else(|| string_field(package, &["displayName", "name"])),
                requested_version: None,
                installed_version: None,
                latest_version: Some(latest),
                source: Some(source_name.to_string()),
                installed: false,
                available: true,
            })
        })
        .collect())
}

fn download_repository_packages(source: &RepositorySource) -> Result<Vec<VccPackage>, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent(HTTP_USER_AGENT)
        .build()
        .map_err(db_error)?;
    let response = client
        .get(source.url.trim())
        .send()
        .and_then(|response| response.error_for_status())
        .map_err(db_error)?;

    let json = response.text().map_err(db_error)?;
    let manifest: Value = serde_json::from_str(&json).map_err(db_error)?;
    packages_from_repository_manifest(&source.name, &manifest)
}

fn repository_to_source(repository: &VccRepository) -> RepositorySource {
    RepositorySource {
        name: repository.name.clone(),
        url: repository.url.clone(),
    }
}

fn merge_catalog_package(packages: &mut BTreeMap<String, VccPackage>, package: VccPackage) {
    packages
        .entry(package.package_id.clone())
        .and_modify(|current| {
            current.latest_version = newest_version(
                [&current.latest_version, &package.latest_version]
                    .into_iter()
                    .flatten(),
            )
            .cloned();
            if current.display_name.is_none() {
                current.display_name = package.display_name.clone();
            }
            if current.source.is_none() {
                current.source = package.source.clone();
            }
            current.available = current.available || package.available;
        })
        .or_insert(package);
}

/// What the sources offer, and the names of those that could not be read.
#[derive(Debug, Default)]
struct RepositoryCatalog {
    packages: Vec<VccPackage>,
    failed_sources: Vec<String>,
}

struct CachedRepository {
    packages: Vec<VccPackage>,
    fresh: bool,
}

/// The lists that VCC has downloaded itself, by their address.
fn read_cached_repositories(sources: &[RepositorySource]) -> BTreeMap<String, CachedRepository> {
    let mut cached = BTreeMap::new();
    let Some(repos_dir) = vcc_app_data_dir().map(|path| path.join("Repos")) else {
        return cached;
    };

    for entry in fs::read_dir(repos_dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.extension().and_then(|extension| extension.to_str()) != Some("json") {
            continue;
        }

        let Ok(Some(manifest)) = read_json_if_exists(&path) else {
            continue;
        };
        let Some(source) = repository_source_from_value(&manifest) else {
            continue;
        };
        if !sources.iter().any(|known| known.url == source.url) {
            continue;
        }

        if let Ok(packages) = packages_from_repository_manifest(&source.name, &manifest) {
            let age = entry
                .metadata()
                .and_then(|metadata| metadata.modified())
                .ok()
                .and_then(|modified| modified.elapsed().ok());
            let fresh = age.is_some_and(|age| age < CACHED_LIST_LIFETIME);
            cached.insert(source.url, CachedRepository { packages, fresh });
        }
    }

    cached
}

/// Lists that VCC has read lately are taken from there, all others are downloaded at the same time.
/// Without `online` only the lists of VCC count, whatever their age.
fn read_repository_catalog(repositories: &[VccRepository], online: bool) -> RepositoryCatalog {
    let mut sources = BTreeMap::new();
    for repository in repositories {
        push_repository_source(&mut sources, repository_to_source(repository));
    }
    let sources = sources.into_values().collect::<Vec<_>>();
    let mut cached = read_cached_repositories(&sources);
    let outdated = sources
        .iter()
        .filter(|source| online && !cached.get(&source.url).is_some_and(|list| list.fresh))
        .collect::<Vec<_>>();
    let mut catalog = RepositoryCatalog::default();
    let mut packages = BTreeMap::new();

    for (source, downloaded) in download_all(&outdated) {
        match downloaded {
            Ok(downloaded) => {
                cached.insert(
                    source.url.clone(),
                    CachedRepository {
                        packages: downloaded,
                        fresh: true,
                    },
                );
            }
            Err(_) => catalog.failed_sources.push(source.name.clone()),
        }
    }
    for package in cached.into_values().flat_map(|list| list.packages) {
        merge_catalog_package(&mut packages, package);
    }

    catalog.packages = packages.into_values().collect();
    catalog
}

type DownloadedPackages = Result<Vec<VccPackage>, String>;

fn download_all<'a>(
    sources: &[&'a RepositorySource],
) -> Vec<(&'a RepositorySource, DownloadedPackages)> {
    std::thread::scope(|scope| {
        let downloads = sources
            .iter()
            .map(|source| scope.spawn(move || (*source, download_repository_packages(source))))
            .collect::<Vec<_>>();
        downloads
            .into_iter()
            .filter_map(|download| download.join().ok())
            .collect()
    })
}

fn read_package_json(packages_dir: &Path, package_id: &str) -> Option<Value> {
    let package_json_path = package_dir(packages_dir, package_id)?.join("package.json");
    read_json_if_exists(&package_json_path).ok().flatten()
}

fn manifest_section<'a>(
    manifest: Option<&'a Value>,
    section: &str,
) -> Option<&'a Map<String, Value>> {
    manifest
        .and_then(|value| value.get(section))
        .and_then(Value::as_object)
}

fn catalog_package_map(catalog_packages: &[VccPackage]) -> BTreeMap<String, VccPackage> {
    catalog_packages
        .iter()
        .map(|package| (package.package_id.clone(), package.clone()))
        .collect()
}

fn merge_vpm_dependencies(
    packages: &mut BTreeMap<String, VccPackage>,
    dependencies: &Map<String, Value>,
) {
    for (package_id, dependency) in dependencies {
        if !is_plain_package_id(package_id) {
            continue;
        }

        packages
            .entry(package_id.clone())
            .and_modify(|package| {
                package.display_name = string_field(dependency, &["displayName", "name"])
                    .or_else(|| package.display_name.clone());
                package.requested_version =
                    dependency_version(dependency).or_else(|| package.requested_version.take());
                package.source = dependency_source(dependency).or_else(|| package.source.clone());
            })
            .or_insert(VccPackage {
                package_id: package_id.clone(),
                display_name: string_field(dependency, &["displayName", "name"]),
                requested_version: dependency_version(dependency),
                installed_version: None,
                latest_version: None,
                source: dependency_source(dependency),
                installed: false,
                available: false,
            });
    }
}

fn merge_unity_dependencies(
    packages_dir: &Path,
    packages: &mut BTreeMap<String, VccPackage>,
    dependencies: &Map<String, Value>,
) {
    for (package_id, dependency) in dependencies {
        let installed = package_dir(packages_dir, package_id).is_some_and(|path| path.is_dir());
        if !packages.contains_key(package_id) && !installed {
            continue;
        }

        packages.entry(package_id.clone()).or_insert(VccPackage {
            package_id: package_id.clone(),
            display_name: None,
            requested_version: dependency.as_str().map(ToString::to_string),
            installed_version: None,
            latest_version: None,
            source: None,
            installed: false,
            available: false,
        });
    }
}

fn apply_installed_package_state(packages_dir: &Path, package: &mut VccPackage) {
    if let Some(package_json) = read_package_json(packages_dir, &package.package_id) {
        package.display_name = package
            .display_name
            .clone()
            .or_else(|| string_field(&package_json, &["displayName", "name"]));
        package.installed_version = string_field(&package_json, &["version"]);
        package.installed = true;
        package.available = true;
    } else {
        package.installed =
            package_dir(packages_dir, &package.package_id).is_some_and(|path| path.is_dir());
    }
}

/// Everything that lies in the project, also what neither the manifests nor the sources know.
fn merge_installed_packages(packages_dir: &Path, packages: &mut BTreeMap<String, VccPackage>) {
    let Ok(entries) = fs::read_dir(packages_dir) else {
        return;
    };

    for entry in entries.flatten() {
        let Some(package_id) = entry.file_name().to_str().map(ToString::to_string) else {
            continue;
        };
        if packages.contains_key(&package_id)
            || read_package_json(packages_dir, &package_id).is_none()
        {
            continue;
        }

        packages.insert(
            package_id.clone(),
            VccPackage {
                package_id,
                display_name: None,
                requested_version: None,
                installed_version: None,
                latest_version: None,
                source: None,
                installed: true,
                available: false,
            },
        );
    }
}

fn dependency_packages(
    project_path: &Path,
    vpm_manifest: Option<&Value>,
    unity_manifest: Option<&Value>,
    catalog_packages: &[VccPackage],
) -> Vec<VccPackage> {
    let packages_dir = project_path.join("Packages");
    let mut packages = catalog_package_map(catalog_packages);

    // `dependencies` holds what was asked for, often as a range. `locked` holds the exact versions
    // that belong to the project, with everything those packages need themselves.
    for section in ["dependencies", "locked"] {
        if let Some(dependencies) = manifest_section(vpm_manifest, section) {
            merge_vpm_dependencies(&mut packages, dependencies);
        }
    }

    if let Some(dependencies) = manifest_section(unity_manifest, "dependencies") {
        merge_unity_dependencies(&packages_dir, &mut packages, dependencies);
    }
    merge_installed_packages(&packages_dir, &mut packages);

    for package in packages.values_mut() {
        apply_installed_package_state(&packages_dir, package);
    }

    packages.into_values().collect()
}

fn scan_project(project: VccProject, catalog: &RepositoryCatalog) -> VccProjectSnapshot {
    let failed_sources = catalog.failed_sources.clone();
    let project_path = Path::new(&project.path);
    let scanned_at = chrono_like_now();
    let vpm_manifest_path = project_path.join("Packages").join("vpm-manifest.json");
    let unity_manifest_path = project_path.join("Packages").join("manifest.json");

    let scan = (|| {
        if !project_path.is_dir() {
            return Err("Project folder does not exist".to_string());
        }

        let vpm_manifest = read_json_if_exists(&vpm_manifest_path)?;
        let unity_manifest = read_json_if_exists(&unity_manifest_path)?;
        let packages = dependency_packages(
            project_path,
            vpm_manifest.as_ref(),
            unity_manifest.as_ref(),
            &catalog.packages,
        );

        Ok((packages, vpm_manifest, unity_manifest))
    })();

    match scan {
        Ok((packages, vpm_manifest, unity_manifest)) => VccProjectSnapshot {
            project,
            packages,
            vpm_manifest,
            unity_manifest,
            scanned_at,
            scan_error: None,
            failed_sources,
        },
        Err(error) => VccProjectSnapshot {
            project,
            packages: Vec::new(),
            vpm_manifest: None,
            unity_manifest: None,
            scanned_at,
            scan_error: Some(error),
            failed_sources,
        },
    }
}

fn chrono_like_now() -> String {
    // Keep timestamps aligned with SQLite's UTC datetime format without adding a time crate.
    Connection::open_in_memory()
        .and_then(|conn| conn.query_row("SELECT datetime('now')", [], |row| row.get(0)))
        .unwrap_or_else(|_| "".to_string())
}

pub(crate) fn list_vcc_projects(conn: &Connection) -> rusqlite::Result<Vec<VccProject>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, path, created_at, updated_at
         FROM vcc_projects
         ORDER BY name COLLATE NOCASE, path COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], project_from_row)?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
}

pub(crate) fn list_vcc_repositories(conn: &Connection) -> rusqlite::Result<Vec<VccRepository>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, url, created_at, updated_at
         FROM vcc_repositories
         ORDER BY name COLLATE NOCASE, url COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], repository_from_row)?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
}

fn upsert_vcc_repository(conn: &Connection, name: &str, url: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT OR IGNORE INTO vcc_repositories (name, url) VALUES (?, ?)",
        params![name, url],
    )?;
    if ![VCC_OFFICIAL_URL, VCC_CURATED_URL].contains(&url) {
        conn.execute(
            "UPDATE vcc_repositories SET name = ?, updated_at = datetime('now') WHERE url = ?",
            params![name, url],
        )?;
    }

    Ok(())
}

/// Reads folders and may wait for websites, so the database should not be locked meanwhile.
pub(crate) fn snapshot_vcc_projects(
    projects: Vec<VccProject>,
    repositories: &[VccRepository],
    online: bool,
) -> Vec<VccProjectSnapshot> {
    if projects.is_empty() {
        return Vec::new();
    }

    let catalog = read_repository_catalog(repositories, online);
    projects
        .into_iter()
        .map(|project| scan_project(project, &catalog))
        .collect()
}

#[tauri::command]
pub fn get_vcc_repositories(db: State<'_, DbState>) -> CommandResult<Vec<VccRepository>> {
    let conn = connection(&db)?;
    list_vcc_repositories(&conn).map_err(db_error)
}

#[tauri::command]
pub fn add_vcc_project(
    input: AddVccProjectInput,
    db: State<'_, DbState>,
) -> CommandResult<VccProject> {
    let path = normalize_project_path(&input.path)?;
    let name = normalize_optional(input.name).unwrap_or_else(|| project_name_from_path(&path));
    let path = path_display(&path);
    let conn = connection(&db)?;

    conn.execute(
        "INSERT OR IGNORE INTO vcc_projects (name, path) VALUES (?, ?)",
        params![name, path],
    )
    .map_err(db_error)?;
    conn.execute(
        "UPDATE vcc_projects SET name = ?, updated_at = datetime('now') WHERE path = ?",
        params![name, path],
    )
    .map_err(db_error)?;

    conn.query_row(
        "SELECT id, name, path, created_at, updated_at
         FROM vcc_projects
         WHERE path = ?",
        params![path],
        project_from_row,
    )
    .map_err(db_error)
}

#[tauri::command]
pub fn delete_vcc_project(id: i64, db: State<'_, DbState>) -> CommandResult<()> {
    let conn = connection(&db)?;
    conn.execute("DELETE FROM vcc_projects WHERE id = ?", params![id])
        .map_err(db_error)?;
    Ok(())
}

#[tauri::command]
pub fn add_vcc_repository(
    input: AddVccRepositoryInput,
    db: State<'_, DbState>,
) -> CommandResult<VccRepository> {
    let url = require_trimmed(&input.url, "Repository URL is required")?;
    let url = normalize_repository_url(&url)
        .filter(|url| url.starts_with("https://"))
        .ok_or("來源的網址要以 https:// 開頭")?;
    let name = normalize_optional(input.name).unwrap_or_else(|| repository_name_from_url(&url));
    let conn = connection(&db)?;
    upsert_vcc_repository(&conn, &name, &url).map_err(db_error)?;
    conn.query_row(
        "SELECT id, name, url, created_at, updated_at
         FROM vcc_repositories
         WHERE url = ?",
        params![url],
        repository_from_row,
    )
    .map_err(db_error)
}

#[tauri::command]
pub fn sync_vcc_repositories(db: State<'_, DbState>) -> CommandResult<Vec<VccRepository>> {
    let conn = connection(&db)?;
    for source in discover_vcc_repository_sources() {
        upsert_vcc_repository(&conn, &source.name, &source.url).map_err(db_error)?;
    }

    list_vcc_repositories(&conn).map_err(db_error)
}

#[tauri::command]
pub fn delete_vcc_repository(id: i64, db: State<'_, DbState>) -> CommandResult<()> {
    let conn = connection(&db)?;
    conn.execute("DELETE FROM vcc_repositories WHERE id = ?", params![id])
        .map_err(db_error)?;
    Ok(())
}

#[tauri::command(async)]
pub fn scan_vcc_project(id: i64, db: State<'_, DbState>) -> CommandResult<VccProjectSnapshot> {
    let (project, repositories) = {
        let conn = connection(&db)?;
        (
            get_project_by_id(&conn, id).map_err(db_error)?,
            list_vcc_repositories(&conn).map_err(db_error)?,
        )
    };
    Ok(scan_project(
        project,
        &read_repository_catalog(&repositories, true),
    ))
}

#[tauri::command(async)]
pub fn scan_vcc_projects(db: State<'_, DbState>) -> CommandResult<Vec<VccProjectSnapshot>> {
    let (projects, repositories) = {
        let conn = connection(&db)?;
        (
            list_vcc_projects(&conn).map_err(db_error)?,
            list_vcc_repositories(&conn).map_err(db_error)?,
        )
    };
    Ok(snapshot_vcc_projects(projects, &repositories, true))
}

#[cfg(test)]
#[path = "vcc_tests.rs"]
mod tests;
