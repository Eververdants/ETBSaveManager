//! Nexus mod downloads.
//!
//! Three routes, all inside the app:
//! 1. Premium / author-enabled direct download: v1 `download_link.json` → CDN.
//! 2. Free account: the in-app WebView opens the files page; clicking
//!    "Mod Manager Download" produces an `nxm://` link whose `key` + `expires`
//!    we exchange for a CDN link.
//! 3. Free account manual download: the in-app WebView starts the download and
//!    its destination is redirected into `Downloads/ETB Mods`.
//!
//! Nothing here installs files; it only downloads and reports progress.

use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tokio::io::AsyncWriteExt;

use crate::error::{AppError, AppResult};
use crate::nexus::{self, GAME_DOMAIN};

pub const DOWNLOAD_EVENT: &str = "nexus-download-progress";
const WINDOW_LABEL: &str = "nexus-download";
const API_BASE: &str = "https://api.nexusmods.com/v1";
const DOWNLOAD_SUBDIR: &str = "ETB Mods";

#[derive(Debug, Clone, Serialize)]
pub struct NexusDownloadUpdate {
    pub id: String,
    pub mod_id: i64,
    pub mod_name: String,
    pub file_id: i64,
    pub file_name: String,
    pub received: u64,
    pub total: u64,
    /// downloading | completed | failed | cancelled
    pub state: String,
    pub path: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NexusDownloadRequest {
    pub mod_id: i64,
    pub file_id: i64,
    #[serde(default)]
    pub mod_name: String,
    #[serde(default)]
    pub file_name: Option<String>,
    /// Present when the request came from a website-issued `nxm://` link.
    #[serde(default)]
    pub key: Option<String>,
    #[serde(default)]
    pub expires: Option<i64>,
}

#[derive(Debug, Clone, Default)]
struct WebviewContext {
    mod_id: i64,
    mod_name: String,
    file_id: i64,
}

#[derive(Debug, Clone)]
struct WebviewJob {
    id: String,
    path: PathBuf,
    mod_id: i64,
    mod_name: String,
    file_id: i64,
    started: Instant,
}

#[derive(Default)]
struct DownloadInner {
    cancelled: Mutex<Vec<String>>,
    webview_jobs: Mutex<HashMap<String, WebviewJob>>,
    active: Mutex<Option<WebviewContext>>,
    nxm_seen: AtomicBool,
}

/// Cloneable handle used by commands and WebView callbacks.
#[derive(Clone, Default)]
pub struct DownloadManager {
    inner: Arc<DownloadInner>,
}

impl DownloadInner {
    fn is_cancelled(&self, id: &str) -> bool {
        self.cancelled
            .lock()
            .map(|guard| guard.iter().any(|item| item == id))
            .unwrap_or(false)
    }

    fn begin_webview(&self, job: WebviewJob) {
        if let Ok(mut guard) = self.webview_jobs.lock() {
            guard.insert(job.id.clone(), job);
        }
    }

    fn has_webview(&self, id: &str) -> bool {
        self.webview_jobs
            .lock()
            .map(|guard| guard.contains_key(id))
            .unwrap_or(false)
    }

    fn webview_elapsed(&self, id: &str) -> Option<Duration> {
        self.webview_jobs
            .lock()
            .ok()
            .and_then(|guard| guard.get(id).map(|job| job.started.elapsed()))
    }

    fn webview_job(&self, id: &str) -> Option<WebviewJob> {
        self.webview_jobs
            .lock()
            .ok()
            .and_then(|guard| guard.get(id).cloned())
    }

    fn take_webview_by_path(&self, path: &Path) -> Option<WebviewJob> {
        let mut guard = self.webview_jobs.lock().ok()?;
        let id = guard
            .iter()
            .find(|(_, job)| job.path == path)
            .map(|(id, _)| id.clone())?;
        guard.remove(&id)
    }
}

impl DownloadManager {
    fn cancel(&self, id: &str) {
        if let Ok(mut guard) = self.inner.cancelled.lock() {
            guard.push(id.to_string());
        }
    }

    fn set_active(&self, context: WebviewContext) {
        if let Ok(mut guard) = self.inner.active.lock() {
            *guard = Some(context);
        }
    }

