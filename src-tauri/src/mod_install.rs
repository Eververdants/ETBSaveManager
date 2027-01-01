//! Automatic mod installation.
//!
//! Takes a downloaded Nexus archive, inspects its structure and the mod's
//! metadata, and produces a strict install plan. Nothing is written until the
//! plan is accepted; installation then stages files, backs up anything it will
//! replace, records a manifest and can be cleanly uninstalled later.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use zip::ZipArchive;

use crate::common::get_save_games_dir;
use crate::error::{AppError, AppResult};
use crate::mods::{
    is_valid_game_root, path_to_string, read_mods_txt_value, ue4ss_mods_dir, update_mods_txt,
    win64_dir,
};

const MANIFEST_DIR: &str = "mod-installs";
const BACKUP_DIR: &str = "mod-install-backups";
const MANIFEST_VERSION: u32 = 1;
const KNOWN_LOADER_DLLS: &[&str] = &["dwmapi.dll", "version.dll", "winhttp.dll", "xinput1_3.dll"];

/// Lowercase fingerprints found inside actual `.lua` files.
const UE4SS_LUA_API_PATTERNS: &[&str] = &[
    "registerhook",
    "registerkeybind",
    "registerconsolecommand",
    "registerconsolekeybind",
    "executeingamethread",
    "executewithdelay",
    "loopasync",
    "findfirstof",
    "findallof",
    "staticconstructobject",
    "staticfindobject",
    "staticloadobject",
    "notifyonnewobject",
    "registerloadmapprehook",
    "registerinitgamestateprehook",
    "registerbeginplayprehook",
    "registercustomevent",
    "ue4ss",
    "modref",
    "createinvalidobject",
];

/// Lowercase fingerprints found inside actual UE4 `.pak` files.
/// Interpose assets reference the loader's `Z_ModLoader_P` package or its
/// `BP_M_ModActor` / `F_ModLoader*` structs; UE4SS BPModLoader expects a
/// `ModActor_C` class in the pak.
const PAK_FINGERPRINT_PATTERNS: &[&str] = &[
    "bp_gi_interpose",
    "bp_gs_interpose",
    "z_modloader_p",
    "bp_m_modactor",
    "f_modloader_modactor",
    "f_modloader_datatable",
    "modactor_c",
];
const PAK_TARGETS: [TargetId; 4] = [
    TargetId::InterposeMods,
    TargetId::LogicMods,
    TargetId::PackageMods,
    TargetId::PaksRoot,
];

fn validation(code: &str) -> AppError {
    AppError::Validation(code.to_string())
}

