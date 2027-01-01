import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/i18n/loader";
import { useModalPresence } from "@/hooks/useModalPresence";
import { RADIUS } from "@/styles/radius";
import type { PlayerDraft } from "@/domain/archive/creation";
import { LoadoutBoard } from "./LoadoutBoard";

export interface PlayerLoadoutSheetProps {
  visible: boolean;
  onClose: () => void;
  players: PlayerDraft[];
  onChange: (players: PlayerDraft[]) => void;
}

/**
 * Modal shell for the shared loadout board. Presence transitions are CSS-driven
 * so mid-flight reopen/close reverses cleanly; player data stays in the parent
 * and is never cleared during exit so the snapshot remains intact until unmount.
 */
export function PlayerLoadoutSheet({ visible, onClose, players, onChange }: PlayerLoadoutSheetProps) {
  const { t } = useI18n();
  const { mounted, open, rootRef } = useModalPresence(visible);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      ref={rootRef}
      data-state={open ? "open" : "closed"}
      className="modal-overlay fixed inset-0 z-[300] flex items-center justify-center bg-overlay/45 p-6 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (open && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("createStudio.players.title")}
        tabIndex={-1}
        className="modal-sheet flex flex-col overflow-hidden text-fg outline-none select-none"
        style={{
          width: "min(1100px, calc(100vw - 48px))",
          height: "min(584px, calc(100vh - 48px))",
          borderRadius: RADIUS.sheet,
          backgroundColor: "var(--bg-elevated)",
          boxShadow: "0 32px 80px -20px rgba(0, 0, 0, 0.34), 0 8px 24px -8px rgba(0, 0, 0, 0.14)",
        }}
      >
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 px-6">
          <h3 className="text-lg font-semibold tracking-[-0.01em] text-fg">{t("createStudio.players.title")}</h3>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-control bg-primary px-5 text-xs font-semibold text-white transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-95"
          >
            {t("createStudio.done.dismiss")}
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col px-6 pb-6">
          <LoadoutBoard players={players} onChange={onChange} className="min-h-0 flex-1" />
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default PlayerLoadoutSheet;
