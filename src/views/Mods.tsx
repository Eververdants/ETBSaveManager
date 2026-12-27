import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { Check, ChevronDown, Folder, FolderOpen, LoaderCircle } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import storageService from "@/services/storageService";
import modService, { GAME_ROOT_KEY } from "@/services/modService";
import { GAME_PATH_REASON_KEYS, extractModErrorMessage } from "@/utils/modsUi";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import PopoverPanel from "@/components/ui/PopoverPanel";
import NexusLibrary from "@/components/mods/NexusLibrary";

export default function Mods() {
  const { t } = useI18n();
  const [gameRoot, setGameRoot] = useState(() => String(storageService.getItem<string>(GAME_ROOT_KEY) || ""));
  const [pathValid, setPathValid] = useState<boolean | null>(null);
  const [pathReason, setPathReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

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
      setMenuOpen(false);
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.gamePath.openFailed"));
    }
  };

  const openGameFolder = async () => {
    if (!gameRoot || pathValid !== true || busy) return;
    setBusy(true);
    try {
      await invoke("open_mods_folder", { gameRoot });
      setMenuOpen(false);
    } catch (err) {
      notify.error(extractModErrorMessage(err) || t("mods.gamePath.openFailed"));
    } finally {
      setBusy(false);
    }
  };

  const pathErrorKey = GAME_PATH_REASON_KEYS[pathReason];
  const pathErrorText =
    pathValid === false ? (pathErrorKey ? t(pathErrorKey) : pathReason || t("mods.gamePath.invalidNotGameRoot")) : "";

  const pathControl = (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-expanded={menuOpen}
        aria-haspopup="dialog"
        title={gameRoot || t("mods.gamePath.title")}
        className={cn(
          "inline-flex h-8 max-w-44 shrink-0 items-center gap-1.5 rounded-control border bg-surface px-2.5 text-xs transition-colors duration-150",
          pathValid === false
            ? "border-danger/35 text-danger hover:bg-danger-soft"
            : "border-line text-fg-secondary hover:bg-fg/[0.04] hover:text-fg",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            pathValid === true ? "bg-ok" : pathValid === false ? "bg-danger" : "bg-fg-tertiary",
          )}
        />
        <Icon icon={Folder} className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{t("mods.gamePath.title")}</span>
        <Icon
          icon={ChevronDown}
          className={cn("h-3 w-3 shrink-0 opacity-60 transition-transform duration-150", menuOpen && "rotate-180")}
        />
      </button>

      <PopoverPanel open={menuOpen} className="w-80">
        <div className="rounded-surface border border-fg/12 bg-elevated p-3 shadow-card-hover">
          <div className="flex items-start gap-2.5 rounded-control bg-fg/[0.035] p-2.5">
            <Icon icon={Folder} className="mt-0.5 h-4 w-4 shrink-0 text-fg-tertiary" />
            <p
              className="line-clamp-2 min-w-0 flex-1 font-mono text-xs leading-5 break-all text-fg"
              title={gameRoot || undefined}
            >
              {gameRoot || t("mods.gamePath.notSet")}
            </p>
            {pathValid === true && <Icon icon={Check} className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" />}
          </div>

          {pathErrorText && <p className="mt-2 px-0.5 text-xs leading-4 text-danger">{pathErrorText}</p>}

          <div className="mt-3 flex items-center justify-end gap-2">
            {gameRoot && pathValid === true && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void openGameFolder()}
                className="inline-flex h-8 items-center gap-1.5 rounded-control bg-fg/[0.06] px-2.5 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1] disabled:opacity-40"
              >
                <Icon icon={busy ? LoaderCircle : FolderOpen} className="h-3.5 w-3.5" spin={busy} />
                {t("mods.gamePath.openFolder")}
              </button>
            )}
            <button
              type="button"
              onClick={() => void pickGameFolder()}
              className="inline-flex h-8 items-center rounded-control bg-primary px-2.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-primary-hover"
            >
              {t("mods.gamePath.choose")}
            </button>
          </div>
        </div>
      </PopoverPanel>
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col px-6 pt-4 pb-6">
      <h1 className="sr-only">{t("sidebar.mods")}</h1>
      <NexusLibrary pathControl={pathControl} />
    </div>
  );
}