    fn active(&self) -> Option<WebviewContext> {
        self.inner.active.lock().ok().and_then(|guard| guard.clone())
    }
}

#[tauri::command]
pub async fn nexus_downloads_dir() -> AppResult<String> {
    Ok(downloads_root()?.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn nexus_cancel_download(manager: State<'_, DownloadManager>, id: String) -> AppResult<()> {
    manager.cancel(&id);
    Ok(())
}

#[tauri::command]
pub async fn nexus_download_file(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    request: NexusDownloadRequest,
) -> AppResult<String> {
    if request.mod_id <= 0 || request.file_id <= 0 {
        return Err(AppError::Validation("nexus-download-invalid".into()));
    }

    let id = uuid::Uuid::new_v4().to_string();
    let inner = manager.inner.clone();
    let app_handle = app.clone();
    let task_id = id.clone();
    let mod_id = request.mod_id;
    let mod_name = request.mod_name.clone();
    let file_id = request.file_id;
    let fallback_name = request
        .file_name
        .clone()
        .unwrap_or_else(|| format!("file-{file_id}"));

    tauri::async_runtime::spawn(async move {
        if let Err(err) = run_api_download(&app_handle, &inner, &task_id, request).await {
            emit_update(
                &app_handle,
                NexusDownloadUpdate {
                    id: task_id.clone(),
                    mod_id,
                    mod_name,
                    file_id,
                    file_name: fallback_name,
                    received: 0,
                    total: 0,
                    state: "failed".into(),
                    path: None,
                    error: Some(err.to_string()),
                },
            );
        }
        if let Ok(mut guard) = inner.cancelled.lock() {
            guard.retain(|item| item != &task_id);
        }
    });

    Ok(id)
}

#[tauri::command]
pub async fn nexus_open_download_window(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    url: String,
    mod_id: i64,
    mod_name: String,
    file_id: Option<i64>,
) -> AppResult<()> {
    let manager = (*manager).clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    std::thread::spawn(move || {
        let app_for_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            let result = open_download_window_inner(&app_for_main, &manager, url, mod_id, mod_name, file_id);
            let _ = tx.send(result);
        });
    });
    rx.await
        .map_err(|_| AppError::General("nexus-download-window: cancelled".into()))?
} 

#[tauri::command]
pub fn nexus_auto_click_result(app: AppHandle, result: String) {
    diag(&app, format!("auto-click: {result}"));
}

#[tauri::command]
pub fn nexus_nxm_seen(manager: State<'_, DownloadManager>) -> bool {
    manager.inner.nxm_seen.load(Ordering::SeqCst)
}

/// Append one line to the download diagnostic log. Never logs cookie values,
/// API keys, or nxm `key` values.
fn diag(app: &AppHandle, message: impl AsRef<str>) {
    let Ok(dir) = app.path().app_local_data_dir() else {
        return;
    };
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("nexus-download.log");
    if fs::metadata(&path)
        .map(|meta| meta.len() > 1_000_000)
        .unwrap_or(false)
    {
        let _ = fs::remove_file(&path);
    }
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(
            file,
            "[{}] {}",
            chrono::Local::now().format("%Y-%m-%d %H:%M:%S"),
            message.as_ref()
        );
    }
}

fn redact_url(url: &Url) -> String {
    let has_key = url.query_pairs().any(|(key, _)| key == "key");
    let has_expires = url.query_pairs().any(|(key, _)| key == "expires");
    let mut clean = url.clone();
    clean.set_query(None);
    let mut text = clean.to_string();
    if has_key || has_expires {
        text.push_str(&format!(" [key={has_key} expires={has_expires}]"));
    }
    text
}

