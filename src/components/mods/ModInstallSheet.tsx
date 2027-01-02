import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { open as openFolderDialog } from "@tauri-apps/plugin-dialog";
import {
  BookOpen,
  Check,
  CircleAlert,
  CircleCheck,
  Clapperboard,
  Cpu,
  FolderOpen,
  FolderSearch,
  HardDrive,
  LoaderCircle,
  Package,
  RefreshCw,
  Save,
  Terminal,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import storageService from "@/services/storageService";
import modService, { GAME_ROOT_KEY } from "@/services/mods/modService";
import {
  modInstallService,
  resolveInstallError,
  type InstallTargetChoice,
  type ModInstallPlan,
  type ModInstallRequest,
  type ModInstallResult,
} from "@/services/mods/modInstallService";
import type { NexusModDetail } from "@/services/mods/nexusService";
import { renderNexusBbcode } from "@/utils/nexus/bbcode";
import { GAME_PATH_REASON_KEYS, extractModErrorMessage } from "@/utils/nexus/ui";
import Icon from "@/components/ui/Icon";
import BaseModal from "@/components/ui/BaseModal";
import { cn } from "@/utils/ui/format";

export interface InstallTarget {
  archivePath: string;
  fileName: string;
  fileId: number;
  version: string;
}

interface ModInstallSheetProps {
  open: boolean;
  onClose: () => void;
  detail: NexusModDetail;
  target: InstallTarget | null;
  onInstalled?: (result: ModInstallResult) => void;
}

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const PRIMARY_BUTTON =
  "inline-flex h-10 min-w-[96px] shrink-0 items-center justify-center gap-2 rounded-control bg-primary px-4 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40";

const SECONDARY_BUTTON =
  "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-control bg-primary px-3 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover disabled:opacity-40";

function iconForKind(kind: string | undefined): LucideIcon {
  switch (kind) {
    case "interpose":
    case "logicmods":
    case "pak_mods":
    case "pak_root":
      return Package;
    case "ue4ss_lua":
      return Terminal;
    case "ue4ss_core":
    case "standalone_framework":
      return Cpu;
    case "movies":
      return Clapperboard;
    case "save":
      return Save;
    default:
      return HardDrive;
  }
}

function iconForTarget(targetId: string): LucideIcon {
  switch (targetId) {
    case "ue4ss_mods":
      return Terminal;
    case "win64":
      return Cpu;
    case "movies":
      return Clapperboard;
    case "savegames":
      return Save;
    default:
      return Package;
  }
}

function buildRequest(
  detail: NexusModDetail,
  target: InstallTarget,
  root: string,
  overrideTarget: string | null,
  overrideCustomDir: string | null,
  allowOverwrite: boolean,
): ModInstallRequest {
  return {
    game_root: root,
    archive_path: target.archivePath,
    mod_id: detail.mod_id,
    mod_name: detail.name,
    file_id: target.fileId,
    file_name: target.fileName,
    version: target.version,
    description: detail.description,
    requirements: detail.requirements.map((req) => req.name),
    target_id: overrideTarget,
    custom_dir: overrideCustomDir,
    allow_overwrite: allowOverwrite,
  };
}

export function ModInstallSheet({ open, onClose, detail, target, onInstalled }: ModInstallSheetProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [plan, setPlan] = useState<ModInstallPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [needsGameFolder, setNeedsGameFolder] = useState(false);
  const [customDir, setCustomDir] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [loaderBusy, setLoaderBusy] = useState(false);
  const [installed, setInstalled] = useState<ModInstallResult | null>(null);
  const planSeq = useRef(0);

  const descriptionHtml = useMemo(
    () => (detail.description ? renderNexusBbcode(detail.description) : ""),
    [detail.description],
  );

  const currentRoot = async (): Promise<string> => {
    const root = String(storageService.getItem<string>(GAME_ROOT_KEY) || gameRoot || "").trim();
    if (root) {
      if (root !== gameRoot) setGameRoot(root);
      return root;
    }
    try {
      const detected = await modService.detectGamePath();
      if (detected) {
        storageService.setItem(GAME_ROOT_KEY, detected);
        setGameRoot(detected);
        return detected;
      }
    } catch {
      /* best-effort auto-detection */
    }
    return "";
  };

  const loadPlan = async (
    root: string,
    seq: number,
    overrideTarget: string | null,
    overrideCustomDir: string | null,
    keepPlanOnError: boolean,
    cancelled: () => boolean = () => false,
  ) => {
    if (!target) return;
    setPlanLoading(true);
    try {
      const result = await modInstallService.plan(
        buildRequest(detail, target, root, overrideTarget, overrideCustomDir, false),
      );
      if (seq !== planSeq.current || cancelled()) return;
      setPlan(result);
      setPlanError(null);
      setNeedsGameFolder(false);
      setActionError(null);
      if (result.target_id === "custom") {
        setCustomDir(result.target_dir ?? overrideCustomDir);
      } else {
        setCustomDir(null);
      }
    } catch (err) {
      if (seq !== planSeq.current || cancelled()) return;
      const raw = extractModErrorMessage(err);
      if (raw.includes("invalid-game-root")) {
        if (keepPlanOnError) {
          setActionError(resolveInstallError(err, t));
        } else {
          setNeedsGameFolder(true);
          setPlanError(t("mods.nexus.install.errors.noGameRoot"));
        }
      } else if (keepPlanOnError) {
        setActionError(resolveInstallError(err, t));
      } else {
        setPlanError(resolveInstallError(err, t));
      }
    } finally {
      if (seq === planSeq.current && !cancelled()) setPlanLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !target) return;
    let cancelled = false;
    const seq = ++planSeq.current;
    setPlan(null);
    setPlanError(null);
    setNeedsGameFolder(false);
    setActionError(null);
    setInstalled(null);
    setCustomDir(null);
    setInstalling(false);
    setLoaderBusy(false);
    setPlanLoading(true);

    const start = async () => {
      const root = await currentRoot();
      if (cancelled) return;
      if (!root) {
        setPlanLoading(false);
        setNeedsGameFolder(true);
        setPlanError(t("mods.nexus.install.errors.noGameRoot"));
        return;
      }
      await loadPlan(root, seq, null, null, false, () => cancelled);
    };
    void start();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target?.archivePath, target?.fileId]);

  const pickGameRoot = async () => {
    try {
      const picked = await openFolderDialog({ directory: true, multiple: false });
      if (typeof picked !== "string") return;
      const info = await modService.validateGamePath(picked);
      if (!info.valid) {
        const key = GAME_PATH_REASON_KEYS[info.reason];
        notify.error(key ? t(key) : t("mods.gamePath.invalidNotGameRoot"));
        return;
      }
      const root = info.canonical_root || picked;
      storageService.setItem(GAME_ROOT_KEY, root);
      setGameRoot(root);
      setNeedsGameFolder(false);
      setPlanError(null);
      const seq = ++planSeq.current;
      await loadPlan(root, seq, null, null, false);
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.nexus.install.errors.noGameRoot"));
    }
  };

  const retryPlan = async () => {
    if (!target) return;
    const seq = ++planSeq.current;
    setPlanError(null);
    setActionError(null);
    const root = await currentRoot();
    if (!root) {
      setPlanLoading(false);
      setNeedsGameFolder(true);
      setPlanError(t("mods.nexus.install.errors.noGameRoot"));
      return;
    }
    await loadPlan(root, seq, null, null, false);
  };

  const chooseTarget = async (choice: InstallTargetChoice) => {
    if (!target || planLoading || installing || loaderBusy) return;
    const root = await currentRoot();
    if (!root) {
      setNeedsGameFolder(true);
      return;
    }
    const seq = ++planSeq.current;
    await loadPlan(root, seq, choice.id, null, true);
  };

  const pickCustomFolder = async () => {
    if (!target || planLoading || installing || loaderBusy) return;
    let picked: string | null;
    try {
      const result = await openFolderDialog({
        directory: true,
        multiple: false,
        defaultPath: gameRoot ? `${gameRoot.replace(/[\\/]+$/, "")}\\EscapeTheBackrooms` : undefined,
      });
      picked = typeof result === "string" ? result : null;
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.nexus.install.errors.customInvalid"));
      return;
    }
    if (!picked) return;
    const root = await currentRoot();
    if (!root) {
      setNeedsGameFolder(true);
      return;
    }
    const seq = ++planSeq.current;
    setPlanLoading(true);
    setActionError(null);
    try {
      const result = await modInstallService.plan(buildRequest(detail, target, root, "custom", picked, false));
      if (seq !== planSeq.current) return;
      setPlan(result);
      setCustomDir(result.target_dir ?? picked);
      setPlanError(null);
      setNeedsGameFolder(false);
    } catch (err) {
      if (seq !== planSeq.current) return;
      setActionError(resolveInstallError(err, t));
    } finally {
      if (seq === planSeq.current) setPlanLoading(false);
    }
  };

  const handleInstall = async () => {
    if (!target || !plan || !plan.can_install || installing || planLoading || loaderBusy) return;
    const root = await currentRoot();
    if (!root) {
      setNeedsGameFolder(true);
      return;
    }
    setInstalling(true);
    setActionError(null);
    try {
      const custom = plan.target_id === "custom" ? (customDir ?? plan.target_dir) : null;
      const request = buildRequest(detail, target, root, plan.target_id, custom, plan.needs_confirm);
      const result = await modInstallService.apply(request);
      setInstalled(result);
      onInstalled?.(result);
    } catch (err) {
      setActionError(resolveInstallError(err, t));
    } finally {
      setInstalling(false);
    }
  };

  const handleMissingLoader = async () => {
    if (!plan || installing || loaderBusy) return;
    if (plan.missing_loaders.includes("interpose")) {
      onClose();
      navigate("/mods/7", { state: { fromMod: detail.mod_id } });
      return;
    }
    const root = await currentRoot();
    if (!root) {
      setNeedsGameFolder(true);
      return;
    }
    setLoaderBusy(true);
    setActionError(null);
    try {
      await modInstallService.installUe4ss(root);
      const seq = ++planSeq.current;
      const targetId = plan.target_id;
      const custom = targetId === "custom" ? (customDir ?? plan.target_dir) : null;
      await loadPlan(root, seq, targetId, custom, true);
    } catch (err) {
      setActionError(resolveInstallError(err, t));
    } finally {
      setLoaderBusy(false);
    }
  };

  if (!target) return null;

  const missingLoaders = plan?.missing_loaders ?? [];
  const needsInterpose = missingLoaders.includes("interpose");
  const needsUe4ss = missingLoaders.length > 0 && !needsInterpose;
  const showDetail = Boolean(plan?.needs_choice);
  const showSuccess = Boolean(installed);
  const busy = planLoading || installing || loaderBusy;
  const canInstall = Boolean(plan?.can_install) && !busy;
  const hasUe4ssConflict = Boolean(plan?.warnings.includes("ue4ss-conflict"));
  const emptyArchive = Boolean(plan?.warnings.includes("empty-payload"));
  const conflictCount = plan?.conflicts.length ?? 0;
  const primaryLabel = installing
    ? t("mods.nexus.install.installing")
    : plan?.needs_confirm
      ? t("mods.nexus.install.backupInstall")
      : t("mods.nexus.install.action");

  const footer = showSuccess ? (
    <div className="flex justify-end">
      <button type="button" onClick={onClose} className={cn(PRIMARY_BUTTON, FOCUS_RING)}>
        {t("mods.nexus.install.done")}
      </button>
    </div>
  ) : plan && !planError && !needsGameFolder ? (
    <div className="flex justify-end">
      <button
        type="button"
        disabled={!canInstall}
        onClick={() => void handleInstall()}
        className={cn(PRIMARY_BUTTON, FOCUS_RING)}
      >
        {busy && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
        {primaryLabel}
      </button>
    </div>
  ) : undefined;

  return (
    <BaseModal
      visible={open}
      onClose={onClose}
      dismissable={!installing && !loaderBusy}
      showClose={!installing && !loaderBusy}
      title={t("mods.nexus.install.title")}
      maxWidth="760px"
      footer={footer}
    >
      <div aria-busy={busy}>
        {showSuccess && installed ? (
          <div className="flex flex-col items-center rounded-group bg-surface-2 px-6 py-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-ok-soft text-ok">
              <Icon icon={CircleCheck} className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-base font-semibold text-fg">{t("mods.nexus.install.installedTitle")}</h3>
            <p className="mt-1 max-w-full break-all font-mono text-xs leading-5 text-fg-secondary">
              {installed.target_label}
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary">
                <Icon icon={iconForKind(plan?.kind)} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">{detail.name}</p>
                <p className="mt-1 truncate text-xs text-fg-tertiary" title={target.fileName}>
                  {target.fileName}
                </p>
              </div>
              {plan && plan.file_count > 0 && (
                <span className="inline-flex h-8 shrink-0 items-center rounded-pill bg-fg/[0.05] px-3 text-xs tabular-nums text-fg-secondary">
                  {t("mods.nexus.install.fileCount", { count: plan.file_count })}
                </span>
              )}
            </div>

            {needsGameFolder ? (
              <div className="mt-4 flex flex-col items-center rounded-group bg-surface-2 px-6 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-warn-soft text-warn">
                  <Icon icon={FolderOpen} className="h-5 w-5" />
                </span>
                <p className="mt-4 text-sm text-fg-secondary">
                  {planError || t("mods.nexus.install.errors.noGameRoot")}
                </p>
                <button
                  type="button"
                  onClick={() => void pickGameRoot()}
                  className={cn(PRIMARY_BUTTON, "mt-4", FOCUS_RING)}
                >
                  {t("mods.nexus.install.chooseGameFolder")}
                </button>
              </div>
            ) : planError && !plan ? (
              <div className="mt-4 flex flex-col items-center rounded-group bg-surface-2 px-6 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-danger-soft text-danger">
                  <Icon icon={CircleAlert} className="h-5 w-5" />
                </span>
                <p className="mt-4 text-sm text-fg-secondary">{planError}</p>
                <button
                  type="button"
                  onClick={() => void retryPlan()}
                  className={cn(PRIMARY_BUTTON, "mt-4", FOCUS_RING)}
                >
                  <Icon icon={RefreshCw} className="h-4 w-4" />
                  {t("mods.nexus.install.retry")}
                </button>
              </div>
            ) : !plan ? (
              <div className="mt-4 flex flex-col gap-2" aria-busy="true">
                <div className="h-24 animate-pulse rounded-group bg-surface-2" />
                <div className="h-10 w-40 animate-pulse rounded-control bg-fg/[0.05]" />
              </div>
            ) : (
              <>
                {showDetail ? (
                  <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_240px]">
                    <section className="flex min-h-0 flex-col rounded-group bg-surface-2 p-4">
                      <div className="flex items-center gap-2 text-xs font-medium text-fg-secondary">
                        <Icon icon={BookOpen} className="h-4 w-4" />
                        <span>{t("mods.nexus.detail.about")}</span>
                      </div>
                      {descriptionHtml ? (
                        <div
                          className="nexus-bbcode mt-2 max-h-72 overflow-y-auto pr-1 text-xs"
                          dangerouslySetInnerHTML={{ __html: descriptionHtml }}
                        />
                      ) : (
                        <p className="mt-2 text-xs leading-5 text-fg-tertiary">{t("mods.nexus.detail.aboutEmpty")}</p>
                      )}
                    </section>

                    <div className="flex flex-col gap-2">
                      {plan.choices.length > 0 && (
                        <div
                          role="radiogroup"
                          aria-label={t("mods.nexus.install.title")}
                          className="flex flex-col gap-1 rounded-group bg-fg/[0.04] p-1"
                        >
                          {plan.choices.map((choice) => {
                            const active = plan.target_id === choice.id;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                disabled={busy}
                                title={choice.dir}
                                onClick={() => void chooseTarget(choice)}
                                className={cn(
                                  "flex min-h-10 items-center gap-2 rounded-control px-2 py-2 text-left transition-colors duration-150 disabled:opacity-60",
                                  FOCUS_RING,
                                  active
                                    ? "bg-elevated text-fg shadow-sm"
                                    : "text-fg-secondary hover:bg-fg/[0.04] hover:text-fg",
                                )}
                              >
                                <Icon
                                  icon={iconForTarget(choice.id)}
                                  className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-fg-tertiary")}
                                />
                                <span className="min-w-0 flex-1 break-all font-mono text-xs leading-4">
                                  {choice.label}
                                </span>
                                {active && <Icon icon={Check} className="h-4 w-4 shrink-0 text-primary" />}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {plan.custom_allowed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void pickCustomFolder()}
                          title={plan.target_id === "custom" ? (plan.target_dir ?? undefined) : undefined}
                          className={cn(
                            "flex min-h-10 items-center gap-2 rounded-control p-2 text-left transition-colors duration-150 disabled:opacity-60",
                            FOCUS_RING,
                            plan.target_id === "custom"
                              ? "bg-primary/10 text-primary"
                              : "bg-fg/[0.04] text-fg-secondary hover:bg-fg/[0.08] hover:text-fg",
                          )}
                        >
                          <Icon icon={FolderSearch} className="h-4 w-4 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-medium">{t("mods.nexus.install.chooseFolder")}</span>
                            {plan.target_id === "custom" && plan.target_label && (
                              <span className="mt-1 block break-all font-mono text-xs leading-4 text-fg-tertiary">
                                {plan.target_label}
                              </span>
                            )}
                          </span>
                          {plan.target_id === "custom" && <Icon icon={Check} className="h-4 w-4 shrink-0" />}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-3 rounded-group bg-surface-2 p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface text-primary">
                      <Icon icon={iconForKind(plan.kind)} className="h-5 w-5" />
                    </span>
                    <p className="min-w-0 flex-1 break-all font-mono text-xs leading-5 text-fg">
                      {plan.target_label ?? ""}
                    </p>
                    <Icon icon={Check} className="h-4 w-4 shrink-0 text-ok" />
                  </div>
                )}

                <div className="mt-4 flex flex-col gap-2">
                  {needsInterpose || needsUe4ss ? (
                    <div className="flex items-center gap-3 rounded-group bg-warn-soft p-4">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-warn/10 text-warn">
                        <Icon icon={TriangleAlert} className="h-5 w-5" />
                      </span>
                      <p className="min-w-0 flex-1 text-sm text-fg">
                        {needsInterpose ? t("mods.nexus.install.needInterpose") : t("mods.nexus.install.needUe4ss")}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleMissingLoader()}
                        className={cn(SECONDARY_BUTTON, FOCUS_RING)}
                      >
                        {loaderBusy && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
                        {needsInterpose
                          ? t("mods.nexus.install.installInterpose")
                          : t("mods.nexus.install.installUe4ss")}
                      </button>
                    </div>
                  ) : null}

                  {plan.game_running && (
                    <div className="flex items-center gap-2 rounded-control bg-warn-soft px-3 py-2 text-xs text-warn">
                      <Icon icon={TriangleAlert} className="h-4 w-4 shrink-0" />
                      <span>{t("mods.nexus.install.gameRunning")}</span>
                    </div>
                  )}

                  {hasUe4ssConflict && (
                    <div className="flex items-center gap-2 rounded-control bg-warn-soft px-3 py-2 text-xs text-warn">
                      <Icon icon={TriangleAlert} className="h-4 w-4 shrink-0" />
                      <span>{t("mods.nexus.install.conflictUe4ss")}</span>
                    </div>
                  )}

                  {emptyArchive && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
                    >
                      <Icon icon={CircleAlert} className="h-4 w-4 shrink-0" />
                      <span>{t("mods.nexus.install.errors.emptyArchive")}</span>
                    </div>
                  )}

                  {plan.needs_confirm && conflictCount > 0 && (
                    <div className="flex items-center gap-2 rounded-control bg-warn-soft px-3 py-2 text-xs text-warn">
                      <Icon icon={TriangleAlert} className="h-4 w-4 shrink-0" />
                      <span>{t("mods.nexus.install.backupExisting", { count: conflictCount })}</span>
                    </div>
                  )}

                  {actionError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-control bg-danger-soft px-3 py-2 text-xs text-danger"
                    >
                      <Icon icon={CircleAlert} className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 flex-1">{actionError}</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </BaseModal>
  );
}

export default ModInstallSheet;
