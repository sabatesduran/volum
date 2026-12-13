//! Folder checkouts and 0.x projects. Use the existing library walk so this also
//! works for source-only projects without treating Python as a printable asset.
use super::DiscoveredFile;
use regex::Regex;
use std::{
    collections::{BTreeMap, HashMap},
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    sync::{Arc, LazyLock},
};
use tokio::sync::RwLock;

#[derive(Clone, Debug)]
pub struct Folder {
    pub path: PathBuf,
    pub parts: Vec<String>,
    pub exports: Vec<String>,
}

// Rebuilt on desktop scans. Never persist in Volum or backups. Only share
// names and export references with opted-in clients, never paths or source.
pub type FolderIndex = Arc<RwLock<HashMap<String, Vec<Folder>>>>;

#[derive(Default)]
pub(super) struct Discovery(BTreeMap<PathBuf, Vec<String>>);

impl Discovery {
    pub(super) fn observe(&mut self, path: &Path) {
        let Some(parts) = path.parent().filter(|dir| dir.ends_with("parts")) else {
            return;
        };
        let Some(name) = path.file_stem().and_then(|v| v.to_str()) else {
            return;
        };
        if name.starts_with('_') || !is_nurb_part(path) {
            return;
        }
        if let Some(project) = parts.parent() {
            self.0
                .entry(project.to_owned())
                .or_default()
                .push(name.into());
        }
    }

    pub(super) fn finish(self, files: &[DiscoveredFile]) -> Vec<Folder> {
        if self.0.is_empty() {
            return Vec::new();
        }
        let mut projects: BTreeMap<_, _> = self
            .0
            .into_iter()
            .map(|(path, mut parts)| {
                parts.sort();
                (
                    path.clone(),
                    Folder {
                        path,
                        parts,
                        exports: Vec::new(),
                    },
                )
            })
            .collect();

        for file in files {
            let Some(parent) = file.absolute.parent() else {
                continue;
            };
            let Some(project) = parent.ancestors().find(|dir| projects.contains_key(*dir)) else {
                continue;
            };
            // Include variants and plates in build/. A loose file at the
            // project root must match a declared part. Never attribute scans,
            // references, or unrelated neighbouring models to Nurb.
            let folder = projects.get_mut(project).unwrap();
            let matches_part = parent == project
                && file
                    .absolute
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .is_some_and(|stem| folder.parts.iter().any(|name| name == stem));
            if parent.starts_with(project.join("build")) || matches_part {
                folder.exports.push(file.relative.clone());
            }
        }
        projects.into_values().collect()
    }
}

fn is_nurb_part(path: &Path) -> bool {
    static IMPORT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?m)^[ \t]*(?:from[ \t]+nurb(?:\.[\w.]+)?[ \t]+import\b|import[ \t]+nurb(?:[ \t,\r\n#]|$))"
        ).unwrap()
    });
    static DECORATOR: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?m)^[ \t]*@(?:\w+\.)?(?:part|assembly)\b[ \t]*(?:\(|#|\r?$)").unwrap()
    });
    let mut bytes = Vec::new();
    let Ok(file) = File::open(path) else {
        return false;
    };
    if file.take(64 * 1024).read_to_end(&mut bytes).is_err() {
        return false;
    }
    let source = String::from_utf8_lossy(&bytes);
    IMPORT.is_match(&source) && DECORATOR.is_match(&source)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn scan(root: &Path) -> Vec<Folder> {
        let mut detector = Discovery::default();
        let files = super::super::discover_files(root, Some(&mut detector)).unwrap();
        detector.finish(&files)
    }

    #[test]
    fn ignores_generic_python_comments_helpers_hidden_directories_and_symlinks() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        let part = "from nurb import *\n@part\ndef clip(): pass";
        for folder in ["parts", "unrelated", ".hidden/parts"] {
            fs::create_dir_all(root.path().join(folder)).unwrap();
        }
        for path in [
            "parts/_helper.py",
            "unrelated/widget.py",
            ".hidden/parts/clip.py",
        ] {
            fs::write(root.path().join(path), part).unwrap();
        }
        fs::write(
            root.path().join("parts/demo.py"),
            "import nurbs\n@part\ndef clip(): pass",
        )
        .unwrap();
        fs::write(
            root.path().join("parts/regular.py"),
            "from nurb import *\n# @assembly",
        )
        .unwrap();
        fs::write(
            root.path().join("parts/large.py"),
            format!("{}\n{part}", " ".repeat(65536)),
        )
        .unwrap();
        fs::write(outside.path().join("clip.py"), part).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(
            outside.path().join("clip.py"),
            root.path().join("parts/clip.py"),
        )
        .unwrap();
        assert!(scan(root.path()).is_empty());
    }

    #[test]
    fn recognizes_assemblies_and_root_exports_without_claiming_references() {
        let root = tempfile::tempdir().unwrap();
        fs::create_dir_all(root.path().join("parts")).unwrap();
        fs::create_dir_all(root.path().join("build/v2")).unwrap();
        fs::create_dir_all(root.path().join("references")).unwrap();
        fs::write(
            root.path().join("parts/rack.py"),
            "import nurb\r\n@nurb.assembly\r\ndef rack(): pass",
        )
        .unwrap();
        for path in [
            "rack.step",
            "build/v2/plate.3mf",
            "references/rack.step",
            "other.stl",
        ] {
            fs::write(root.path().join(path), "").unwrap();
        }
        let folders = scan(root.path());
        assert_eq!(folders.len(), 1);
        assert_eq!(folders[0].exports, ["build/v2/plate.3mf", "rack.step"]);
    }

    #[test]
    #[ignore = "read-only discovery in an explicitly selected folder"]
    fn local_nurb_folders() {
        let root = PathBuf::from(std::env::var_os("VOLUM_NURB_TEST_FOLDER").unwrap());
        let folders = scan(&root);
        println!(
            "{} projects, {} parts, {} exports, {} without exports",
            folders.len(),
            folders.iter().map(|f| f.parts.len()).sum::<usize>(),
            folders.iter().map(|f| f.exports.len()).sum::<usize>(),
            folders.iter().filter(|f| f.exports.is_empty()).count()
        );
        assert!(!folders.is_empty());
    }
}
