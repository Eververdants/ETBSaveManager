//! Nexus Mods integration.
//!
//! Reads the Escape the Backrooms mod catalog through the v2 GraphQL API and
//! keeps it on disk so browsing and searching never touches the network.
//!
//! Quota policy (Nexus: 20,000 requests / 24h, then 500 / hour):
//! - the catalog holds 127 mods and the API returns at most 80 per page, so one
//!   full refresh costs exactly 2 requests;
//! - the result is cached for 24h and every search/sort runs on the local copy;
//! - manual refresh is single-flight with a 60s cooldown;
//! - refresh is refused once the reported daily allowance drops below the floor.
//!
//! The personal API key lives in the app data directory, never in the repository,
//! and is only ever sent from this process — the webview never sees it.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use chrono::{Local, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};

/// Application identity headers required by the Nexus Mods API Acceptable Use Policy.
/// Keep `APPLICATION_NAME` stable across releases; `APPLICATION_VERSION` follows Cargo's
/// package version automatically (valid SemVer, e.g. `3.5.0-Beta-1`).
pub(crate) const APPLICATION_NAME: &str = "ETB Save Manager";
pub(crate) const APPLICATION_VERSION: &str = env!("CARGO_PKG_VERSION");

pub(crate) fn app_headers() -> reqwest::header::HeaderMap {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert(
        "Application-Name",
        reqwest::header::HeaderValue::from_static(APPLICATION_NAME),
    );
    headers.insert(
        "Application-Version",
        reqwest::header::HeaderValue::from_static(APPLICATION_VERSION),
    );
    headers
}

pub(crate) const GAME_DOMAIN: &str = "escapethebackrooms";
const GAME_URL: &str = "https://www.nexusmods.com/escapethebackrooms";
const GRAPHQL_URL: &str = "https://api.nexusmods.com/v2/graphql";
const VALIDATE_URL: &str = "https://api.nexusmods.com/v1/users/validate.json";
const KEY_FILE: &str = "nexus-api.json";
const CACHE_FILE: &str = "nexus-cache.json";

const PAGE_SIZE: usize = 80;
const MAX_PAGES: usize = 4;
/// Bump when the cached shape changes; older caches are discarded and refetched.
const CACHE_VERSION: u32 = 3;
const CACHE_TTL_SECS: i64 = 24 * 60 * 60;
const REFRESH_COOLDOWN_SECS: i64 = 60;
/// Stay well clear of the hard limit; a few hundred calls of headroom covers
/// validation requests and anything else the user does on the website.
const DAILY_SAFETY_FLOOR: i64 = 500;

const CATALOG_QUERY: &str = r#"
query Catalog($filter: ModsFilter, $count: Int, $offset: Int) {
  mods(filter: $filter, count: $count, offset: $offset) {
    totalCount
    nodes {
      modId
      name
      author
      version
      summary
      downloads
      endorsements
      createdAt
      updatedAt
      thumbnailUrl
      thumbnailLargeUrl
      category
      tags {
        name
      }
      adultContent
      directDownloadEnabled
    }
  }
}
"#;