// ─── Public request / response types ─────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
pub struct InstallRequest {
    pub game_root: String,
    pub archive_path: String,
    pub mod_id: i64,
    pub mod_name: String,
    #[serde(default)]
    pub file_id: i64,
    #[serde(default)]
    pub file_name: String,
    #[serde(default)]
    pub version: String,
    /// Raw Nexus BBCode. Only keywords / paths are read from it.
    #[serde(default)]
    pub description: String,
    /// Names of Nexus-required mods, e.g. "Interpose Mod Loader".
    #[serde(default)]
    pub requirements: Vec<String>,
    #[serde(default)]
    pub target_id: Option<String>,
    #[serde(default)]
    pub custom_dir: Option<String>,
    #[serde(default)]
    pub allow_overwrite: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlannedFile {
    pub source: String,
    pub dest: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallTargetChoice {
    pub id: String,
    pub label: String,
    pub dir: String,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallConflict {
    pub path: String,
    pub owner: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModInstallPlan {
    pub kind: String,
    pub confidence: String,
    pub target_id: Option<String>,
    pub target_label: Option<String>,
    pub target_dir: Option<String>,
    pub choices: Vec<InstallTargetChoice>,
    pub files: Vec<PlannedFile>,
    pub file_count: usize,
    pub total_bytes: u64,
    pub required_loaders: Vec<String>,
    pub missing_loaders: Vec<String>,
    pub conflicts: Vec<InstallConflict>,
    pub warnings: Vec<String>,
    pub needs_choice: bool,
    pub needs_confirm: bool,
    pub can_install: bool,
    pub custom_allowed: bool,
    pub mods_txt_names: Vec<String>,
    pub game_running: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModInstallResult {
    pub mod_id: i64,
    pub mod_name: String,
    pub kind: String,
    pub target_id: String,
    pub target_label: String,
    pub file_count: usize,
    pub mods_txt_names: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UninstallModRequest {
    pub game_root: String,
    pub mod_id: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModUninstallResult {
    pub mod_id: i64,
    pub mod_name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstalledModSummary {
    pub mod_id: i64,
    pub mod_name: String,
    pub kind: String,
    pub target_label: String,
}

// ─── Internal classification types ───────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Kind {
    Interpose,
    LogicMods,
    PakMods,
    PakRoot,
    Ue4ssLua,
    Ue4ssCore,
    Movies,
    StandaloneFramework,
    Save,
    ExternalTool,
    Unknown,
}

impl Kind {
    fn as_str(self) -> &'static str {
        match self {
            Kind::Interpose => "interpose",
            Kind::LogicMods => "logicmods",
            Kind::PakMods => "pak_mods",
            Kind::PakRoot => "pak_root",
            Kind::Ue4ssLua => "ue4ss_lua",
            Kind::Ue4ssCore => "ue4ss_core",
            Kind::Movies => "movies",
            Kind::StandaloneFramework => "standalone_framework",
            Kind::Save => "save",
            Kind::ExternalTool => "external_tool",
            Kind::Unknown => "unknown",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum TargetId {
    InterposeMods,
    LogicMods,
    PackageMods,
    PaksRoot,
    Ue4ssMods,
    Win64,
    Movies,
    SaveGames,
    Custom,
}

impl TargetId {
    fn id(self) -> &'static str {
        match self {
            TargetId::InterposeMods => "interpose_mods",
            TargetId::LogicMods => "logicmods",
            TargetId::PackageMods => "package_mods",
            TargetId::PaksRoot => "paks_root",
            TargetId::Ue4ssMods => "ue4ss_mods",
            TargetId::Win64 => "win64",
            TargetId::Movies => "movies",
            TargetId::SaveGames => "savegames",
            TargetId::Custom => "custom",
        }
    }

    fn from_id(value: &str) -> Option<TargetId> {
        match value {
            "interpose_mods" => Some(TargetId::InterposeMods),
            "logicmods" => Some(TargetId::LogicMods),
            "package_mods" => Some(TargetId::PackageMods),
            "paks_root" => Some(TargetId::PaksRoot),
            "ue4ss_mods" => Some(TargetId::Ue4ssMods),
            "win64" => Some(TargetId::Win64),
            "movies" => Some(TargetId::Movies),
            "savegames" => Some(TargetId::SaveGames),
            "custom" => Some(TargetId::Custom),
            _ => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            TargetId::InterposeMods => "Content\\Paks\\interpose_mods",
            TargetId::LogicMods => "Content\\Paks\\LogicMods",
            TargetId::PackageMods => "Content\\Paks\\~mods",
            TargetId::PaksRoot => "Content\\Paks",
            TargetId::Ue4ssMods => "Binaries\\Win64\\ue4ss\\Mods",
            TargetId::Win64 => "Binaries\\Win64",
            TargetId::Movies => "Content\\Movies",
            TargetId::SaveGames => "Saved\\SaveGames",
            TargetId::Custom => "Custom",
        }
    }
}

#[derive(Debug, Clone)]
struct Classification {
    kind: Kind,
    confidence: &'static str,
    needs_choice: bool,
    custom_allowed: bool,
    choices: Vec<TargetId>,
    recommended: Option<TargetId>,
}

// ─── Archive inspection ──────────────────────────────────────────────────────

#[derive(Debug, Clone)]
struct ScannedEntry {
    name: String,
    size: u64,
}

#[derive(Debug, Clone, Default)]
struct ArchiveScan {
    entries: Vec<ScannedEntry>,
    texts: Vec<String>,
    unsafe_count: usize,
    /// Lowercase loader fingerprints found in actual `.pak` bytes.
    pak_hits: Vec<String>,
    /// Lowercase UE4SS API fingerprints found in actual `.lua` files.
    lua_api_hits: Vec<String>,
}

fn inspect_archive(archive_path: &Path) -> AppResult<ArchiveScan> {
    if !archive_path.is_file() {
        return Err(validation("install-archive-missing"));
    }
    let file = File::open(archive_path)?;
    let mut zip = ZipArchive::new(file).map_err(|_| validation("install-unsupported-archive"))?;

    let mut entries = Vec::new();
    let mut texts = Vec::new();
    let mut text_candidates: Vec<(usize, u64)> = Vec::new();
    let mut lua_candidates: Vec<usize> = Vec::new();
    let mut pak_candidates: Vec<usize> = Vec::new();
    let mut unsafe_count = 0usize;

    for index in 0..zip.len() {
        let (raw_name, is_dir, size) = {
            let entry = zip
                .by_index(index)
                .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
            (entry.name().to_string(), entry.is_dir(), entry.size())
        };
        if is_dir || raw_name.ends_with('/') || raw_name.ends_with('\\') {
            continue;
        }
        let Some(name) = normalize_entry(&raw_name) else {
            unsafe_count += 1;
            continue;
        };
        if is_junk_entry(&name) {
            continue;
        }
        let low = name.to_lowercase();
        let ext = extension_lower(&low);
        if matches!(ext.as_str(), "txt" | "md" | "nfo" | "json")
            && size <= 128 * 1024
            && text_candidates.len() < 8
        {
            text_candidates.push((index, size));
        }
        if ext == "lua" && size <= 2 * 1024 * 1024 && lua_candidates.len() < 128 {
            lua_candidates.push(index);
        }
        if ext == "pak" && size <= 800 * 1024 * 1024 && pak_candidates.len() < 32 {
            pak_candidates.push(index);
        }
        entries.push(ScannedEntry { name, size });
    }

    for (index, size) in text_candidates {
        let mut buf = vec![0u8; size as usize];
        let read = {
            let mut entry = zip
                .by_index(index)
                .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
            entry.read_exact(&mut buf).is_ok()
        };
        if read {
            texts.push(String::from_utf8_lossy(&buf).to_string());
        }
    }

    let mut lua_api_hits: Vec<String> = Vec::new();
    for index in lua_candidates {
        let mut buf = Vec::new();
        {
            let mut entry = zip
                .by_index(index)
                .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
            let mut limited = (&mut entry).take(2 * 1024 * 1024);
            let _ = limited.read_to_end(&mut buf);
        }
        let lowercase = String::from_utf8_lossy(&buf).to_ascii_lowercase();
        for pattern in UE4SS_LUA_API_PATTERNS {
            if !lua_api_hits.iter().any(|hit| hit == pattern) && lowercase.contains(pattern) {
                lua_api_hits.push((*pattern).to_string());
            }
        }
    }

    let mut pak_hits: Vec<String> = Vec::new();
    for index in pak_candidates {
        scan_zip_entry_patterns(&mut zip, index, PAK_FINGERPRINT_PATTERNS, &mut pak_hits)?;
    }

    Ok(ArchiveScan {
        entries,
        texts,
        unsafe_count,
        pak_hits,
        lua_api_hits,
    })
}

fn scan_zip_entry_patterns(
    zip: &mut ZipArchive<File>,
    index: usize,
    patterns: &[&str],
    hits: &mut Vec<String>,
) -> AppResult<()> {
    let max_len = patterns
        .iter()
        .map(|pattern| pattern.len())
        .max()
        .unwrap_or(1);
    let mut entry = zip
        .by_index(index)
        .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
    let mut chunk = vec![0u8; 64 * 1024];
    let mut carry: Vec<u8> = Vec::new();
    loop {
        if patterns
            .iter()
            .all(|pattern| hits.iter().any(|hit| hit == pattern))
        {
            break;
        }
        let read = entry.read(&mut chunk)?;
        if read == 0 {
            break;
        }
        let mut hay = Vec::with_capacity(carry.len() + read);
        hay.extend_from_slice(&carry);
        hay.extend_from_slice(&chunk[..read]);
        hay.make_ascii_lowercase();
        let hay_text = String::from_utf8_lossy(&hay);
        for pattern in patterns {
            if !hits.iter().any(|hit| hit == pattern) && hay_text.contains(pattern) {
                hits.push((*pattern).to_string());
            }
        }
        let keep = max_len.saturating_sub(1);
        if hay.len() > keep {
            carry = hay[hay.len() - keep..].to_vec();
        } else {
            carry = hay;
        }
    }
    Ok(())
}

fn normalize_entry(raw: &str) -> Option<String> {
    let normalized = raw.replace('\\', "/");
    let trimmed = normalized.trim_start_matches("./");
    if trimmed.is_empty() || trimmed.ends_with('/') {
        return None;
    }
    if trimmed.starts_with('/') || trimmed.contains(':') || trimmed.contains('\0') {
        return None;
    }
    let mut parts = Vec::new();
    for segment in trimmed.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        if segment == ".." {
            return None;
        }
        parts.push(segment);
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

fn is_junk_entry(name: &str) -> bool {
    let low = name.to_lowercase();
    if low.starts_with("__macosx/") || low.contains("/__macosx/") {
        return true;
    }
    let base = low.rsplit('/').next().unwrap_or("");
    matches!(base, ".ds_store" | "thumbs.db" | "desktop.ini") || base.starts_with("._")
}

fn extension_lower(name: &str) -> String {
    name.rsplit_once('.')
        .map(|(_, ext)| ext.to_lowercase())
        .unwrap_or_default()
}

fn base_name(name: &str) -> &str {
    name.rsplit('/').next().unwrap_or(name)
}

fn is_doc_entry(name: &str) -> bool {
    let base = base_name(name).to_lowercase();
    let ext = extension_lower(&base);
    let stem = base.rsplit_once('.').map(|(s, _)| s).unwrap_or(&base);
    if stem.starts_with("readme")
        || stem.starts_with("license")
        || stem.starts_with("changelog")
        || stem == "说明"
    {
        return true;
    }
    matches!(
        ext.as_str(),
        "md" | "nfo" | "pdf" | "url" | "html" | "htm" | "rtf"
    )
}

fn is_lua_main(name: &str) -> bool {
    let low = name.to_lowercase();
    low.ends_with("scripts/main.lua") || base_name(&low) == "main.lua"
}

fn has_segment(name: &str, segment: &str) -> bool {
    name.split('/')
        .any(|part| part.eq_ignore_ascii_case(segment))
}

fn embedded_target(path: &str) -> Option<(TargetId, String)> {
    let parts: Vec<&str> = path.split('/').filter(|part| !part.is_empty()).collect();
    let lower: Vec<String> = parts.iter().map(|part| part.to_lowercase()).collect();
    for i in 0..lower.len() {
        if lower[i] == "content" && i + 1 < lower.len() && lower[i + 1] == "paks" {
            let rest = &parts[i + 2..];
            if rest.is_empty() {
                return None;
            }
            let first = rest[0].to_lowercase();
            if first == "interpose_mods" && rest.len() >= 2 {
                return Some((TargetId::InterposeMods, rest[1..].join("/")));
            }
            if first == "logicmods" && rest.len() >= 2 {
                return Some((TargetId::LogicMods, rest[1..].join("/")));
            }
            if first == "~mods" && rest.len() >= 2 {
                return Some((TargetId::PackageMods, rest[1..].join("/")));
            }
            return Some((TargetId::PaksRoot, rest.join("/")));
        }
        if lower[i] == "content" && i + 1 < lower.len() && lower[i + 1] == "movies" {
            let rest = &parts[i + 2..];
            if !rest.is_empty() {
                return Some((TargetId::Movies, rest.join("/")));
            }
        }
        if lower[i] == "binaries" && i + 1 < lower.len() && lower[i + 1] == "win64" {
            let rest = &parts[i + 2..];
            if rest.is_empty() {
                return None;
            }
            if rest.len() >= 3
                && rest[0].eq_ignore_ascii_case("ue4ss")
                && rest[1].eq_ignore_ascii_case("mods")
            {
                return Some((TargetId::Ue4ssMods, rest[2..].join("/")));
            }
            return Some((TargetId::Win64, rest.join("/")));
        }
    }
    None
}

fn normalize_text(raw: &str) -> String {
    raw.to_lowercase()
        .replace("\\_", "_")
        .replace("\\\\", "\\")
        .replace('\\', "/")
}

fn mentions_remove_ue4ss(text: &str) -> bool {
    const KEYS: &[&str] = &[
        "remove",
        "delete",
        "uninstall",
        "disable",
        "移除",
        "删除",
        "卸载",
        "关闭",
    ];
    for (idx, _) in text.match_indices("ue4ss") {
        let before: String = text[..idx]
            .chars()
            .rev()
            .take(120)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        if KEYS.iter().any(|key| before.contains(key)) {
            return true;
        }
    }
    false
}

fn text_targets_paks_root(text: &str) -> bool {
    let needle = "content/paks";
    for (idx, _) in text.match_indices(needle) {
        let rest = &text[idx + needle.len()..];
        let next = rest.chars().next();
        match next {
            None => return true,
            Some(c) if c.is_whitespace() || matches!(c, '"' | '\'' | '`' | ')' | ']') => {
                return true;
            }
            Some('/') => {
                let first = rest[1..].split('/').next().unwrap_or("").to_lowercase();
                if !["interpose_mods", "logicmods", "~mods"].contains(&first.as_str()) {
                    return true;
                }
            }
            Some(_) => {
                // A file directly under Paks, e.g. "content/paks/foo.pak".
                let first = rest.split('/').next().unwrap_or("").to_lowercase();
                if first.ends_with(".pak") {
                    return true;
                }
            }
        }
    }
    false
}

// ─── Classification ──────────────────────────────────────────────────────────

fn has_interpose(root: &Path) -> bool {
    content_paks_dir(root)
        .join("interpose_mods")
        .join("Interpose_P.pak")
        .is_file()
}

fn has_ue4ss(root: &Path) -> bool {
    let win64 = win64_dir(root);
    // A proxy DLL alone is not proof of UE4SS: other mods/tools and leftovers
    // can leave `dwmapi.dll` behind. Require the core DLL as well.
    let has_core =
        win64.join("ue4ss").join("UE4SS.dll").is_file() || win64.join("UE4SS.dll").is_file();
    let has_proxy = KNOWN_LOADER_DLLS
        .iter()
        .any(|dll| win64.join(dll).is_file());
    has_core && has_proxy
}

fn classify(scan: &ArchiveScan, req: &InstallRequest) -> Classification {
    let payload: Vec<&ScannedEntry> = scan
        .entries
        .iter()
        .filter(|entry| !is_doc_entry(&entry.name))
        .collect();
    let paks: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| extension_lower(&entry.name) == "pak")
        .collect();
    let lua: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| extension_lower(&entry.name) == "lua")
        .collect();
    let movies: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| {
            matches!(
                extension_lower(&entry.name).as_str(),
                "mp4" | "mkv" | "webm" | "mov"
            )
        })
        .collect();
    let saves: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| extension_lower(&entry.name) == "sav")
        .collect();
    let exes: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| {
            matches!(
                extension_lower(&entry.name).as_str(),
                "exe" | "msi" | "bat" | "cmd" | "ps1"
            )
        })
        .collect();
    let loader_dlls: Vec<&ScannedEntry> = payload
        .iter()
        .copied()
        .filter(|entry| {
            let base = base_name(&entry.name).to_lowercase();
            KNOWN_LOADER_DLLS.contains(&base.as_str()) || base == "ue4ss.dll"
        })
        .collect();

    let mut text = normalize_text(&req.description);
    for extra in &scan.texts {
        text.push('\n');
        text.push_str(&normalize_text(extra));
    }
    let requirement_text = req.requirements.join(" ").to_lowercase();
    let all_text = format!(
        "{}\n{}\n{}",
        text,
        requirement_text,
        format!("{} {}", req.mod_name, req.file_name).to_lowercase()
    );
    let remove_ue4ss = mentions_remove_ue4ss(&all_text);

    let has_interpose_loader = payload
        .iter()
        .any(|entry| base_name(&entry.name).eq_ignore_ascii_case("Interpose_P.pak"));
    if has_interpose_loader {
        return high_choice(Kind::Interpose, TargetId::InterposeMods);
    }

    // Content-based loader fingerprints: inspect what the mod files actually
    // contain instead of trusting the summary or the archive layout.
    if scan
        .pak_hits
        .iter()
        .any(|hit| hit == "bp_gi_interpose" || hit == "bp_gs_interpose")
    {
        return high_choice(Kind::Interpose, TargetId::InterposeMods);
    }
    if !paks.is_empty()
        && scan.pak_hits.iter().any(|hit| {
            matches!(
                hit.as_str(),
                "z_modloader_p"
                    | "bp_m_modactor"
                    | "f_modloader_modactor"
                    | "f_modloader_datatable"
            )
        })
    {
        return high_choice(Kind::Interpose, TargetId::InterposeMods);
    }
    if !paks.is_empty() && scan.pak_hits.iter().any(|hit| hit == "modactor_c") {
        return high_choice(Kind::LogicMods, TargetId::LogicMods);
    }

    let embedded: Vec<(TargetId, String)> = payload
        .iter()
        .filter_map(|entry| embedded_target(&entry.name))
        .collect();
    let embedded_consistent = if !payload.is_empty() && embedded.len() == payload.len() {
        let first = embedded[0].0;
        if embedded.iter().all(|(target, _)| *target == first) {
            Some(first)
        } else {
            None
        }
    } else {
        None
    };

    if let Some(target) = embedded_consistent {
        if target == TargetId::Win64 {
            if remove_ue4ss {
                return Classification {
                    kind: Kind::StandaloneFramework,
                    confidence: "high",
                    needs_choice: true,
                    custom_allowed: true,
                    choices: vec![TargetId::Win64],
                    recommended: Some(TargetId::Win64),
                };
            }
            let has_core_dll = loader_dlls
                .iter()
                .any(|entry| base_name(&entry.name).eq_ignore_ascii_case("ue4ss.dll"));
            if has_core_dll || all_text.contains("ue4ss") {
                return high_choice(Kind::Ue4ssCore, TargetId::Win64);
            }
            return Classification {
                kind: Kind::StandaloneFramework,
                confidence: "medium",
                needs_choice: true,
                custom_allowed: true,
                choices: vec![TargetId::Win64],
                recommended: Some(TargetId::Win64),
            };
        }
        match target {
            TargetId::InterposeMods => {
                return high_choice(Kind::Interpose, TargetId::InterposeMods)
            }
            TargetId::LogicMods => return high_choice(Kind::LogicMods, TargetId::LogicMods),
            TargetId::PackageMods => return high_choice(Kind::PakMods, TargetId::PackageMods),
            TargetId::PaksRoot => return high_choice(Kind::PakRoot, TargetId::PaksRoot),
            TargetId::Movies => return high_choice(Kind::Movies, TargetId::Movies),
            TargetId::Ue4ssMods => return high_choice(Kind::Ue4ssLua, TargetId::Ue4ssMods),
            TargetId::SaveGames => {
                return Classification {
                    kind: Kind::Save,
                    confidence: "medium",
                    needs_choice: true,
                    custom_allowed: true,
                    choices: vec![TargetId::SaveGames],
                    recommended: Some(TargetId::SaveGames),
                };
            }
            TargetId::Win64 | TargetId::Custom => {}
        }
    }

    let has_ue4ss_layout = payload.iter().any(|entry| {
        let low = entry.name.to_lowercase();
        has_segment(&low, "ue4ss") || low.contains("ue4ss.dll")
    });
    if !loader_dlls.is_empty() || has_ue4ss_layout {
        if remove_ue4ss {
            return Classification {
                kind: Kind::StandaloneFramework,
                confidence: "high",
                needs_choice: true,
                custom_allowed: true,
                choices: vec![TargetId::Win64],
                recommended: Some(TargetId::Win64),
            };
        }
        let has_core_dll = loader_dlls
            .iter()
            .any(|entry| base_name(&entry.name).eq_ignore_ascii_case("ue4ss.dll"));
        if has_core_dll || (has_ue4ss_layout && all_text.contains("ue4ss")) {
            return high_choice(Kind::Ue4ssCore, TargetId::Win64);
        }
        return Classification {
            kind: Kind::StandaloneFramework,
            confidence: "medium",
            needs_choice: true,
            custom_allowed: true,
            choices: vec![TargetId::Win64],
            recommended: Some(TargetId::Win64),
        };
    }

    if !lua.is_empty()
        && (lua.iter().any(|entry| is_lua_main(&entry.name)) || !scan.lua_api_hits.is_empty())
    {
        return high_choice(Kind::Ue4ssLua, TargetId::Ue4ssMods);
    }

    if !saves.is_empty() && paks.is_empty() && lua.is_empty() {
        return Classification {
            kind: Kind::Save,
            confidence: "medium",
            needs_choice: true,
            custom_allowed: true,
            choices: vec![TargetId::SaveGames],
            recommended: Some(TargetId::SaveGames),
        };
    }

    if !movies.is_empty() && paks.is_empty() && lua.is_empty() {
        let explicit = all_text.contains("content/movies")
            || all_text.contains("movies")
            || all_text.contains("eject");
        if explicit {
            return high_choice(Kind::Movies, TargetId::Movies);
        }
        return Classification {
            kind: Kind::Movies,
            confidence: "medium",
            needs_choice: true,
            custom_allowed: true,
            choices: vec![TargetId::Movies],
            recommended: Some(TargetId::Movies),
        };
    }

    if !exes.is_empty()
        && paks.is_empty()
        && lua.is_empty()
        && movies.is_empty()
        && saves.is_empty()
    {
        return Classification {
            kind: Kind::ExternalTool,
            confidence: "medium",
            needs_choice: true,
            custom_allowed: true,
            choices: Vec::new(),
            recommended: None,
        };
    }

    if !paks.is_empty() {
        let mut scores: HashMap<TargetId, i32> = HashMap::new();
        let has_specific =
            text.contains("interpose_mods") || text.contains("logicmods") || text.contains("~mods");
        if text.contains("interpose_mods") {
            *scores.entry(TargetId::InterposeMods).or_insert(0) += 10;
        }
        if text.contains("logicmods") {
            *scores.entry(TargetId::LogicMods).or_insert(0) += 10;
        }
        if text.contains("~mods") {
            *scores.entry(TargetId::PackageMods).or_insert(0) += 10;
        }
        if !has_specific && text_targets_paks_root(&text) {
            *scores.entry(TargetId::PaksRoot).or_insert(0) += 10;
        }
        if requirement_text.contains("interpose") {
            *scores.entry(TargetId::InterposeMods).or_insert(0) += 4;
        }
        if text.contains("interpose") {
            *scores.entry(TargetId::InterposeMods).or_insert(0) += 3;
        }

        let mut ranked: Vec<(TargetId, i32)> = PAK_TARGETS
            .iter()
            .map(|target| (*target, *scores.get(target).unwrap_or(&0)))
            .collect();
        ranked.sort_by_key(|entry| std::cmp::Reverse(entry.1));
        let max_score = ranked[0].1;
        let second = ranked.get(1).map(|(_, score)| *score).unwrap_or(0);
        let top = ranked[0].0;
        let recommended = if max_score > 0 && max_score > second {
            Some(top)
        } else {
            None
        };
        let choices = ranked.iter().map(|(target, _)| *target).collect::<Vec<_>>();

        if max_score >= 10 && max_score - second >= 3 {
            return Classification {
                kind: top_choice_to_kind(top),
                confidence: "high",
                needs_choice: false,
                custom_allowed: false,
                choices: Vec::new(),
                recommended: Some(top),
            };
        }
        return Classification {
            kind: if max_score > 0 {
                top_choice_to_kind(top)
            } else {
                Kind::Unknown
            },
            confidence: if max_score >= 4 { "medium" } else { "low" },
            needs_choice: true,
            custom_allowed: true,
            choices,
            recommended,
        };
    }

    Classification {
        kind: Kind::Unknown,
        confidence: "low",
        needs_choice: true,
        custom_allowed: true,
        choices: Vec::new(),
        recommended: None,
    }
}

fn high_choice(kind: Kind, target: TargetId) -> Classification {
    Classification {
        kind,
        confidence: "high",
        needs_choice: false,
        custom_allowed: false,
        choices: Vec::new(),
        recommended: Some(target),
    }
}

fn target_choice_to_kind(target: TargetId) -> Kind {
    match target {
        TargetId::InterposeMods => Kind::Interpose,
        TargetId::LogicMods => Kind::LogicMods,
        TargetId::PackageMods => Kind::PakMods,
        TargetId::PaksRoot => Kind::PakRoot,
        TargetId::Ue4ssMods => Kind::Ue4ssLua,
        TargetId::Win64 => Kind::Ue4ssCore,
        TargetId::Movies => Kind::Movies,
        TargetId::SaveGames => Kind::Save,
        TargetId::Custom => Kind::Unknown,
    }
}

fn top_choice_to_kind(target: TargetId) -> Kind {
    target_choice_to_kind(target)
}

fn kind_for_choice(target: TargetId, current: Kind) -> Kind {
    match target {
        TargetId::Win64 => {
            if current == Kind::StandaloneFramework {
                Kind::StandaloneFramework
            } else {
                Kind::Ue4ssCore
            }
        }
        TargetId::Custom => current,
        other => target_choice_to_kind(other),
    }
}

// ─── Paths ───────────────────────────────────────────────────────────────────

fn project_dir(root: &Path) -> PathBuf {
    root.join("EscapeTheBackrooms")
}

fn content_paks_dir(root: &Path) -> PathBuf {
    project_dir(root).join("Content").join("Paks")
}

fn content_movies_dir(root: &Path) -> PathBuf {
    project_dir(root).join("Content").join("Movies")
}

fn target_dir_for(root: &Path, target: TargetId) -> AppResult<PathBuf> {
    Ok(match target {
        TargetId::InterposeMods => content_paks_dir(root).join("interpose_mods"),
        TargetId::LogicMods => content_paks_dir(root).join("LogicMods"),
        TargetId::PackageMods => content_paks_dir(root).join("~mods"),
        TargetId::PaksRoot => content_paks_dir(root),
        TargetId::Ue4ssMods => ue4ss_mods_dir(&win64_dir(root)),
        TargetId::Win64 => win64_dir(root),
        TargetId::Movies => content_movies_dir(root),
        TargetId::SaveGames => get_save_games_dir()?,
        TargetId::Custom => return Err(validation("install-custom-dir-missing")),
    })
}

fn validate_custom_dir(root: &Path, raw: &str) -> AppResult<PathBuf> {
    let selected = PathBuf::from(raw);
    if !selected.is_absolute() || !selected.is_dir() {
        return Err(validation("install-custom-dir-invalid"));
    }
    let canonical = fs::canonicalize(&selected)?;
    let project = fs::canonicalize(project_dir(root))?;
    let save = get_save_games_dir()
        .ok()
        .and_then(|dir| fs::canonicalize(dir).ok());
    if canonical.starts_with(&project)
        || save
            .as_ref()
            .map(|save_dir| canonical.starts_with(save_dir))
            .unwrap_or(false)
    {
        Ok(canonical)
    } else {
        Err(validation("install-custom-dir-outside"))
    }
}

fn display_target_label(root: &Path, target: &Path) -> String {
    let project = project_dir(root);
    if let Ok(rel) = target.strip_prefix(&project) {
        if rel.as_os_str().is_empty() {
            return "EscapeTheBackrooms".to_string();
        }
        return rel.to_string_lossy().replace('/', "\\");
    }
    if let Ok(rel) = target.strip_prefix(root) {
        if rel.as_os_str().is_empty() {
            return root
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_else(|| root.to_string_lossy().to_string());
        }
        return rel.to_string_lossy().replace('/', "\\");
    }
    if let Ok(save) = get_save_games_dir() {
        let save_canon = fs::canonicalize(&save).unwrap_or(save);
        if let Ok(rel) = target.strip_prefix(&save_canon) {
            let base = "Saved\\SaveGames";
            return if rel.as_os_str().is_empty() {
                base.to_string()
            } else {
                format!("{base}\\{}", rel.to_string_lossy().replace('/', "\\"))
            };
        }
    }
    path_to_string(target)
}

fn sanitize_rel_dest(raw: &str) -> Option<String> {
    let normalized = raw.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') {
        return None;
    }
    let mut parts = Vec::new();
    for segment in normalized.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        if segment == ".." || segment.contains('\0') {
            return None;
        }
        parts.push(segment);
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

fn join_rel(base: &Path, rel: &str) -> PathBuf {
    let mut path = base.to_path_buf();
    for segment in rel.split('/') {
        if !segment.is_empty() {
            path.push(segment);
        }
    }
    path
}

fn sanitize_folder_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .filter(|ch| {
            !ch.is_control() && !matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches('.').trim();
    if trimmed.is_empty() {
        "Mod".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn strip_repeated_project_prefix(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();
    let mut start = 0usize;
    while start < parts.len() {
        let low = parts[start].to_lowercase();
        if low == "escapethebackrooms" || low == "escape the backrooms" {
            start += 1;
        } else {
            break;
        }
    }
    if start == 0 {
        path.to_string()
    } else {
        parts[start..].join("/")
    }
}

// ─── Payload planning ────────────────────────────────────────────────────────

#[derive(Debug, Clone)]
struct ResolvedFile {
    source: String,
    dest: String,
    size: u64,
}

fn plan_files_for_target(
    scan: &ArchiveScan,
    target: TargetId,
    kind: Kind,
    mod_name: &str,
) -> AppResult<(Vec<ResolvedFile>, Vec<String>, Vec<String>)> {
    let mut warnings = Vec::new();
    if target == TargetId::Custom {
        return plan_files_for_custom(scan, kind, mod_name);
    }
    let mut files = Vec::new();
    let mut mods_txt_names = Vec::new();

    match target {
        TargetId::InterposeMods
        | TargetId::LogicMods
        | TargetId::PackageMods
        | TargetId::PaksRoot => {
            for entry in scan
                .entries
                .iter()
                .filter(|entry| extension_lower(&entry.name) == "pak")
            {
                let dest = embedded_target(&entry.name)
                    .map(|(_, rel)| rel)
                    .unwrap_or_else(|| base_name(&entry.name).to_string());
                // Pak files are flat inside their target folder.
                let dest = base_name(&dest).to_string();
                let Some(dest) = sanitize_rel_dest(&dest) else {
                    continue;
                };
                files.push(ResolvedFile {
                    source: entry.name.clone(),
                    dest,
                    size: entry.size,
                });
            }
        }
        TargetId::Movies => {
            for entry in scan.entries.iter().filter(|entry| {
                matches!(
                    extension_lower(&entry.name).as_str(),
                    "mp4" | "mkv" | "webm" | "mov"
                )
            }) {
                let dest = embedded_target(&entry.name)
                    .map(|(_, rel)| rel)
                    .unwrap_or_else(|| base_name(&entry.name).to_string());
                let dest = base_name(&dest).to_string();
                let Some(dest) = sanitize_rel_dest(&dest) else {
                    continue;
                };
                files.push(ResolvedFile {
                    source: entry.name.clone(),
                    dest,
                    size: entry.size,
                });
            }
        }
        TargetId::Ue4ssMods => {
            let payload: Vec<&ScannedEntry> = scan
                .entries
                .iter()
                .filter(|entry| !is_doc_entry(&entry.name))
                .collect();
            if payload.is_empty() {
                return Ok((files, mods_txt_names, warnings));
            }
            let all_embedded = payload.iter().all(|entry| {
                matches!(embedded_target(&entry.name), Some((TargetId::Ue4ssMods, _)))
            });
            if all_embedded {
                for entry in &payload {
                    let (_, rel) = embedded_target(&entry.name).unwrap();
                    let Some(dest) = sanitize_rel_dest(&rel) else {
                        continue;
                    };
                    files.push(ResolvedFile {
                        source: entry.name.clone(),
                        dest,
                        size: entry.size,
                    });
                }
                mods_txt_names = lua_mod_names(&files);
            } else {
                let mut rels: Vec<(String, String, u64)> = payload
                    .iter()
                    .map(|entry| {
                        (
                            entry.name.clone(),
                            strip_repeated_project_prefix(&entry.name),
                            entry.size,
                        )
                    })
                    .collect();
                rels = strip_leading_segments(rels, &["ue4ss", "mods"]);
                rels = strip_leading_segments(rels, &["mods"]);

                let has_root_file = rels.iter().any(|(_, rel, _)| !rel.contains('/'));
                let has_scripts_root = rels.iter().any(|(_, rel, _)| {
                    rel.split('/')
                        .next()
                        .map(|part| part.eq_ignore_ascii_case("scripts"))
                        .unwrap_or(false)
                });
                if has_root_file || has_scripts_root {
                    let folder = sanitize_folder_name(mod_name);
                    for (source, rel, size) in rels {
                        let dest = sanitize_rel_dest(&format!("{folder}/{rel}"));
                        let Some(dest) = dest else { continue };
                        files.push(ResolvedFile { source, dest, size });
                    }
                    if files
                        .iter()
                        .any(|file| file.dest.to_lowercase().ends_with("main.lua"))
                    {
                        mods_txt_names.push(folder);
                    }
                } else {
                    for (source, rel, size) in rels {
                        let Some(dest) = sanitize_rel_dest(&rel) else {
                            continue;
                        };
                        files.push(ResolvedFile { source, dest, size });
                    }
                    mods_txt_names = lua_mod_names(&files);
                }
            }
        }
        TargetId::Win64 => {
            let payload: Vec<&ScannedEntry> = scan
                .entries
                .iter()
                .filter(|entry| !is_doc_entry(&entry.name))
                .collect();
            let mut rels: Vec<(String, String, u64)> = payload
                .iter()
                .map(|entry| {
                    let rel = embedded_target(&entry.name)
                        .filter(|(target, _)| *target == TargetId::Win64)
                        .map(|(_, rel)| rel)
                        .unwrap_or_else(|| strip_repeated_project_prefix(&entry.name));
                    (entry.name.clone(), rel, entry.size)
                })
                .collect();
            rels = strip_single_wrapper(rels, &["ue4ss", "content", "binaries", "scripts"]);
            for (source, rel, size) in rels {
                let Some(dest) = sanitize_rel_dest(&rel) else {
                    continue;
                };
                files.push(ResolvedFile { source, dest, size });
            }
        }
        TargetId::SaveGames => {
            for entry in scan
                .entries
                .iter()
                .filter(|entry| extension_lower(&entry.name) == "sav")
            {
                let rel = save_relative(&entry.name);
                let Some(dest) = sanitize_rel_dest(&rel) else {
                    continue;
                };
                files.push(ResolvedFile {
                    source: entry.name.clone(),
                    dest,
                    size: entry.size,
                });
            }
        }
        TargetId::Custom => {}
    }

    if files.is_empty() {
        warnings.push("empty-payload".to_string());
    }
    dedup_destinations(&mut files)?;
    Ok((files, mods_txt_names, warnings))
}

fn plan_files_for_custom(
    scan: &ArchiveScan,
    kind: Kind,
    _mod_name: &str,
) -> AppResult<(Vec<ResolvedFile>, Vec<String>, Vec<String>)> {
    let mut warnings = Vec::new();
    let payload_all: Vec<&ScannedEntry> = scan
        .entries
        .iter()
        .filter(|entry| !is_doc_entry(&entry.name))
        .collect();
    let selected: Vec<&ScannedEntry> = match kind {
        Kind::Save => payload_all
            .iter()
            .copied()
            .filter(|entry| extension_lower(&entry.name) == "sav")
            .collect(),
        Kind::Movies => payload_all
            .iter()
            .copied()
            .filter(|entry| {
                matches!(
                    extension_lower(&entry.name).as_str(),
                    "mp4" | "mkv" | "webm" | "mov"
                )
            })
            .collect(),
        Kind::Interpose | Kind::LogicMods | Kind::PakMods | Kind::PakRoot => {
            let paks: Vec<&ScannedEntry> = payload_all
                .iter()
                .copied()
                .filter(|entry| extension_lower(&entry.name) == "pak")
                .collect();
            if paks.is_empty() {
                payload_all
            } else {
                paks
            }
        }
        Kind::Unknown => {
            let paks: Vec<&ScannedEntry> = payload_all
                .iter()
                .copied()
                .filter(|entry| extension_lower(&entry.name) == "pak")
                .collect();
            if paks.is_empty() {
                payload_all
            } else {
                paks
            }
        }
        _ => payload_all,
    };
    let mut rels: Vec<(String, String, u64)> = selected
        .into_iter()
        .map(|entry| {
            (
                entry.name.clone(),
                strip_repeated_project_prefix(&entry.name),
                entry.size,
            )
        })
        .collect();
    rels = strip_leading_savegames(rels);
    rels = strip_single_wrapper(
        rels,
        &[
            "content", "binaries", "ue4ss", "scripts", "mods", "saved", "engine",
        ],
    );
    let mut files = Vec::new();
    for (source, rel, size) in rels {
        let Some(dest) = sanitize_rel_dest(&rel) else {
            continue;
        };
        files.push(ResolvedFile { source, dest, size });
    }
    if files.is_empty() {
        warnings.push("empty-payload".to_string());
    }
    dedup_destinations(&mut files)?;
    Ok((files, Vec::new(), warnings))
}

fn dedup_destinations(files: &mut Vec<ResolvedFile>) -> AppResult<()> {
    let mut seen = HashSet::new();
    files.retain(|file| seen.insert(file.dest.to_lowercase()));
    if files.iter().any(|file| {
        let lower = file.dest.to_lowercase();
        lower.is_empty() || lower.contains("..") || lower.starts_with('/')
    }) {
        return Err(validation("install-archive-layout-conflict"));
    }
    Ok(())
}

fn lua_mod_names(files: &[ResolvedFile]) -> Vec<String> {
    let mut names = Vec::new();
    for file in files {
        let low = file.dest.to_lowercase();
        let Some((folder, rest)) = low.split_once('/') else {
            continue;
        };
        if (rest == "scripts/main.lua" || rest == "main.lua" || rest.starts_with("scripts/"))
            && !names
                .iter()
                .any(|name: &String| name.eq_ignore_ascii_case(folder))
        {
            // Preserve the original casing from the destination path.
            let original = file
                .dest
                .split_once('/')
                .map(|(part, _)| part.to_string())
                .unwrap_or_else(|| folder.to_string());
            names.push(original);
        }
    }
    names
}

fn strip_leading_segments(
    rels: Vec<(String, String, u64)>,
    prefix: &[&str],
) -> Vec<(String, String, u64)> {
    if rels.is_empty() {
        return rels;
    }
    let all_match = rels.iter().all(|(_, rel, _)| {
        let parts: Vec<&str> = rel.split('/').collect();
        if parts.len() <= prefix.len() {
            return false;
        }
        prefix
            .iter()
            .enumerate()
            .all(|(i, expected)| parts[i].eq_ignore_ascii_case(expected))
    });
    if !all_match {
        return rels;
    }
    rels.into_iter()
        .map(|(source, rel, size)| {
            let parts: Vec<&str> = rel.split('/').collect();
            (source, parts[prefix.len()..].join("/"), size)
        })
        .collect()
}

fn strip_single_wrapper(
    rels: Vec<(String, String, u64)>,
    avoid_names: &[&str],
) -> Vec<(String, String, u64)> {
    let Some(first) = rels.first() else {
        return rels;
    };
    let Some((wrapper, _)) = first.1.split_once('/') else {
        return rels;
    };
    let wrapper_low = wrapper.to_lowercase();
    if avoid_names
        .iter()
        .any(|name| wrapper_low == name.to_lowercase())
    {
        return rels;
    }
    let all_under_wrapper = rels.iter().all(|(_, rel, _)| {
        rel.split_once('/')
            .map(|(dir, _)| dir.eq_ignore_ascii_case(wrapper))
            .unwrap_or(false)
    });
    if !all_under_wrapper {
        return rels;
    }
    rels.into_iter()
        .map(|(source, rel, size)| {
            let rest = rel.split_once('/').map(|(_, rest)| rest).unwrap_or("");
            (source, rest.to_string(), size)
        })
        .collect()
}

fn save_relative(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();
    if let Some(index) = parts
        .iter()
        .position(|part| part.eq_ignore_ascii_case("savegames"))
    {
        if index + 1 < parts.len() {
            return parts[index + 1..].join("/");
        }
    }
    base_name(path).to_string()
}

fn strip_leading_savegames(rels: Vec<(String, String, u64)>) -> Vec<(String, String, u64)> {
    strip_leading_segments(rels, &["savegames"])
}

// ─── Manifests ───────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
struct InstalledFile {
    /// Forward-slash relative path under `target_root`.
    path: String,
    /// Absolute path of the backed-up original file, when one existed.
    backup: Option<String>,
    size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ModsTxtChange {
    name: String,
    /// Previous 0/1 value, or None when the line did not exist.
    previous: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct InstallManifest {
    version: u32,
    mod_id: i64,
    mod_name: String,
    kind: String,
    target_id: String,
    target_root: String,
    #[serde(default)]
    target_label: String,
    mod_file_name: String,
    installed_at: i64,
    files: Vec<InstalledFile>,
    mods_txt: Vec<ModsTxtChange>,
    created_dirs: Vec<String>,
}

impl InstallManifest {
    fn target_root_path(&self) -> PathBuf {
        PathBuf::from(&self.target_root)
    }

    fn owns(&self, target_root: &Path, rel: &str) -> bool {
        norm_path_key(&self.target_root_path()).eq_ignore_ascii_case(&norm_path_key(target_root))
            && self
                .files
                .iter()
                .any(|file| file.path.eq_ignore_ascii_case(rel))
    }
}

fn app_data_dir(app: &AppHandle) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::General(format!("install-path: {e}")))?;
    if !dir.exists() {
        fs::create_dir_all(&dir)?;
    }
    Ok(dir)
}

fn load_manifest(manifest_dir: &Path, mod_id: i64) -> Option<InstallManifest> {
    let path = manifest_dir.join(format!("{mod_id}.json"));
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn load_all_manifests(manifest_dir: &Path) -> Vec<InstallManifest> {
    let Ok(read_dir) = fs::read_dir(manifest_dir) else {
        return Vec::new();
    };
    let mut manifests = Vec::new();
    for entry in read_dir.flatten() {
        if entry.path().extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        if let Ok(text) = fs::read_to_string(entry.path()) {
            if let Ok(manifest) = serde_json::from_str::<InstallManifest>(&text) {
                manifests.push(manifest);
            }
        }
    }
    manifests
}

fn norm_path_key(path: &Path) -> String {
    path_to_string(path)
        .trim_end_matches('\\')
        .trim_end_matches('/')
        .replace('/', "\\")
        .to_lowercase()
}

// ─── Build plan ──────────────────────────────────────────────────────────────

struct InternalPlan {
    public: ModInstallPlan,
    target_root: Option<PathBuf>,
    files: Vec<ResolvedFile>,
    mods_txt_names: Vec<String>,
}

fn build_plan(
    manifest_dir: &Path,
    req: &InstallRequest,
    override_target: Option<&str>,
    override_custom_dir: Option<&str>,
) -> AppResult<InternalPlan> {
    let root_input = PathBuf::from(&req.game_root);
    if !is_valid_game_root(&root_input) {
        return Err(validation("invalid-game-root"));
    }
    let root = fs::canonicalize(&root_input).unwrap_or(root_input);
    let archive_path = PathBuf::from(&req.archive_path);
    let scan = inspect_archive(&archive_path)?;
    let mut classification = classify(&scan, req);

    let mut selected: Option<TargetId> = None;
    let mut target_root: Option<PathBuf> = None;
    let mut target_label: Option<String> = None;

    if let Some(requested) = override_target {
        let target =
            TargetId::from_id(requested).ok_or_else(|| validation("install-invalid-target"))?;
        if target == TargetId::Custom {
            if !classification.custom_allowed {
                return Err(validation("install-custom-not-allowed"));
            }
            let custom_raw = override_custom_dir
                .or(req.custom_dir.as_deref())
                .ok_or_else(|| validation("install-custom-dir-missing"))?;
            let custom_path = validate_custom_dir(&root, custom_raw)?;
            selected = Some(TargetId::Custom);
            target_label = Some(display_target_label(&root, &custom_path));
            target_root = Some(custom_path);
        } else {
            let allowed = if classification.needs_choice {
                classification.choices.contains(&target)
            } else {
                classification.recommended == Some(target)
            };
            if !allowed {
                return Err(validation("install-invalid-target"));
            }
            let dir = target_dir_for(&root, target)?;
            selected = Some(target);
            target_label = Some(target.label().to_string());
            target_root = Some(dir);
            classification.kind = kind_for_choice(target, classification.kind);
        }
    } else if let Some(recommended) = classification.recommended {
        let dir = target_dir_for(&root, recommended)?;
        selected = Some(recommended);
        target_label = Some(if recommended == TargetId::Custom {
            String::new()
        } else {
            recommended.label().to_string()
        });
        target_root = Some(dir);
    }

    let mut choices = Vec::new();
    for choice in &classification.choices {
        if *choice == TargetId::Custom {
            continue;
        }
        let dir = target_dir_for(&root, *choice)?;
        choices.push(InstallTargetChoice {
            id: choice.id().to_string(),
            label: choice.label().to_string(),
            dir: path_to_string(&dir),
            recommended: selected == Some(*choice),
        });
    }

    let payload_entries: Vec<&ScannedEntry> = scan
        .entries
        .iter()
        .filter(|entry| !is_doc_entry(&entry.name))
        .collect();
    let payload_count = payload_entries.len();
    let payload_bytes: u64 = payload_entries.iter().map(|entry| entry.size).sum();

    let (files, mods_txt_names, mut warnings) = match selected {
        Some(target) => plan_files_for_target(&scan, target, classification.kind, &req.mod_name)?,
        None => (Vec::new(), Vec::new(), Vec::new()),
    };

    let installing_interpose_loader = files
        .iter()
        .any(|file| base_name(&file.dest).eq_ignore_ascii_case("Interpose_P.pak"))
        || scan
            .pak_hits
            .iter()
            .any(|hit| hit == "bp_gi_interpose" || hit == "bp_gs_interpose");
    let mut required_loaders = Vec::new();
    let mut missing_loaders = Vec::new();
    if let Some(target) = selected {
        match target {
            TargetId::InterposeMods if !installing_interpose_loader => {
                required_loaders.push("interpose".to_string());
                if !has_interpose(&root) {
                    missing_loaders.push("interpose".to_string());
                }
            }
            TargetId::LogicMods => {
                required_loaders.push("ue4ss_or_interpose".to_string());
                if !has_ue4ss(&root) && !has_interpose(&root) {
                    missing_loaders.push("ue4ss_or_interpose".to_string());
                }
            }
            TargetId::Ue4ssMods => {
                required_loaders.push("ue4ss".to_string());
                if !has_ue4ss(&root) {
                    missing_loaders.push("ue4ss".to_string());
                }
            }
            _ => {}
        }
    }

    let mut conflicts = Vec::new();
    if let (Some(dir), true) = (&target_root, !files.is_empty()) {
        let old = load_manifest(manifest_dir, req.mod_id);
        let others = load_all_manifests(manifest_dir)
            .into_iter()
            .filter(|manifest| manifest.mod_id != req.mod_id)
            .collect::<Vec<_>>();
        for file in &files {
            let dest_abs = join_rel(dir, &file.dest);
            if !dest_abs.is_file() {
                continue;
            }
            let owned_by_self = old
                .as_ref()
                .map(|manifest| manifest.owns(dir, &file.dest))
                .unwrap_or(false);
            if owned_by_self {
                continue;
            }
            let owner = others
                .iter()
                .find(|manifest| manifest.owns(dir, &file.dest))
                .map(|manifest| manifest.mod_name.clone());
            conflicts.push(InstallConflict {
                path: file.dest.clone(),
                owner,
            });
        }
    }

    if scan.unsafe_count > 0 {
        warnings.push("unsafe-entries-skipped".to_string());
    }
    if classification.kind == Kind::StandaloneFramework && has_ue4ss(&root) {
        warnings.push("ue4ss-conflict".to_string());
    }
    if selected.is_some() && files.is_empty() && !warnings.iter().any(|w| w == "empty-payload") {
        warnings.push("empty-payload".to_string());
    }

    let game_running = is_game_running();
    let file_count = if selected.is_some() {
        files.len()
    } else {
        payload_count
    };
    let total_bytes = if selected.is_some() {
        files.iter().map(|file| file.size).sum()
    } else {
        payload_bytes
    };
    let can_install =
        selected.is_some() && !files.is_empty() && missing_loaders.is_empty() && !game_running;
    let needs_confirm =
        !conflicts.is_empty() || warnings.iter().any(|warning| warning == "ue4ss-conflict");

    let public = ModInstallPlan {
        kind: classification.kind.as_str().to_string(),
        confidence: classification.confidence.to_string(),
        target_id: selected.map(|target| target.id().to_string()),
        target_label,
        target_dir: target_root.as_ref().map(|dir| path_to_string(dir)),
        choices,
        files: files
            .iter()
            .map(|file| PlannedFile {
                source: file.source.clone(),
                dest: file.dest.clone(),
                size: file.size,
            })
            .collect(),
        file_count,
        total_bytes,
        required_loaders,
        missing_loaders,
        conflicts,
        warnings,
        needs_choice: classification.needs_choice,
        needs_confirm,
        can_install,
        custom_allowed: classification.custom_allowed,
        mods_txt_names: mods_txt_names.clone(),
        game_running,
    };

    Ok(InternalPlan {
        public,
        target_root,
        files,
        mods_txt_names,
    })
}

fn is_game_running() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt as _;
        let output = std::process::Command::new("tasklist")
            .args(["/FI", "IMAGENAME eq Backrooms-Win64-Shipping.exe", "/NH"])
            .creation_flags(0x0800_0000)
            .output();
        match output {
            Ok(output) => String::from_utf8_lossy(&output.stdout)
                .to_lowercase()
                .contains("backrooms-win64-shipping.exe"),
            Err(_) => false,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

// ─── Commands: plan / apply / uninstall ──────────────────────────────────────

#[tauri::command]
pub async fn plan_mod_install(
    app: AppHandle,
    request: InstallRequest,
) -> AppResult<ModInstallPlan> {
    let target = request.target_id.clone();
    let custom = request.custom_dir.clone();
    let manifest_dir = app_data_dir(&app)?.join(MANIFEST_DIR);
    tokio::task::spawn_blocking(move || {
        let plan = build_plan(
            &manifest_dir,
            &request,
            target.as_deref(),
            custom.as_deref(),
        )?;
        Ok(plan.public)
    })
    .await
    .map_err(|e| AppError::General(format!("install task cancelled: {e}")))?
}

#[tauri::command]
pub async fn apply_mod_install(
    app: AppHandle,
    request: InstallRequest,
) -> AppResult<ModInstallResult> {
    let data_dir = app_data_dir(&app)?;
    let manifest_dir = data_dir.join(MANIFEST_DIR);
    let backup_base = data_dir.join(BACKUP_DIR);
    tokio::task::spawn_blocking(move || {
        apply_install_blocking(&manifest_dir, &backup_base, &request)
    })
    .await
    .map_err(|e| AppError::General(format!("install task cancelled: {e}")))?
}

#[tauri::command]
pub async fn uninstall_mod(
    app: AppHandle,
    request: UninstallModRequest,
) -> AppResult<ModUninstallResult> {
    let manifest_dir = app_data_dir(&app)?.join(MANIFEST_DIR);
    tokio::task::spawn_blocking(move || uninstall_mod_blocking(&manifest_dir, &request))
        .await
        .map_err(|e| AppError::General(format!("uninstall task cancelled: {e}")))?
}

#[tauri::command]
pub async fn list_installed_mods(app: AppHandle) -> AppResult<Vec<InstalledModSummary>> {
    let manifest_dir = app_data_dir(&app)?.join(MANIFEST_DIR);
    tokio::task::spawn_blocking(move || {
        Ok(load_all_manifests(&manifest_dir)
            .into_iter()
            .map(|manifest| InstalledModSummary {
                mod_id: manifest.mod_id,
                mod_name: manifest.mod_name,
                target_label: manifest.target_label,
                kind: manifest.kind,
            })
            .collect())
    })
    .await
    .map_err(|e| AppError::General(format!("install task cancelled: {e}")))?
}

// ─── Apply / uninstall implementation ────────────────────────────────────────

fn apply_install_blocking(
    manifest_dir: &Path,
    backup_base: &Path,
    req: &InstallRequest,
) -> AppResult<ModInstallResult> {
    let target_override = req.target_id.clone();
    let custom_override = req.custom_dir.clone();
    let internal = build_plan(
        manifest_dir,
        req,
        target_override.as_deref(),
        custom_override.as_deref(),
    )?;
    let plan = &internal.public;

    if plan.game_running {
        return Err(validation("install-game-running"));
    }
    if !plan.missing_loaders.is_empty() {
        if plan.missing_loaders.iter().any(|name| name == "interpose") {
            return Err(validation("install-missing-interpose"));
        }
        return Err(validation("install-missing-ue4ss"));
    }
    let Some(target_id) = plan.target_id.as_deref() else {
        return Err(validation("install-needs-target"));
    };
    if !plan.can_install {
        if plan.files.is_empty() {
            return Err(validation("install-empty-archive"));
        }
        return Err(validation("install-not-ready"));
    }
    if plan.needs_confirm && !req.allow_overwrite {
        return Err(validation("install-conflict"));
    }
    let Some(target_root) = internal.target_root.clone() else {
        return Err(validation("install-needs-target"));
    };
    ensure_target_inside_allowed(&req.game_root, &target_root)?;

    let archive_path = PathBuf::from(&req.archive_path);
    if !archive_path.is_file() {
        return Err(validation("install-archive-missing"));
    }

    let staging = std::env::temp_dir().join(format!("etb-sm-install-{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&staging)?;
    let result = apply_with_staging(
        manifest_dir,
        backup_base,
        req,
        &internal,
        target_id,
        &target_root,
        &archive_path,
        &staging,
    );
    fs::remove_dir_all(&staging).ok();
    result
}

fn ensure_target_inside_allowed(game_root: &str, target_root: &Path) -> AppResult<()> {
    let root_input = PathBuf::from(game_root);
    if !is_valid_game_root(&root_input) {
        return Err(validation("invalid-game-root"));
    }
    let root = fs::canonicalize(&root_input).unwrap_or(root_input);
    let project = fs::canonicalize(project_dir(&root))?;
    let save = get_save_games_dir()
        .ok()
        .and_then(|dir| fs::canonicalize(dir).ok());
    let target_exists = target_root.exists();
    let canonical_target = if target_exists {
        fs::canonicalize(target_root)?
    } else {
        target_root.to_path_buf()
    };
    let inside_project =
        canonical_target.starts_with(&project) || target_root.starts_with(project_dir(&root));
    let inside_save = save
        .as_ref()
        .map(|save_dir| canonical_target.starts_with(save_dir) || target_root.starts_with(save_dir))
        .unwrap_or(false)
        || get_save_games_dir()
            .map(|save_dir| target_root.starts_with(save_dir))
            .unwrap_or(false);
    if inside_project || inside_save {
        Ok(())
    } else {
        Err(validation("install-custom-dir-outside"))
    }
}

#[allow(clippy::too_many_arguments)]
fn apply_with_staging(
    manifest_dir: &Path,
    backup_base: &Path,
    req: &InstallRequest,
    internal: &InternalPlan,
    target_id: &str,
    target_root: &Path,
    archive_path: &Path,
    staging: &Path,
) -> AppResult<ModInstallResult> {
    let files = &internal.files;
    if files.is_empty() {
        return Err(validation("install-empty-archive"));
    }
    extract_planned_files(archive_path, files, staging)?;

    let old_manifest = load_manifest(manifest_dir, req.mod_id);
    let timestamp = Utc::now().timestamp();
    let backup_root = backup_base
        .join(req.mod_id.to_string())
        .join(format!("{timestamp}-{}", uuid::Uuid::new_v4()));
    let same_target = old_manifest
        .as_ref()
        .map(|manifest| {
            norm_path_key(&manifest.target_root_path())
                .eq_ignore_ascii_case(&norm_path_key(target_root))
        })
        .unwrap_or(false);
    let old_map: HashMap<String, InstalledFile> = if same_target {
        old_manifest
            .as_ref()
            .map(|manifest| {
                manifest
                    .files
                    .iter()
                    .map(|file| (file.path.to_lowercase(), file.clone()))
                    .collect()
            })
            .unwrap_or_default()
    } else {
        HashMap::new()
    };

    let mut installed_files = Vec::with_capacity(files.len());
    // Only inherit created dirs when reinstalling into the same target root.
    // Otherwise uninstall would try to remove directories created under the
    // old target from the new one.
    let mut created_dirs = if same_target {
        old_manifest
            .as_ref()
            .map(|manifest| manifest.created_dirs.clone())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let mut created_seen: HashSet<String> =
        created_dirs.iter().map(|dir| dir.to_lowercase()).collect();

    for file in files {
        let rel_key = file.dest.to_lowercase();
        let dest_abs = join_rel(target_root, &file.dest);
        let mut backup: Option<String> = None;
        if let Some(old) = old_map.get(&rel_key) {
            if let Some(old_backup) = &old.backup {
                if Path::new(old_backup).is_file() {
                    backup = Some(old_backup.clone());
                }
            }
        }
        if backup.is_none() && dest_abs.is_file() {
            let owned_by_old = old_manifest
                .as_ref()
                .map(|manifest| manifest.owns(target_root, &file.dest))
                .unwrap_or(false);
            if !owned_by_old {
                let backup_path = join_rel(&backup_root, &file.dest);
                if let Some(parent) = backup_path.parent() {
                    fs::create_dir_all(parent)?;
                }
                fs::copy(&dest_abs, &backup_path)?;
                backup = Some(path_to_string(&backup_path));
            }
        }
        installed_files.push(InstalledFile {
            path: file.dest.clone(),
            backup,
            size: file.size,
        });
        let parent_rel = file.dest.rsplit_once('/').map(|(parent, _)| parent);
        if let Some(parent_rel) = parent_rel {
            let mut acc = String::new();
            for segment in parent_rel.split('/') {
                if !acc.is_empty() {
                    acc.push('/');
                }
                acc.push_str(segment);
                let dir_abs = join_rel(target_root, &acc);
                if !dir_abs.exists() && created_seen.insert(acc.to_lowercase()) {
                    created_dirs.push(acc.clone());
                }
            }
        }
    }

    let mut copied: Vec<InstalledFile> = Vec::new();
    let copy_result = (|| -> AppResult<()> {
        for file in &installed_files {
            let staged = join_rel(staging, &file.path);
            let dest = join_rel(target_root, &file.path);
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(&staged, &dest)
                .map_err(|e| AppError::Io(format!("Failed to install {}: {e}", dest.display())))?;
            copied.push(file.clone());
        }
        Ok(())
    })();

    if let Err(err) = copy_result {
        rollback_copied(&copied, target_root);
        return Err(err);
    }

    let mods_dir = ue4ss_mods_dir(&win64_dir(Path::new(&req.game_root)));
    let mut mods_txt_changes = Vec::new();
    for name in &internal.mods_txt_names {
        let existing_previous = old_manifest
            .as_ref()
            .and_then(|manifest| {
                manifest
                    .mods_txt
                    .iter()
                    .find(|change| change.name.eq_ignore_ascii_case(name))
            })
            .cloned();
        if let Some(previous) = existing_previous {
            mods_txt_changes.push(previous);
            let _ = update_mods_txt(&mods_dir, name, Some(true));
            continue;
        }
        let current = read_mods_txt_value(&mods_dir, name);
        if current == Some(1) {
            continue;
        }
        if let Err(err) = update_mods_txt(&mods_dir, name, Some(true)) {
            rollback_copied(&copied, target_root);
            for change in &mods_txt_changes {
                restore_mods_txt_change(&mods_dir, change);
            }
            return Err(err);
        }
        mods_txt_changes.push(ModsTxtChange {
            name: name.clone(),
            previous: current,
        });
    }

    // Remove/restore files from an older version that are no longer part of this install.
    if let Some(old) = &old_manifest {
        let old_root = old.target_root_path();
        let new_keys: HashSet<String> = installed_files
            .iter()
            .map(|file| file.path.to_lowercase())
            .collect();
        for old_file in &old.files {
            if same_target && new_keys.contains(&old_file.path.to_lowercase()) {
                continue;
            }
            let dest = join_rel(&old_root, &old_file.path);
            if let Some(backup) = &old_file.backup {
                if Path::new(backup).is_file() {
                    if let Some(parent) = dest.parent() {
                        let _ = fs::create_dir_all(parent);
                    }
                    let _ = fs::copy(backup, &dest);
                    continue;
                }
            }
            let _ = fs::remove_file(&dest);
        }
        for old_change in &old.mods_txt {
            if !internal
                .mods_txt_names
                .iter()
                .any(|name| name.eq_ignore_ascii_case(&old_change.name))
            {
                restore_mods_txt_change(&mods_dir, old_change);
            }
        }
    }

    let manifest = InstallManifest {
        version: MANIFEST_VERSION,
        mod_id: req.mod_id,
        mod_name: req.mod_name.clone(),
        kind: internal.public.kind.clone(),
        target_id: target_id.to_string(),
        target_root: path_to_string(target_root),
        target_label: internal.public.target_label.clone().unwrap_or_default(),
        mod_file_name: req.file_name.clone(),
        installed_at: timestamp,
        files: installed_files,
        mods_txt: mods_txt_changes,
        created_dirs,
    };
    fs::create_dir_all(manifest_dir)?;
    fs::write(
        manifest_dir.join(format!("{}.json", req.mod_id)),
        serde_json::to_vec_pretty(&manifest)?,
    )?;

    Ok(ModInstallResult {
        mod_id: req.mod_id,
        mod_name: req.mod_name.clone(),
        kind: internal.public.kind.clone(),
        target_id: target_id.to_string(),
        target_label: internal.public.target_label.clone().unwrap_or_default(),
        file_count: manifest.files.len(),
        mods_txt_names: internal.mods_txt_names.clone(),
    })
}

fn extract_planned_files(
    archive_path: &Path,
    files: &[ResolvedFile],
    staging: &Path,
) -> AppResult<()> {
    let file = File::open(archive_path)?;
    let mut zip = ZipArchive::new(file).map_err(|_| validation("install-unsupported-archive"))?;
    let mut wanted: HashMap<String, &ResolvedFile> = files
        .iter()
        .map(|file| (file.source.to_lowercase(), file))
        .collect();
    for index in 0..zip.len() {
        let (raw_name, is_dir) = {
            let entry = zip
                .by_index(index)
                .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
            (entry.name().to_string(), entry.is_dir())
        };
        if is_dir || raw_name.ends_with('/') || raw_name.ends_with('\\') {
            continue;
        }
        let Some(name) = normalize_entry(&raw_name) else {
            continue;
        };
        let Some(plan) = wanted.remove(&name.to_lowercase()) else {
            continue;
        };
        let Some(dest_rel) = sanitize_rel_dest(&plan.dest) else {
            return Err(validation("install-archive-layout-conflict"));
        };
        let out_path = join_rel(staging, &dest_rel);
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut out = File::create(&out_path)?;
        let mut entry = zip
            .by_index(index)
            .map_err(|e| AppError::Parse(format!("zip entry {index}: {e}")))?;
        std::io::copy(&mut entry, &mut out)?;
    }
    if !wanted.is_empty() {
        return Err(validation("install-archive-changed"));
    }
    Ok(())
}

fn rollback_copied(copied: &[InstalledFile], target_root: &Path) {
    for file in copied {
        let dest = join_rel(target_root, &file.path);
        if let Some(backup) = &file.backup {
            if Path::new(backup).is_file() {
                let _ = fs::copy(backup, &dest);
                continue;
            }
        }
        let _ = fs::remove_file(&dest);
    }
}

fn restore_mods_txt_change(mods_dir: &Path, change: &ModsTxtChange) {
    let result = match change.previous {
        Some(1) => update_mods_txt(mods_dir, &change.name, Some(true)),
        Some(_) => update_mods_txt(mods_dir, &change.name, Some(false)),
        None => update_mods_txt(mods_dir, &change.name, None),
    };
    let _ = result;
}

fn uninstall_mod_blocking(
    manifest_dir: &Path,
    req: &UninstallModRequest,
) -> AppResult<ModUninstallResult> {
    let manifest = load_manifest(manifest_dir, req.mod_id)
        .ok_or_else(|| validation("install-not-installed"))?;
    let root_input = PathBuf::from(&req.game_root);
    if is_valid_game_root(&root_input) {
        let root = fs::canonicalize(&root_input).unwrap_or(root_input);
        ensure_target_inside_allowed(&path_to_string(&root), &manifest.target_root_path())?;
    }
    let target_root = manifest.target_root_path();
    for file in &manifest.files {
        let dest = join_rel(&target_root, &file.path);
        if let Some(backup) = &file.backup {
            if Path::new(backup).is_file() {
                if let Some(parent) = dest.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                if let Err(err) = fs::copy(backup, &dest) {
                    return Err(AppError::Io(format!(
                        "Failed to restore {}: {err}",
                        dest.display()
                    )));
                }
                continue;
            }
        }
        if dest.is_file() {
            fs::remove_file(&dest)
                .map_err(|e| AppError::Io(format!("Failed to remove {}: {e}", dest.display())))?;
        }
    }

    let mods_dir = ue4ss_mods_dir(&win64_dir(Path::new(&req.game_root)));
    for change in manifest.mods_txt.iter().rev() {
        restore_mods_txt_change(&mods_dir, change);
    }

    let mut dirs = manifest.created_dirs.clone();
    dirs.sort_by_key(|dir| std::cmp::Reverse(dir.matches('/').count()));
    for dir in dirs {
        let dir_path = join_rel(&target_root, &dir);
        if dir_path.is_dir() {
            let _ = fs::remove_dir(&dir_path);
        }
    }

    let _ = fs::remove_file(manifest_dir.join(format!("{}.json", req.mod_id)));

    Ok(ModUninstallResult {
        mod_id: manifest.mod_id,
        mod_name: manifest.mod_name,
    })
}

// ─── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "etb-sm-install-test-{tag}-{}-{}",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_zip(path: &Path, entries: &[(&str, &[u8])]) {
        let file = File::create(path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = SimpleFileOptions::default();
        for (name, data) in entries {
            zip.start_file(*name, options).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap();
    }

    fn make_request(
        archive_path: &Path,
        description: &str,
        requirements: &[&str],
    ) -> InstallRequest {
        let root = temp_dir("root");
        fs::create_dir_all(root.join("EscapeTheBackrooms/Binaries/Win64")).unwrap();
        fs::write(
            root.join("EscapeTheBackrooms/Binaries/Win64/Backrooms-Win64-Shipping.exe"),
            b"",
        )
        .unwrap();
        InstallRequest {
            game_root: path_to_string(&root),
            archive_path: path_to_string(archive_path),
            mod_id: 1,
            mod_name: "Test Mod".to_string(),
            file_id: 1,
            file_name: "test.zip".to_string(),
            version: "1".to_string(),
            description: description.to_string(),
            requirements: requirements.iter().map(|s| s.to_string()).collect(),
            target_id: None,
            custom_dir: None,
            allow_overwrite: false,
        }
    }

    #[test]
    fn embedded_interpose_path_is_high_confidence() {
        let dir = temp_dir("interpose");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[(
                "EscapeTheBackrooms/Content/Paks/interpose_mods/Map_P.pak",
                b"pak",
            )],
        );
        let req = make_request(&zip, "", &[]);
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Interpose);
        assert_eq!(classification.confidence, "high");
        assert_eq!(classification.recommended, Some(TargetId::InterposeMods));
    }

    #[test]
    fn logicmods_description_wins_over_interpose_requirement() {
        let dir = temp_dir("logicmods");
        let zip = dir.join("mod.zip");
        write_zip(&zip, &[("SEMOD_P.pak", b"pak")]);
        let req = make_request(
            &zip,
            "Put SEMOD_P.pak into LogicMods. Requires Interpose Mod Loader and UE4SS.",
            &["Interpose Mod Loader"],
        );
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::LogicMods);
        assert_eq!(classification.confidence, "high");
        assert_eq!(classification.recommended, Some(TargetId::LogicMods));
    }

    #[test]
    fn bare_pak_is_uncertain_and_offers_all_pak_targets() {
        let dir = temp_dir("unknown-pak");
        let zip = dir.join("mod.zip");
        write_zip(&zip, &[("Mystery_P.pak", b"pak")]);
        let req = make_request(&zip, "A fun mod.", &[]);
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Unknown);
        assert_eq!(classification.confidence, "low");
        assert!(classification.needs_choice);
        assert_eq!(classification.choices.len(), 4);
        assert_eq!(classification.recommended, None);
    }

    #[test]
    fn override_target_marks_the_overridden_choice_as_recommended() {
        let dir = temp_dir("override-recommended");
        let zip = dir.join("mod.zip");
        write_zip(&zip, &[("Mystery_P.pak", b"pak")]);
        let req = make_request(&zip, "A fun mod.", &[]);
        let manifest_dir = dir.join("manifests");

        let default_plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert!(default_plan
            .public
            .choices
            .iter()
            .all(|choice| !choice.recommended));

        let overridden = build_plan(&manifest_dir, &req, Some("logicmods"), None).unwrap();
        assert_eq!(overridden.public.target_id.as_deref(), Some("logicmods"));
        for choice in &overridden.public.choices {
            assert_eq!(
                choice.recommended,
                choice.id == "logicmods",
                "unexpected recommended flag on choice {}",
                choice.id
            );
        }
    }

    #[test]
    fn pak_root_explicit_path_is_high_confidence() {
        let dir = temp_dir("pak-root");
        let zip = dir.join("mod.zip");
        write_zip(&zip, &[("JojoIM_Mod1_P.pak", b"pak")]);
        let req = make_request(
            &zip,
            "Place the pak files in EscapeTheBackrooms\\Content\\Paks folder.",
            &[],
        );
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::PakRoot);
        assert_eq!(classification.confidence, "high");
        assert_eq!(classification.recommended, Some(TargetId::PaksRoot));
    }

    #[test]
    fn ue4ss_lua_folder_is_detected_from_scripts_main_lua() {
        let dir = temp_dir("lua");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[
                ("MenuA/Scripts/main.lua", b"print('a')"),
                ("MenuA/enabled.txt", b""),
                ("MenuB/Scripts/main.lua", b"print('b')"),
            ],
        );
        let req = make_request(&zip, "", &[]);
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Ue4ssLua);
        assert_eq!(classification.confidence, "high");
        assert_eq!(classification.recommended, Some(TargetId::Ue4ssMods));
        let (files, names, _) = plan_files_for_target(
            &scan,
            TargetId::Ue4ssMods,
            classification.kind,
            &req.mod_name,
        )
        .unwrap();
        assert!(files
            .iter()
            .any(|file| file.dest == "MenuA/Scripts/main.lua"));
        assert!(names.iter().any(|name| name == "MenuA"));
        assert!(names.iter().any(|name| name == "MenuB"));
    }

    #[test]
    fn movie_replacement_maps_to_movies_folder() {
        let dir = temp_dir("movie");
        let zip = dir.join("mod.zip");
        write_zip(&zip, &[("Eject.mp4", b"video")]);
        let req = make_request(
            &zip,
            "Get into EscapeTheBackrooms>Content>Movies, delete the Eject video and copy my video.",
            &[],
        );
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Movies);
        assert_eq!(classification.confidence, "high");
        assert_eq!(classification.recommended, Some(TargetId::Movies));
    }

    #[test]
    fn standalone_framework_that_removes_ue4ss_is_special() {
        let dir = temp_dir("standalone");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[
                ("dwmapi.dll", b"dll"),
                ("ue4ss/Mods/Ranked/main.lua", b"lua"),
            ],
        );
        let req = make_request(
            &zip,
            "If you already have UE4SS installed, remove it first. Delete the ue4ss folder and dwmapi.dll, then extract into Win64.",
            &[],
        );
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::StandaloneFramework);
        assert!(classification.needs_choice);
        assert_eq!(classification.recommended, Some(TargetId::Win64));
    }

    #[test]
    fn save_archive_offers_savegames_and_custom() {
        let dir = temp_dir("save");
        let zip = dir.join("save.zip");
        write_zip(&zip, &[("MAINSAVE.sav", b"save")]);
        let req = make_request(&zip, "100% save file", &[]);
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Save);
        assert!(classification.needs_choice);
        assert_eq!(classification.recommended, Some(TargetId::SaveGames));
        assert!(classification.custom_allowed);
    }

    #[test]
    fn custom_payload_strips_wrapper_but_keeps_content_tree() {
        let dir = temp_dir("custom");
        let zip = dir.join("custom.zip");
        write_zip(
            &zip,
            &[("EscapeTheBackrooms/Content/Paks/~mods/Icon_P.pak", b"pak")],
        );
        let _req = make_request(&zip, "Unknown package", &[]);
        let scan = inspect_archive(&zip).unwrap();
        let (files, _, _) =
            plan_files_for_target(&scan, TargetId::Custom, Kind::Unknown, "Test").unwrap();
        assert_eq!(files[0].dest, "Content/Paks/~mods/Icon_P.pak");
    }

    #[test]
    fn unsafe_zip_entries_are_skipped() {
        let dir = temp_dir("unsafe");
        let zip = dir.join("unsafe.zip");
        write_zip(
            &zip,
            &[
                ("../evil.dll", b"bad"),
                ("../../x.pak", b"bad"),
                ("ok.pak", b"pak"),
            ],
        );
        let scan = inspect_archive(&zip).unwrap();
        assert_eq!(scan.unsafe_count, 2);
        assert_eq!(scan.entries.len(), 1);
        assert_eq!(scan.entries[0].name, "ok.pak");
    }

    #[test]
    fn interpose_loader_itself_does_not_require_interpose() {
        let dir = temp_dir("interpose-loader");
        let zip = dir.join("interpose.zip");
        write_zip(&zip, &[("Interpose_P.pak", b"loader")]);
        let req = make_request(
            &zip,
            "Unzip Interpose.zip and put Interpose_P.pak in Content\\Paks\\interpose_mods.",
            &[],
        );
        let scan = inspect_archive(&zip).unwrap();
        let classification = classify(&scan, &req);
        assert_eq!(classification.kind, Kind::Interpose);
        assert_eq!(classification.recommended, Some(TargetId::InterposeMods));
        let manifest_dir = dir.join("manifests");
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert!(plan.public.missing_loaders.is_empty());
        assert!(plan.public.can_install);
    }

    #[test]
    fn lua_ue4ss_api_content_requires_ue4ss_even_with_leftover_proxy_dll() {
        let dir = temp_dir("nsu-content");
        let zip = dir.join("nsu.zip");
        write_zip(
            &zip,
            &[
                (
                    "NightmareSaveUnlocker/Scripts/main.lua",
                    b"RegisterHook(\"/Script/Engine.KismetStringLibrary:Contains\", function() end)\nprint(\"[NB] Nightmare Bypass Active\")",
                ),
                ("NightmareSaveUnlocker/README.md", b"Nightmare Save Unlocker"),
            ],
        );
        let req = make_request(&zip, "", &[]);
        let root = PathBuf::from(&req.game_root);
        let win64 = root.join("EscapeTheBackrooms/Binaries/Win64");
        // A leftover proxy DLL alone must not count as a UE4SS install.
        fs::write(win64.join("dwmapi.dll"), b"leftover").unwrap();
        let manifest_dir = dir.join("manifests");
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert_eq!(plan.public.kind, "ue4ss_lua");
        assert_eq!(plan.public.target_id.as_deref(), Some("ue4ss_mods"));
        assert!(plan
            .public
            .required_loaders
            .iter()
            .any(|name| name == "ue4ss"));
        assert!(plan
            .public
            .missing_loaders
            .iter()
            .any(|name| name == "ue4ss"));
        assert!(!plan.public.can_install);

        // Core DLL + proxy DLL together are a real UE4SS install.
        fs::create_dir_all(win64.join("ue4ss")).unwrap();
        fs::write(win64.join("ue4ss").join("UE4SS.dll"), b"core").unwrap();
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert!(plan.public.missing_loaders.is_empty());
        assert!(plan.public.can_install);
    }

    #[test]
    fn pak_content_interpose_reference_is_detected_without_description() {
        let dir = temp_dir("pak-interpose");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[(
                "Mystery_P.pak",
                b"header /Game/Mods/Z_ModLoader_P/Blueprints/BP_M_ModActor F_ModLoaderDataTable",
            )],
        );
        let req = make_request(&zip, "", &[]);
        let manifest_dir = dir.join("manifests");
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert_eq!(plan.public.kind, "interpose");
        assert_eq!(plan.public.target_id.as_deref(), Some("interpose_mods"));
        assert!(plan
            .public
            .missing_loaders
            .iter()
            .any(|name| name == "interpose"));
        assert!(!plan.public.can_install);
    }