/// Best-effort page automation: click the file's Mod Manager Download button,
/// then fall back to Slow download when Nexus only offers the manual page.
fn auto_click_script(file_id: i64) -> String {
    r#"
(async () => {
  const norm = (value) => (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const fileId = __FILE_ID__;
  const scope = () => {
    if (!fileId) return document;
    return document.querySelector(`[data-file-id="${fileId}"]`) ||
           document.querySelector(`#file-${fileId}`) ||
           document;
  };
  const findButton = (text) => [...scope().querySelectorAll('a,button')]
    .find((element) => norm(element.innerText).includes(text));
  const click = (element) => {
    try {
      element.scrollIntoView({ block: 'center' });
      element.click();
    } catch (_) {}
  };
  const report = (result) => {
    try {
      window.__TAURI_INTERNALS__.invoke('nexus_auto_click_result', { result });
    } catch (_) {}
  };
  const manager = findButton('mod manager download');
  if (manager) {
    click(manager);
    report('manager');
    setTimeout(async () => {
      try {
        if (await window.__TAURI_INTERNALS__.invoke('nexus_nxm_seen')) {
          report('slow-skipped');
          return;
        }
      } catch (_) {}
      const slow = findButton('slow download');
      if (slow) {
        click(slow);
        report('slow-after-manager');
      } else {
        report('no-slow');
      }
    }, 2500);
    return;
  }
  const slow = findButton('slow download');
  if (slow) {
    click(slow);
    report('slow');
    return;
  }
  report('none');
})();
"#
    .replace("__FILE_ID__", &file_id.to_string())
}

fn spawn_nxm_handler(app: &AppHandle, inner: &Arc<DownloadInner>, link: String) {
    if let Ok(url) = Url::parse(&link) {
        diag(app, format!("nxm handler start: {}", redact_url(&url)));
    }
    let app = app.clone();
    let inner = inner.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(err) = handle_nxm(&app, &inner, &link).await {
            diag(&app, format!("nxm failed: {err}"));
            let context = inner
                .active
                .lock()
                .ok()
                .and_then(|guard| guard.clone())
                .unwrap_or_default();
            emit_update(
                &app,
                NexusDownloadUpdate {
                    id: uuid::Uuid::new_v4().to_string(),
                    mod_id: context.mod_id,
                    mod_name: context.mod_name,
                    file_id: context.file_id,
                    file_name: if context.file_id > 0 {
                        format!("file-{}", context.file_id)
                    } else {
                        "nxm".to_string()
                    },
                    received: 0,
                    total: 0,
                    state: "failed".into(),
                    path: None,
                    error: Some(err.to_string()),
                },
            );
        }
    });
}

