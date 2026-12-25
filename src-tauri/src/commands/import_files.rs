//! Puts files into the library. The new content is written next to its place first, and what it
//! replaces is only set aside, so a failure on the way leaves the source and the library as they were.

use super::{assets::ImportOperation, db_error, CommandResult};
use std::{
    borrow::Cow,
    fs, io,
    path::{Path, PathBuf},
};

/// How the place of a file and the place it should go to lie to each other.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Overlap {
    None,
    SamePlace,
    SourceInTarget,
    TargetInSource,
}

pub(super) fn overlap(source: &Path, target: &Path) -> Overlap {
    let source = resolved(source);
    let target = resolved(target);

    if source == target {
        Overlap::SamePlace
    } else if source.starts_with(&target) {
        Overlap::SourceInTarget
    } else if target.starts_with(&source) {
        Overlap::TargetInSource
    } else {
        Overlap::None
    }
}

/// The real place of a path, also when its last parts do not exist yet.
fn resolved(path: &Path) -> PathBuf {
    if let Ok(real) = fs::canonicalize(path) {
        return real;
    }

    match (path.parent(), path.file_name()) {
        (Some(parent), Some(name)) => resolved(parent).join(name),
        _ => path.to_path_buf(),
    }
}

/// For comparing written paths; on Windows capital letters make no difference.
pub(super) fn path_key(path: &Path) -> PathBuf {
    if cfg!(windows) {
        PathBuf::from(path.to_string_lossy().to_lowercase())
    } else {
        path.to_path_buf()
    }
}

/// A file that has reached the library. It counts only after `finish`; `undo` takes it back.
#[derive(Debug)]
pub(super) struct PlacedFile {
    source: PathBuf,
    target: PathBuf,
    operation: ImportOperation,
    /// The source itself went to the target, there is no second copy.
    moved: bool,
    replaced: Option<PathBuf>,
}

pub(super) fn place(
    source: &Path,
    target: &Path,
    operation: ImportOperation,
    extract: bool,
) -> CommandResult<PlacedFile> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(db_error)?;
    }

    let incoming = free_sibling(target, "incoming")?;
    let moved =
        operation == ImportOperation::Move && !extract && move_on_same_drive(source, &incoming)?;
    if !moved {
        let written = if extract {
            extract_zip(source, &incoming)
        } else {
            copy_path(source, &incoming)
        };
        if let Err(error) = written {
            let _ = remove_path(&incoming);
            return Err(error);
        }
    }

    let replaced = match set_aside(target) {
        Ok(replaced) => replaced,
        Err(error) => {
            take_back(&incoming, source, moved)?;
            return Err(error);
        }
    };
    if let Err(error) = fs::rename(&incoming, target) {
        if let Some(replaced) = &replaced {
            fs::rename(replaced, target).map_err(db_error)?;
        }
        take_back(&incoming, source, moved)?;
        return Err(db_error(error));
    }

    Ok(PlacedFile {
        source: source.to_path_buf(),
        target: target.to_path_buf(),
        operation,
        moved,
        replaced,
    })
}

impl PlacedFile {
    /// Clears away what is no longer needed. The file is in the library either way, so what cannot
    /// be deleted only comes back as a remark.
    pub(super) fn finish(self) -> Option<String> {
        let mut remaining = Vec::new();
        if let Some(replaced) = self.replaced {
            if remove_path(&replaced).is_err() {
                remaining.push(replaced);
            }
        }
        if self.operation == ImportOperation::Move
            && !self.moved
            && remove_path(&self.source).is_err()
        {
            remaining.push(self.source);
        }

        (!remaining.is_empty()).then(|| {
            let paths = remaining
                .iter()
                .map(|path| path.to_string_lossy())
                .collect::<Vec<_>>()
                .join("、");
            format!("加入了，但是這些刪不掉，請自己刪除：{paths}")
        })
    }

    pub(super) fn undo(self) -> CommandResult<()> {
        take_back(&self.target, &self.source, self.moved)?;
        if let Some(replaced) = &self.replaced {
            fs::rename(replaced, &self.target).map_err(db_error)?;
        }
        Ok(())
    }
}

fn take_back(from: &Path, source: &Path, moved: bool) -> CommandResult<()> {
    if moved {
        fs::rename(from, source).map_err(db_error)
    } else {
        remove_path(from).map_err(db_error)
    }
}

fn set_aside(target: &Path) -> CommandResult<Option<PathBuf>> {
    if !target.exists() {
        return Ok(None);
    }

    let replaced = free_sibling(target, "old")?;
    fs::rename(target, &replaced)
        .map_err(|error| format!("舊的檔案動不了，可能有別的程式正在使用：{error}"))?;
    Ok(Some(replaced))
}

/// False when the file has to be copied because the library is on another drive.
fn move_on_same_drive(source: &Path, destination: &Path) -> CommandResult<bool> {
    match fs::rename(source, destination) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::CrossesDevices => Ok(false),
        Err(error) => Err(format!("檔案搬不動，可能有別的程式正在使用：{error}")),
    }
}

fn free_sibling(target: &Path, purpose: &str) -> CommandResult<PathBuf> {
    let name = target
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_default();

    (1..1_000)
        .map(|index| target.with_file_name(format!("{name}.{purpose}-{index}")))
        .find(|candidate| !candidate.exists())
        .ok_or_else(|| format!("{name} 旁邊有太多沒完成的檔案"))
}