    #[test]
    fn pak_content_interpose_loader_assets_are_self_contained() {
        let dir = temp_dir("pak-interpose-loader");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[(
                "LoaderPak.pak",
                b"EscapeTheBackrooms/Content/Mods/Z_ModLoader_P/Blueprints/BP_GI_Interpose BP_GS_Interpose",
            )],
        );
        let req = make_request(&zip, "", &[]);
        let manifest_dir = dir.join("manifests");
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert_eq!(plan.public.kind, "interpose");
        assert_eq!(plan.public.target_id.as_deref(), Some("interpose_mods"));
        assert!(plan.public.missing_loaders.is_empty());
        assert!(plan.public.can_install);
    }

    #[test]
    fn pak_content_modactor_c_is_detected_as_logicmod() {
        let dir = temp_dir("pak-logicmod");
        let zip = dir.join("mod.zip");
        write_zip(
            &zip,
            &[(
                "CoolLogic_P.pak",
                b"asset /Game/Mods/CoolLogic_P/ModActor ModActor_C",
            )],
        );
        let req = make_request(&zip, "", &[]);
        let manifest_dir = dir.join("manifests");
        let plan = build_plan(&manifest_dir, &req, None, None).unwrap();
        assert_eq!(plan.public.kind, "logicmods");
        assert_eq!(plan.public.target_id.as_deref(), Some("logicmods"));
        assert!(plan
            .public
            .missing_loaders
            .iter()
            .any(|name| name == "ue4ss_or_interpose"));
        assert!(!plan.public.can_install);
    }

    fn setup_game_root(tag: &str) -> PathBuf {
        let root = temp_dir(&format!("game-{tag}"));
        fs::create_dir_all(root.join("EscapeTheBackrooms/Binaries/Win64")).unwrap();
        fs::write(
            root.join("EscapeTheBackrooms/Binaries/Win64/Backrooms-Win64-Shipping.exe"),
            b"",
        )
        .unwrap();
        root
    }

    #[test]
    fn apply_and_uninstall_interpose_mod() {
        let root = setup_game_root("interpose-apply");
        let interpose_dir = root.join("EscapeTheBackrooms/Content/Paks/interpose_mods");
        fs::create_dir_all(&interpose_dir).unwrap();
        fs::write(interpose_dir.join("Interpose_P.pak"), b"loader").unwrap();

        let work = temp_dir("apply-work");
        let archive = work.join("mod.zip");
        write_zip(&archive, &[("Map_P.pak", b"new-pak")]);
        let manifest_dir = work.join("manifests");
        let backup_base = work.join("backups");

        let request = InstallRequest {
            game_root: path_to_string(&root),
            archive_path: path_to_string(&archive),
            mod_id: 77,
            mod_name: "Map Mod".to_string(),
            file_id: 1,
            file_name: "mod.zip".to_string(),
            version: "1".to_string(),
            description: "Put it in interpose_mods".to_string(),
            requirements: vec!["Interpose Mod Loader".to_string()],
            target_id: None,
            custom_dir: None,
            allow_overwrite: false,
        };

        let result = apply_install_blocking(&manifest_dir, &backup_base, &request).unwrap();
        assert_eq!(result.target_id, "interpose_mods");
        let installed = interpose_dir.join("Map_P.pak");
        assert_eq!(fs::read(&installed).unwrap(), b"new-pak");
        let manifest_path = manifest_dir.join("77.json");
        assert!(manifest_path.is_file());

        let removed = uninstall_mod_blocking(
            &manifest_dir,
            &UninstallModRequest {
                game_root: path_to_string(&root),
                mod_id: 77,
            },
        )
        .unwrap();
        assert_eq!(removed.mod_id, 77);
        assert!(!installed.exists());
        assert!(!manifest_path.exists());
    }

    #[test]
    fn overwrite_backs_up_existing_file_and_uninstall_restores_it() {
        let root = setup_game_root("backup");
        let movies_dir = root.join("EscapeTheBackrooms/Content/Movies");
        fs::create_dir_all(&movies_dir).unwrap();
        let existing = movies_dir.join("Eject.mp4");
        fs::write(&existing, b"original-video").unwrap();

        let work = temp_dir("backup-work");
        let archive = work.join("video.zip");
        write_zip(&archive, &[("Eject.mp4", b"mod-video")]);
        let manifest_dir = work.join("manifests");
        let backup_base = work.join("backups");

        let mut request = InstallRequest {
            game_root: path_to_string(&root),
            archive_path: path_to_string(&archive),
            mod_id: 88,
            mod_name: "Video Mod".to_string(),
            file_id: 1,
            file_name: "video.zip".to_string(),
            version: "1".to_string(),
            description: "Replace the Eject video in Content\\Movies".to_string(),
            requirements: Vec::new(),
            target_id: None,
            custom_dir: None,
            allow_overwrite: false,
        };
        let err = apply_install_blocking(&manifest_dir, &backup_base, &request).unwrap_err();
        assert!(err.to_string().contains("install-conflict"));
        assert_eq!(fs::read(&existing).unwrap(), b"original-video");

        request.allow_overwrite = true;
        apply_install_blocking(&manifest_dir, &backup_base, &request).unwrap();
        assert_eq!(fs::read(&existing).unwrap(), b"mod-video");
        let manifest = load_manifest(&manifest_dir, 88).unwrap();
        let backup = manifest.files[0].backup.clone().unwrap();
        assert!(Path::new(&backup).is_file());

        uninstall_mod_blocking(
            &manifest_dir,
            &UninstallModRequest {
                game_root: path_to_string(&root),
                mod_id: 88,
            },
        )
        .unwrap();
        assert_eq!(fs::read(&existing).unwrap(), b"original-video");
    }

    #[test]
    fn ue4ss_lua_install_registers_and_unregisters_mods_txt() {
        let root = setup_game_root("lua-apply");
        let mods_dir = root.join("EscapeTheBackrooms/Binaries/Win64/ue4ss/Mods");
        fs::create_dir_all(&mods_dir).unwrap();
        fs::write(mods_dir.join("mods.txt"), "OtherMod : 1\n").unwrap();
        fs::write(
            root.join("EscapeTheBackrooms/Binaries/Win64/dwmapi.dll"),
            b"proxy",
        )
        .unwrap();
        fs::write(
            root.join("EscapeTheBackrooms/Binaries/Win64/ue4ss/UE4SS.dll"),
            b"core",
        )
        .unwrap();

        let work = temp_dir("lua-work");
        let archive = work.join("menu.zip");
        write_zip(
            &archive,
            &[
                ("MyMenu/Scripts/main.lua", b"print('hi')"),
                ("MyMenu/config.txt", b"x=1"),
            ],
        );
        let manifest_dir = work.join("manifests");
        let backup_base = work.join("backups");

        let request = InstallRequest {
            game_root: path_to_string(&root),
            archive_path: path_to_string(&archive),
            mod_id: 99,
            mod_name: "Menu Mod".to_string(),
            file_id: 1,
            file_name: "menu.zip".to_string(),
            version: "1".to_string(),
            description: String::new(),
            requirements: Vec::new(),
            target_id: None,
            custom_dir: None,
            allow_overwrite: false,
        };
        apply_install_blocking(&manifest_dir, &backup_base, &request).unwrap();
        assert!(mods_dir.join("MyMenu/Scripts/main.lua").is_file());
        let mods_txt = fs::read_to_string(mods_dir.join("mods.txt")).unwrap();
        assert!(mods_txt.contains("OtherMod : 1"));
        assert!(mods_txt.contains("MyMenu : 1"));

        uninstall_mod_blocking(
            &manifest_dir,
            &UninstallModRequest {
                game_root: path_to_string(&root),
                mod_id: 99,
            },
        )
        .unwrap();
        assert!(!mods_dir.join("MyMenu").exists());
        let mods_txt = fs::read_to_string(mods_dir.join("mods.txt")).unwrap();
        assert!(mods_txt.contains("OtherMod : 1"));
        assert!(!mods_txt.contains("MyMenu"));
    }

    #[test]
    fn custom_dir_must_stay_inside_game_or_save_dir() {
        let root = setup_game_root("custom-root");
        let outside = temp_dir("custom-outside");
        let err = validate_custom_dir(&root, &path_to_string(&outside)).unwrap_err();
        assert!(err.to_string().contains("install-custom-dir-outside"));
        let inside = root.join("EscapeTheBackrooms/Content/Paks");
        fs::create_dir_all(&inside).unwrap();
        let ok = validate_custom_dir(&root, &path_to_string(&inside)).unwrap();
        assert!(ok.ends_with("Content/Paks"));
    }
}
