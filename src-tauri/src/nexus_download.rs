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
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, Url, WebviewUrl,
    WebviewWindowBuilder, Window, WindowEvent,
};
use tokio::io::AsyncWriteExt;

use crate::error::{AppError, AppResult};
use crate::nexus::{self, APPLICATION_VERSION, GAME_DOMAIN};

pub const DOWNLOAD_EVENT: &str = "nexus-download-progress";
const EMBED_LABEL: &str = "nexus-embed";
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

#[derive(Clone, Copy)]
struct EmbedRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Default)]
struct DownloadInner {
    cancelled: Mutex<Vec<String>>,
    webview_jobs: Mutex<HashMap<String, WebviewJob>>,
    active: Mutex<Option<WebviewContext>>,
    embed_rect: Mutex<Option<EmbedRect>>,
    /// `on_window_event` has no unregister API, so attach the sync callback
    /// to the main window exactly once for the process lifetime.
    sync_listener_registered: AtomicBool,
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
            // A WebView2 download that restarts keeps the same destination; drop
            // the stale job so completion is matched to the fresh attempt.
            guard.retain(|_, existing| existing.path != job.path);
            guard.insert(job.id.clone(), job);
        }
    }

    fn take_webview(&self, id: &str) -> Option<WebviewJob> {
        self.webview_jobs.lock().ok()?.remove(id)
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

    fn take_latest_webview(&self) -> Option<WebviewJob> {
        let mut guard = self.webview_jobs.lock().ok()?;
        let id = guard
            .iter()
            .max_by_key(|(_, job)| job.started)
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
        self.inner
            .active
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
    }
}

