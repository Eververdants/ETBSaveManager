import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { Folder, FolderOpen } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import storageService from "@/services/storageService";
import modService, { GAME_ROOT_KEY } from "@/services/modService";
import { GAME_PATH_REASON_KEYS, extractModErrorMessage } from "@/utils/modsUi";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import NexusLibrary from "@/components/mods/NexusLibrary";

export default function Mods() {
  const { t } = useI18n();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [pathValid, setPathValid] = useState<boolean | null>(null);
  const [pathReason, setPathReason] = useState("");
  const [busy, setBusy] = useState(false);

  const commitValidPath = useCallback((root: string) => {
    setGameRoot(root);
    setPathValid(true);
    setPathReason("");
    storageService.setItem(GAME_ROOT_KEY, root);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      if (gameRoot) {
        try {
          const info = await modService.validateGamePath(gameRoot);
          if (cancelled) return;
          if (info.valid) commitValidPath(info.canonical_root || gameRoot);
          else {
            setPathValid(false);
            setPathReason(info.reason);
          }
        } catch (err) {
          if (!cancelled) {
            setPathValid(false);
            console.warn("validateGamePath failed:", err);
          }
        }
        return;
      }

      try {
        const detected = await modService.detectGamePath();
        if (!cancelled && detected) commitValidPath(detected);
      } catch {
        /* auto-detection is best-effort */
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickGameFolder = async () => {
    try {
      const selected = await openFileDialog({ directory: true, multiple: false });
      if (typeof selected !== "string") return;
      const info = await modService.validateGamePath(selected);
      if (!info.valid) {
        const key = GAME_PATH_REASON_KEYS[info.reason];
        notify.error(key ? t(key) : t("mods.gamePath.invalidNotGameRoot"));
        return;
      }
      commitValidPath(info.canonical_root || selected);
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.gamePath.openFailed"));
    }
  };

  const openModsFolder = async () => {
    if (!gameRoot || pathValid !== true || busy) return;
    setBusy(true);
    try {
      await invoke("open_mods_folder", { gameRoot });
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.gamePath.openFailed"));
    } finally {
      setBusy(false);
    }
  };

  const pathErrorKey = GAME_PATH_REASON_KEYS[pathReason];
  const pathErrorText =
    pathValid === false ? (pathErrorKey ? t(pathErrorKey) : pathReason || t("mods.gamePath.invalidNotGameRoot")) : "";

  const secondaryButton =
    "inline-flex h-10 items-center justify-center gap-2 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1] disabled:opacity-40";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-8">
      <h1 className="sr-only">{t("sidebar.mods")}</h1>

      <section className="flex flex-wrap items-center gap-4 rounded-surface border border-line bg-surface p-4 shadow-card">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-control",
              pathValid === false ? "bg-danger-soft text-danger" : "bg-primary/10 text-primary",
            )}
          >
            <Icon icon={Folder} className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold text-fg-secondary">{t("mods.gamePath.title")}</h2>
              {pathValid !== null && (
                <span className={cn("h-2 w-2 rounded-full", pathValid ? "bg-ok" : "bg-danger")} aria-hidden="true" />
              )}
            </div>
            <p
              className={cn(
                "mt-1 truncate font-mono text-xs leading-4",
                gameRoot && pathValid !== false ? "text-fg" : "text-fg-tertiary",
              )}
              title={gameRoot || undefined}
            >
              {gameRoot || t("mods.gamePath.notSet")}
            </p>
            {pathErrorText && <p className="mt-1 text-xs leading-4 text-danger">{pathErrorText}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {gameRoot && pathValid === true && (
            <button type="button" disabled={busy} onClick={() => void openModsFolder()} className={secondaryButton}>
              <Icon icon={FolderOpen} className="h-4 w-4" />
              {t("mods.gamePath.openFolder")}
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void pickGameFolder()} className={secondaryButton}>
            {t("mods.gamePath.choose")}
          </button>
        </div>
      </section>

      <NexusLibrary />
    </div>
  );
}
