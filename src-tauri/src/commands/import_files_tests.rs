use super::{overlap, place, zip_entry_name, zip_entry_path, Overlap};
use crate::commands::{
    assets::ImportOperation::{Copy, Move},
    test_dir::TestDir,
};
use std::{
    io::{Cursor, Write},
    path::Path,
};
use zip::{write::SimpleFileOptions, ZipWriter};

fn zip_with(entries: &[(&str, &str)]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        writer
            .start_file(*name, SimpleFileOptions::default())
            .expect("start entry");
        writer.write_all(content.as_bytes()).expect("write entry");
    }
    writer.finish().expect("finish ZIP").into_inner()
}

/// Writes other bytes of the same length over a name, which the ZIP writer would not do itself.
fn renamed_entry(mut zip: Vec<u8>, from: &[u8], to: &[u8]) -> Vec<u8> {
    assert_eq!(from.len(), to.len());
    for start in 0..=zip.len() - from.len() {
        if &zip[start..start + from.len()] == from {
            zip[start..start + from.len()].copy_from_slice(to);
        }
    }
    zip
}

#[test]
fn tells_how_two_places_lie_to_each_other() {
    let dir = TestDir::new();
    let zip = dir.write("library/Dress/Dress.zip", "zip");
    let folder = dir.path("library/Dress");

    assert_eq!(overlap(&zip, &zip), Overlap::SamePlace);
    assert_eq!(
        overlap(&dir.path("library/Dress/../Dress"), &folder),
        Overlap::SamePlace
    );
    assert_eq!(overlap(&zip, &folder), Overlap::SourceInTarget);
    assert_eq!(
        overlap(&dir.path("library"), &dir.path("library/New/library")),
        Overlap::TargetInSource
    );
    assert_eq!(
        overlap(&zip, &dir.path("library/New/Dress.zip")),
        Overlap::None
    );
}

#[test]
fn replaces_an_old_file_and_clears_up() {
    let dir = TestDir::new();
    let source = dir.write("downloads/Dress/a.txt", "new");
    dir.write("library/Dress/a.txt", "old");
    dir.write("library/Dress/b.txt", "old");

    let placed = place(
        source.parent().unwrap(),
        &dir.path("library/Dress"),
        Move,
        false,
    )
    .expect("place folder");

    assert_eq!(placed.finish(), None);
    assert_eq!(dir.files("library"), ["Dress/a.txt=new"]);
    assert!(dir.files("downloads").is_empty());
}

#[test]
fn keeps_the_old_file_when_the_new_one_cannot_be_unpacked() {
    let dir = TestDir::new();
    dir.write("library/Dress/a.txt", "old");
    let broken = dir.write("downloads/Dress.zip", "this is not a ZIP");
    let unsafe_name = dir.write(
        "downloads/Unsafe.zip",
        renamed_entry(
            zip_with(&[("good.txt", "new"), ("xx/bad.txt", "new")]),
            b"xx/bad.txt",
            b"../bad.txt",
        ),
    );

    for zip in [&broken, &unsafe_name] {
        assert!(place(zip, &dir.path("library/Dress"), Move, true).is_err());
        assert!(zip.exists());
        assert_eq!(dir.files("library"), ["Dress/a.txt=old"]);
    }
}

#[test]
fn takes_everything_back() {
    let dir = TestDir::new();
    dir.write("library/Dress.zip", "old");
    let source = dir.write("downloads/Dress.zip", "new");

    for operation in [Move, Copy] {
        place(&source, &dir.path("library/Dress.zip"), operation, false)
            .expect("place file")
            .undo()
            .expect("take back");
        assert_eq!(dir.files("library"), ["Dress.zip=old"]);
        assert_eq!(dir.files("downloads"), ["Dress.zip=new"]);
    }
}

#[test]
fn unpacks_and_only_then_removes_the_zip() {
    let dir = TestDir::new();
    let zip = zip_with(&[("Dress/a.txt", "a"), ("Dress/sub/b.txt", "b")]);
    let source = dir.write("downloads/Dress.zip", zip);

    let placed = place(&source, &dir.path("library/Dress"), Move, true).expect("unpack");
    assert!(source.exists());
    assert_eq!(placed.finish(), None);

    assert!(!source.exists());
    assert_eq!(dir.files("library"), ["Dress/a.txt=a", "Dress/sub/b.txt=b"]);
}

#[test]
fn unpacks_names_from_japanese_windows() {
    let dir = TestDir::new();
    let (name, _, _) = encoding_rs::SHIFT_JIS.encode("ポーズ集/ソックス表.txt");
    let placeholder = "x".repeat(name.len());
    let zip = renamed_entry(
        zip_with(&[(&placeholder, "pose"), ("readme.txt", "ok")]),
        placeholder.as_bytes(),
        &name,
    );
    let source = dir.write("downloads/Pose.zip", zip);

    place(&source, &dir.path("library/Pose"), Copy, true).expect("unpack");

    assert_eq!(
        dir.files("library"),
        ["Pose/readme.txt=ok", "Pose/ポーズ集/ソックス表.txt=pose"]
    );
}

#[cfg(unix)]
#[test]
fn copies_what_a_link_leads_to_and_stops_at_a_loop() {
    use std::os::unix::fs::symlink;

    let dir = TestDir::new();
    dir.write("downloads/Dress/a.txt", "a");
    dir.write("shared/skin.txt", "skin");
    symlink(dir.path("shared"), dir.path("downloads/Dress/shared")).expect("create link");
    let source = dir.path("downloads/Dress");

    place(&source, &dir.path("library/Dress"), Copy, false).expect("copy folder");
    assert_eq!(
        dir.files("library"),
        ["Dress/a.txt=a", "Dress/shared/skin.txt=skin"]
    );

    symlink(&source, dir.path("downloads/Dress/loop")).expect("create loop");
    let error = place(&source, &dir.path("library/Loop"), Copy, false).expect_err("loop");
    assert!(error.contains("繞回自己"), "{error}");
    assert!(!dir.path("library/Loop").exists());
}

#[test]
fn reads_names_with_and_without_the_utf8_mark() {
    assert_eq!(zip_entry_name(b"Dress/a.txt"), "Dress/a.txt");
    assert_eq!(zip_entry_name("衣装.txt".as_bytes()), "衣装.txt");
    let (japanese, _, _) = encoding_rs::SHIFT_JIS.encode("衣装.txt");
    assert_eq!(zip_entry_name(&japanese), "衣装.txt");
    assert_eq!(zip_entry_name(b""), "");
}

#[test]
fn an_entry_never_leaves_its_folder() {
    assert_eq!(
        zip_entry_path(r"Dress\sub/./a.txt").as_deref(),
        Some(Path::new("Dress/sub/a.txt"))
    );
    for name in [
        "../a.txt",
        "Dress/../../a.txt",
        "/a.txt",
        r"\a.txt",
        "C:/a.txt",
        "... /a.txt",
        "a\0.txt",
    ] {
        assert_eq!(zip_entry_path(name), None, "{name:?}");
    }
}
