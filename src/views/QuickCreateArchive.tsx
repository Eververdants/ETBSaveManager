import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Check, List, LoaderCircle, Minus, Plus, Search } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { ENDING_LEVELS } from "@/data/endingsData";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { formatDifficulty, isSideStoryline, isMEGUnlocked, loadBasicArchive } from "@/utils/archiveCreationUtils";
import { useArchiveStore } from "@/stores/archiveStore";
import { getLevelImage } from "@/utils/levelUtils";
import { cn } from "@/lib/utils";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";

interface BatchResult {
  success: number;
  failed: number;
  errors: Array<{ name: string; error: string }>;
}

const DIFFICULTIES = ["easy", "normal", "hard", "nightmare"] as const;

export default function QuickCreateArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();

  const allLevels = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ending of [0, 1, 2, 3]) {
      for (const level of ENDING_LEVELS[ending] ?? []) {
        if (!seen.has(level)) {
          seen.add(level);
          list.push(level);
        }
      }
    }
    return list;
  }, []);

  const [selectedLevels, setSelectedLevels] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState<string>("normal");
  const [copies, setCopies] = useState(1);
  const [isCreating, setIsCreating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<BatchResult | null>(null);
  const [showResult, setShowResult] = useState(false);

  const visibleLevels = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allLevels;
    return allLevels.filter((key) => {
      const label = t(`LevelName_Display.${key}`, key).toLowerCase();
      return key.toLowerCase().includes(q) || label.includes(q);
    });
  }, [allLevels, query, t]);

  const archiveNames = useMemo(() => {
    const names: string[] = [];
    for (const levelKey of selectedLevels) {
      if (copies <= 1) names.push(levelKey);
      else for (let i = 1; i <= copies; i++) names.push(`${levelKey}(${i})`);
    }
    return names;
  }, [selectedLevels, copies]);

  const toggleLevel = (key: string) => {
    setSelectedLevels((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAll = () => setSelectedLevels(new Set(visibleLevels));
  const clearAll = () => setSelectedLevels(new Set());

  const canCreate = selectedLevels.size > 0 && !isCreating;

  const handleCreate = async () => {
    if (!canCreate) return;
    setIsCreating(true);
    setProgress(0);
    const targets: Array<{ name: string; level: string }> = [];
    for (const levelKey of selectedLevels) {
      for (let i = 1; i <= copies; i++) {
        targets.push({ name: copies > 1 ? `${levelKey}(${i})` : levelKey, level: levelKey });
      }
    }
    const res: BatchResult = { success: 0, failed: 0, errors: [] };
    try {
      const basicArchive = (await loadBasicArchive()) || {};
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        setProgress(Math.round((i / targets.length) * 100));
        try {
          let name = target.name;
          const check = await tauriArchiveAdapter.checkArchiveName(name, formatDifficulty(difficulty));
          if (check.success && check.data && !check.data.available) {
            if (!check.data.suggestion) throw new Error(t("createArchive.nameTakenConflict", { name }));
            name = check.data.suggestion;
          }
          const isSide = isSideStoryline(target.level);
          const created = await tauriArchiveAdapter.createArchive({
            archiveName: name,
            level: target.level,
            gameMode: "multiplayer",
            difficulty: formatDifficulty(difficulty),
            actualDifficulty: formatDifficulty(difficulty),
            players: [],
            basicArchive: basicArchive as Record<string, unknown>,
            mainEnding: isSide,
            megUnlocked: isMEGUnlocked(target.level) || isSide,
          });
          if (created.success) res.success++;
          else {
            res.failed++;
            res.errors.push({ name, error: created.error || "Unknown error" });
          }
        } catch (error) {
          res.failed++;
          res.errors.push({ name: target.name, error: error instanceof Error ? error.message : String(error) });
        }
      }
      setProgress(100);
      await useArchiveStore.getState().load({ silent: true });
    } catch (error) {
      res.errors.push({ name: "all", error: error instanceof Error ? error.message : String(error) });
      res.failed = Math.max(res.failed, targets.length - res.success);
    }
    setResult(res);
    setIsCreating(false);
    if (res.success > 0 && res.failed === 0) {
      toast.showSuccess(t("quickCreate.result.success", { count: res.success }));
      setSelectedLevels(new Set());
      setShowResult(true);
    } else {
      setShowResult(true);
    }
  };

  const closeResult = () => {
    setShowResult(false);
    if (result && result.failed === 0) {
      setResult(null);
      navigate("/");
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col px-6 py-5">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/select-create-mode")}
            className="flex h-9 w-9 items-center justify-center rounded-pill border border-line bg-surface text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
            aria-label={t("common.back")}
          >
            <Icon icon={ArrowLeft} className="text-xs" />
          </button>
          <h1 className="text-xl font-bold tracking-tight text-fg">{t("quickCreate.title")}</h1>
        </div>
        <button
          type="button"
          disabled={!canCreate}
          onClick={() => void handleCreate()}
          className="inline-flex items-center gap-2 rounded-pill bg-primary px-5 py-2.5 text-sm font-medium text-white shadow-card transition hover:bg-primary-hover disabled:opacity-40"
        >
          <Icon icon={isCreating ? LoaderCircle : Plus} spin={isCreating} />
          {isCreating ? t("quickCreate.creating") : t("quickCreate.create", { count: archiveNames.length })}
        </button>
      </header>

      {isCreating && (
        <div className="mb-4 h-2 overflow-hidden rounded-pill bg-surface-2">
          <div className="h-full rounded-pill bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-5 overflow-hidden lg:grid-cols-[1fr_300px]">
        <section className="flex min-h-0 flex-col gap-3 rounded-surface border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-pill border border-line bg-surface-2 px-4 py-1.5">
              <Icon icon={Search} className="text-xs text-fg-tertiary" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("createArchive.levelSearchPlaceholder")}
                className="w-full bg-transparent text-xs text-fg outline-none placeholder:text-fg-tertiary"
              />
            </div>
            <button
              type="button"
              onClick={selectAll}
              className="rounded-pill border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg transition hover:bg-surface-hover"
            >
              {t("quickCreate.levelGrid.selectAll")}
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="rounded-pill border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg transition hover:bg-surface-hover"
            >
              {t("quickCreate.levelGrid.clearAll")}
            </button>
            <span className="text-xs text-fg-tertiary">
              {t("quickCreate.levelGrid.selected", { count: selectedLevels.size, total: allLevels.length })}
            </span>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-2.5 overflow-y-auto pr-1">
            {visibleLevels.map((levelKey) => {
              const active = selectedLevels.has(levelKey);
              return (
                <button
                  key={levelKey}
                  type="button"
                  onClick={() => toggleLevel(levelKey)}
                  className={cn(
                    "group relative overflow-hidden rounded-group border text-left transition-all duration-150 hover:-translate-y-0.5",
                    active ? "border-primary ring-2 ring-primary/40" : "border-line bg-surface-2/40",
                  )}
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-surface-2">
                    <img
                      src={getLevelImage(levelKey)}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.opacity = "0.2";
                      }}
                    />
                    <span
                      className={cn(
                        "absolute top-1.5 left-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 text-[9px] text-white transition",
                        active ? "border-primary bg-primary" : "border-white/80 bg-black/30",
                      )}
                    >
                      {active && <Icon icon={Check} />}
                    </span>
                  </div>
                  <div className="truncate px-2.5 py-2 text-[11px] font-medium text-fg">
                    {t(`LevelName_Display.${levelKey}`, levelKey)}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-surface border border-line bg-surface p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-fg-secondary">{t("quickCreate.options.difficulty")}</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs text-fg outline-none"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {t(`createArchive.difficultyLevels.${d}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-fg-secondary">{t("quickCreate.options.copies")}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-pill border border-line bg-surface-2 text-fg"
                >
                  <Icon icon={Minus} className="text-xs" strokeWidth={2} />
                </button>
                <span className="min-w-8 text-center text-sm font-semibold text-fg">{copies}</span>
                <button
                  type="button"
                  onClick={() => setCopies((c) => Math.min(99, c + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-pill border border-line bg-surface-2 text-fg"
                >
                  <Icon icon={Plus} className="text-xs" strokeWidth={2} />
                </button>
              </div>
            </label>
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-surface border border-line bg-surface p-4">
            <h3 className="mb-2 text-xs font-semibold text-fg">
              {archiveNames.length > 0
                ? t("quickCreate.preview.title", { count: archiveNames.length })
                : t("quickCreate.preview.empty")}
            </h3>
            <div className="flex flex-wrap gap-1.5 overflow-y-auto">
              {archiveNames.map((name, i) => (
                <span
                  key={`${name}-${i}`}
                  className="rounded-pill bg-surface-2 px-2.5 py-1 text-[10px] text-fg-secondary"
                >
                  {name}
                </span>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <BaseModal
        visible={showResult}
        maxWidth="480px"
        onClose={closeResult}
        title={t("quickCreate.result.successTitle")}
      >
        {result && (
          <div className="flex flex-col gap-4">
            <div className="flex justify-center gap-6">
              <div className="flex flex-col items-center">
                <span className="text-3xl font-bold text-ok">{result.success}</span>
                <span className="text-xs text-fg-tertiary">{t("quickCreate.result.successCount")}</span>
              </div>
              {result.failed > 0 && (
                <div className="flex flex-col items-center">
                  <span className="text-3xl font-bold text-danger">{result.failed}</span>
                  <span className="text-xs text-fg-tertiary">{t("quickCreate.result.failedCount")}</span>
                </div>
              )}
            </div>
            {result.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-group bg-danger-soft p-3 text-xs">
                <div className="mb-1.5 font-semibold text-danger">{t("quickCreate.result.errorDetails")}</div>
                <ul className="space-y-1">
                  {result.errors.map((err, i) => (
                    <li key={i} className="flex flex-col">
                      <span className="font-medium text-fg">{err.name}</span>
                      <span className="break-all text-fg-secondary">{err.error}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowResult(false);
                  setResult(null);
                }}
                className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg"
              >
                {t("quickCreate.result.continueEditing")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowResult(false);
                  setResult(null);
                  navigate("/");
                }}
                className="inline-flex items-center gap-1.5 rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white"
              >
                <Icon icon={List} />
                {t("quickCreate.result.viewArchives")}
              </button>
            </div>
          </div>
        )}
      </BaseModal>
    </div>
  );
}
