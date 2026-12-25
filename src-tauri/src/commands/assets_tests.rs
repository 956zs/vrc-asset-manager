use super::{
    base_target_path, booth_shop_backfill_candidates, get_asset_by_id, get_assets,
    get_library_settings_from_conn, insert_asset_record, managed_import_batch,
    merge_booth_shop_field, preview_managed_import_target, target_name_for,
    update_booth_shop_metadata, update_library_settings, ArchiveStrategy, ConflictStrategy,
    ImportOperation, ImportSourceKind, ManagedImportBatchInput, ManagedImportBatchReport,
    ManagedImportItemInput, UpdateLibrarySettingsInput,
};
use crate::{
    commands::test_dir::TestDir,
    db::{self, DbState},
    tests::command_state,
    types::{Asset, AssetCategory, AssetFilters, AssetLinkInput, CreateAssetInput},
};
use std::path::Path;

fn library() -> (DbState, TestDir) {
    let dir = TestDir::new();
    let db = db::init(dir.path("library.sqlite3"), false).expect("open database");
    set_folders(&db, &dir, "Accessories").expect("set library folder");
    (db, dir)
}

fn set_folders(db: &DbState, dir: &TestDir, accessory_folder: &str) -> Result<(), String> {
    update_library_settings(
        UpdateLibrarySettingsInput {
            root_path: Some(dir.path("library").to_string_lossy().to_string()),
            avatar_folder: "Avatars".to_string(),
            accessory_folder: accessory_folder.to_string(),
            world_folder: "Worlds".to_string(),
        },
        command_state(db),
    )
    .map(|_| ())
}

fn item(source: &Path) -> ManagedImportItemInput {
    ManagedImportItemInput {
        source_path: source.to_string_lossy().to_string(),
        category: AssetCategory::Accessory,
        operation: ImportOperation::Move,
        archive_strategy: None,
        conflict_strategy: Some(ConflictStrategy::Overwrite),
        display_name: None,
        booth_url: None,
        booth_shop_name: None,
        booth_shop_url: None,
        thumbnail_url: None,
        note: None,
        model_ids: Vec::new(),
        tag_ids: Vec::new(),
        related_links: Vec::new(),
    }
}

fn import(db: &DbState, items: Vec<ManagedImportItemInput>) -> ManagedImportBatchReport {
    managed_import_batch(ManagedImportBatchInput { items }, command_state(db)).expect("run import")
}

fn asset(file_path: &Path) -> CreateAssetInput {
    CreateAssetInput {
        display_name: Some("Fox Ears".to_string()),
        category: AssetCategory::Accessory,
        file_path: file_path.to_string_lossy().to_string(),
        booth_url: None,
        booth_shop_name: Some("Demo Shop".to_string()),
        booth_shop_url: None,
        thumbnail_url: None,
        note: Some("old note".to_string()),
        model_ids: Vec::new(),
        tag_ids: Vec::new(),
        related_links: vec![AssetLinkInput {
            label: "Manual".to_string(),
            url: "https://example.com/manual".to_string(),
        }],
    }
}

fn all_assets(db: &DbState) -> Vec<Asset> {
    get_assets(AssetFilters::default(), command_state(db)).expect("load assets")
}

fn found(db: &DbState, search: &str) -> usize {
    let filters = AssetFilters {
        search: Some(search.to_string()),
        ..AssetFilters::default()
    };
    get_assets(filters, command_state(db))
        .expect("search assets")
        .len()
}

#[test]
fn booth_shop_backfill_treats_blank_existing_fields_as_missing() {
    assert_eq!(
        merge_booth_shop_field(Some(String::new()), Some("ねこまる商店".to_string())),
        Some("ねこまる商店".to_string()),
    );
    assert_eq!(
        merge_booth_shop_field(
            Some("   ".to_string()),
            Some("https://nekomaru.booth.pm".to_string())
        ),
        Some("https://nekomaru.booth.pm".to_string()),
    );
}

#[test]
fn booth_shop_backfill_keeps_existing_non_blank_fields() {
    assert_eq!(
        merge_booth_shop_field(
            Some("Existing Shop".to_string()),
            Some("Fetched Shop".to_string())
        ),
        Some("Existing Shop".to_string()),
    );
}

