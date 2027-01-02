import { useNavigate } from "react-router-dom";
import { ChevronRight, Download, FolderDown, Globe2, Link2, Lock, Sparkles, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { resolveNexusError, type NexusFileEntry, type NexusModDetail } from "@/services/mods/nexusService";
import { startNexusDownload } from "@/stores/downloadStore";
import { nexusFilesUrl } from "@/utils/nexus/detail";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import BaseModal from "@/components/ui/BaseModal";

interface DownloadSheetProps {
  open: boolean;
  onClose: () => void;
  detail: NexusModDetail;
  file: NexusFileEntry | null;
  isPremium: boolean;
  hasKey: boolean;
}

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function DownloadSheet({ open, onClose, detail, file, isPremium, hasKey }: DownloadSheetProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const authorDirect = detail.direct_download;
  const directDisabled = !file || !hasKey || (!isPremium && !authorDirect);

  const filesPageUrl = () => {
    const base = nexusFilesUrl(detail.page_url);
    return file ? `${base}&file_id=${file.file_id}` : base;
  };

  const handleDirect = async () => {
    if (!file || directDisabled) return;
    try {
      await startNexusDownload(
        {
          mod_id: detail.mod_id,
          file_id: file.file_id,
          mod_name: detail.name,
          file_name: file.name,
        },
        { modName: detail.name, fileName: file.name },
      );
      onClose();
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  const handleBrowser = () => {
    navigate(`/mods/${detail.mod_id}/download${file ? `?file_id=${file.file_id}` : ""}`, {
      state: { modName: detail.name, url: filesPageUrl(), fileId: file?.file_id, fileName: file?.name },
    });
    onClose();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(filesPageUrl());
      notify.success(t("mods.nexus.download.copied"));
    } catch {
      notify.error(t("mods.nexus.download.copyFailed"));
    }
  };

  return (
    <BaseModal visible={open} onClose={onClose} title={t("mods.nexus.download.title")} maxWidth="520px">
      <div className="flex items-center gap-3 pb-2">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary">
          <Icon icon={Download} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-fg">{detail.name}</p>
          <p className="mt-1 truncate text-xs text-fg-tertiary">
            {file ? `${file.name} · ${file.version}` : t("mods.nexus.detail.files")}
          </p>
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-1">
        <OptionRow
          icon={Download}
          title={t("mods.nexus.download.direct")}
          hint={
            !hasKey
              ? t("mods.nexus.download.needKey")
              : directDisabled
                ? t("mods.nexus.download.directLockedHint")
                : t("mods.nexus.download.directHint")
          }
          badge={
            !hasKey ? (
              <Badge tone="muted" icon={Lock}>
                {t("mods.nexus.download.needKeyBadge")}
              </Badge>
            ) : isPremium ? (
              <Badge tone="primary" icon={Sparkles}>
                Premium
              </Badge>
            ) : authorDirect ? (
              <Badge tone="ok">{t("mods.nexus.download.authorEnabled")}</Badge>
            ) : (
              <Badge tone="muted" icon={Lock}>
                {t("mods.nexus.download.premiumBadge")}
              </Badge>
            )
          }
          disabled={directDisabled}
          onClick={() => void handleDirect()}
        />

        <OptionRow
          icon={Globe2}
          title={t("mods.nexus.download.browser")}
          hint={t("mods.nexus.download.browserHint")}
          onClick={handleBrowser}
        />

        <OptionRow
          icon={Link2}
          title={t("mods.nexus.download.copy")}
          hint={t("mods.nexus.download.copyHint")}
          onClick={() => void handleCopy()}
        />
      </div>

      {!hasKey && (
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate("/mods");
          }}
          className={cn(
            "mt-2 inline-flex h-8 items-center gap-1 rounded-control px-2 text-xs font-medium text-primary transition-colors duration-150 hover:bg-primary/10",
            FOCUS_RING,
          )}
        >
          {t("mods.nexus.download.goConfigure")}
          <Icon icon={ChevronRight} className="h-4 w-4" />
        </button>
      )}

      <div className="mt-3 flex items-center gap-2 rounded-control bg-surface-2 px-3 py-2 text-xs text-fg-tertiary">
        <Icon icon={FolderDown} className="h-4 w-4 shrink-0" />
        <span>{t("mods.nexus.download.savedTo")}</span>
      </div>

      <p className="mt-3 text-xs leading-5 text-fg-tertiary">{t("mods.nexus.download.freeHint")}</p>
    </BaseModal>
  );
}

function Badge({
  children,
  tone,
  icon: BadgeIcon,
}: {
  children: ReactNode;
  tone: "primary" | "ok" | "muted";
  icon?: LucideIcon;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-1 text-xs font-medium leading-none",
        tone === "primary" && "bg-primary/12 text-primary",
        tone === "ok" && "bg-ok-soft text-ok",
        tone === "muted" && "bg-fg/[0.06] text-fg-tertiary",
      )}
    >
      {BadgeIcon && <Icon icon={BadgeIcon} className="h-3 w-3" />}
      {children}
    </span>
  );
}

function OptionRow({
  icon,
  title,
  hint,
  badge,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  badge?: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-control p-3 text-left transition-colors duration-150",
        disabled ? "cursor-not-allowed opacity-45" : "hover:bg-fg/[0.04]",
        FOCUS_RING,
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-fg-secondary">
        <Icon icon={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-fg">{title}</span>
          {badge}
        </span>
        <span className="mt-1 block text-xs leading-5 text-fg-tertiary">{hint}</span>
      </span>
      <Icon icon={ChevronRight} className="h-4 w-4 shrink-0 text-fg-tertiary" />
    </button>
  );
}

export default DownloadSheet;
