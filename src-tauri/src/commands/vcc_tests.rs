use super::{dependency_packages, is_plain_package_id, packages_from_repository_manifest};
use serde_json::json;
use std::path::Path;

const OUTSIDE_NAMES: [&str; 11] = [
    r"\\host\share",
    "//host/share",
    r"/\host\share",
    r"\\?\UNC\host\share",
    r"C:\x",
    "/etc/x",
    r"..\x",
    "../x",
    "..",
    "...",
    "",
];

#[test]
fn package_names_are_plain_folder_names() {
    for name in ["com.vrchat.base", "nadena.dev.ndmf", "a", "My_Tool-2"] {
        assert!(is_plain_package_id(name), "{name}");
    }
    for name in OUTSIDE_NAMES {
        assert!(!is_plain_package_id(name), "{name}");
    }
    assert!(is_plain_package_id(&"a".repeat(214)));
    assert!(!is_plain_package_id(&"a".repeat(215)));
}

#[test]
fn a_listing_only_brings_plain_package_names() {
    let mut packages = serde_json::Map::new();
    for name in OUTSIDE_NAMES.into_iter().chain(["com.example.tool"]) {
        packages.insert(name.to_string(), json!({ "versions": { "1.0.0": {} } }));
    }

    let listed = packages_from_repository_manifest("Demo", &json!({ "packages": packages }))
        .expect("read listing");

    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].package_id, "com.example.tool");
}

#[test]
fn a_project_only_brings_plain_package_names() {
    let mut dependencies = serde_json::Map::new();
    for name in OUTSIDE_NAMES.into_iter().chain(["com.example.tool"]) {
        dependencies.insert(name.to_string(), json!("1.0.0"));
    }
    let manifest = json!({ "dependencies": dependencies });

    let packages =
        dependency_packages(Path::new("/nowhere"), Some(&manifest), Some(&manifest), &[]);

    assert_eq!(packages.len(), 1);
    assert_eq!(packages[0].package_id, "com.example.tool");
}
