use super::{
    import_save, network_host, network_hosts, remove_copied_vcc_settings, strip_access_data,
    url_without_access_data, write_whole_file, SaveArchive,
};
use crate::{
    commands::{
        assets::{configure_library_root, get_library_settings},
        test_dir::TestDir,
    },
    db,
    tests::command_state,
};
use serde_json::json;
use std::collections::BTreeSet;

#[test]
fn a_path_on_another_computer_names_that_computer() {
    for path in [
        r"\\nas\library\Fox.zip",
        "//nas/library/Fox.zip",
        r"/\nas\library",
        r"  \\nas\library",
        r"\\?\UNC\nas\library",
        r"\\.\unc\nas\library",
        r"\??\UNC\nas\library",
    ] {
        assert_eq!(network_host(path).as_deref(), Some("nas"), "{path}");
    }
    assert_eq!(
        network_host(r"\\.\GLOBALROOT\Device\x").as_deref(),
        Some("GLOBALROOT")
    );
}

#[test]
fn a_path_on_this_computer_names_none() {
    for path in [
        r"C:\Users\demo\Fox.zip",
        "C:/Users/demo/Fox.zip",
        r"\\?\C:\Users\demo",
        "/home/demo/Fox.zip",
        r"\Users\demo",
        "Fox.zip",
        "",
    ] {
        assert_eq!(network_host(path), None, "{path}");
    }
}

#[test]
fn a_save_lists_the_computers_of_its_assets_and_projects() {
    let asset = |id: i64, path: &str| {
        json!({
            "id": id, "name": "Fox", "displayName": null, "filePath": path, "boothUrl": null,
            "thumbnailUrl": null, "note": null, "createdAt": "", "updatedAt": ""
        })
    };
    let archive: SaveArchive = serde_json::from_value(json!({
        "schemaVersion": 1, "app": "vrc-asset-manager", "exportedAt": "",
        "models": [], "tags": [], "assetModels": [], "assetTags": [],
        "assets": [asset(1, r"D:\Library\Fox.zip"), asset(2, r"\\nas\Fox.zip"), asset(3, r"\\nas\Owl.zip")],
        "vccProjects": [{ "id": 1, "name": "World", "path": "//studio/World", "createdAt": "", "updatedAt": "" }]
    }))
    .expect("read archive");

    assert_eq!(
        network_hosts(&archive).into_iter().collect::<Vec<_>>(),
        ["nas", "studio"]
    );
}

#[test]
fn the_vcc_backup_goes_without_access_data() {
    let mut backup = json!({
        "repositories": [{
            "name": "Private",
            "url": "https://demo:key@listing.example.com/index.json?token=key",
            "Headers": { "Authorization": "key" }
        }],
        "manifest": { "dependencies": {
            "com.example.git": "git+https://key@git.example.com/tool.git?path=/Packages/tool#v1",
            "com.example.plain": "1.0.0"
        } },
        "path": r"C:\Projects\World"
    });

    strip_access_data(&mut backup);

    assert_eq!(
        backup,
        json!({
            "repositories": [{ "name": "Private", "url": "https://listing.example.com/index.json" }],
            "manifest": { "dependencies": {
                "com.example.git": "git+https://git.example.com/tool.git?path=/Packages/tool#v1",
                "com.example.plain": "1.0.0"
            } },
            "path": r"C:\Projects\World"
        })
    );
}

#[test]
fn the_copied_vcc_settings_of_an_older_backup_go_away() {
    let dir = TestDir::new();
    dir.write("backup/vcc-local/settings.json", "{}");
    dir.write("backup/vcc-local/Repos/demo.json", "{}");
    dir.write("backup/vcc-backup.json", "list");
    dir.write("backup/notes.txt", "mine");
    dir.write("vcc-local/settings.json", "elsewhere");

    remove_copied_vcc_settings(&dir.path("backup")).expect("remove the copy");
    remove_copied_vcc_settings(&dir.path("backup")).expect("nothing left to remove");

    assert_eq!(
        dir.files(""),
        [
            "backup/notes.txt=mine",
            "backup/vcc-backup.json=list",
            "vcc-local/settings.json=elsewhere",
        ]
    );
}

#[cfg(unix)]
#[test]
fn a_link_in_an_older_backup_is_not_followed() {
    let dir = TestDir::new();
    dir.write("elsewhere/settings.json", "kept");
    dir.write("backup/README.txt", "");
    let link = dir.path("backup/vcc-local");
    std::os::unix::fs::symlink(dir.path("elsewhere"), &link).expect("create link");

    remove_copied_vcc_settings(&dir.path("backup")).expect("leave the link");

    assert!(link.is_symlink());
    assert_eq!(dir.files("elsewhere"), ["settings.json=kept"]);
}

#[test]
fn an_address_without_access_data_stays_as_it_is() {
    for text in [
        "https://packages.vrchat.com/official",
        "https://git.example.com/tool.git?path=/Packages/tool",
        "not an address",
        "",
    ] {
        assert_eq!(url_without_access_data(text), None, "{text}");
    }
}

#[test]
fn a_save_that_cannot_be_written_leaves_the_old_one_alone() {
    let dir = TestDir::new();
    let save = dir.write("save.json", "old");

    write_whole_file(&save, "new").expect("replace save");
    assert_eq!(dir.files(""), ["save.json=new"]);

    std::fs::create_dir(dir.path("save.json.unfinished")).expect("block the unfinished file");
    assert!(write_whole_file(&save, "newer").is_err());
    assert_eq!(dir.files(""), ["save.json=new"]);
}

#[test]
fn a_save_brings_its_folder_names_only_where_no_library_was_chosen() {
    let accessory_folder = |chosen: bool, name: &str| {
        let dir = TestDir::new();
        let db = db::init(dir.path("library.sqlite3"), false).expect("open database");
        if chosen {
            configure_library_root(
                dir.path("library").to_string_lossy().to_string(),
                command_state(&db),
            )
            .expect("choose library");
        }
        let save = json!({
            "schemaVersion": 1, "app": "vrc-asset-manager", "exportedAt": "",
            "models": [], "tags": [], "assets": [], "assetModels": [], "assetTags": [],
            "librarySettings": {
                "rootPath": "/elsewhere", "avatarFolder": "Avatars", "accessoryFolder": name,
                "worldFolder": "Worlds", "updatedAt": ""
            }
        });
        let path = dir.write("save.json", save.to_string());
        import_save(
            path.to_string_lossy().to_string(),
            BTreeSet::new(),
            command_state(&db),
        )
        .expect("import save");
        let settings = get_library_settings(command_state(&db)).expect("read settings");
        assert_ne!(settings.root_path.as_deref(), Some("/elsewhere"));
        settings.accessory_folder
    };

    assert_eq!(accessory_folder(false, "Clothes"), "Clothes");
    assert_eq!(accessory_folder(true, "Clothes"), "素體配件");
    assert_eq!(accessory_folder(false, "../Clothes"), "素體配件");
}
