use super::{
    compare_versions, dependency_packages, is_plain_package_id, merge_catalog_package,
    newest_version, normalize_repository_url, packages_from_repository_manifest,
};
use crate::commands::test_dir::TestDir;
use serde_json::json;
use std::{cmp::Ordering, collections::BTreeMap, path::Path};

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

#[test]
fn versions_follow_their_numbers() {
    for (newer, older) in [
        ("3.10.0", "3.9.2"),
        ("1.0.0", "1.0.0-beta.2"),
        ("1.0.0-beta.10", "1.0.0-beta.2"),
        ("1.0.0-rc.1", "1.0.0-beta.10"),
        ("1.0.0-beta.1", "1.0.0-beta"),
    ] {
        assert_eq!(compare_versions(newer, older), Ordering::Greater, "{newer}");
        assert_eq!(compare_versions(older, newer), Ordering::Less, "{older}");
    }
    assert_eq!(compare_versions("3.7", "3.7"), Ordering::Equal);
}

#[test]
fn a_beta_is_only_offered_where_nothing_is_released() {
    let newest = |versions: &[&str]| {
        let versions = versions.iter().map(ToString::to_string).collect::<Vec<_>>();
        newest_version(versions.iter()).cloned()
    };

    assert_eq!(
        newest(&["3.10.7", "3.11.0-beta.3", "3.9.0"]).as_deref(),
        Some("3.10.7")
    );
    assert_eq!(
        newest(&["1.0.0-beta.2", "1.0.0-beta.10"]).as_deref(),
        Some("1.0.0-beta.10")
    );
    assert_eq!(newest(&[]), None);

    let listed = |version: &str| {
        packages_from_repository_manifest(
            "Demo",
            &json!({ "packages": { "com.example.tool": { "versions": { version: {} } } } }),
        )
        .expect("read listing")
        .remove(0)
    };
    let mut packages = BTreeMap::new();
    merge_catalog_package(&mut packages, listed("2.0.0-beta.1"));
    merge_catalog_package(&mut packages, listed("1.9.0"));
    assert_eq!(
        packages["com.example.tool"].latest_version.as_deref(),
        Some("1.9.0")
    );
}

#[test]
fn a_project_lists_what_it_needs_and_what_it_has() {
    let dir = TestDir::new();
    dir.write(
        "Packages/com.example.sdk/package.json",
        r#"{ "version": "3.10.7" }"#,
    );
    dir.write(
        "Packages/com.example.own/package.json",
        r#"{ "displayName": "Own Tool", "version": "0.1.0" }"#,
    );
    dir.write("Packages/notes/readme.txt", "no package");
    let manifest = json!({
        "dependencies": { "com.example.sdk": { "version": "3.x.x" } },
        "locked": {
            "com.example.sdk": { "version": "3.10.7", "dependencies": { "com.example.base": "3.x.x" } },
            "com.example.base": { "version": "3.10.7" }
        }
    });

    let packages = dependency_packages(&dir.path(""), Some(&manifest), None, &[]);
    let seen = packages
        .iter()
        .map(|package| {
            (
                package.package_id.as_str(),
                package.requested_version.as_deref(),
                package.installed_version.as_deref(),
            )
        })
        .collect::<Vec<_>>();

    assert_eq!(
        seen,
        [
            ("com.example.base", Some("3.10.7"), None),
            ("com.example.own", None, Some("0.1.0")),
            ("com.example.sdk", Some("3.10.7"), Some("3.10.7")),
        ]
    );
}

#[test]
fn the_lists_of_vrchat_have_one_address() {
    let known = |url: &str| normalize_repository_url(url);

    assert_eq!(
        known("https://vrchat.github.io/packages/index.json").as_deref(),
        Some("https://packages.vrchat.com/official")
    );
    assert_eq!(
        known("https://vrchat-community.github.io/vpm-listing-curated/index.json").as_deref(),
        Some("https://packages.vrchat.com/curated")
    );
    assert_eq!(
        known(" https://vpm.example.com/index.json ").as_deref(),
        Some("https://vpm.example.com/index.json")
    );
    assert_eq!(known("  "), None);
}