#[tauri::command]
pub async fn nexus_downloads_dir() -> AppResult<String> {
    Ok(downloads_root()?.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn nexus_cancel_download(
    manager: State<'_, DownloadManager>,
    id: String,
) -> AppResult<()> {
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

fn embed_screen_position(main: &tauri::WebviewWindow, x: f64, y: f64) -> AppResult<(f64, f64)> {
    let origin = main
        .inner_position()
        .map_err(|err| AppError::General(format!("nexus-embed-position: {err}")))?;
    let scale = main
        .scale_factor()
        .map_err(|err| AppError::General(format!("nexus-embed-scale: {err}")))?;
    Ok((origin.x as f64 / scale + x, origin.y as f64 / scale + y))
}

fn sync_embed_position(app: &AppHandle) {
    let Some(overlay) = app.get_webview_window(EMBED_LABEL) else {
        return;
    };
    let Some(main) = app.get_webview_window("main") else {
        return;
    };
    let manager = app.state::<DownloadManager>();
    let rect = manager
        .inner
        .embed_rect
        .lock()
        .ok()
        .and_then(|guard| *guard);
    let Some(rect) = rect else {
        return;
    };
    let Ok(scale) = main.scale_factor() else {
        return;
    };
    let Ok(main_origin) = main.inner_position() else {
        return;
    };
    // The overlay keeps an invisible resize frame, so its WebView origin sits a
    // few pixels inside the outer rect; measure both and offset back so the
    // page itself lands exactly on the placeholder rect.
    let _ = overlay.set_size(LogicalSize::new(rect.width, rect.height));
    let (Ok(overlay_origin), Ok(overlay_outer)) =
        (overlay.inner_position(), overlay.outer_position())
    else {
        return;
    };
    let target_x = main_origin.x as f64 + rect.x * scale;
    let target_y = main_origin.y as f64 + rect.y * scale;
    let outer_x = overlay_outer.x as f64 + target_x - overlay_origin.x as f64;
    let outer_y = overlay_outer.y as f64 + target_y - overlay_origin.y as f64;
    let _ = overlay.set_position(LogicalPosition::new(outer_x / scale, outer_y / scale));
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn nexus_embed_open(
    app: AppHandle,
    window: Window,
    manager: State<'_, DownloadManager>,
    url: String,
    mod_id: i64,
    mod_name: String,
    file_id: Option<i64>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> AppResult<()> {
    // WebView2 must be created from the main thread; a sync command runs there
    // directly and deadlocks the event loop, so hop over from the async runtime.
    let manager = (*manager).clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let app_inner = app.clone();
    let _ = app.run_on_main_thread(move || {
        let result = embed_open_inner(
            &app_inner, &window, &manager, url, mod_id, mod_name, file_id, x, y, width, height,
        );
        let _ = tx.send(result);
    });
    rx.await
        .map_err(|_| AppError::General("nexus-embed: cancelled".into()))?
}

#[allow(clippy::too_many_arguments)]
fn embed_open_inner(
    app: &AppHandle,
    window: &Window,
    manager: &DownloadManager,
    url: String,
    mod_id: i64,
    mod_name: String,
    file_id: Option<i64>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> AppResult<()> {
    let parsed =
        Url::parse(&url).map_err(|_| AppError::Validation("nexus-download-bad-url".into()))?;
    if parsed.scheme() != "https" {
        return Err(AppError::Validation("nexus-download-bad-url".into()));
    }
    manager.set_active(WebviewContext {
        mod_id,
        mod_name: mod_name.clone(),
        file_id: file_id.unwrap_or(0),
    });
    if let Ok(mut guard) = manager.inner.embed_rect.lock() {
        *guard = Some(EmbedRect {
            x,
            y,
            width,
            height,
        });
    }
    if let Some(existing) = app.get_webview_window(EMBED_LABEL) {
        diag(app, "embed reuse: navigate existing");
        let _ = existing.navigate(parsed);
        let _ = existing.show();
        sync_embed_position(app);
        return Ok(());
    }
    let inner = manager.inner.clone();
    let nav_app = app.clone();
    let nav_inner = inner.clone();
    let new_app = app.clone();
    let new_inner = inner.clone();
    let download_app = app.clone();
    let download_manager = manager.clone();
    let download_inner = inner.clone();
    let page_app = app.clone();
    let main = app
        .get_webview_window(window.label())
        .or_else(|| app.get_webview_window("main"))
        .ok_or_else(|| AppError::General("nexus-embed-main-window".into()))?;
    let browser_args = app
        .config()
        .app
        .windows
        .first()
        .and_then(|window| window.additional_browser_args.clone());
    let (screen_x, screen_y) = embed_screen_position(&main, x, y)?;
    let mut builder = WebviewWindowBuilder::new(app, EMBED_LABEL, WebviewUrl::External(parsed))
        .title("Nexus")
        .inner_size(width, height)
        .position(screen_x, screen_y)
        .parent(&main)
        .map_err(|err| AppError::General(format!("nexus-embed-parent: {err}")))?
        .incognito(false)
        .on_page_load(move |_window, payload| {
            diag(
                &page_app,
                format!("embed page load: {}", redact_url(payload.url())),
            );
        })
        .on_navigation(move |url| {
            diag(&nav_app, format!("embed navigation: {}", redact_url(url)));
            if url.scheme() != "nxm" {
                return true;
            }
            spawn_nxm_handler(&nav_app, &nav_inner, url.to_string());
            false
        })
        .on_new_window(move |url, _features| {
            diag(&new_app, format!("embed new-window: {}", redact_url(&url)));
            if url.scheme() == "nxm" {
                spawn_nxm_handler(&new_app, &new_inner, url.to_string());
            }
            NewWindowResponse::Deny
        })
        .on_download(move |_window, event| {
            handle_download_event(&download_app, &download_manager, &download_inner, event)
        });
    if let Some(args) = browser_args {
        builder = builder.additional_browser_args(&args);
    }
    diag(
        app,
        format!(
            "embed open: url={} rect=({x},{y},{width},{height})",
            redact_url(
                &Url::parse(&url).unwrap_or_else(|_| Url::parse("https://invalid").unwrap())
            )
        ),
    );
    let overlay = builder
        .build()
        .map_err(|err| AppError::General(format!("nexus-embed: {err}")))?;
    let _ = overlay.set_decorations(false);
    let _ = overlay.set_skip_taskbar(true);
    let _ = overlay.set_resizable(false);
    sync_embed_position(app);
    let _ = overlay.show();
    diag(
        app,
        format!(
            "embed overlay created url={:?} visible={:?}",
            overlay.url().map(|url| url.to_string()),
            overlay.is_visible()
        ),
    );
    if !inner.sync_listener_registered.swap(true, Ordering::AcqRel) {
        let sync_app = app.clone();
        window.on_window_event(move |event| {
            if matches!(event, WindowEvent::Moved(_) | WindowEvent::Resized(_)) {
                sync_embed_position(&sync_app);
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub fn nexus_embed_close(app: AppHandle, manager: State<'_, DownloadManager>) {
    if let Some(overlay) = app.get_webview_window(EMBED_LABEL) {
        let _ = overlay.hide();
        diag(&app, "embed hide");
    }
    if let Ok(mut guard) = manager.inner.embed_rect.lock() {
        *guard = None;
    }
}

#[tauri::command]
pub fn nexus_embed_resize(
    app: AppHandle,
    manager: State<'_, DownloadManager>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) {
    if let Ok(mut guard) = manager.inner.embed_rect.lock() {
        *guard = Some(EmbedRect {
            x,
            y,
            width,
            height,
        });
    }
    sync_embed_position(&app);
}

#[tauri::command]
pub fn nexus_embed_reload(app: AppHandle) -> AppResult<()> {
    if let Some(overlay) = app.get_webview_window(EMBED_LABEL) {
        diag(&app, "embed reload");
        overlay
            .reload()
            .map_err(|err| AppError::General(format!("nexus-embed-reload: {err}")))?;
    }
    Ok(())
}

/// Show or hide the embedded page without tearing it down, so the frontend can
/// put a downloading mask over the placeholder while keeping the page alive.
#[tauri::command]
pub fn nexus_embed_set_visible(app: AppHandle, visible: bool) {
    let Some(overlay) = app.get_webview_window(EMBED_LABEL) else {
        return;
    };
    if visible {
        sync_embed_position(&app);
        let _ = overlay.show();
    } else {
        let _ = overlay.hide();
    }
    diag(&app, format!("embed visible: {visible}"));
}

/// Read the embedded WebView2 cookie jar on a worker thread: `cookies()` blocks
/// until WebView2 answers on the UI thread, so it must never run there.
#[tauri::command]
pub async fn nexus_embed_login_state(app: AppHandle) -> AppResult<Option<bool>> {
    let Some(overlay) = app.get_webview_window(EMBED_LABEL) else {
        return Ok(None);
    };
    let logged_in = tokio::task::spawn_blocking(move || {
        overlay
            .cookies()
            .map(|cookies| {
                cookies.iter().any(|cookie| {
                    let domain = cookie.domain().unwrap_or_default();
                    cookie.name() == "nexusmods_session"
                        && domain.contains("nexusmods.com")
                        && !cookie.value().is_empty()
                })
            })
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false);
    Ok(Some(logged_in))
}

fn handle_download_event(
    download_app: &AppHandle,
    download_manager: &DownloadManager,
    download_inner: &Arc<DownloadInner>,
    event: DownloadEvent<'_>,
) -> bool {
    match event {
        DownloadEvent::Requested { url, destination } => {
            diag(
                download_app,
                format!(
                    "webview download requested: {} dest={}",
                    redact_url(&url),
                    destination.display()
                ),
            );
            let context = download_manager.active();
            let Some(context) = context else {
                diag(download_app, "webview download: no active context");
                return false;
            };
            let file_name = url
                .path_segments()
                .and_then(|mut segments| segments.next_back())
                .filter(|name| !name.is_empty())
                .unwrap_or("nexus-download.bin");
            let folder = safe_component(&context.mod_name, "Nexus Mods");
            let name = safe_component(file_name, "nexus-download.bin");
            let Ok(root) = downloads_root() else {
                return false;
            };
            let path = unique_path(root.join(folder), &name);
            diag(
                download_app,
                format!("webview download target: {}", path.display()),
            );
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
                download_app,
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
                download_app,
                format!("webview download finished: success={success} path={path:?}"),
            );
            // WebView2 does not always hand back a destination path (for example
            // when the transfer is aborted early), so fall back to the most
            // recent job instead of dropping the result on the floor.
            let job = path
                .as_deref()
                .and_then(|path| download_inner.take_webview_by_path(path))
                .or_else(|| {
                    diag(
                        download_app,
                        "webview download finished without path match; using latest job",
                    );
                    download_inner.take_latest_webview()
                });
            if job.is_none() {
                diag(download_app, "webview download: no matching job");
            }
            if let Some(job) = job {
                if !success {
                    let _ = fs::remove_file(&job.path);
                }
                let size = path
                    .as_deref()
                    .and_then(|path| fs::metadata(path).ok())
                    .or_else(|| fs::metadata(&job.path).ok())
                    .map(|meta| meta.len())
                    .unwrap_or(0);
                emit_update(
                    download_app,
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
                        state: if success {
                            "completed".into()
                        } else {
                            "failed".into()
                        },
                        path: Some(job.path.to_string_lossy().to_string()),
                        error: (!success).then(|| "nexus-download-interrupted".to_string()),
                    },
                );
            }
            true
        }
        _ => true,
    }
}

fn emit_update(app: &AppHandle, update: NexusDownloadUpdate) {
    let _ = app.emit(DOWNLOAD_EVENT, update);
}

fn spawn_webview_progress(app: AppHandle, inner: Arc<DownloadInner>, id: String, path: PathBuf) {
    const STALL_TIMEOUT: Duration = Duration::from_secs(30);
    tauri::async_runtime::spawn(async move {
        let mut last_size = 0u64;
        let mut last_change = Instant::now();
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
                inner.take_webview(&id);
                break;
            }
            let size = tokio::fs::metadata(&path)
                .await
                .map(|meta| meta.len())
                .unwrap_or(0);
            if size > last_size {
                last_size = size;
                last_change = Instant::now();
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
            } else if last_change.elapsed() >= STALL_TIMEOUT {
                // WebView2 can sit on an interrupted transfer without reporting
                // a finished state; stop waiting and let the UI offer a retry.
                if let Some(job) = inner.take_webview(&id) {
                    diag(
                        &app,
                        format!("webview download stalled: {}", job.path.display()),
                    );
                    let _ = tokio::fs::remove_file(&job.path).await;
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
                            received: last_size,
                            total: 0,
                            state: "failed".into(),
                            path: None,
                            error: Some("nexus-download-interrupted".into()),
                        },
                    );
                }
                break;
            }
        }
    });
}

async fn handle_nxm(app: &AppHandle, inner: &Arc<DownloadInner>, link: &str) -> AppResult<()> {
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
    let url =
        Url::parse(link).map_err(|_| AppError::Validation("nexus-download-bad-nxm".into()))?;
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
    let api_key =
        nexus::read_key(app)?.ok_or_else(|| AppError::Validation("nexus-invalid-key".into()))?;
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

    file.flush()
        .await
        .map_err(|err| AppError::Io(err.to_string()))?;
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
    let mut url =
        format!("{API_BASE}/games/{GAME_DOMAIN}/mods/{mod_id}/files/{file_id}/download_link.json");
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
            APPLICATION_VERSION
        ))
        .default_headers(nexus::app_headers())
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
    dir.join(format!(
        "{stem}-{}{extension}",
        chrono::Utc::now().timestamp()
    ))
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
            // RFC 5987: `charset'language'percent-encoded-value`. Decode the
            // percent escapes so spaces and non-ASCII names are not saved as
            // literal `%20` / `%E4%B8%AD` sequences.
            let encoded = rest
                .find("''")
                .map(|index| &rest[index + 2..])
                .unwrap_or(rest);
            return Some(percent_decode(encoded));
        }
        if let Some(rest) = part.strip_prefix("filename=") {
            return Some(rest.trim_matches('"').to_string());
        }
    }
    None
}

fn hex_val(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push(hi * 16 + lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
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
        assert_eq!(
            safe_component("normal name.zip", "fallback"),
            "normal name.zip"
        );
    }

    #[test]
    fn extracts_content_disposition_filename() {
        let mut headers = reqwest::header::HeaderMap::new();
        headers.insert(
            reqwest::header::CONTENT_DISPOSITION,
            "attachment; filename=\"Interpose-7-13-1.7.4.zip\""
                .parse()
                .unwrap(),
        );
        assert_eq!(
            filename_from_headers(&headers).as_deref(),
            Some("Interpose-7-13-1.7.4.zip")
        );
    }
}