static FETCH_GUARD: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static KEY_CHECK_CACHE: Mutex<Option<(String, NexusKeyStatus)>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusMod {
    pub mod_id: i64,
    pub name: String,
    pub author: Option<String>,
    pub version: Option<String>,
    pub summary: Option<String>,
    pub downloads: i64,
    pub endorsements: i64,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    /// Unix seconds for local sorting; 0 when the API omits the timestamp.
    pub updated_ts: i64,
    /// Card artwork: the large thumbnail when available.
    pub cover_url: Option<String>,
    pub category: Option<String>,
    /// Nexus tags — for this game they carry the real "type" (Gameplay, UI, Translation…).
    #[serde(default)]
    pub tags: Vec<String>,
    pub direct_download: bool,
    pub page_url: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct NexusQuota {
    pub daily_limit: Option<i64>,
    pub daily_remaining: Option<i64>,
    pub hourly_limit: Option<i64>,
    pub hourly_remaining: Option<i64>,
    pub daily_reset: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NexusCatalog {
    pub mods: Vec<NexusMod>,
    pub total: usize,
    pub fetched_at: i64,
    /// True when this response came from the on-disk cache.
    pub cached: bool,
    /// True when a forced refresh was skipped because of the cooldown.
    pub throttled: bool,
    /// True when no key is configured yet; the UI shows the setup form.
    pub needs_key: bool,
    pub stale: bool,
    pub requests_today: i64,
    pub quota: Option<NexusQuota>,
    pub game_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct NexusKeyStatus {
    pub configured: bool,
    pub valid: bool,
    /// Last characters of the key, so the user can tell which key is stored.
    pub key_hint: Option<String>,
    pub user_name: Option<String>,
    pub is_premium: bool,
    /// Stable code for the frontend: nexus-invalid-key / nexus-offline.
    pub message: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct KeyFile {
    version: u32,
    api_key: String,
    saved_at: i64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct CacheFile {
    #[serde(default)]
    version: u32,
    #[serde(default)]
    fetched_at: i64,
    #[serde(default)]
    last_attempt_at: i64,
    #[serde(default)]
    total: usize,
    #[serde(default)]
    mods: Vec<NexusMod>,
    #[serde(default)]
    quota: Option<NexusQuota>,
    #[serde(default)]
    requests_today: i64,
    #[serde(default)]
    counter_day: String,
}

#[derive(Debug, Deserialize)]
struct GqlEnvelope {
    data: Option<GqlData>,
    #[serde(default)]
    errors: Vec<GqlError>,
}

#[derive(Debug, Deserialize)]
struct GqlError {
    message: String,
}

#[derive(Debug, Deserialize)]
struct GqlData {
    mods: GqlMods,
}

#[derive(Debug, Deserialize)]
struct GqlMods {
    #[serde(rename = "totalCount")]
    total_count: i64,
    #[serde(default)]
    nodes: Vec<GqlMod>,
}

#[derive(Debug, Deserialize)]
struct RawTag {
    name: String,
}

#[derive(Debug, Deserialize)]
struct GqlMod {
    #[serde(rename = "modId")]
    mod_id: i64,
    name: String,
    author: Option<String>,
    version: Option<String>,
    summary: Option<String>,
    #[serde(default)]
    downloads: i64,
    #[serde(default)]
    endorsements: i64,
    #[serde(rename = "createdAt")]
    created_at: Option<String>,
    #[serde(rename = "updatedAt")]
    updated_at: Option<String>,
    #[serde(rename = "thumbnailUrl")]
    thumbnail_url: Option<String>,
    #[serde(rename = "thumbnailLargeUrl")]
    thumbnail_large_url: Option<String>,
    category: Option<String>,
    #[serde(default)]
    tags: Vec<RawTag>,
    #[serde(rename = "adultContent", default)]
    adult_content: bool,
    #[serde(rename = "directDownloadEnabled", default)]
    direct_download_enabled: bool,
}

fn now_ts() -> i64 {
    Utc::now().timestamp()
}

fn today_key() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

fn data_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::General(format!("nexus-path: {e}")))?;
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| AppError::General(format!("nexus-path: {e}")))?;
    }
    Ok(dir)
}

pub(crate) fn read_key(app: &AppHandle) -> AppResult<Option<String>> {
    let path = data_dir(app)?.join(KEY_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path).map_err(|e| AppError::Io(e.to_string()))?;
    match serde_json::from_str::<KeyFile>(&text) {
        Ok(file) if !file.api_key.trim().is_empty() => Ok(Some(file.api_key.trim().to_string())),
        _ => Ok(None),
    }
}

fn write_key(app: &AppHandle, key: &str) -> AppResult<()> {
    let payload = KeyFile {
        version: 1,
        api_key: key.to_string(),
        saved_at: now_ts(),
    };
    let json =
        serde_json::to_string_pretty(&payload).map_err(|e| AppError::Parse(e.to_string()))?;
    crate::common::write_file_atomic(&data_dir(app)?.join(KEY_FILE), json.as_bytes())
        .map_err(|e| AppError::Io(e.to_string()))
}

fn read_cache(app: &AppHandle) -> AppResult<CacheFile> {
    let path = data_dir(app)?.join(CACHE_FILE);
    if !path.exists() {
        return Ok(CacheFile::default());
    }
    let text = fs::read_to_string(&path).map_err(|e| AppError::Io(e.to_string()))?;
    let parsed: CacheFile = match serde_json::from_str(&text) {
        Ok(cache) => cache,
        Err(_) => return Ok(CacheFile::default()),
    };
    if parsed.version != CACHE_VERSION {
        return Ok(CacheFile::default());
    }
    Ok(parsed)
}

fn write_cache(app: &AppHandle, cache: &CacheFile) -> AppResult<()> {
    let json = serde_json::to_string(cache).map_err(|e| AppError::Parse(e.to_string()))?;
    crate::common::write_file_atomic(&data_dir(app)?.join(CACHE_FILE), json.as_bytes())
        .map_err(|e| AppError::Io(e.to_string()))
}

fn client() -> AppResult<reqwest::blocking::Client> {
    reqwest::blocking::Client::builder()
        .user_agent(format!(
            "ETBSaveManager/{} (Windows; personal use)",
            APPLICATION_VERSION
        ))
        .default_headers(app_headers())
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| AppError::General(format!("nexus-client: {e}")))
}