#[test]
fn a_shop_that_was_typed_during_the_backfill_stays() {
    let (db, dir) = library();
    let conn = &mut db.conn.lock().unwrap();
    let mut product = asset(&dir.path("Dress"));
    product.booth_url = Some("https://booth.pm/ja/items/1".to_string());
    let id = insert_asset_record(conn, product).expect("record asset").id;
    let candidate = booth_shop_backfill_candidates(conn)
        .expect("find candidates")
        .remove(0);
    let shop = |conn: &rusqlite::Connection| {
        let asset = get_asset_by_id(conn, id).expect("read asset");
        (asset.booth_shop_name, asset.booth_shop_url)
    };
    let fill = |conn: &rusqlite::Connection| {
        update_booth_shop_metadata(
            conn,
            &candidate,
            Some("Fetched".to_string()),
            Some("https://fetched.booth.pm".to_string()),
        )
        .expect("fill in shop")
    };

    conn.execute("UPDATE assets SET booth_shop_name = 'Typed'", [])
        .expect("type a shop");
    assert!(fill(conn));
    assert_eq!(
        shop(conn),
        (
            Some("Typed".to_string()),
            Some("https://fetched.booth.pm".to_string())
        )
    );

    conn.execute(
        "UPDATE assets SET booth_url = 'https://booth.pm/ja/items/2', booth_shop_name = NULL",
        [],
    )
    .expect("choose another product");
    assert!(!fill(conn));
    assert_eq!(shop(conn).0, None);
}

#[test]
fn a_target_name_is_never_a_way_out_of_its_folder() {
    let extracted = |name: &str| {
        target_name_for(
            Path::new(name),
            &ImportSourceKind::Zip,
            ArchiveStrategy::Extract,
        )
    };
    let kept = |name: &str| {
        target_name_for(
            Path::new(name),
            &ImportSourceKind::Folder,
            ArchiveStrategy::KeepArchive,
        )
    };

    assert_eq!(extracted("/downloads/Dress.zip"), "Dress");
    assert_eq!(extracted("/downloads/Dress v1..zip"), "Dress v1");
    for name in ["/downloads/..zip", "/downloads/...zip", "/downloads/. .zip"] {
        assert_eq!(extracted(name), "extracted-zip", "{name}");
    }
    assert_eq!(kept("/downloads/Dress. "), "Dress");
    assert_eq!(kept("/downloads/..."), "asset");
}

#[test]
fn the_folder_of_a_kind_stays_inside_the_library() {
    let (db, dir) = library();

    for name in ["../Other", "/other", "a/../../b"] {
        assert!(set_folders(&db, &dir, name).is_err(), "{name}");
    }
    set_folders(&db, &dir, "VRC/Accessories").expect("a folder inside a folder");

    let conn = db.conn.lock().expect("lock database");
    let mut settings = get_library_settings_from_conn(&conn).expect("read settings");
    settings.accessory_folder = "../Other".to_string();
    let target = base_target_path(
        &settings,
        Path::new("/downloads/Dress"),
        AssetCategory::Accessory,
        ArchiveStrategy::KeepArchive,
    );
    assert!(target.is_err());
}

#[test]
fn a_file_that_is_already_in_its_place_only_gets_a_record() {
    let (db, dir) = library();
    let file = dir.write("library/Accessories/Dress.unitypackage", "bought");

    let report = import(&db, vec![item(&file)]);

    assert_eq!(report.succeeded, 1, "{:?}", report.results);
    assert_eq!(all_assets(&db).len(), 1);
    assert_eq!(
        dir.files("library"),
        ["Accessories/Dress.unitypackage=bought"]
    );

    let again = import(&db, vec![item(&file)]);
    assert_eq!(again.succeeded, 0);
    assert!(again.results[0].message.contains("已經是素材"));
    assert_eq!(all_assets(&db).len(), 1);
}

#[test]
fn a_zip_never_replaces_the_folder_it_lies_in() {
    let (db, dir) = library();
    let zip = dir.write("library/Accessories/Dress/Dress.zip", "bought");
    let mut extract = item(&zip);
    extract.archive_strategy = Some(ArchiveStrategy::Extract);

    let report = import(&db, vec![extract]);

    assert_eq!(report.succeeded, 0);
    assert_eq!(dir.files("library"), ["Accessories/Dress/Dress.zip=bought"]);
}

