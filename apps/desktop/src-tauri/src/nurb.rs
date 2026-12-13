//! Local desktop integration. Nurb owns its database. Never use the Volum
//! migrator, open arbitrary paths supplied by the UI, or launch a build.
use serde::{Deserialize, Serialize};
use std::{
    env,
    fs::File,
    io::Read,
    path::{Path, PathBuf},
};
use tauri::{ipc::Response, AppHandle, Manager, State};
use volum_server::nurb::{folder_projects, preview, projects, FolderProject, Project};
use volum_server::state::AppState;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sources {
    app_path: Option<PathBuf>,
    database_path: Option<PathBuf>,
    sync_folder: Option<PathBuf>,
    folders: Vec<FolderProject>,
}

fn data_dir(home: &Path, override_dir: Option<PathBuf>, xdg: Option<PathBuf>) -> PathBuf {
    override_dir
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| {
            xdg.filter(|p| !p.as_os_str().is_empty())
                .unwrap_or_else(|| home.join(".config"))
                .join("nurb")
        })
}

pub(super) fn locations(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    let data = data_dir(
        &home,
        env::var_os("NURB_HOME").map(Into::into),
        env::var_os("XDG_CONFIG_HOME").map(Into::into),
    );
    Ok((home, data))
}

#[cfg(target_os = "macos")]
fn bundle_in(dir: &Path) -> Option<PathBuf> {
    ["nurb.app", "Nurb.app"]
        .into_iter()
        .map(|name| dir.join(name))
        .find(|bundle| {
            if !bundle.join("Contents/MacOS/nurb").is_file() {
                return false;
            }
            #[derive(Deserialize)]
            struct Bundle {
                #[serde(rename = "CFBundleIdentifier")]
                identifier: String,
            }
            plist::from_file::<_, Bundle>(bundle.join("Contents/Info.plist"))
                .is_ok_and(|info| info.identifier == "dev.nurb.desktop")
        })
}

#[cfg(target_os = "macos")]
fn find_app(home: &Path) -> Option<PathBuf> {
    bundle_in(Path::new("/Applications")).or_else(|| bundle_in(&home.join("Applications")))
}

#[cfg(target_os = "windows")]
fn find_app(_: &Path) -> Option<PathBuf> {
    ["LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"]
        .into_iter()
        .filter_map(env::var_os)
        .flat_map(|base| {
            ["nurb/nurb.exe", "Programs/nurb/nurb.exe"].map(|name| Path::new(&base).join(name))
        })
        .find(|app| app.is_file())
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn find_app(home: &Path) -> Option<PathBuf> {
    // The old Python command also installs a binary named nurb.
    [
        home.join(".local/share/applications"),
        PathBuf::from("/usr/share/applications"),
        PathBuf::from("/usr/local/share/applications"),
    ]
    .into_iter()
    .map(|dir| dir.join("nurb.desktop"))
    .find(|path| path.is_file())
}

fn sync_folder(data: &Path) -> Option<PathBuf> {
    #[derive(Deserialize)]
    struct SyncSettings {
        folder: PathBuf,
    }
    let path = data.join("sync.json");
    if !path.is_file() {
        return None;
    }
    let settings: SyncSettings =
        serde_json::from_reader(File::open(path).ok()?.take(64 * 1024)).ok()?;
    settings.folder.is_absolute().then_some(settings.folder)
}

fn detect(home: &Path, data: &Path) -> Sources {
    let database = data.join("nurb.db");
    Sources {
        app_path: find_app(home),
        database_path: database.is_file().then_some(database),
        sync_folder: sync_folder(data),
        folders: Vec::new(),
    }
}

#[tauri::command]
pub async fn get_nurb_sources(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Sources, String> {
    let (home, data) = locations(&app)?;
    let mut sources = tokio::task::spawn_blocking(move || detect(&home, &data))
        .await
        .map_err(|e| e.to_string())?;
    sources.folders = folder_projects(&state).await?;
    Ok(sources)
}

#[tauri::command]
pub async fn list_nurb_projects(app: AppHandle) -> Result<Vec<Project>, String> {
    projects(&locations(&app)?.1).await
}

#[tauri::command]
pub async fn get_nurb_preview(app: AppHandle, id: String) -> Result<Response, String> {
    preview(&locations(&app)?.1, &id).await.map(Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn resolves_nurb_home_and_optional_sync_location() {
        let home = tempfile::tempdir().unwrap();
        let data = home.path().join(".config/nurb");
        assert_eq!(data_dir(home.path(), None, None), data);
        assert_eq!(
            data_dir(home.path(), None, Some("config".into())),
            Path::new("config/nurb")
        );
        assert_eq!(
            data_dir(home.path(), Some("custom".into()), Some("other".into())),
            Path::new("custom")
        );
        assert!(detect(home.path(), &data).database_path.is_none());
        assert!(!data.exists());
        fs::create_dir_all(&data).unwrap();
        fs::write(data.join("sync.json"), "invalid").unwrap();
        assert!(sync_folder(&data).is_none());
        fs::write(
            data.join("sync.json"),
            serde_json::json!({"folder": home.path(), "device":"private"}).to_string(),
        )
        .unwrap();
        assert_eq!(sync_folder(&data).as_deref(), Some(home.path()));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn checks_bundle_identity_and_executable() {
        let dir = tempfile::tempdir().unwrap();
        let bundle = dir.path().join("nurb.app");
        let contents = bundle.join("Contents");
        fs::create_dir_all(contents.join("MacOS")).unwrap();
        let plist = |id| {
            fs::write(contents.join("Info.plist"),format!(r#"<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>{id}</string></dict></plist>"#)).unwrap()
        };
        plist("dev.nurb.desktop");
        assert!(bundle_in(dir.path()).is_none());
        fs::write(contents.join("MacOS/nurb"), "").unwrap();
        assert_eq!(bundle_in(dir.path()), Some(bundle));
        plist("org.example.other");
        assert!(bundle_in(dir.path()).is_none());
    }

    #[tokio::test]
    #[ignore = "read-only smoke test of an explicitly selected local Nurb home"]
    async fn local_nurb_smoke_test() {
        let data = PathBuf::from(env::var_os("VOLUM_NURB_TEST_HOME").unwrap());
        let home = env::home_dir().unwrap();
        let sources = detect(&home, &data);
        assert!(sources.database_path.is_some());
        assert!(!projects(&data).await.unwrap().is_empty());
    }
}