fn open_download_window_inner(
    app: &AppHandle,
    manager: &DownloadManager,
    url: String,
    mod_id: i64,
    mod_name: String,
    file_id: Option<i64>,
) -> AppResult<()> {
    let parsed = Url::parse(&url).map_err(|_| AppError::Validation("nexus-download-bad-url".into()))?;
    if parsed.scheme() != "https" {
        return Err(AppError::Validation("nexus-download-bad-url".into()));
    }
    diag(
        app,
        format!(
            "window request: {} mod_id={mod_id} mod_name={mod_name} file_id={file_id:?}",
            redact_url(&parsed)
        ),
    );

    let title = if mod_name.trim().is_empty() {
        "Nexus 下载".to_string()
    } else {
        format!("下载 · {mod_name}")
    };

    manager.inner.nxm_seen.store(false, Ordering::SeqCst);
    manager.set_active(WebviewContext {
        mod_id,
        mod_name: mod_name.clone(),
        file_id: file_id.unwrap_or(0),
    });

    // Reuse the window: closing and rebuilding with the same label races the
    // asynchronous destroy and can take the fresh window down with it.
    if let Some(existing) = app.get_webview_window(WINDOW_LABEL) {
        diag(app, "window reuse: navigate existing");
        let _ = existing.set_title(&title);
        let _ = existing.navigate(parsed);
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let inner = manager.inner.clone();
    let download_manager = (*manager).clone();
    let nav_app = app.clone();
    let nav_inner = inner.clone();
    let new_window_app = app.clone();
    let new_window_inner = inner.clone();
    let download_app = app.clone();
    let download_inner = inner.clone();

    let browser_args = app
        .config()
        .app
        .windows
        .first()
        .and_then(|window| window.additional_browser_args.clone());

    // Use the app's existing WebView2 profile so the Nexus login the user
    // already has is preserved. Never point this at a fresh temporary profile.
    diag(app, "window create: default WebView2 profile");

    let mut builder = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::External(parsed))
        .title(title)
        .inner_size(1100.0, 820.0)
        .min_inner_size(880.0, 600.0)
        .center()
        .incognito(false)
        .on_page_load(move |window, payload| {
            let app = window.app_handle();
            diag(app, format!("page load: {}", redact_url(payload.url())));
            let is_nexus = payload
                .url()
                .host_str()
                .map(|host| host.ends_with("nexusmods.com"))
                .unwrap_or(false);
            let has_file = payload
                .url()
                .query()
                .map(|query| query.contains("tab=files") || query.contains("file_id="))
                .unwrap_or(false);
            if !is_nexus || !has_file {
                return;
            }
            let file_id = payload
                .url()
                .query_pairs()
                .find(|(key, _)| key.as_ref() == "file_id")
                .and_then(|(_, value)| value.as_ref().parse::<i64>().ok())
                .unwrap_or(0);
            let script = auto_click_script(file_id);
            let window_for_click = window.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(1500)).await;
                let _ = window_for_click.eval(&script);
            });
        })
        .on_navigation(move |url| {
            diag(&nav_app, format!("navigation: {}", redact_url(url)));
            if url.scheme() != "nxm" {
                return true;
            }
            diag(&nav_app, format!("nxm navigation: {}", redact_url(url)));
            spawn_nxm_handler(&nav_app, &nav_inner, url.to_string());
            false
        })
        .on_new_window(move |url, _features| {
            diag(&new_window_app, format!("new-window: {}", redact_url(&url)));
            if url.scheme() == "nxm" {
                diag(&new_window_app, format!("nxm new-window: {}", redact_url(&url)));
                spawn_nxm_handler(&new_window_app, &new_window_inner, url.to_string());
                return NewWindowResponse::Deny;
            }
            NewWindowResponse::Allow
        })
        .on_download(move |_webview, event| match event {
            DownloadEvent::Requested { url, destination } => {
                diag(
                    &download_app,
                    format!(
                        "webview download requested: {} dest={}",
                        redact_url(&url),
                        destination.display()
                    ),
                );
                let context = download_manager.active();
                let Some(context) = context else {
                    diag(&download_app, "webview download: no active context");
                    return false;
                };
                let file_name = url
                    .path_segments()
                    .and_then(|segments| segments.last())
                    .filter(|name| !name.is_empty())
                    .unwrap_or("nexus-download.bin");
                let folder = safe_component(&context.mod_name, "Nexus Mods");
                let name = safe_component(file_name, "nexus-download.bin");
                let Ok(root) = downloads_root() else {
                    return false;
                };
                let path = unique_path(root.join(folder), &name);
                diag(&download_app, format!("webview download target: {}", path.display()));
                if let Some(parent) = path.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                *destination = path.clone();

                let id = uuid::Uuid::new_v4().to_string();
                download_inner.begin_webview(WebviewJob {
                    id: id.clone(),
                    path: path.clone(),
                    mod_id: context.mod_id,
                    mod_name: context.mod_name.clone(),
                    file_id: context.file_id,
                    started: Instant::now(),
                });
                emit_update(
                    &download_app,
                    NexusDownloadUpdate {
                        id: id.clone(),
                        mod_id: context.mod_id,
                        mod_name: context.mod_name,
                        file_id: context.file_id,
                        file_name: name,
                        received: 0,
                        total: 0,
                        state: "downloading".into(),
                        path: Some(path.to_string_lossy().to_string()),
                        error: None,
                    },
                );
                spawn_webview_progress(download_app.clone(), download_inner.clone(), id, path);
                true
            }
            DownloadEvent::Finished { path, success, .. } => {
                diag(
                    &download_app,
                    format!("webview download finished: success={success} path={path:?}"),
                );
                let job = path.as_deref().and_then(|path| download_inner.take_webview_by_path(path));
                if job.is_none() {
                    diag(&download_app, "webview download: no matching job");
                }
                if let Some(job) = job {
                    let size = path
                        .as_deref()
                        .and_then(|path| fs::metadata(path).ok())
                        .map(|meta| meta.len())
                        .unwrap_or(0);
                    emit_update(
                        &download_app,
                        NexusDownloadUpdate {
                            id: job.id,
                            mod_id: job.mod_id,
                            mod_name: job.mod_name,
                            file_id: job.file_id,
                            file_name: job
                                .path
                                .file_name()
                                .map(|name| name.to_string_lossy().to_string())
                                .unwrap_or_default(),
                            received: size,
                            total: size,
                            state: if success { "completed".into() } else { "failed".into() },
                            path: Some(job.path.to_string_lossy().to_string()),
                            error: (!success).then(|| "nexus-download-failed".to_string()),
                        },
                    );
                }
                true
            }
            _ => true,
        });

    if let Some(args) = browser_args {
        builder = builder.additional_browser_args(&args);
    }

    let window = builder
        .build()
        .map_err(|err| AppError::General(format!("nexus-download-window: {err}")))?;

    let close_inner = inner.clone();
    let close_app = app.clone();
    window.on_window_event(move |event| {
        if !matches!(event, tauri::WindowEvent::Destroyed) {
            return;
        }
        let jobs: Vec<WebviewJob> = close_inner
            .webview_jobs
            .lock()
            .map(|mut guard| guard.drain().map(|(_, job)| job).collect())
            .unwrap_or_default();
        for job in jobs {
            emit_update(
                &close_app,
                NexusDownloadUpdate {
                    id: job.id,
                    mod_id: job.mod_id,
                    mod_name: job.mod_name,
                    file_id: job.file_id,
                    file_name: job
                        .path
                        .file_name()
                        .map(|name| name.to_string_lossy().to_string())
                        .unwrap_or_default(),
                    received: 0,
                    total: 0,
                    state: "cancelled".into(),
                    path: None,
                    error: None,
                },
            );
        }
    });

    Ok(())
}