#[test]
fn a_folder_that_holds_the_library_stays_where_it_is() {
    let (db, dir) = library();
    dir.write("library/Accessories/Dress/a.txt", "a");

    let mut copy = item(&dir.path("library"));
    copy.operation = ImportOperation::Copy;
    let report = import(&db, vec![copy, item(&dir.path("library/Accessories"))]);

    assert_eq!(report.succeeded, 0);
    assert_eq!(dir.files("library"), ["Accessories/Dress/a.txt=a"]);
    let preview = preview_managed_import_target(
        dir.path("library").to_string_lossy().to_string(),
        AssetCategory::Accessory,
        None,
        command_state(&db),
    )
    .expect("preview");
    assert_eq!(preview.target_path, None);
    assert!(preview.message.is_some());
}

#[test]
fn files_with_one_name_do_not_replace_each_other_in_one_import() {
    let (db, dir) = library();
    dir.write("library/Accessories/Dress.zip", "old");
    let first = dir.write("v1/Dress.zip", "v1");
    let second = dir.write("v2/Dress.zip", "v2");

    let report = import(&db, vec![item(&first), item(&second)]);

    assert_eq!(report.succeeded, 1);
    assert!(!report.results[1].success);
    assert_eq!(dir.files("library"), ["Accessories/Dress.zip=v1"]);
    assert_eq!(dir.files("v2"), ["Dress.zip=v2"]);
}

#[test]
fn an_asset_is_not_moved_away_from_its_own_record() {
    let (db, dir) = library();
    let file = dir.write("library/Avatars/Mio/mio.fbx", "mio");
    let folder = file.parent().unwrap();
    insert_asset_record(&mut db.conn.lock().unwrap(), asset(folder)).expect("record asset");

    let report = import(&db, vec![item(folder), item(&dir.path("library/Avatars"))]);

    assert_eq!(report.succeeded, 0);
    assert!(report.results[0].message.contains("Fox Ears"));
    assert!(file.exists());

    let mut copy = item(folder);
    copy.operation = ImportOperation::Copy;
    assert_eq!(import(&db, vec![copy]).succeeded, 1);
    assert!(file.exists());
}

#[test]
fn a_new_version_completes_the_asset_that_is_there() {
    let (db, dir) = library();
    let old = dir.write("library/Accessories/Dress.zip", "old");
    let id = insert_asset_record(&mut db.conn.lock().unwrap(), asset(&old))
        .expect("record asset")
        .id;
    let mut update = item(&dir.write("downloads/Dress.zip", "new"));
    update.note = Some("new note".to_string());
    update.booth_shop_url = Some("https://demo.booth.pm".to_string());
    update.related_links = vec![
        AssetLinkInput {
            label: "Manual again".to_string(),
            url: "https://example.com/manual".to_string(),
        },
        AssetLinkInput {
            label: "Changes".to_string(),
            url: "https://example.com/changes".to_string(),
        },
    ];

    let report = import(&db, vec![update]);

    assert_eq!(report.succeeded, 1, "{:?}", report.results);
    let assets = all_assets(&db);
    assert_eq!(assets.len(), 1);
    assert_eq!(assets[0].id, id);
    assert_eq!(assets[0].display_name.as_deref(), Some("Fox Ears"));
    assert_eq!(assets[0].booth_shop_name.as_deref(), Some("Demo Shop"));
    assert_eq!(
        assets[0].booth_shop_url.as_deref(),
        Some("https://demo.booth.pm")
    );
    assert_eq!(assets[0].note.as_deref(), Some("old note\n\nnew note"));
    let labels = assets[0].related_links.iter().map(|link| &link.label);
    assert_eq!(labels.collect::<Vec<_>>(), ["Manual", "Changes"]);
    assert_eq!(dir.files("library"), ["Accessories/Dress.zip=new"]);
}

#[test]
fn the_search_knows_capital_letters_of_every_kind() {
    let (db, dir) = library();
    let mut wide = asset(&dir.path("one"));
    wide.display_name = Some("ＶＲＣドレス Élan".to_string());
    let mut plain = asset(&dir.path("two"));
    plain.display_name = Some("fooxbar".to_string());
    plain.note = None;
    {
        let mut conn = db.conn.lock().expect("lock database");
        insert_asset_record(&mut conn, wide).expect("record asset");
        insert_asset_record(&mut conn, plain).expect("record asset");
    }

    assert_eq!(found(&db, "ＶＲＣ"), 1);
    assert_eq!(found(&db, "ｖｒｃドレス"), 1);
    assert_eq!(found(&db, "ÉLAN"), 1);
    assert_eq!(found(&db, "FOO"), 1);
    assert_eq!(found(&db, "foo_bar"), 0);
    assert_eq!(found(&db, "%"), 0);
    assert_eq!(found(&db, "manual"), 2);
}
