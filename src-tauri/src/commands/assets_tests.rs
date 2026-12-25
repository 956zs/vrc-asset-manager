use super::{
    base_target_path, get_assets, get_library_settings_from_conn, insert_asset_record,
    merge_booth_shop_field, target_name_for, update_library_settings, ArchiveStrategy,
    ImportSourceKind, UpdateLibrarySettingsInput,
};
use crate::{
    commands::test_dir::TestDir,
    db::{self, DbState},
    tests::command_state,
    types::{AssetCategory, AssetFilters, AssetLinkInput, CreateAssetInput},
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