fn emit_update(app: &AppHandle, update: NexusDownloadUpdate) {
    let _ = app.emit(DOWNLOAD_EVENT, update);
}

fn spawn_webview_progress(app: AppHandle, inner: Arc<DownloadInner>, id: String, path: PathBuf) {
    tauri::async_runtime::spawn(async move {
        let mut last_size = 0u64;
        loop {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let alive = inner.has_webview(&id);
            if !alive {
                break;
            }
            if inner
                .webview_elapsed(&id)
                .map(|elapsed| elapsed > Duration::from_secs(60 * 60 * 2))
                .unwrap_or(false)
            {
                break;
            }
            let size = tokio::fs::metadata(&path)
                .await
                .map(|meta| meta.len())
                .unwrap_or(0);
            if size > last_size {
                last_size = size;
                let job = inner.webview_job(&id);
                if let Some(job) = job {
                    emit_update(
                        &app,
                        NexusDownloadUpdate {
                            id: job.id,
                            mod_id: job.mod_id,
                            mod_name: job.mod_name,
                            file_id: job.file_id,
                            file_name: job
                                .path
                                .file_name()
                                .map(|name| name.to_string_lossy().to_string())
                                .unwrap_or_default(),
                            received: size,
                            total: 0,
                            state: "downloading".into(),
                            path: Some(job.path.to_string_lossy().to_string()),
                            error: None,
                        },
                    );
                }
            }
        }
    });
}

async fn handle_nxm(app: &AppHandle, inner: &Arc<DownloadInner>, link: &str) -> AppResult<()> {
    inner.nxm_seen.store(true, Ordering::SeqCst);
    let parsed = parse_nxm(link)?;
    diag(
        app,
        format!(
            "nxm parsed: mod_id={} file_id={} key={} expires={:?}",
            parsed.mod_id,
            parsed.file_id,
            parsed.key.is_some(),
            parsed.expires
        ),
    );
    let context = inner.active.lock().ok().and_then(|guard| guard.clone());
    let mod_name = context
        .as_ref()
        .filter(|context| context.mod_id == parsed.mod_id)
        .map(|context| context.mod_name.clone())
        .unwrap_or_else(|| format!("Mod {}", parsed.mod_id));

    let request = NexusDownloadRequest {
        mod_id: parsed.mod_id,
        file_id: parsed.file_id,
        mod_name: mod_name.clone(),
        file_name: None,
        key: parsed.key,
        expires: parsed.expires,
    };

    let id = uuid::Uuid::new_v4().to_string();
    if let Err(err) = run_api_download(app, inner, &id, request).await {
        emit_update(
            app,
            NexusDownloadUpdate {
                id,
                mod_id: parsed.mod_id,
                mod_name: mod_name.clone(),
                file_id: parsed.file_id,
                file_name: format!("file-{}", parsed.file_id),
                received: 0,
                total: 0,
                state: "failed".into(),
                path: None,
                error: Some(err.to_string()),
            },
        );
    }
    Ok(())
}

#[derive(Debug, PartialEq, Eq)]
struct NxmLink {
    mod_id: i64,
    file_id: i64,
    key: Option<String>,
    expires: Option<i64>,
}