fn header_i64(headers: &reqwest::header::HeaderMap, name: &str) -> Option<i64> {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<i64>().ok())
}

fn quota_from(headers: &reqwest::header::HeaderMap) -> Option<NexusQuota> {
    let quota = NexusQuota {
        daily_limit: header_i64(headers, "X-RL-Daily-Limit"),
        daily_remaining: header_i64(headers, "X-RL-Daily-Remaining"),
        hourly_limit: header_i64(headers, "X-RL-Hourly-Limit"),
        hourly_remaining: header_i64(headers, "X-RL-Hourly-Remaining"),
        daily_reset: headers
            .get("X-RL-Daily-Reset")
            .and_then(|v| v.to_str().ok())
            .map(|v| v.to_string()),
    };
    if quota.daily_remaining.is_some() || quota.hourly_remaining.is_some() {
        Some(quota)
    } else {
        None
    }
}

fn parse_ts(value: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(value)
        .map(|d| d.timestamp())
        .unwrap_or(0)
}

fn classify_status(status: reqwest::StatusCode) -> AppError {
    match status.as_u16() {
        401 | 403 => AppError::Validation("nexus-invalid-key".into()),
        429 => AppError::Validation("nexus-quota-low".into()),
        _ => AppError::General(format!("nexus-api: HTTP {}", status.as_u16())),
    }
}

/// Validate a personal key. This endpoint is explicitly excluded from the
/// hourly quota by Nexus, so it is safe to call when the user saves the key.
fn validate_key(api_key: &str) -> Result<(String, bool), AppError> {
    let resp = client()?
        .get(VALIDATE_URL)
        .header("apikey", api_key)
        .header("Accept", "application/json")
        .send()
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;

    if !resp.status().is_success() {
        return Err(classify_status(resp.status()));
    }

    #[derive(Deserialize)]
    struct User {
        name: String,
        #[serde(default)]
        is_premium: bool,
    }

    let user: User = resp
        .json()
        .map_err(|_| AppError::General("nexus-api: malformed validate response".into()))?;
    Ok((user.name, user.is_premium))
}

struct FetchOutcome {
    mods: Vec<NexusMod>,
    total: usize,
    quota: Option<NexusQuota>,
    requests: i64,
}

fn fetch_catalog(api_key: &str) -> Result<FetchOutcome, AppError> {
    let http = client()?;
    let mut collected: Vec<NexusMod> = Vec::new();
    let mut quota: Option<NexusQuota> = None;
    let mut requests = 0i64;
    let mut offset = 0usize;

    for _ in 0..MAX_PAGES {
        let body = json!({
            "query": CATALOG_QUERY,
            "variables": {
                "filter": { "gameDomainName": [{ "value": GAME_DOMAIN, "op": "EQUALS" }] },
                "count": PAGE_SIZE,
                "offset": offset,
            }
        });

        let resp = http
            .post(GRAPHQL_URL)
            .header("apikey", api_key)
            .header("Accept", "application/json")
            .json(&body)
            .send()
            .map_err(|_| AppError::Validation("nexus-offline".into()))?;

        requests += 1;

        if !resp.status().is_success() {
            return Err(classify_status(resp.status()));
        }
        if let Some(parsed) = quota_from(resp.headers()) {
            quota = Some(parsed);
        }

        let envelope: GqlEnvelope = resp
            .json()
            .map_err(|_| AppError::General("nexus-api: malformed catalog response".into()))?;

        if let Some(first) = envelope.errors.first() {
            return Err(AppError::General(format!("nexus-api: {}", first.message)));
        }

        let data = envelope
            .data
            .ok_or_else(|| AppError::General("nexus-api: empty payload".into()))?;

        let page_total = data.mods.total_count;
        let page_len = data.mods.nodes.len();

        for node in data.mods.nodes {
            if node.adult_content {
                continue;
            }
            let updated_ts = node.updated_at.as_deref().map(parse_ts).unwrap_or_default();
            collected.push(NexusMod {
                mod_id: node.mod_id,
                name: node.name,
                author: node.author,
                version: node.version,
                summary: node.summary,
                downloads: node.downloads,
                endorsements: node.endorsements,
                created_at: node.created_at,
                updated_at: node.updated_at,
                updated_ts,
                cover_url: node.thumbnail_large_url.or(node.thumbnail_url),
                category: node.category,
                tags: node.tags.into_iter().map(|tag| tag.name).collect(),
                direct_download: node.direct_download_enabled,
                page_url: format!(
                    "https://www.nexusmods.com/{}/mods/{}",
                    GAME_DOMAIN, node.mod_id
                ),
            });
        }

        if page_len == 0 || collected.len() as i64 >= page_total {
            break;
        }
        offset += page_len;
    }

    collected.sort_by_key(|m| std::cmp::Reverse(m.downloads));

    Ok(FetchOutcome {
        total: collected.len(),
        mods: collected,
        quota,
        requests,
    })
}

