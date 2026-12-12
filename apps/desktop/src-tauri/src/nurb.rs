//! Local desktop integration. Nurb owns its database. Never use the Volum
//! migrator, open arbitrary paths supplied by the UI, or launch a build.
use serde::{Deserialize, Serialize};
use sqlx::{sqlite::SqliteConnectOptions, ConnectOptions, Row, SqliteConnection};
use std::{
    env,
    fs::File,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::{ipc::Response, AppHandle, Manager, State};
use volum_server::state::AppState;

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sources {
    app_path: Option<PathBuf>,
    database_path: Option<PathBuf>,
    sync_folder: Option<PathBuf>,
    folders: Vec<FolderProject>,
}

#[derive(Serialize)]
struct FolderProject {
    path: PathBuf,
    name: String,
    parts: Vec<String>,
    models: Vec<Export>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Export {
    id: String,
    name: String,
    asset_id: Option<String>,
    extension: Option<String>,
    modified_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    id: String,
    added_at: String,
    modified_at: String,
    name: String,
    parts: Vec<Part>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Part {
    name: String,
    preview_id: Option<String>,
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

fn locations(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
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

async fn folder_projects(state: &AppState) -> Result<Vec<FolderProject>, String> {
    let Some(index) = &state.nurb_folders else {
        return Ok(Vec::new());
    };
    let snapshot = index.read().await.clone();
    let mut projects = Vec::new();
    for (root_id, folders) in snapshot {
        let path: Option<String> = sqlx::query_scalar(
            "SELECT path FROM library_roots WHERE id = ? AND status NOT IN ('offline', 'removed')",
        )
        .bind(&root_id)
        .fetch_optional(&state.pool)
        .await
        .map_err(|e| e.to_string())?;
        let Some(root) = path else { continue };
        let mut exports = Vec::new();
        for folder in folders {
            if !folder.path.starts_with(&root) {
                continue;
            }
            let key = projects.len();
            exports.extend(folder.exports.into_iter().map(|path| (key, path)));
            projects.push(FolderProject {
                name: folder
                    .path
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into(),
                path: folder.path,
                parts: folder.parts,
                models: Vec::new(),
            });
        }
        if exports.is_empty() {
            continue;
        }
        // Resolve current ownership after merges, renames and trash operations.
        let rows = sqlx::query(
            "SELECT DISTINCT json_extract(e.value, '$[0]') AS project_index,
                    m.id, m.display_name, pa.id AS asset_id, pa.extension, pa.modified_at
             FROM json_each(?) e
             CROSS JOIN assets a ON a.root_id = ? AND a.relative_path = json_extract(e.value, '$[1]')
             JOIN model_assets ma ON ma.asset_id = a.id JOIN models m ON m.id = ma.model_id
             LEFT JOIN assets pa ON pa.id = m.primary_asset_id AND pa.missing_since IS NULL
             WHERE m.trashed_at IS NULL AND a.missing_since IS NULL
             ORDER BY m.display_name COLLATE NOCASE",
        )
        .bind(serde_json::to_string(&exports).map_err(|e| e.to_string())?)
        .bind(root_id)
        .fetch_all(&state.pool)
        .await
        .map_err(|e| e.to_string())?;
        for row in rows {
            let index = row.get::<i64, _>("project_index") as usize;
            projects[index].models.push(Export {
                id: row.get("id"),
                name: row.get("display_name"),
                asset_id: row.get("asset_id"),
                extension: row.get("extension"),
                modified_at: row.get("modified_at"),
            });
        }
    }
    projects.sort_by_cached_key(|project| project.name.to_lowercase());
    Ok(projects)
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

async fn connect(data: &Path) -> Result<SqliteConnection, String> {
    let path = data.join("nurb.db");
    if !path.is_file() {
        return Err("Nurb database unavailable".into());
    }
    // An idle WAL database can otherwise create -wal and -shm even on a
    // read-only open. Never use immutable mode when a writer has a live WAL.
    let wal = data.join("nurb.db-wal").exists();
    if wal && !data.join("nurb.db-shm").exists() {
        return Err("Nurb database is busy".into());
    }
    SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .create_if_missing(false)
        .immutable(!wal)
        .busy_timeout(Duration::from_millis(500))
        .pragma("query_only", "ON")
        .pragma("trusted_schema", "OFF")
        .connect()
        .await
        .map_err(|e| e.to_string())
}

async fn projects(data: &Path) -> Result<Vec<Project>, String> {
    let mut db = connect(data).await?;
    // folder=0 is an invisible container for a standalone part. Show the
    // part's title, skip empty containers and keep explicitly named folders.
    // Nurb seeds touched_at with the Unix epoch when upgrading older projects.
    type PartRow = (
        String,
        String,
        String,
        String,
        Option<String>,
        Option<String>,
    );
    let rows: Vec<PartRow> = sqlx::query_as(
        "SELECT p.id,
                CASE WHEN p.folder = 0 THEN COALESCE(NULLIF(a.title,''), a.name) ELSE p.name END,
                p.created_at, MAX(p.created_at, COALESCE(p.touched_at,'')) AS modified,
                COALESCE(NULLIF(a.title,''), a.name),
                (SELECT b.id FROM build_runs b WHERE b.revision_id = a.current_revision_id
                 AND b.status = 'ok' AND length(b.render) BETWEEN 1 AND 2097152
                 ORDER BY b.started_at DESC LIMIT 1)
         FROM projects p LEFT JOIN parts a ON a.project_id = p.id AND a.kind = 'part'
         WHERE p.folder = 1 OR a.name IS NOT NULL
         ORDER BY modified DESC, p.id, a.name COLLATE NOCASE",
    )
    .fetch_all(&mut db)
    .await
    .map_err(|e| e.to_string())?;
    let mut projects: Vec<Project> = Vec::new();
    for (id, name, added_at, modified_at, part, preview_id) in rows {
        if projects.last().is_none_or(|project| project.id != id) {
            projects.push(Project {
                id,
                name,
                added_at,
                modified_at,
                parts: Vec::new(),
            });
        }
        if let Some(name) = part {
            projects
                .last_mut()
                .unwrap()
                .parts
                .push(Part { name, preview_id });
        }
    }
    Ok(projects)
}

#[tauri::command]
pub async fn list_nurb_projects(app: AppHandle) -> Result<Vec<Project>, String> {
    projects(&locations(&app)?.1).await
}

async fn preview(data: &Path, id: &str) -> Result<Vec<u8>, String> {
    let mut db = connect(data).await?;
    let bytes: Vec<u8> = sqlx::query_scalar(
        "SELECT b.render FROM build_runs b JOIN parts a ON a.current_revision_id = b.revision_id
         WHERE b.id = ? AND a.kind = 'part' AND b.status = 'ok' AND length(b.render) BETWEEN 1 AND 2097152"
    ).bind(id).fetch_one(&mut db).await.map_err(|e| e.to_string())?;
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Invalid preview".into());
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn get_nurb_preview(app: AppHandle, id: String) -> Result<Response, String> {
    preview(&locations(&app)?.1, &id).await.map(Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::{sqlite::SqliteJournalMode, Connection};
    use std::fs;
    use volum_server::{commands, indexing};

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
    async fn reads_current_parts_and_previews_in_live_wal_and_when_closed() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path();
        let path = data.join("nurb.db");
        let mut writer = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .journal_mode(SqliteJournalMode::Wal)
            .connect()
            .await
            .unwrap();
        sqlx::raw_sql("
            CREATE TABLE projects (id TEXT, name TEXT, created_at TEXT, touched_at TEXT, folder INTEGER);
            CREATE TABLE parts (project_id TEXT, kind TEXT, name TEXT, title TEXT, current_revision_id TEXT);
            CREATE TABLE build_runs (id TEXT, revision_id TEXT, status TEXT, started_at TEXT, render BLOB);
            INSERT INTO projects VALUES ('a', 'Bracket', '2024', '2026', 1), ('b', 'Empty', '2024', '2025', 1),
                ('c', 'Internal', '2023', '1970', 0), ('d', 'Unused', '2023', '1970', 0);
            INSERT INTO parts VALUES ('c','part','axle','Axle',NULL);
            INSERT INTO parts VALUES ('a','module','helper',NULL,'lib'), ('a','part','pin','Lock pin','latest'), ('a','part','draft',NULL,NULL);
            INSERT INTO build_runs VALUES ('old','older','ok','1',X'89504E470D0A1A0A'),
                ('new','latest','ok','2',X'89504E470D0A1A0A'), ('bad','latest','error','3',X'01');
        ").execute(&mut writer).await.unwrap();
        assert!(data.join("nurb.db-wal").is_file());
        let result = projects(data).await.unwrap();
        assert_eq!(result.len(), 3);
        assert!(result[1].parts.is_empty());
        assert_eq!(result[2].name, "Axle");
        assert_eq!(result[2].modified_at, "2023");
        assert_eq!(result[0].parts.len(), 2);
        assert_eq!(result[0].parts[1].name, "Lock pin");
        assert_eq!(result[0].parts[1].preview_id.as_deref(), Some("new"));
        assert!(preview(data, "old").await.is_err());
        assert!(preview(data, "bad").await.is_err());
        assert_eq!(preview(data, "new").await.unwrap().len(), 8);
        let mut reader = connect(data).await.unwrap();
        assert!(sqlx::query("DELETE FROM projects")
            .execute(&mut reader)
            .await
            .is_err());
        reader.close().await.unwrap();
        writer.close().await.unwrap();
        let before = fs::read(&path).unwrap();
        assert_eq!(projects(data).await.unwrap().len(), 3);
        assert_eq!(before, fs::read(&path).unwrap());
        assert_eq!(fs::read_dir(data).unwrap().count(), 1);
    }

    #[tokio::test]
    async fn missing_or_incompatible_database_is_never_created_or_migrated() {
        let dir = tempfile::tempdir().unwrap();
        assert!(projects(dir.path()).await.is_err());
        let path = dir.path().join("nurb.db");
        assert!(!path.exists());
        fs::write(&path, "unknown format").unwrap();
        assert!(projects(dir.path()).await.is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "unknown format");
    }

    #[tokio::test]
    async fn linked_folders_recognize_source_only_and_track_exports_on_rescan() {
        let data = tempfile::tempdir().unwrap();
        let library = tempfile::tempdir().unwrap();
        let mut state = AppState::initialize(data.path()).await.unwrap();
        state.nurb_folders = Some(Default::default());
        let root = commands::add_library_root(library.path().to_string_lossy().into(), &state)
            .await
            .unwrap();
        let path = Path::new(&root.path);
        for dir in ["parts", "build", "scans", "Joint/parts", "Unrelated/parts"] {
            fs::create_dir_all(path.join(dir)).unwrap();
        }
        let source = path.join("parts/clip.py");
        fs::write(
            &source,
            "from nurb import *\n@part\ndef clip(): raise Exception()",
        )
        .unwrap();
        fs::write(
            path.join("Joint/parts/hinge.py"),
            "import nurb as n\n@n.assembly\ndef hinge(): pass",
        )
        .unwrap();
        fs::write(
            path.join("Unrelated/parts/demo.py"),
            "# from nurb import *\n@part\ndef demo(): pass",
        )
        .unwrap();
        let second = path.join("parts/pin.py");
        fs::write(&second, "import nurb\n@nurb.part\ndef pin(): pass").unwrap();
        for file in [
            "build/clip.obj",
            "build/pin.obj",
            "scans/clip.obj",
            "other.obj",
        ] {
            fs::write(path.join(file), "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n").unwrap();
        }
        let scan = || async {
            indexing::start(root.id.clone(), &state, None)
                .await
                .unwrap();
            tokio::time::timeout(Duration::from_secs(10), async {
                while indexing::status(&root.id, &state).await.state == "scanning" {
                    tokio::time::sleep(Duration::from_millis(20)).await;
                }
            })
            .await
            .unwrap();
            assert_eq!(indexing::status(&root.id, &state).await.state, "complete");
            folder_projects(&state).await.unwrap()
        };
        let found = scan().await;
        assert_eq!(found.len(), 2);
        let project = found.iter().find(|f| f.path == path).unwrap();
        assert_eq!(project.parts, ["clip", "pin"]);
        assert_eq!(project.models.len(), 2);
        assert_eq!(project.models[1].name, "pin");
        assert_eq!(project.models[0].name, "clip");
        assert_eq!(project.models[0].extension.as_deref(), Some("obj"));
        assert!(project.models[0].asset_id.is_some());
        assert!(found
            .iter()
            .any(|f| f.name == "Joint" && f.models.is_empty()));
        fs::write(second, "# no longer a part").unwrap();
        fs::write(source, "from other import part\n@part\ndef clip(): pass").unwrap();
        let found = scan().await;
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "Joint");
        commands::remove_library_root(root.id, false, &state)
            .await
            .unwrap();
        assert!(folder_projects(&state).await.unwrap().is_empty());
    }

    #[tokio::test]
    #[ignore = "read-only smoke test of an explicitly selected local Nurb home"]
    async fn local_nurb_smoke_test() {
        let data = PathBuf::from(env::var_os("VOLUM_NURB_TEST_HOME").unwrap());
        let home = env::home_dir().unwrap();
        let sources = detect(&home, &data);
        assert!(sources.database_path.is_some());
        let projects = projects(&data).await.unwrap();
        let parts: Vec<_> = projects.iter().flat_map(|p| &p.parts).collect();
        let mut count = 0;
        for id in parts.iter().filter_map(|part| part.preview_id.as_deref()) {
            preview(&data, id).await.unwrap();
            count += 1;
        }
        println!(
            "App detected: {}, projects: {}, parts: {}, PNGs: {count}",
            sources.app_path.is_some(),
            projects.len(),
            parts.len()
        );
    }
}