fn parse_nxm(link: &str) -> AppResult<NxmLink> {
    let url = Url::parse(link).map_err(|_| AppError::Validation("nexus-download-bad-nxm".into()))?;
    if url.scheme() != "nxm" {
        return Err(AppError::Validation("nexus-download-bad-nxm".into()));
    }
    if url.host_str().unwrap_or_default() != GAME_DOMAIN {
        return Err(AppError::Validation("nexus-download-wrong-game".into()));
    }

    let segments: Vec<&str> = url
        .path_segments()
        .map(|segments| segments.collect())
        .unwrap_or_default();
    if segments.len() < 4 || segments[0] != "mods" || segments[2] != "files" {
        return Err(AppError::Validation("nexus-download-bad-nxm".into()));
    }

    let mod_id = segments[1]
        .parse::<i64>()
        .map_err(|_| AppError::Validation("nexus-download-bad-nxm".into()))?;
    let file_id = segments[3]
        .parse::<i64>()
        .map_err(|_| AppError::Validation("nexus-download-bad-nxm".into()))?;

    let mut key = None;
    let mut expires = None;
    for (name, value) in url.query_pairs() {
        match name.as_ref() {
            "key" => key = Some(value.to_string()),
            "expires" => expires = value.parse::<i64>().ok(),
            _ => {}
        }
    }

    Ok(NxmLink {
        mod_id,
        file_id,
        key,
        expires,
    })
}

async fn run_api_download(
    app: &AppHandle,
    inner: &Arc<DownloadInner>,
    id: &str,
    request: NexusDownloadRequest,
) -> AppResult<()> {
    let api_key = nexus::read_key(app)?.ok_or_else(|| AppError::Validation("nexus-invalid-key".into()))?;
    diag(
        app,
        format!(
            "api download start: mod_id={} file_id={} key={}",
            request.mod_id,
            request.file_id,
            request.key.is_some()
        ),
    );
    let info = fetch_file_info(&api_key, request.mod_id, request.file_id)
        .await
        .map_err(|err| {
            diag(app, format!("file info failed: {err}"));
            err
        })?;
    let link = fetch_download_link(
        &api_key,
        request.mod_id,
        request.file_id,
        request.key.as_deref(),
        request.expires,
    )
    .await
    .map_err(|err| {
        diag(app, format!("download link failed: {err}"));
        err
    })?;
    if let Ok(url) = Url::parse(&link) {
        diag(app, format!("download link ready: {}", redact_url(&url)));
    }

    let http = reqwest::Client::builder()
        .user_agent(format!(
            "ETBSaveManager/{} (Windows; personal use)",
            env!("CARGO_PKG_VERSION")
        ))
        .connect_timeout(Duration::from_secs(30))
        .timeout(Duration::from_secs(60 * 60 * 4))
        .build()
        .map_err(|err| AppError::General(format!("nexus-download-client: {err}")))?;

    let mut response = http
        .get(&link)
        .send()
        .await
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;
    if !response.status().is_success() {
        return Err(AppError::General(format!(
            "nexus-download: HTTP {}",
            response.status().as_u16()
        )));
    }

    let header_name = filename_from_headers(response.headers());
    let file_name = header_name
        .or(request.file_name)
        .filter(|name| !name.trim().is_empty())
        .or_else(|| (!info.file_name.trim().is_empty()).then(|| info.file_name.clone()))
        .unwrap_or_else(|| format!("{}-{}.zip", request.mod_id, request.file_id));
    let file_name = safe_component(&file_name, "nexus-download.bin");
    let folder = safe_component(&request.mod_name, &format!("Mod {}", request.mod_id));
    let target_dir = downloads_root()?.join(folder);
    fs::create_dir_all(&target_dir)?;
    let path = unique_path(target_dir, &file_name);
    diag(app, format!("download target: {}", path.display()));

    let total = response
        .content_length()
        .unwrap_or_else(|| (info.size_kb.max(0) as u64) * 1024);

    let mut file = tokio::fs::File::create(&path)
        .await
        .map_err(|err| AppError::Io(err.to_string()))?;
    let mut received = 0u64;
    let mut last_emit = Instant::now();
    let display_name = file_name.clone();
    let display_path = path.to_string_lossy().to_string();

    emit_update(
        app,
        NexusDownloadUpdate {
            id: id.to_string(),
            mod_id: request.mod_id,
            mod_name: request.mod_name.clone(),
            file_id: request.file_id,
            file_name: display_name.clone(),
            received: 0,
            total,
            state: "downloading".into(),
            path: Some(display_path.clone()),
            error: None,
        },
    );

    loop {
        if inner.is_cancelled(id) {
            let _ = file.flush().await;
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            emit_update(
                app,
                NexusDownloadUpdate {
                    id: id.to_string(),
                    mod_id: request.mod_id,
                    mod_name: request.mod_name.clone(),
                    file_id: request.file_id,
                    file_name: display_name.clone(),
                    received,
                    total,
                    state: "cancelled".into(),
                    path: None,
                    error: None,
                },
            );
            return Ok(());
        }

        let chunk = match response.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break,
            Err(err) => {
                drop(file);
                let _ = tokio::fs::remove_file(&path).await;
                return Err(AppError::General(format!("nexus-download-stream: {err}")));
            }
        };
        if let Err(err) = file.write_all(&chunk).await {
            drop(file);
            let _ = tokio::fs::remove_file(&path).await;
            return Err(AppError::Io(err.to_string()));
        }
        received += chunk.len() as u64;

        if last_emit.elapsed() >= Duration::from_millis(200) {
            last_emit = Instant::now();
            emit_update(
                app,
                NexusDownloadUpdate {
                    id: id.to_string(),
                    mod_id: request.mod_id,
                    mod_name: request.mod_name.clone(),
                    file_id: request.file_id,
                    file_name: display_name.clone(),
                    received,
                    total,
                    state: "downloading".into(),
                    path: Some(display_path.clone()),
                    error: None,
                },
            );
        }
    }

    file.flush().await.map_err(|err| AppError::Io(err.to_string()))?;
    drop(file);

    emit_update(
        app,
        NexusDownloadUpdate {
            id: id.to_string(),
            mod_id: request.mod_id,
            mod_name: request.mod_name.clone(),
            file_id: request.file_id,
            file_name: display_name,
            received,
            total: total.max(received),
            state: "completed".into(),
            path: Some(display_path),
            error: None,
        },
    );
    Ok(())
}