fn count_request(cache: &mut CacheFile, delta: i64) {
    let today = today_key();
    if cache.counter_day != today {
        cache.counter_day = today;
        cache.requests_today = 0;
    }
    cache.requests_today += delta;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FetchDecision {
    UseCache,
    Fetch,
    Throttled,
    QuotaLow,
}

#[derive(Debug, Clone, Copy)]
struct CacheState {
    has_mods: bool,
    fetched_at: i64,
    last_attempt_at: i64,
    daily_remaining: Option<i64>,
}

impl CacheState {
    fn from_cache(cache: &CacheFile) -> Self {
        Self {
            has_mods: !cache.mods.is_empty(),
            fetched_at: cache.fetched_at,
            last_attempt_at: cache.last_attempt_at,
            daily_remaining: cache.quota.as_ref().and_then(|q| q.daily_remaining),
        }
    }
}

/// Single place that decides whether a network call is allowed. Keeping it pure
/// makes the quota rules testable without touching the network or the disk.
fn decide_fetch(force: bool, state: CacheState, now: i64) -> FetchDecision {
    let fresh = state.has_mods && now - state.fetched_at < CACHE_TTL_SECS;

    if !force && fresh {
        return FetchDecision::UseCache;
    }
    if force && state.has_mods && now - state.last_attempt_at < REFRESH_COOLDOWN_SECS {
        return FetchDecision::Throttled;
    }
    if let Some(remaining) = state.daily_remaining {
        if remaining <= DAILY_SAFETY_FLOOR {
            return FetchDecision::QuotaLow;
        }
    }
    FetchDecision::Fetch
}

fn catalog_from_cache(
    cache: CacheFile,
    cached: bool,
    throttled: bool,
    stale: bool,
) -> NexusCatalog {
    NexusCatalog {
        total: cache.mods.len(),
        mods: cache.mods,
        fetched_at: cache.fetched_at,
        cached,
        throttled,
        needs_key: false,
        stale,
        requests_today: cache.requests_today,
        quota: cache.quota,
        game_url: GAME_URL.to_string(),
    }
}

#[tauri::command]
pub async fn nexus_key_status(app: AppHandle) -> AppResult<NexusKeyStatus> {
    let key = match read_key(&app)? {
        Some(key) => key,
        None => {
            return Ok(NexusKeyStatus {
                configured: false,
                valid: false,
                key_hint: None,
                user_name: None,
                is_premium: false,
                message: None,
            })
        }
    };

    if let Ok(guard) = KEY_CHECK_CACHE.lock() {
        if let Some((cached_key, status)) = guard.as_ref() {
            if cached_key == &key {
                return Ok(status.clone());
            }
        }
    }

    let hint = key_hint(&key);
    let checked = tauri::async_runtime::spawn_blocking({
        let key = key.clone();
        move || validate_key(&key)
    })
    .await
    .map_err(|e| AppError::General(format!("nexus-join: {e}")))?;

    let status = match checked {
        Ok((name, premium)) => NexusKeyStatus {
            configured: true,
            valid: true,
            key_hint: hint,
            user_name: Some(name),
            is_premium: premium,
            message: None,
        },
        Err(err) => NexusKeyStatus {
            configured: true,
            valid: false,
            key_hint: hint,
            user_name: None,
            is_premium: false,
            message: Some(error_code(&err)),
        },
    };

    if status.valid {
        if let Ok(mut guard) = KEY_CHECK_CACHE.lock() {
            *guard = Some((key, status.clone()));
        }
    }

    Ok(status)
}

#[tauri::command]
pub async fn nexus_save_key(app: AppHandle, api_key: String) -> AppResult<NexusKeyStatus> {
    let trimmed = api_key.trim().to_string();
    if trimmed.len() < 20 {
        return Err(AppError::Validation("nexus-invalid-key".into()));
    }

    let checked = tauri::async_runtime::spawn_blocking({
        let key = trimmed.clone();
        move || validate_key(&key)
    })
    .await
    .map_err(|e| AppError::General(format!("nexus-join: {e}")))?;

    let (name, premium) = checked?;

    write_key(&app, &trimmed)?;
    if let Ok(mut guard) = KEY_CHECK_CACHE.lock() {
        *guard = None;
    }

    Ok(NexusKeyStatus {
        configured: true,
        valid: true,
        key_hint: key_hint(&trimmed),
        user_name: Some(name),
        is_premium: premium,
        message: None,
    })
}

#[tauri::command]
pub async fn nexus_clear_key(app: AppHandle) -> AppResult<()> {
    let path = data_dir(&app)?.join(KEY_FILE);
    if path.exists() {
        fs::remove_file(path).map_err(|e| AppError::Io(e.to_string()))?;
    }
    if let Ok(mut guard) = KEY_CHECK_CACHE.lock() {
        *guard = None;
    }
    Ok(())
}

#[tauri::command]
pub async fn nexus_catalog(app: AppHandle, force: bool) -> AppResult<NexusCatalog> {
    let key = match read_key(&app)? {
        Some(key) => key,
        None => {
            let cache = read_cache(&app)?;
            let mut catalog = catalog_from_cache(cache, true, false, false);
            catalog.needs_key = true;
            return Ok(catalog);
        }
    };

    let now = now_ts();
    let mut cache = read_cache(&app)?;

    if decide_fetch(false, CacheState::from_cache(&cache), now) == FetchDecision::UseCache {
        return Ok(catalog_from_cache(cache, true, false, false));
    }

    let _guard = FETCH_GUARD.lock().await;

    // Re-read after the lock: another window may have refreshed meanwhile.
    cache = read_cache(&app)?;

    match decide_fetch(force, CacheState::from_cache(&cache), now) {
        FetchDecision::UseCache => return Ok(catalog_from_cache(cache, true, false, false)),
        FetchDecision::Throttled => return Ok(catalog_from_cache(cache, true, true, false)),
        FetchDecision::QuotaLow => {
            return Err(AppError::Validation("nexus-quota-low".into()));
        }
        FetchDecision::Fetch => {}
    }

    cache.last_attempt_at = now_ts();
    let fetched = tauri::async_runtime::spawn_blocking({
        let key = key.clone();
        move || fetch_catalog(&key)
    })
    .await
    .map_err(|e| AppError::General(format!("nexus-join: {e}")))?;

    match fetched {
        Ok(outcome) => {
            count_request(&mut cache, outcome.requests);
            let next = CacheFile {
                version: CACHE_VERSION,
                fetched_at: now_ts(),
                last_attempt_at: now_ts(),
                total: outcome.total,
                mods: outcome.mods,
                quota: outcome.quota,
                requests_today: cache.requests_today,
                counter_day: cache.counter_day,
            };
            write_cache(&app, &next)?;
            Ok(catalog_from_cache(next, false, false, false))
        }
        Err(err) => {
            count_request(&mut cache, 1);
            // A cache born from `CacheFile::default()` carries version 0; writing
            // that back would make the next read_cache discard it, losing both
            // the request count and the refresh cooldown.
            cache.version = CACHE_VERSION;
            let _ = write_cache(&app, &cache);
            if !cache.mods.is_empty() {
                // Keep serving the previous catalog instead of an error page.
                return Ok(catalog_from_cache(cache, true, false, true));
            }
            Err(err)
        }
    }
}

// ---------------------------------------------------------------------------
// Per-mod detail page
// ---------------------------------------------------------------------------
//
// The grid only needs the catalogue row; opening one mod wants the long bits:
// the BBCode description, the file list and the dependency list. That is one
// `mod` + one `modFiles` root field in a single HTTP request, cached per mod on
// disk for 24h so revisiting a page costs nothing.

/// `mod()` and `modFiles()` both require the numeric game id; it never changes,
/// so it is resolved once per process.
const GAME_ID_QUERY: &str = r#"query { game(domainName: "escapethebackrooms") { id } }"#;

static GAME_ID: Mutex<Option<i64>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusRequirement {
    pub mod_id: i64,
    pub name: String,
    pub external: bool,
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusFileEntry {
    /// Numeric file id used by the v1 download-link endpoint.
    #[serde(default)]
    pub file_id: i64,
    pub name: String,
    pub version: String,
    pub category: String,
    /// KB, as the API reports it.
    pub size_kb: i64,
    pub uploaded_ts: i64,
    pub downloads: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NexusModDetail {
    pub mod_id: i64,
    pub name: String,
    pub author: Option<String>,
    pub version: Option<String>,
    pub summary: Option<String>,
    /// Raw Nexus BBCode; the webview renders it (see utils/nexusBbcode.ts).
    #[serde(default)]
    pub description: String,
    pub file_size_kb: Option<i64>,
    pub status: Option<String>,
    pub downloads: i64,
    pub endorsements: i64,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    pub updated_ts: i64,
    pub cover_url: Option<String>,
    pub category: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub requirements: Vec<NexusRequirement>,
    #[serde(default)]
    pub files: Vec<NexusFileEntry>,
    pub page_url: String,
    /// Author opted this mod into direct downloads; free accounts may then use
    /// the API without a website-issued key.
    #[serde(default)]
    pub direct_download: bool,
    /// True when this came from the on-disk per-mod cache.
    #[serde(default)]
    pub cached: bool,
}

#[derive(Debug, Deserialize)]
struct GameEnvelope {
    data: Option<GameData>,
    #[serde(default)]
    errors: Vec<GqlError>,
}

#[derive(Debug, Deserialize)]
struct GameData {
    game: Option<RawGame>,
}

#[derive(Debug, Deserialize)]
struct RawGame {
    /// GraphQL ID: may arrive as a number or a string.
    id: serde_json::Value,
}

#[derive(Debug, Deserialize)]
struct DetailEnvelope {
    data: Option<DetailData>,
    #[serde(default)]
    errors: Vec<GqlError>,
}

#[derive(Debug, Deserialize)]
struct DetailData {
    #[serde(rename = "mod")]
    detail: Option<RawDetail>,
    #[serde(rename = "modFiles", default)]
    files: Vec<RawFileEntry>,
}

#[derive(Debug, Deserialize)]
struct RawDetail {
    #[serde(rename = "modId")]
    mod_id: i64,
    name: String,
    author: Option<String>,
    version: Option<String>,
    summary: Option<String>,
    #[serde(default)]
    description: String,
    #[serde(rename = "fileSize")]
    file_size: Option<i64>,
    status: Option<String>,
    #[serde(default)]
    downloads: i64,
    #[serde(default)]
    endorsements: i64,
    #[serde(rename = "createdAt")]
    created_at: Option<String>,
    #[serde(rename = "updatedAt")]
    updated_at: Option<String>,
    #[serde(rename = "thumbnailUrl")]
    thumbnail_url: Option<String>,
    #[serde(rename = "thumbnailLargeUrl")]
    thumbnail_large_url: Option<String>,
    #[serde(rename = "modCategory")]
    mod_category: Option<RawCategory>,
    #[serde(default)]
    tags: Vec<RawTag>,
    #[serde(rename = "modRequirements")]
    requirements: Option<RawRequirements>,
    #[serde(rename = "directDownloadEnabled", default)]
    direct_download: bool,
}

#[derive(Debug, Deserialize)]
struct RawCategory {
    name: String,
}

#[derive(Debug, Deserialize)]
struct RawRequirements {
    #[serde(rename = "nexusRequirements")]
    nexus: Option<RawRequirementPage>,
}

#[derive(Debug, Deserialize)]
struct RawRequirementPage {
    #[serde(default)]
    nodes: Vec<RawRequirement>,
}

#[derive(Debug, Deserialize)]
struct RawRequirement {
    #[serde(rename = "modId")]
    mod_id: serde_json::Value,
    #[serde(rename = "modName")]
    mod_name: String,
    #[serde(default)]
    url: Option<String>,
    #[serde(rename = "externalRequirement", default)]
    external: bool,
}

#[derive(Debug, Deserialize)]
struct RawFileEntry {
    #[serde(rename = "fileId", default)]
    file_id: i64,
    name: String,
    #[serde(default)]
    version: String,
    #[serde(default)]
    category: String,
    #[serde(default)]
    size: i64,
    #[serde(default)]
    date: i64,
    #[serde(rename = "totalDownloads", default)]
    downloads: i64,
}

#[derive(Debug, Serialize, Deserialize)]
struct DetailCache {
    version: u32,
    fetched_at: i64,
    detail: NexusModDetail,
}

const DETAIL_CACHE_VERSION: u32 = 2;

fn value_as_i64(value: &serde_json::Value) -> i64 {
    value
        .as_i64()
        .or_else(|| value.as_str().and_then(|text| text.parse::<i64>().ok()))
        .unwrap_or_default()
}

fn detail_path(app: &AppHandle, mod_id: i64) -> AppResult<PathBuf> {
    Ok(data_dir(app)?.join(format!("nexus-mod-{mod_id}.json")))
}

fn read_detail_cache(path: &std::path::Path, now: i64) -> Option<NexusModDetail> {
    let text = fs::read_to_string(path).ok()?;
    let parsed: DetailCache = serde_json::from_str(&text).ok()?;
    if parsed.version != DETAIL_CACHE_VERSION || now - parsed.fetched_at >= CACHE_TTL_SECS {
        return None;
    }
    Some(parsed.detail)
}

fn write_detail_cache(path: &std::path::Path, detail: &NexusModDetail) -> AppResult<()> {
    let payload = DetailCache {
        version: DETAIL_CACHE_VERSION,
        fetched_at: now_ts(),
        detail: detail.clone(),
    };
    let json = serde_json::to_string(&payload).map_err(|e| AppError::Parse(e.to_string()))?;
    crate::common::write_file_atomic(path, json.as_bytes()).map_err(|e| AppError::Io(e.to_string()))
}

fn detail_query(mod_id: i64, game_id: i64) -> String {
    format!(
        r#"
query Detail {{
  mod(modId: {mod_id}, gameId: {game_id}) {{
    modId name author version summary description fileSize status
    downloads endorsements createdAt updatedAt thumbnailUrl thumbnailLargeUrl
    directDownloadEnabled
    modCategory {{ name }}
    tags {{ name }}
    modRequirements {{
      nexusRequirements {{
        nodes {{ modId modName url externalRequirement }}
      }}
    }}
  }}
  modFiles(modId: {mod_id}, gameId: {game_id}) {{
    fileId name version category size date totalDownloads
  }}
}}
"#
    )
}

/// Resolve (and memoize) the numeric game id. Returns the number of requests spent.
fn resolve_game_id(
    http: &reqwest::blocking::Client,
    api_key: &str,
) -> Result<(i64, i64), AppError> {
    if let Ok(guard) = GAME_ID.lock() {
        if let Some(id) = *guard {
            return Ok((id, 0));
        }
    }

    let resp = http
        .post(GRAPHQL_URL)
        .header("apikey", api_key)
        .header("Accept", "application/json")
        .json(&json!({ "query": GAME_ID_QUERY }))
        .send()
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;

    if !resp.status().is_success() {
        return Err(classify_status(resp.status()));
    }

    let envelope: GameEnvelope = resp
        .json()
        .map_err(|_| AppError::General("nexus-api: malformed game response".into()))?;
    if let Some(first) = envelope.errors.first() {
        return Err(AppError::General(format!("nexus-api: {}", first.message)));
    }

    let id = envelope
        .data
        .and_then(|data| data.game)
        .map(|game| value_as_i64(&game.id))
        .filter(|id| *id > 0)
        .ok_or_else(|| AppError::General("nexus-api: unknown game".into()))?;

    if let Ok(mut guard) = GAME_ID.lock() {
        *guard = Some(id);
    }
    Ok((id, 1))
}

fn fetch_detail(api_key: &str, mod_id: i64) -> Result<(NexusModDetail, i64), AppError> {
    let http = client()?;
    let (game_id, mut requests) = resolve_game_id(&http, api_key)?;

    let resp = http
        .post(GRAPHQL_URL)
        .header("apikey", api_key)
        .header("Accept", "application/json")
        .json(&json!({ "query": detail_query(mod_id, game_id) }))
        .send()
        .map_err(|_| AppError::Validation("nexus-offline".into()))?;

    requests += 1;

    if !resp.status().is_success() {
        return Err(classify_status(resp.status()));
    }

    let envelope: DetailEnvelope = resp
        .json()
        .map_err(|_| AppError::General("nexus-api: malformed detail response".into()))?;
    if let Some(first) = envelope.errors.first() {
        return Err(AppError::General(format!("nexus-api: {}", first.message)));
    }

    let data = envelope
        .data
        .ok_or_else(|| AppError::General("nexus-api: empty payload".into()))?;
    let raw = data
        .detail
        .ok_or_else(|| AppError::General("nexus-api: mod not found".into()))?;

    let updated_ts = raw.updated_at.as_deref().map(parse_ts).unwrap_or_default();

    let requirements = raw
        .requirements
        .and_then(|req| req.nexus)
        .map(|page| {
            page.nodes
                .into_iter()
                .map(|node| NexusRequirement {
                    mod_id: value_as_i64(&node.mod_id),
                    name: node.mod_name,
                    external: node.external,
                    url: node.url.filter(|url| !url.is_empty()),
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();

    let mut files = data
        .files
        .into_iter()
        .map(|file| NexusFileEntry {
            file_id: file.file_id,
            name: file.name,
            version: file.version,
            category: file.category,
            size_kb: file.size,
            uploaded_ts: file.date,
            downloads: file.downloads,
        })
        .collect::<Vec<_>>();
    // Newest first: the main file of an actively maintained mod should be on top.
    files.sort_by_key(|f| std::cmp::Reverse(f.uploaded_ts));

    let detail = NexusModDetail {
        mod_id: raw.mod_id,
        name: raw.name,
        author: raw.author,
        version: raw.version,
        summary: raw.summary,
        description: raw.description,
        file_size_kb: raw.file_size,
        status: raw.status,
        downloads: raw.downloads,
        endorsements: raw.endorsements,
        created_at: raw.created_at,
        updated_at: raw.updated_at,
        updated_ts,
        cover_url: raw.thumbnail_large_url.or(raw.thumbnail_url),
        category: raw.mod_category.map(|category| category.name),
        tags: raw.tags.into_iter().map(|tag| tag.name).collect(),
        requirements,
        files,
        page_url: format!(
            "https://www.nexusmods.com/{}/mods/{}",
            GAME_DOMAIN, raw.mod_id
        ),
        direct_download: raw.direct_download,
        cached: false,
    };

    Ok((detail, requests))
}

#[tauri::command]
pub async fn nexus_mod_detail(app: AppHandle, mod_id: i64) -> AppResult<NexusModDetail> {
    let key = read_key(&app)?.ok_or_else(|| AppError::Validation("nexus-invalid-key".into()))?;
    let path = detail_path(&app, mod_id)?;
    let now = now_ts();

    if let Some(mut cached) = read_detail_cache(&path, now) {
        cached.cached = true;
        return Ok(cached);
    }

    let cache = read_cache(&app)?;
    if let Some(remaining) = cache.quota.as_ref().and_then(|quota| quota.daily_remaining) {
        if remaining <= DAILY_SAFETY_FLOOR {
            return Err(AppError::Validation("nexus-quota-low".into()));
        }
    }

    let _guard = FETCH_GUARD.lock().await;

    // Another window may have fetched this mod while we waited for the lock.
    if let Some(mut cached) = read_detail_cache(&path, now_ts()) {
        cached.cached = true;
        return Ok(cached);
    }

    // Re-read the shared cache under the lock so counters updated by a
    // concurrent catalog/detail fetch are not overwritten with a stale copy.
    let mut cache = read_cache(&app)?;
    cache.version = CACHE_VERSION;
    if let Some(remaining) = cache.quota.as_ref().and_then(|quota| quota.daily_remaining) {
        if remaining <= DAILY_SAFETY_FLOOR {
            return Err(AppError::Validation("nexus-quota-low".into()));
        }
    }

    let fetched = tauri::async_runtime::spawn_blocking({
        let key = key.clone();
        move || fetch_detail(&key, mod_id)
    })
    .await
    .map_err(|e| AppError::General(format!("nexus-join: {e}")))?;

    match fetched {
        Ok((detail, requests)) => {
            count_request(&mut cache, requests);
            let _ = write_cache(&app, &cache);
            write_detail_cache(&path, &detail)?;
            Ok(detail)
        }
        Err(err) => {
            count_request(&mut cache, 1);
            let _ = write_cache(&app, &cache);
            Err(err)
        }
    }
}

fn key_hint(key: &str) -> Option<String> {
    let trimmed = key.trim();
    let tail: String = trimmed
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    if tail.chars().count() < 4 {
        return None;
    }
    Some(tail)
}

/// AppError messages already carry stable codes for the frontend.
fn error_code(err: &AppError) -> String {
    match err {
        AppError::Validation(code) | AppError::General(code) => code.clone(),
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_000_000;

    fn state(
        has_mods: bool,
        fetched_ago: i64,
        attempted_ago: i64,
        remaining: Option<i64>,
    ) -> CacheState {
        CacheState {
            has_mods,
            fetched_at: NOW - fetched_ago,
            last_attempt_at: NOW - attempted_ago,
            daily_remaining: remaining,
        }
    }

    #[test]
    fn fresh_cache_is_served_without_force() {
        assert_eq!(
            decide_fetch(false, state(true, 60, 60, Some(19_000)), NOW),
            FetchDecision::UseCache
        );
    }

    #[test]
    fn forced_refresh_bypasses_a_fresh_cache() {
        assert_eq!(
            decide_fetch(true, state(true, 60, 600, Some(19_000)), NOW),
            FetchDecision::Fetch
        );
    }

    #[test]
    fn forced_refresh_is_throttled_inside_the_cooldown() {
        assert_eq!(
            decide_fetch(true, state(true, 60, 10, Some(19_000)), NOW),
            FetchDecision::Throttled
        );
    }

    #[test]
    fn retry_after_an_empty_first_fetch_is_allowed() {
        assert_eq!(
            decide_fetch(true, state(false, 0, 1, None), NOW),
            FetchDecision::Fetch
        );
    }

    #[test]
    fn stale_cache_is_refreshed() {
        assert_eq!(
            decide_fetch(false, state(true, CACHE_TTL_SECS + 5, 0, Some(19_000)), NOW),
            FetchDecision::Fetch
        );
    }

    #[test]
    fn low_daily_allowance_blocks_the_call() {
        assert_eq!(
            decide_fetch(true, state(true, 60, 600, Some(100)), NOW),
            FetchDecision::QuotaLow
        );
        assert_eq!(
            decide_fetch(false, state(true, CACHE_TTL_SECS + 5, 0, Some(0)), NOW),
            FetchDecision::QuotaLow
        );
    }

    #[test]
    fn app_headers_identify_the_application() {
        let headers = app_headers();
        assert_eq!(headers.get("Application-Name").unwrap(), "ETB Save Manager");
        assert_eq!(
            headers.get("Application-Version").unwrap(),
            env!("CARGO_PKG_VERSION")
        );
    }
}
