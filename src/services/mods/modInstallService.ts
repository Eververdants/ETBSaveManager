/**
 * Automatic mod installation bridge.
 *
 * The backend inspects a downloaded archive, builds a strict install plan,
 * then stages/backs up files and records a manifest for clean uninstall.
 */
import { invoke } from "@tauri-apps/api/core";
import { extractModErrorMessage } from "@/utils/nexus/ui";

export interface ModInstallRequest {
  game_root: string;
  archive_path: string;
  mod_id: number;
  mod_name: string;
  file_id?: number;
  file_name?: string;
  version?: string;
  description?: string;
  requirements?: string[];
  target_id?: string | null;
  custom_dir?: string | null;
  allow_overwrite?: boolean;
}

export interface InstallTargetChoice {
  id: string;
  label: string;
  dir: string;
  recommended: boolean;
}

export interface InstallConflict {
  path: string;
  owner: string | null;
}

export interface PlannedFile {
  source: string;
  dest: string;
  size: number;
}

export interface ModInstallPlan {
  kind: string;
  confidence: "high" | "medium" | "low";
  target_id: string | null;
  target_label: string | null;
  target_dir: string | null;
  choices: InstallTargetChoice[];
  files: PlannedFile[];
  file_count: number;
  total_bytes: number;
  required_loaders: string[];
  missing_loaders: string[];
  conflicts: InstallConflict[];
  warnings: string[];
  needs_choice: boolean;
  needs_confirm: boolean;
  can_install: boolean;
  custom_allowed: boolean;
  mods_txt_names: string[];
  game_running: boolean;
}

export interface ModInstallResult {
  mod_id: number;
  mod_name: string;
  kind: string;
  target_id: string;
  target_label: string;
  file_count: number;
  mods_txt_names: string[];
}

export interface ModUninstallResult {
  mod_id: number;
  mod_name: string;
}

export const modInstallService = {
  plan(request: ModInstallRequest): Promise<ModInstallPlan> {
    return invoke("plan_mod_install", { request });
  },

  apply(request: ModInstallRequest): Promise<ModInstallResult> {
    return invoke("apply_mod_install", { request });
  },

  uninstall(gameRoot: string, modId: number): Promise<ModUninstallResult> {
    return invoke("uninstall_mod", { request: { game_root: gameRoot, mod_id: modId } });
  },

  installUe4ss(gameRoot: string): Promise<unknown> {
    return invoke("install_ue4ss", { gameRoot, channel: "recommended" });
  },
};

/** Map backend install codes to concise localized copy. */
export function resolveInstallError(
  err: unknown,
  t: (key: string, params?: Record<string, unknown>) => string,
): string {
  const raw = extractModErrorMessage(err);
  if (raw.includes("invalid-game-root")) return t("mods.nexus.install.errors.noGameRoot");
  if (raw.includes("install-archive-missing")) return t("mods.nexus.install.errors.archiveMissing");
  if (raw.includes("install-unsupported-archive")) return t("mods.nexus.install.errors.unsupportedArchive");
  if (raw.includes("install-archive-changed")) return t("mods.nexus.install.errors.archiveChanged");
  if (raw.includes("install-archive-layout-conflict")) return t("mods.nexus.install.errors.ambiguousArchive");
  if (raw.includes("install-custom-dir-outside")) return t("mods.nexus.install.errors.customOutside");
  if (raw.includes("install-custom-dir")) return t("mods.nexus.install.errors.customInvalid");
  if (raw.includes("install-game-running")) return t("mods.nexus.install.errors.gameRunning");
  if (raw.includes("install-missing-interpose")) return t("mods.nexus.install.errors.missingInterpose");
  if (raw.includes("install-missing-ue4ss")) return t("mods.nexus.install.errors.missingUe4ss");
  if (raw.includes("install-conflict")) return t("mods.nexus.install.errors.conflict");
  if (raw.includes("install-empty-archive")) return t("mods.nexus.install.errors.emptyArchive");
  if (
    raw.includes("install-needs-target") ||
    raw.includes("install-not-ready") ||
    raw.includes("install-invalid-target")
  ) {
    return t("mods.nexus.install.errors.pickTarget");
  }
  if (raw.includes("install-not-installed")) return t("mods.nexus.install.errors.notInstalled");
  if (raw.includes("mods-install")) return t("mods.nexus.install.errors.failed");
  return t("mods.nexus.install.errors.failed");
}

export default modInstallService;
