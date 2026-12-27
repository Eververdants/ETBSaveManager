import { useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowUpRight, Bookmark, Clock3, Download, ThumbsUp } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import notify from "@/services/notificationService";
import { resolveNexusError, type NexusMod } from "@/services/nexusService";
import { useNexusStore } from "@/stores/nexusStore";
import { formatNexusRelativeTime } from "@/utils/nexusCatalog";
import { nexusTagLabel } from "@/utils/nexusTags";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";
import { ModCover } from "./ModCard";

export default function ModPreviewDialog({
  mod,
  onClose,
  onSelectTag,
}: {
  mod: NexusMod | null;
  onClose: () => void;
  onSelectTag: (tag: string) => void;
}) {
  const { t, locale } = useI18n();
  const favorites = useNexusStore((s) => s.favorites);
  const toggleFavorite = useNexusStore((s) => s.toggleFavorite);

  // Freeze the last mod while BaseModal plays its exit transition.
  const [snapshot, setSnapshot] = useState<NexusMod | null>(mod);
  if (mod && mod !== snapshot) setSnapshot(mod);
  const current = mod ?? snapshot;

  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }),
    [locale],
  );
  const fullDate = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);

  if (!current) return null;
  const favorite = favorites.includes(current.mod_id);
  const summary = current.summary
    ?.replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const updatedTs = current.updated_ts ? current.updated_ts * 1000 : null;

  const openOnNexus = async () => {
    try {
      await openUrl(current.page_url);
    } catch (err) {
      notify.error(resolveNexusError(err, t));
    }
  };

  return (
    <BaseModal
      visible={Boolean(mod)}
      onClose={onClose}
      title={current.name}
      maxWidth="720px"
      footer={
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => toggleFavorite(current.mod_id)}
            aria-pressed={favorite}
            className="inline-flex h-10 items-center gap-2 rounded-control border border-line bg-surface px-4 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.06]"
          >
            <Icon icon={Bookmark} className={favorite ? "h-4 w-4 fill-current text-primary" : "h-4 w-4"} />
            {favorite ? t("mods.nexus.unfavorite") : t("mods.nexus.favorite")}
          </button>
          <button
            type="button"
            onClick={() => void openOnNexus()}
            className="inline-flex h-10 items-center gap-2 rounded-control bg-primary px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-primary-hover"
          >
            {t("mods.nexus.openOnNexus")}
            <Icon icon={ArrowUpRight} className="h-4 w-4" />
          </button>
        </div>
      }
    >
      <div>
        {/* Media block uses `surface` — one tier below the sheet it sits in — and keeps
            its bottom edge square, the same rule the grid cards follow. */}
        <div className="group aspect-video overflow-hidden rounded-t-surface rounded-b-none bg-neutral-900">
          <ModCover mod={current} className="h-full w-full" eager />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="truncate font-medium text-fg">{current.author || t("mods.nexus.unknownAuthor")}</span>
            {current.version && (
              <span className="inline-flex h-6 shrink-0 items-center rounded-control bg-fg/[0.06] px-2 font-mono text-[11px] text-fg-secondary">
                {current.version}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-4 text-xs text-fg-secondary tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Icon icon={Download} className="h-3.5 w-3.5 text-fg-tertiary" />
              {numbers.format(current.downloads)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Icon icon={ThumbsUp} className="h-3.5 w-3.5 text-fg-tertiary" />
              {numbers.format(current.endorsements)}
            </span>
            {updatedTs && (
              <span className="inline-flex items-center gap-1" title={fullDate.format(updatedTs)}>
                <Icon icon={Clock3} className="h-3.5 w-3.5 text-fg-tertiary" />
                {formatNexusRelativeTime(current.updated_ts, locale)}
              </span>
            )}
          </div>
        </div>

        {current.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1">
            {current.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag(tag)}
                className="h-7 rounded-control bg-fg/[0.05] px-2 text-xs text-fg-secondary transition-colors duration-150 hover:bg-primary/12 hover:text-primary"
              >
                {nexusTagLabel(tag, t)}
              </button>
            ))}
          </div>
        )}

        {summary && <p className="mt-4 text-sm leading-6 text-fg-secondary">{summary}</p>}
      </div>
    </BaseModal>
  );
}
