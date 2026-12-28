import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { nexusService, resolveNexusError } from "@/services/nexusService";
import { useDownloadStore } from "@/stores/downloadStore";
import { nexusFilesUrl } from "@/utils/nexusDetail";
import Icon from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

interface DownloadState {
  modName?: string;
  url?: string;
  fileId?: number;
}

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

export default function ModDownload() {
  const { modId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const state = (location.state ?? {}) as DownloadState;
  const id = Number(modId);
  const queryFileId = Number(new URLSearchParams(location.search).get("file_id") ?? "") || 0;
  const fileId = queryFileId || state.fileId || 0;

  const initialUrl = state.url && state.modName ? state.url : "";
  const [url, setUrl] = useState(initialUrl);
  const [modName, setModName] = useState(state.modName ?? "");
  const [loading, setLoading] = useState(!initialUrl);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const items = useDownloadStore((s) => s.items);
  const activeCount = items.filter((item) => item.state === "downloading").length;

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0 || initialUrl) return;
    let cancelled = false;
    setLoading(true);
    nexusService
      .modDetail(id)
      .then((detail) => {
        if (cancelled) return;
        const filesUrl = nexusFilesUrl(detail.page_url);
        setModName(detail.name);
        setUrl(fileId ? `${filesUrl}&file_id=${fileId}` : filesUrl);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(resolveNexusError(err, t));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, fileId, initialUrl, t]);

  useEffect(() => {
    if (!url) return;
    const element = containerRef.current;
    if (!element) return;
    let disposed = false;

    const bounds = () => {
      const rect = element.getBoundingClientRect();
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    };

    const open = async () => {
      try {
        await invoke("nexus_embed_open", {
          url,
          modId: id,
          modName: modName || `Mod ${id}`,
          fileId: fileId || null,
          ...bounds(),
        });
      } catch (err) {
        if (!disposed) notify.error(resolveNexusError(err, t));
      }
    };

    const resize = () => {
      if (disposed) return;
      void invoke("nexus_embed_resize", bounds()).catch(() => {});
    };

    void open();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    if (headerRef.current) observer.observe(headerRef.current);
    window.addEventListener("resize", resize);
    const firstFrame = requestAnimationFrame(resize);
    const secondFrame = requestAnimationFrame(() => requestAnimationFrame(resize));

    return () => {
      disposed = true;
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      void invoke("nexus_embed_close").catch(() => {});
    };
  }, [url, id, modName, fileId, t]);

  const refresh = async () => {
    try {
      await invoke("nexus_embed_reload");
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <header
        ref={headerRef}
        className="flex items-start gap-4 border-b border-line bg-surface px-6 py-4"
      >
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label={t("mods.nexus.download.back")}
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg",
            FOCUS_RING,
          )}
        >
          <Icon icon={ArrowLeft} className="h-4 w-4" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold text-fg">
              {modName || t("mods.nexus.download.trayTitle")}
            </h1>
            {activeCount > 0 && (
              <span className="inline-flex shrink-0 items-center rounded-pill bg-primary/12 px-2 py-1 text-xs font-medium leading-none tabular-nums text-primary">
                {t("mods.nexus.download.activeDownloads", { count: activeCount })}
              </span>
            )}
          </div>
          <p className="mt-1 max-w-[760px] text-xs leading-5 text-fg-tertiary">
            {t("mods.nexus.download.embedGuidance")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          className={cn(
            "inline-flex h-9 shrink-0 items-center gap-2 rounded-control bg-primary/10 px-3 text-xs font-medium text-primary transition-colors duration-150 hover:bg-primary/15",
            FOCUS_RING,
          )}
        >
          <Icon icon={RefreshCw} className="h-4 w-4" />
          {t("mods.nexus.download.refresh")}
        </button>
      </header>

      <div
        ref={containerRef}
        data-nexus-embed="body"
        className="relative min-h-0 flex-1 overflow-hidden bg-canvas"
      >
        {(loading || !url) && (
          <div className="flex h-full items-center justify-center text-sm text-fg-tertiary">
            {t("mods.nexus.download.loadingPage")}
          </div>
        )}
        {error && (
          <div className="absolute inset-x-0 top-0 border-b border-danger/20 bg-danger-soft px-6 py-3 text-sm text-danger">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}