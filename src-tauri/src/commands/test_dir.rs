use std::{
    env, fs,
    path::{Path, PathBuf, MAIN_SEPARATOR},
    sync::atomic::{AtomicU32, Ordering},
};

/// An empty folder that goes away with the test.
pub(crate) struct TestDir(PathBuf);

impl TestDir {
    pub(crate) fn new() -> Self {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let path = env::temp_dir().join(format!(
            "vrc-asset-manager-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&path).expect("create test folder");
        Self(path)
    }

    pub(crate) fn path(&self, relative: &str) -> PathBuf {
        self.0.join(relative)
    }

    pub(crate) fn write(&self, relative: &str, content: impl AsRef<[u8]>) -> PathBuf {
        let path = self.path(relative);
        fs::create_dir_all(path.parent().expect("parent folder")).expect("create parent folder");
        fs::write(&path, content).expect("write test file");
        path
    }

    /// Every file below a folder, as `path=content`, with `/` on Windows too.
    pub(crate) fn files(&self, relative: &str) -> Vec<String> {
        let mut files = Vec::new();
        collect(&self.path(relative), &self.path(relative), &mut files);
        files.sort();
        files
    }
}

impl Drop for TestDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn collect(root: &Path, folder: &Path, files: &mut Vec<String>) {
    for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect(root, &path, files);
        } else {
            let name = path.strip_prefix(root).expect("path below root");
            let content = fs::read(&path).expect("read test file");
            files.push(format!(
                "{}={}",
                name.to_string_lossy().replace(MAIN_SEPARATOR, "/"),
                String::from_utf8_lossy(&content)
            ));
        }
    }
}
