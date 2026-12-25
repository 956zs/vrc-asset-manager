pub mod assets;
pub mod booth;
mod import_files;
pub mod models;
pub mod saves;
pub mod tags;
pub mod vcc;

use crate::db::DbState;
use rusqlite::Connection;
use std::sync::MutexGuard;
use tauri::State;

#[cfg(test)]
pub(crate) mod test_dir;

pub type CommandResult<T> = Result<T, String>;

pub(crate) const HTTP_USER_AGENT: &str = "VRC Asset Manager/0.1";

pub(crate) fn connection<'a>(
    db: &'a State<'_, DbState>,
) -> CommandResult<MutexGuard<'a, Connection>> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Database connection is unavailable".to_string())?;
    db.open_again(&mut conn)?;
    Ok(conn)
}

pub(crate) fn normalize_optional(value: Option<String>) -> Option<String> {
    value.and_then(|text| {
        let trimmed = text.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

pub(crate) fn require_trimmed(value: &str, message: &str) -> CommandResult<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        Err(message.to_string())
    } else {
        Ok(trimmed.to_string())
    }
}

pub(crate) fn ensure_affected(affected: usize, message: &str) -> CommandResult<()> {
    if affected == 0 {
        Err(message.to_string())
    } else {
        Ok(())
    }
}

pub(crate) fn normalize_tag_color(color: &str) -> String {
    let color = color.trim();
    if color.is_empty() {
        "#6B7280".to_string()
    } else {
        color.to_string()
    }
}

/// The website client brings its own runtime, which must not start or end inside the one that runs
/// the commands.
pub(crate) fn off_runtime<T: Send>(task: impl FnOnce() -> T + Send) -> T {
    std::thread::scope(|scope| scope.spawn(task).join())
        .unwrap_or_else(|panic| std::panic::resume_unwind(panic))
}

pub(crate) fn db_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}
