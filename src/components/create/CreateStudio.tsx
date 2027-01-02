import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Layers,
  LoaderCircle,
  Minus,
  Plus,
  RotateCcw,
  Users,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { normalizeInvokeError, tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import { formatDifficulty, loadBasicArchive } from "@/utils/archive/creation";
import { getLevelImage } from "@/utils/archive/level";
import { useArchiveStore } from "@/stores/archiveStore";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import SpringSegmentedControl from "@/components/ui/SpringSegmentedControl";
import {
  ALL_GALLERY_LEVELS,
  buildBatchCreateOptions,
  buildBatchTargets,
  buildSingleCreateOptions,
  createEmptyBatchDraft,
  createEmptySingleDraft,
  isSingleDraftReady,
  selectVisibleLevels,
  suggestArchiveName,
  toggleLevelSelection,
  validateArchiveNameInput,
  type BatchDraft,
  type DifficultyValue,
  type SingleDraft,
} from "@/domain/archive/creation";
import { LevelGallery } from "./LevelGallery";
import { CreationPreviewCard, DIFFICULTY_DOT_CLASS } from "./CreationPreviewCard";
import { PlayerLoadoutPage } from "@/components/loadout/PlayerLoadoutPage";

type CreateMode = "single" | "batch";

interface SingleCreatedInfo {
  name: string;
  path: string;
  id: number | null;
}

interface BatchFailure {
  name: string;
  level: string;
  error: string;
}

interface BatchSummary {
  success: number;
  failed: number;
  cancelled: boolean;
  errors: BatchFailure[];
}

const DIFFICULTIES: readonly DifficultyValue[] = ["easy", "normal", "hard", "nightmare"];

export default function CreateStudio() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const mode: CreateMode = searchParams.get("mode") === "batch" ? "batch" : "single";
  const playersView = searchParams.get("view") === "players";
  const setMode = useCallback(
    (next: CreateMode) => {
      setSearchParams(next === "batch" ? { mode: "batch" } : { mode: "single" }, { replace: true });
    },
    [setSearchParams],
  );
  const openPlayersPage = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("view", "players");
      return next;
    });
  }, [setSearchParams]);
  const closePlayersPage = useCallback(() => {
    if (location.key !== "default") {
      navigate(-1);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("view");
        return next;
      },
      { replace: true },
    );
  }, [location.key, navigate, setSearchParams]);

  const [singleDraft, setSingleDraft] = useState<SingleDraft>(createEmptySingleDraft);
  const [batchDraft, setBatchDraft] = useState<BatchDraft>(createEmptyBatchDraft);
  const [visibleLevels, setVisibleLevels] = useState<string[]>(ALL_GALLERY_LEVELS);

  const [conflict, setConflict] = useState<{ suggestion: string } | null>(null);
  const [checkingName, setCheckingName] = useState(false);
  const nameCheckSeqRef = useRef(0);

  const [isCreating, setIsCreating] = useState(false);
  const [singleCreated, setSingleCreated] = useState<SingleCreatedInfo | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [batchSummary, setBatchSummary] = useState<BatchSummary | null>(null);
  const cancelBatchRef = useRef(false);

  const levelLabel = useCallback((key: string) => t(`LevelName_Display.${key}`, key), [t]);
  const difficultyLabel = useCallback((value: DifficultyValue) => t(`createArchive.difficultyLevels.${value}`), [t]);

  /** Backend errors reach the batch list raw; the typed duplicate-name
   *  rejection gets localized copy instead of the English backend message. */
  const localizeBatchError = useCallback(
    (raw: string, fallbackName: string): string => {
      const duplicate = detectDuplicateNameError(raw);
      if (duplicate) {
        return t("editArchive.nameTakenConflict", { name: duplicate.archiveName || fallbackName });
      }
      return raw;
    },
    [t],
  );

  // Single-mode debounced availability check — stale responses ignored by seq token.
  useEffect(() => {
    if (mode !== "single") return;
    const trimmed = singleDraft.name.trim();
    const nameCheck = validateArchiveNameInput(trimmed);
    if (!nameCheck.valid) {
      nameCheckSeqRef.current += 1;
      setConflict(null);
      setCheckingName(false);
      return;
    }
    const seq = ++nameCheckSeqRef.current;
    setCheckingName(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await tauriArchiveAdapter.checkArchiveName(trimmed, formatDifficulty(singleDraft.difficulty));
        if (seq !== nameCheckSeqRef.current) return;
        if (result.success && result.data && !result.data.available) {
          setConflict({ suggestion: result.data.suggestion });
        } else {
          setConflict(null);
        }
      } catch {
        if (seq === nameCheckSeqRef.current) setConflict(null);
      } finally {
        if (seq === nameCheckSeqRef.current) setCheckingName(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [mode, singleDraft.name, singleDraft.difficulty]);

  const handleLevelToggle = useCallback(
    (levelKey: string) => {
      if (mode === "single") {
        setSingleCreated(null);
        setSingleDraft((prev) => ({
          ...prev,
          levelKey,
          name: prev.nameTouched ? prev.name : suggestArchiveName(levelLabel(levelKey)),
        }));
      } else {
        setBatchSummary(null);
        setBatchDraft((prev) => ({
          ...prev,
          selectedLevels: toggleLevelSelection(prev.selectedLevels, levelKey),
        }));
      }
    },
    [levelLabel, mode],
  );

  const handleVisibleLevelsChange = useCallback((levels: string[]) => {
    setVisibleLevels(levels);
  }, []);

  const handleDifficultyChange = useCallback(
    (value: DifficultyValue) => {
      if (mode === "single") {
        setSingleCreated(null);
        setSingleDraft((prev) => ({ ...prev, difficulty: value }));
      } else {
        setBatchDraft((prev) => ({ ...prev, difficulty: value }));
      }
    },
    [mode],
  );

  const nameValidation = validateArchiveNameInput(singleDraft.name);
  const activeNameError =
    singleDraft.name.trim() !== "" && !nameValidation.valid
      ? nameValidation.error === "underscore"
        ? t("createStudio.name.invalidUnderscore")
        : nameValidation.error === "tooLong"
          ? t("createStudio.name.tooLong", { max: 64 })
          : t("createStudio.name.invalidChars")
      : null;

  const batchTargets = useMemo(
    () => buildBatchTargets(batchDraft.selectedLevels, batchDraft.copies, batchDraft.namePrefix),
    [batchDraft.selectedLevels, batchDraft.copies, batchDraft.namePrefix],
  );
  const batchPrefixInvalid =
    batchDraft.namePrefix.trim() !== "" && !validateArchiveNameInput(batchDraft.namePrefix).valid;

  const canCreateSingle = Boolean(singleDraft.levelKey && isSingleDraftReady(singleDraft) && !conflict && !isCreating);
  const canCreateBatch = batchTargets.length > 0 && !batchPrefixInvalid && !isCreating;

  const runCreateSingle = useCallback(async () => {
    if (!singleDraft.levelKey || isCreating) return;
    if (!isSingleDraftReady(singleDraft)) return;
    setIsCreating(true);
    try {
      // Fresh guard right before writing so a late race never overwrites on disk.
      const finalCheck = await tauriArchiveAdapter.checkArchiveName(
        singleDraft.name.trim(),
        formatDifficulty(singleDraft.difficulty),
      );
      if (finalCheck.success && finalCheck.data && !finalCheck.data.available) {
        setConflict({ suggestion: finalCheck.data.suggestion });
        setIsCreating(false);
        return;
      }

      const basicArchive = (await loadBasicArchive()) || {};
      const options = buildSingleCreateOptions(singleDraft, basicArchive);
      const result = await tauriArchiveAdapter.createArchive(options);
      if (!result.success) throw new Error(result.error || "Failed to create archive");

      const savedPath = result.data || "";
      await useArchiveStore
        .getState()
        .load({ silent: true })
        .catch(() => undefined);
      const found = useArchiveStore
        .getState()
        .archives.find((a) => savedPath && a.path.toLowerCase() === savedPath.toLowerCase());
      setSingleCreated({ name: options.archiveName, path: savedPath, id: found?.id ?? null });
      setConflict(null);
    } catch (error) {
      const msg = normalizeInvokeError(error);
      toast.showError(t("createArchive.createFailed", { error: msg }));
    } finally {
      setIsCreating(false);
    }
  }, [isCreating, singleDraft, t, toast]);

  const runCreateBatch = useCallback(async () => {
    if (!canCreateBatch) return;
    cancelBatchRef.current = false;
    setIsCreating(true);
    setBatchSummary(null);
    const targets = batchTargets;
    setBatchProgress({ done: 0, total: targets.length });

    let success = 0;
    const errors: BatchFailure[] = [];
    let cancelled = false;
    try {
      const basicArchive = (await loadBasicArchive()) || {};
      for (let i = 0; i < targets.length; i++) {
        if (cancelBatchRef.current) {
          cancelled = true;
          break;
        }
        const target = targets[i];
        try {
          let resolvedName = target.name;
          const check = await tauriArchiveAdapter.checkArchiveName(
            resolvedName,
            formatDifficulty(batchDraft.difficulty),
          );
          if (check.success && check.data && !check.data.available) {
            if (!check.data.suggestion) throw new Error(t("createStudio.name.unavailable"));
            resolvedName = check.data.suggestion;
          }
          const created = await tauriArchiveAdapter.createArchive(
            buildBatchCreateOptions({ ...target, name: resolvedName }, batchDraft.difficulty, basicArchive),
          );
          if (created.success) success += 1;
          else
            errors.push({
              name: target.name,
              level: target.level,
              error: localizeBatchError(created.error || "Unknown error", target.name),
            });
        } catch (error) {
          errors.push({
            name: target.name,
            level: target.level,
            error: localizeBatchError(normalizeInvokeError(error), target.name),
          });
        }
        setBatchProgress({ done: i + 1, total: targets.length });
      }
      await useArchiveStore
        .getState()
        .load({ silent: true })
        .catch(() => undefined);
    } finally {
      setBatchProgress(null);
      setBatchSummary({ success, failed: errors.length, cancelled, errors });
      setIsCreating(false);
    }
  }, [batchDraft.difficulty, batchTargets, canCreateBatch, localizeBatchError, t]);

  const dismissBatchSummary = () => {
    if (batchSummary && batchSummary.failed > 0) {
      // Keep only the failed levels selected so a retry is one click.
      const retryLevels = Array.from(new Set(batchSummary.errors.map((e) => e.level)));
      setBatchDraft((prev) => ({ ...prev, selectedLevels: retryLevels }));
    } else if (batchSummary && batchSummary.failed === 0 && !batchSummary.cancelled) {
      setBatchDraft((prev) => ({ ...prev, selectedLevels: [] }));
    }
    setBatchSummary(null);
  };

  // Ctrl/Cmd + Enter triggers the primary action (never while the players page is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playersView || !(e.ctrlKey || e.metaKey) || e.key !== "Enter") return;
      e.preventDefault();
      if (mode === "single" && canCreateSingle) void runCreateSingle();
      else if (mode === "batch" && canCreateBatch) void runCreateBatch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [canCreateBatch, canCreateSingle, mode, playersView, runCreateBatch, runCreateSingle]);

  const difficultyOptions = DIFFICULTIES.map((value) => ({
    value,
    label: difficultyLabel(value),
    leading: <span className={cn("h-2 w-2 shrink-0 rounded-full", DIFFICULTY_DOT_CLASS[value])} />,
  }));
  const activeDifficulty = mode === "single" ? singleDraft.difficulty : batchDraft.difficulty;

  const singleTitle = singleDraft.name.trim() || t("createStudio.preview.unnamed");
  const singleSubtitle = singleDraft.levelKey ? levelLabel(singleDraft.levelKey) : t("createStudio.preview.emptyLevel");
  const singleFilePreview = `MULTIPLAYER_${singleDraft.name.trim() || "Archive"}_${formatDifficulty(
    singleDraft.difficulty,
  )}.sav`;

  const fanLevels = batchDraft.selectedLevels.slice(0, 3);
  const filledPlayerSlots = singleDraft.players.reduce((sum, p) => sum + p.inventory.filter(Boolean).length, 0);

  if (playersView) {
    return (
      <PlayerLoadoutPage
        players={singleDraft.players}
        onChange={(players) => setSingleDraft((prev) => ({ ...prev, players }))}
        onBack={closePlayersPage}
        subtitle={singleTitle}
      />
    );
  }

  return (
    <div className="mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col px-6 pt-5 pb-6">
      <header className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-4">
        <SpringSegmentedControl<CreateMode>
          label={t("createStudio.title")}
          value={mode}
          onChange={setMode}
          className="w-60"
          options={[
            { value: "single", label: t("createStudio.mode.single"), icon: Plus },
            { value: "batch", label: t("createStudio.mode.batch"), icon: Layers },
          ]}
        />

        {mode === "batch" && (
          <div className="flex items-center gap-2">
            <span className="flex h-8 items-center rounded-pill bg-surface px-3 text-xs font-medium text-fg-secondary tabular-nums">
              {t("createStudio.selectedCount", { count: batchDraft.selectedLevels.length })}
            </span>
            <button
              type="button"
              onClick={() =>
                setBatchDraft((prev) => ({
                  ...prev,
                  selectedLevels: selectVisibleLevels(prev.selectedLevels, visibleLevels),
                }))
              }
              disabled={visibleLevels.length === 0 || isCreating}
              className="h-8 rounded-control bg-surface px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-surface-hover disabled:opacity-40"
            >
              {t("createStudio.selectAll")}
            </button>
            <button
              type="button"
              disabled={batchDraft.selectedLevels.length === 0 || isCreating}
              onClick={() => setBatchDraft((prev) => ({ ...prev, selectedLevels: [] }))}
              className="h-8 rounded-control bg-surface px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-surface-hover disabled:opacity-40"
            >
              {t("createStudio.clearSelection")}
            </button>
          </div>
        )}
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
        <LevelGallery
          multi={mode === "batch"}
          singleSelected={singleDraft.levelKey}
          batchSelected={batchDraft.selectedLevels}
          onToggle={handleLevelToggle}
          onVisibleLevelsChange={handleVisibleLevelsChange}
        />

        <aside
          aria-label={t("createStudio.title")}
          className="flex min-h-0 flex-col overflow-hidden rounded-surface bg-surface p-4 shadow-[0_2px_16px_-4px_rgba(0,0,0,0.07)]"
        >
          {/* Scrollport bleeds over the panel padding with compensating padding, so the
              preview card's hover lift, tilt and shadow are not clipped by the surface. */}
          <div className="search-scrollbar -mt-4 -mr-4 -ml-4 flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pt-4 pr-4 pl-4">
            {/* Top preview block — fixed aspect ratio keeps everything below rock steady */}
            <div key={mode} className="mod-detail-panel">
              {mode === "single" ? (
                <CreationPreviewCard
                  levelKey={singleDraft.levelKey}
                  title={singleTitle}
                  subtitle={singleSubtitle}
                  difficulty={singleDraft.difficulty}
                  difficultyLabel={difficultyLabel(singleDraft.difficulty)}
                  fileNamePreview={singleFilePreview}
                />
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-surface bg-surface-2/60">
                    {fanLevels.length === 0 ? (
                      <div className="flex flex-col items-center gap-2 text-fg-tertiary">
                        <Icon icon={Layers} className="h-7 w-7" />
                        <span className="text-xs">{t("createStudio.preview.emptyLevel")}</span>
                      </div>
                    ) : (
                      fanLevels.map((levelKey, idx) => {
                        const count = fanLevels.length;
                        const center = (count - 1) / 2;
                        const offset = idx - center;
                        return (
                          <div
                            key={levelKey}
                            style={{
                              transform: `translate(-50%, -50%) translate3d(${offset * 44}px, ${Math.abs(offset) * 4}px, 0) rotate(${offset * 7}deg)`,
                              zIndex: 10 - Math.abs(offset),
                            }}
                            className="absolute top-1/2 left-1/2 h-32 w-48 overflow-hidden rounded-surface shadow-[0_12px_28px_-8px_rgba(0,0,0,0.32)] transition-[transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
                          >
                            <img
                              src={getLevelImage(levelKey)}
                              alt=""
                              className="h-full w-full object-cover"
                              draggable={false}
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pt-6 pb-3 text-[11px] font-medium text-white">
                              <span className="block truncate">{levelLabel(levelKey)}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <span className="absolute top-3 right-3 z-30 flex h-6 items-center rounded-pill bg-black/45 px-2 text-[11px] font-semibold text-white tabular-nums backdrop-blur-md">
                      {batchDraft.selectedLevels.length}
                    </span>
                  </div>
                  <p className="truncate px-1 text-[11px] leading-4 text-fg-tertiary">
                    {t("createStudio.preview.archives", { count: batchTargets.length })}
                  </p>
                </div>
              )}
            </div>

            {/* Shared difficulty section — never remounts on mode switch so thumb springs */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-fg-secondary">{t("createStudio.difficulty")}</span>
              <SpringSegmentedControl<DifficultyValue>
                label={t("createStudio.difficulty")}
                options={difficultyOptions}
                value={activeDifficulty}
                onChange={handleDifficultyChange}
                className="w-full"
              />
              {activeDifficulty === "nightmare" && (
                <p className="text-[11px] leading-4 text-warn">{t("createStudio.nightmareHint")}</p>
              )}
            </div>

            {mode === "single" ? (
              singleCreated ? (
                <div
                  key="single-done"
                  className="mod-detail-panel flex flex-col items-center gap-3 rounded-group bg-fg/[0.04] p-4 text-center"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ok-soft text-ok">
                    <Icon icon={CircleCheck} className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 w-full">
                    <p className="text-xs font-medium text-fg-secondary">{t("createStudio.done.title")}</p>
                    <p className="mt-1 truncate text-base font-semibold text-fg">{singleCreated.name}</p>
                  </div>
                  <div className="grid w-full grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (singleCreated.id !== null) navigate(`/edit-archive/${singleCreated.id}`);
                        else navigate("/");
                      }}
                      className="h-10 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1]"
                    >
                      {t("createStudio.done.edit")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const base = singleDraft.name.trim();
                        setSingleCreated(null);
                        setConflict(null);
                        if (!base) {
                          setSingleDraft(createEmptySingleDraft());
                          return;
                        }
                        void tauriArchiveAdapter
                          .checkArchiveName(base, formatDifficulty(singleDraft.difficulty))
                          .then((res) => {
                            const nextName =
                              res.success && res.data && !res.data.available && res.data.suggestion
                                ? res.data.suggestion
                                : base;
                            setSingleDraft((prev) => ({ ...prev, name: nextName }));
                          });
                      }}
                      className="h-10 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors duration-150 hover:bg-fg/[0.1]"
                    >
                      {t("createStudio.done.another")}
                    </button>
                  </div>
                </div>
              ) : (
                <div key="single-form" className="mod-detail-panel flex flex-col gap-4">
                  {/* Name */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="studio-archive-name" className="text-xs font-medium text-fg-secondary">
                        {t("createStudio.name.label")}
                      </label>
                      {singleDraft.nameTouched && singleDraft.levelKey && (
                        <button
                          type="button"
                          onClick={() =>
                            setSingleDraft((prev) => ({
                              ...prev,
                              name: prev.levelKey ? suggestArchiveName(levelLabel(prev.levelKey)) : prev.name,
                              nameTouched: false,
                            }))
                          }
                          title={t("createStudio.name.reset")}
                          aria-label={t("createStudio.name.reset")}
                          className="flex h-6 w-6 items-center justify-center rounded-control text-fg-tertiary transition-colors hover:bg-fg/[0.06] hover:text-fg"
                        >
                          <Icon icon={RotateCcw} className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="relative flex items-center">
                      <input
                        id="studio-archive-name"
                        value={singleDraft.name}
                        onChange={(e) =>
                          setSingleDraft((prev) => ({ ...prev, name: e.target.value, nameTouched: true }))
                        }
                        placeholder={t("createStudio.name.placeholder")}
                        className={cn(
                          "h-10 w-full rounded-control bg-fg/[0.05] pr-10 pl-3 text-sm text-fg outline-none transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus:bg-elevated focus:ring-2 placeholder:text-fg-tertiary",
                          activeNameError ? "focus:ring-danger/30" : "focus:ring-primary/25",
                        )}
                      />
                      <span className="pointer-events-none absolute right-3 flex items-center">
                        {checkingName && singleDraft.name.trim() && (
                          <Icon icon={LoaderCircle} spin className="h-4 w-4 text-fg-tertiary" />
                        )}
                        {!checkingName && conflict && <Icon icon={CircleAlert} className="h-4 w-4 text-warn" />}
                        {!checkingName && !conflict && nameValidation.valid && (
                          <Icon icon={Check} className="h-4 w-4 text-ok" />
                        )}
                      </span>
                    </div>
                    {activeNameError && <p className="text-xs text-danger">{activeNameError}</p>}
                    {conflict && !activeNameError && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-surface bg-warn-soft p-2">
                        <span className="text-xs text-fg">{t("createStudio.name.unavailable")}</span>
                        {conflict.suggestion && (
                          <button
                            type="button"
                            onClick={() =>
                              setSingleDraft((prev) => ({
                                ...prev,
                                name: conflict.suggestion,
                                nameTouched: true,
                              }))
                            }
                            className="rounded-control bg-elevated px-2 py-1 text-xs font-medium text-fg shadow-sm transition hover:bg-surface-hover"
                          >
                            {t("createStudio.name.useSuggestion", { suggestion: conflict.suggestion })}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Players & loadout entry */}
                  <button
                    type="button"
                    onClick={openPlayersPage}
                    className="flex h-12 w-full items-center justify-between gap-3 rounded-group bg-fg/[0.04] px-3 text-left transition-colors duration-150 hover:bg-fg/[0.07]"
                  >
                    <span className="flex items-center gap-2">
                      <Icon icon={Users} className="h-4 w-4 text-fg-secondary" />
                      <span className="text-xs font-medium text-fg">{t("createStudio.players.label")}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-fg-tertiary">
                      <span className="tabular-nums">
                        {singleDraft.players.length > 0
                          ? `${t("createStudio.players.count", { count: singleDraft.players.length })}${
                              filledPlayerSlots > 0 ? ` · ${filledPlayerSlots}` : ""
                            }`
                          : t("createStudio.players.empty")}
                      </span>
                      <Icon icon={ChevronRight} className="h-4 w-4" />
                    </span>
                  </button>
                </div>
              )
            ) : batchSummary ? (
              <div key="batch-done" className="mod-detail-panel flex flex-col gap-3">
                <div className="flex items-center gap-4 rounded-group bg-fg/[0.04] p-4">
                  <div className="flex flex-col">
                    <span className="text-2xl font-semibold text-ok tabular-nums">{batchSummary.success}</span>
                    <span className="text-xs text-fg-secondary">
                      {t("createStudio.done.successCount", { count: batchSummary.success })}
                    </span>
                  </div>
                  {batchSummary.failed > 0 && (
                    <div className="flex flex-col">
                      <span className="text-2xl font-semibold text-danger tabular-nums">{batchSummary.failed}</span>
                      <span className="text-xs text-fg-secondary">
                        {t("createStudio.done.failedCount", { count: batchSummary.failed })}
                      </span>
                    </div>
                  )}
                </div>
                {batchSummary.errors.length > 0 && (
                  <ul className="max-h-36 space-y-1 overflow-y-auto rounded-group bg-danger-soft p-2 text-[11px]">
                    {batchSummary.errors.map((err, i) => (
                      <li key={`${err.name}-${i}`} className="truncate text-fg" title={err.error}>
                        {err.name}: {err.error}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <div key="batch-form" className="mod-detail-panel flex flex-col gap-4">
                <div className="flex h-10 items-center justify-between gap-3 rounded-group bg-fg/[0.04] px-3">
                  <span className="text-xs font-medium text-fg-secondary">{t("createStudio.batch.copies")}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBatchDraft((prev) => ({ ...prev, copies: Math.max(1, prev.copies - 1) }))}
                      disabled={batchDraft.copies <= 1}
                      aria-label={t("createStudio.batch.decrease")}
                      title={t("createStudio.batch.decrease")}
                      className="flex h-8 w-8 items-center justify-center rounded-control text-fg transition-colors hover:bg-fg/[0.06] disabled:opacity-40"
                    >
                      <Icon icon={Minus} className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold text-fg tabular-nums">
                      {batchDraft.copies}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchDraft((prev) => ({ ...prev, copies: Math.min(99, prev.copies + 1) }))}
                      disabled={batchDraft.copies >= 99}
                      aria-label={t("createStudio.batch.increase")}
                      title={t("createStudio.batch.increase")}
                      className="flex h-8 w-8 items-center justify-center rounded-control text-fg transition-colors hover:bg-fg/[0.06] disabled:opacity-40"
                    >
                      <Icon icon={Plus} className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <label htmlFor="studio-batch-prefix" className="text-xs font-medium text-fg-secondary">
                    {t("createStudio.batch.prefix")}
                  </label>
                  <input
                    id="studio-batch-prefix"
                    value={batchDraft.namePrefix}
                    onChange={(e) => setBatchDraft((prev) => ({ ...prev, namePrefix: e.target.value }))}
                    placeholder={t("createStudio.batch.prefixPlaceholder")}
                    className={cn(
                      "h-10 rounded-control bg-fg/[0.05] px-3 text-sm text-fg outline-none transition-[background-color,box-shadow] duration-200 focus:bg-elevated focus:ring-2 placeholder:text-fg-tertiary",
                      batchPrefixInvalid ? "focus:ring-danger/30" : "focus:ring-primary/25",
                    )}
                  />
                  {batchPrefixInvalid && <p className="text-xs text-danger">{t("createStudio.name.invalidChars")}</p>}
                </div>
              </div>
            )}
          </div>

          {/* Action footer — outside the scroll area so CTA is never clipped */}
          <div className="mt-4 flex shrink-0 flex-col gap-2">
            {batchProgress && (
              <div className="flex items-center gap-3">
                <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-pill bg-fg/[0.08]">
                  <div
                    className="h-full rounded-pill bg-primary transition-[width] duration-200 ease-out"
                    style={{
                      width: `${Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <span className="text-[11px] text-fg-tertiary tabular-nums">
                  {batchProgress.done}/{batchProgress.total}
                </span>
              </div>
            )}

            {isCreating && mode === "batch" ? (
              <button
                type="button"
                onClick={() => {
                  cancelBatchRef.current = true;
                }}
                className="h-10 w-full rounded-control bg-fg/[0.08] text-sm font-medium text-fg transition-colors hover:bg-fg/[0.12]"
              >
                {t("createStudio.action.cancel")}
              </button>
            ) : singleCreated && mode === "single" ? (
              <button
                type="button"
                onClick={() => navigate("/")}
                className="h-10 w-full rounded-control bg-primary text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-primary-hover active:scale-[0.99]"
              >
                {t("createStudio.done.viewHome")}
              </button>
            ) : batchSummary && mode === "batch" ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={dismissBatchSummary}
                  className="h-10 rounded-control bg-fg/[0.06] text-xs font-semibold text-fg transition-colors hover:bg-fg/[0.1]"
                >
                  {t("createStudio.done.dismiss")}
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  disabled={batchSummary.success === 0}
                  className="h-10 rounded-control bg-primary text-xs font-semibold text-white transition-colors hover:bg-primary-hover disabled:opacity-40"
                >
                  {t("createStudio.done.viewHome")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={mode === "single" ? !canCreateSingle : !canCreateBatch}
                onClick={() => (mode === "single" ? void runCreateSingle() : void runCreateBatch())}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-white transition-[background-color,opacity,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-[0.99] disabled:opacity-40 disabled:active:scale-100"
              >
                {isCreating && <Icon icon={LoaderCircle} spin className="h-4 w-4" />}
                {isCreating
                  ? t("createStudio.action.creating")
                  : mode === "single"
                    ? t("createStudio.action.create")
                    : t("createStudio.action.createBatch", { count: batchTargets.length })}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
