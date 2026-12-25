use super::{network_host, network_hosts, strip_access_data, url_without_access_data, SaveArchive};
use serde_json::json;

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