fn remove_path(path: &Path) -> io::Result<()> {
    if path.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}

fn copy_path(source: &Path, destination: &Path) -> CommandResult<()> {
    if source.is_dir() {
        copy_folder(source, destination, &mut Vec::new()).map_err(db_error)
    } else {
        fs::copy(source, destination).map(|_| ()).map_err(db_error)
    }
}

/// Copies everything or fails; what a link leads to is copied as well.
fn copy_folder(source: &Path, destination: &Path, open: &mut Vec<PathBuf>) -> io::Result<()> {
    let real = fs::canonicalize(source)?;
    if open.contains(&real) {
        return Err(about(source, "資料夾裡的連結繞回自己"));
    }

    open.push(real);
    fs::create_dir(destination)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let path = entry.path();
        let copy = destination.join(entry.file_name());
        let metadata = fs::metadata(&path).map_err(|error| about(&path, error))?;
        if metadata.is_dir() {
            copy_folder(&path, &copy, open)?;
        } else if metadata.is_file() {
            fs::copy(&path, &copy).map_err(|error| about(&path, error))?;
        } else {
            return Err(about(&path, "這個檔案不能複製"));
        }
    }
    open.pop();
    Ok(())
}

fn about(path: &Path, reason: impl std::fmt::Display) -> io::Error {
    io::Error::other(format!("{}：{reason}", path.to_string_lossy()))
}

/// Names without the UTF-8 mark come from Japanese Windows more often than from anywhere else.
pub(super) fn zip_entry_name(raw: &[u8]) -> Cow<'_, str> {
    match std::str::from_utf8(raw) {
        Ok(name) => Cow::Borrowed(name),
        Err(_) => encoding_rs::SHIFT_JIS.decode_without_bom_handling(raw).0,
    }
}

/// Where an entry goes below the folder of its ZIP, or nothing when it would leave that folder.
fn zip_entry_path(name: &str) -> Option<PathBuf> {
    let name = name.replace('\\', "/");
    if name.starts_with('/') || name.contains('\0') {
        return None;
    }

    let mut path = PathBuf::new();
    for part in name.split('/').filter(|part| !matches!(*part, "" | ".")) {
        let is_drive = part.len() == 2 && part.ends_with(':');
        if is_drive || part.trim_end_matches(['.', ' ']).is_empty() {
            return None;
        }
        path.push(usable_name(part).as_ref());
    }
    Some(path)
}

/// Windows refuses some characters in names, and reads a colon as something else.
fn usable_name(name: &str) -> Cow<'_, str> {
    const REFUSED: [char; 7] = ['<', '>', ':', '"', '|', '?', '*'];
    if cfg!(windows) && name.contains(REFUSED) {
        Cow::Owned(name.replace(REFUSED, "_"))
    } else {
        Cow::Borrowed(name)
    }
}

fn extract_zip(source: &Path, destination: &Path) -> CommandResult<()> {
    let file = fs::File::open(source).map_err(db_error)?;
    let mut archive = zip::ZipArchive::new(file).map_err(db_error)?;

    fs::create_dir(destination).map_err(db_error)?;
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("這個 ZIP 解不開：{error}"))?;
        let name = zip_entry_name(entry.name_raw()).into_owned();
        let output_path = zip_entry_path(&name)
            .map(|path| destination.join(path))
            .ok_or_else(|| format!("ZIP 裡有不能用的檔名：{name}"))?;

        if name.ends_with(['/', '\\']) {
            fs::create_dir_all(&output_path).map_err(db_error)?;
            continue;
        }
        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent).map_err(db_error)?;
        }
        fs::File::create_new(&output_path)
            .and_then(|mut output| io::copy(&mut entry, &mut output))
            .map_err(|error| format!("{name} 解不開：{error}"))?;
    }

    let _ = flatten_single_outer_folder(destination);
    Ok(())
}

/// Files that systems add for themselves say nothing about an asset.
pub(super) fn is_visible_name(name: &str) -> bool {
    !matches!(name, ".DS_Store" | "Thumbs.db" | "__MACOSX")
}

fn is_visible_child(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(is_visible_name)
}

fn flatten_single_outer_folder(destination: &Path) -> CommandResult<()> {
    let entries = fs::read_dir(destination)
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;
    let visible = entries
        .iter()
        .filter(|entry| is_visible_child(&entry.path()))
        .collect::<Vec<_>>();

    if visible.len() != 1 || !visible[0].path().is_dir() {
        return Ok(());
    }

    let child_dir = visible[0].path();
    let child_entries = fs::read_dir(&child_dir)
        .map_err(db_error)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(db_error)?;

    for entry in child_entries {
        let target = destination.join(entry.file_name());
        if target.exists() {
            return Ok(());
        }
    }

    for entry in fs::read_dir(&child_dir).map_err(db_error)? {
        let entry = entry.map_err(db_error)?;
        fs::rename(entry.path(), destination.join(entry.file_name())).map_err(db_error)?;
    }
    let _ = fs::remove_dir(&child_dir);

    Ok(())
}

#[cfg(test)]
#[path = "import_files_tests.rs"]
mod tests;
