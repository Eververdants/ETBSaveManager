import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import type { PlayerDraft } from "@/domain/archive/creation";
import Icon from "@/components/ui/Icon";
import { LoadoutBoard } from "./LoadoutBoard";

export interface PlayerLoadoutPageProps {
  players: PlayerDraft[];
  onChange: (players: PlayerDraft[]) => void;
  onBack: () => void;
  /** Secondary line under the page title — the draft or archive being edited. */
  subtitle?: string;
  /** Blocking read error shown above the board (e.g. edit page player load failure). */
  notice?: string | null;
}

/**
 * Full-page shell for the shared loadout board. Replaces the old modal sheet
 * so the three-column workbench owns the whole content area; the host studio
 * keeps the draft in its own state and swaps back when this page closes.
 */
export function PlayerLoadoutPage({ players, onChange, onBack, subtitle, notice }: PlayerLoadoutPageProps) {
  const { t } = useI18n();

  return (
    <div className="mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col px-6 pt-5 pb-6">
      <header className="mb-4 flex shrink-0 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            title={t("common.back")}
            aria-label={t("common.back")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-fg/[0.05] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.1] hover:text-fg"
          >
            <Icon icon={ArrowLeft} className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-fg">{t("createStudio.players.title")}</h1>
            {subtitle && <p className="max-w-64 truncate text-xs text-fg-tertiary">{subtitle}</p>}
          </div>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="h-8 shrink-0 rounded-control bg-primary px-3 text-xs font-semibold text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-[0.98]"
        >
          {t("createStudio.done.dismiss")}
        </button>
      </header>

      {notice && (
        <p className="mb-4 shrink-0 rounded-control bg-danger-soft px-3 py-2 text-xs leading-4 text-danger">{notice}</p>
      )}

      <div className="mod-detail-panel flex min-h-0 flex-1 flex-col rounded-surface bg-surface p-4 shadow-[0_2px_16px_-4px_rgba(0,0,0,0.07)]">
        <LoadoutBoard players={players} onChange={onChange} className="min-h-0 flex-1" />
      </div>
    </div>
  );
}

export default PlayerLoadoutPage;