#[derive(Debug, Deserialize)]
struct FileInfo {
    #[serde(default)]
    file_name: String,
    #[serde(default)]
    size_kb: i64,
}

async fn fetch_file_info(api_key: &str, mod_id: i64, file_id: i64) -> AppResult<FileInfo> {
    let url = format!("{API_BASE}/games/{GAME_DOMAIN}/mods/{mod_id}/files/{file_id}.json");
    let response = api_client()?
        .get(url)
        .header("apikey", api_key)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;

    match response.status().as_u16() {
        200 => response
            .json::<FileInfo>()
            .await
            .map_err(|err| AppError::Parse(err.to_string())),
        401 | 403 => Err(AppError::Validation("nexus-invalid-key".into())),
        404 => Err(AppError::Validation("nexus-download-file-missing".into())),
        429 => Err(AppError::Validation("nexus-quota-low".into())),
        status => Err(AppError::General(format!("nexus-download: HTTP {status}"))),
    }
}

#[derive(Debug, Deserialize)]
struct DownloadLink {
    #[serde(rename = "URI")]
    uri: String,
}

async fn fetch_download_link(
    api_key: &str,
    mod_id: i64,
    file_id: i64,
    key: Option<&str>,
    expires: Option<i64>,
) -> AppResult<String> {
    let mut url = format!("{API_BASE}/games/{GAME_DOMAIN}/mods/{mod_id}/files/{file_id}/download_link.json");
    if let Some(key) = key {
        url.push_str("?key=");
        url.push_str(&urlencode(key));
        if let Some(expires) = expires {
            url.push_str("&expires=");
            url.push_str(&expires.to_string());
        }
    }

    let response = api_client()?
        .get(url)
        .header("apikey", api_key)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;

    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            400 => AppError::Validation("nexus-download-key-invalid".into()),
            401 => AppError::Validation("nexus-invalid-key".into()),
            403 if key.is_some() => AppError::Validation("nexus-download-key-rejected".into()),
            403 => AppError::Validation("nexus-premium-required".into()),
            404 => AppError::Validation("nexus-download-file-missing".into()),
            410 => AppError::Validation("nexus-download-key-expired".into()),
            429 => AppError::Validation("nexus-quota-low".into()),
            code => AppError::General(format!("nexus-download: HTTP {code}")),
        });
    }

    let links = response
        .json::<Vec<DownloadLink>>()
        .await
        .map_err(|err| AppError::Parse(err.to_string()))?;
    links
        .into_iter()
        .find(|link| !link.uri.trim().is_empty())
        .map(|link| link.uri)
        .ok_or_else(|| AppError::General("nexus-download: empty link".into()))
}

fn downloads_root() -> AppResult<PathBuf> {
    let base = dirs_next::download_dir()
        .or_else(|| dirs_next::home_dir().map(|home| home.join("Downloads")))
        .ok_or_else(|| AppError::General("nexus-download: no download directory".into()))?;
    let dir = base.join(DOWNLOAD_SUBDIR);
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

fn api_client() -> AppResult<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(format!(
            "ETBSaveManager/{} (Windows; personal use)",
            env!("CARGO_PKG_VERSION")
        ))
        .connect_timeout(Duration::from_secs(30))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|err| AppError::General(format!("nexus-download-client: {err}")))
}

fn safe_component(input: &str, fallback: &str) -> String {
    let mut output = String::new();
    for ch in input.chars() {
        if ch.is_control() || matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
            output.push('_');
        } else {
            output.push(ch);
        }
    }
    let trimmed = output.trim().trim_matches('.').trim();
    let mut result = if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    };
    if result.chars().count() > 120 {
        result = result.chars().take(120).collect();
    }
    result
}

fn unique_path(dir: PathBuf, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }
    let path = Path::new(name);
    let stem = path
        .file_stem()
        .map(|stem| stem.to_string_lossy().to_string())
        .unwrap_or_else(|| name.to_string());
    let extension = path
        .extension()
        .map(|extension| format!(".{}", extension.to_string_lossy()))
        .unwrap_or_default();
    for index in 2..1000 {
        let candidate = dir.join(format!("{stem} ({index}){extension}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem}-{}{extension}", chrono::Utc::now().timestamp()))
}

fn filename_from_headers(headers: &reqwest::header::HeaderMap) -> Option<String> {
    let value = headers
        .get(reqwest::header::CONTENT_DISPOSITION)?
        .to_str()
        .ok()?;
    for part in value.split(';') {
        let part = part.trim();
        if let Some(rest) = part.strip_prefix("filename*=") {
            let rest = rest.trim_matches('"');
            if let Some(index) = rest.find("''") {
                return Some(rest[index + 2..].to_string());
            }
            return Some(rest.to_string());
        }
        if let Some(rest) = part.strip_prefix("filename=") {
            return Some(rest.trim_matches('"').to_string());
        }
    }
    None
}

fn urlencode(value: &str) -> String {
    let mut output = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                output.push(byte as char);
            }
            _ => output.push_str(&format!("%{byte:02X}")),
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_nxm_with_key_and_expiry() {
        let link = "nxm://escapethebackrooms/mods/111/files/9876?key=abc%2Bdef&expires=1770000000&user_id=1";
        let parsed = parse_nxm(link).expect("valid nxm");
        assert_eq!(
            parsed,
            NxmLink {
                mod_id: 111,
                file_id: 9876,
                key: Some("abc+def".into()),
                expires: Some(1_770_000_000),
            }
        );
    }

    #[test]
    fn rejects_foreign_or_malformed_nxm() {
        assert!(parse_nxm("nxm://skyrimspecialedition/mods/1/files/2").is_err());
        assert!(parse_nxm("nxm://escapethebackrooms/mods/x/files/2").is_err());
        assert!(parse_nxm("https://www.nexusmods.com/escapethebackrooms/mods/1").is_err());
    }

    #[test]
    fn sanitizes_windows_unsafe_names() {
        assert_eq!(safe_component("a:b*c?.zip", "fallback"), "a_b_c_.zip");
        assert_eq!(safe_component("  ... ", "fallback"), "fallback");
        assert_eq!(safe_component("normal name.zip", "fallback"), "normal name.zip");
    }

    #[test]
    fn extracts_content_disposition_filename() {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::CONTENT_DISPOSITION,
            "attachment; filename=\"Interpose-7-13-1.7.4.zip\"".parse().unwrap(),
        );
        assert_eq!(
            filename_from_headers(&headers).as_deref(),
            Some("Interpose-7-13-1.7.4.zip")
        );
    }
}