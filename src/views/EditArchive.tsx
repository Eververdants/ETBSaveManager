import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Brain,
  CircleAlert,
  Cog,
  DoorOpen,
  LoaderCircle,
  LockOpen,
  Map as MapIcon,
  Plus,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { useArchiveStore } from "@/stores/archiveStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import { formatDifficulty } from "@/utils/archiveCreationUtils";
import { stripSteamIdSuffix } from "@/utils/steamIdUtils";
import {
  buildPlayerSaveMaps,
  clampSanity,
  createDraftSnapshot,
  DIFFICULTY_KEYS,
  nextActivePlayerIndex,
  normalizeDifficulty,
  normalizeInventory,
  validateSteamIdInput,
  type DifficultyKey,
  type EditDraftFields,
  type EditablePlayer,
} from "@/utils/editArchiveState";
import type { ArchiveData } from "@/types";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import ConfirmModal from "@/components/ui/ConfirmModal";
import LevelPicker from "@/components/archive/LevelPicker";
import EditPreviewCard, { DIFFICULTY_DOT_CLASS } from "@/components/archive/EditPreviewCard";
import SpringSegmentedControl, { type SpringSegmentedOption } from "@/components/ui/SpringSegmentedControl";
import InventoryEditor from "@/components/feature/InventoryEditor";
import "./editArchive.css";

type EditPlayer = EditablePlayer;
type TabId = "basic" | "level" | "players";
type NameConflict = { value: string; difficulty: string; suggestion: string | null };

const TAB_IDS: readonly TabId[] = ["basic", "level", "players"];

const TAB_META: ReadonlyArray<{ id: TabId; labelKey: string; icon: LucideIcon }> = [
  { id: "basic", labelKey: "editArchive.tabs.basic", icon: Cog },
  { id: "level", labelKey: "editArchive.tabs.level", icon: MapIcon },
  { id: "players", labelKey: "editArchive.tabs.players", icon: Users },
];

function cloneDraft(fields: EditDraftFields): EditDraftFields {
  return {
    name: fields.name,
    currentLevel: fields.currentLevel,
    difficulty: fields.difficulty,
    players: fields.players.map((player) => ({ ...player, inventory: player.inventory.slice() })),
  };
}

/** Cancels any in-flight entrance before starting the next — rapid switches never queue. */
function useInterruptibleReveal(trigger: string) {
  const ref = useRef<HTMLDivElement>(null);
  const animationRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    animationRef.current?.cancel();
    animationRef.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = element.animate(
      [
        { opacity: 0.3, transform: "translate3d(0, 8px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ],
      { duration: 240, easing: "cubic-bezier(0.32,0.72,0,1)" },
    );
    animationRef.current = animation;
    return () => {
      animation.cancel();
      if (animationRef.current === animation) animationRef.current = null;
    };
  }, [trigger]);

  return ref;
}

export default function EditArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const params = useParams<{ archiveData?: string }>();

  const [archive, setArchive] = useState<ArchiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("basic");

  const [name, setName] = useState("");
  const [currentLevel, setCurrentLevel] = useState("Level0");
  const [difficulty, setDifficulty] = useState<DifficultyKey>("normal");
  const [players, setPlayers] = useState<EditPlayer[]>([]);
  const [activePlayer, setActivePlayer] = useState(0);

  const [newSteamId, setNewSteamId] = useState("");
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savingHub, setSavingHub] = useState(false);

  const [baselineSnapshot, setBaselineSnapshot] = useState("");
  const baselineDraftRef = useRef<EditDraftFields | null>(null);
  const [confirmAction, setConfirmAction] = useState<"leave" | "revert" | null>(null);

  const [nameConflict, setNameConflict] = useState<NameConflict | null>(null);
  const [checkingName, setCheckingName] = useState(false);

  const panelRef = useInterruptibleReveal(tab);
  const currentPlayerKey = players[activePlayer]?.steamId ?? "none";
  const playerPanelRef = useInterruptibleReveal(currentPlayerKey);

  const loadPlayers = useCallback(
    async (path: string): Promise<EditPlayer[]> => {
      try {
        const playerData = await invoke<{
          ids: string[];
          sanities: Record<string, number>;
          inventories: Record<string, string[]>;
        }>("get_player_data", { filePath: path });
        const list: EditPlayer[] = [];
        if (!playerData?.ids) return list;
        playerData.ids.forEach((fullId, index) => {
          if (!fullId?.trim()) return;
          const rawInv =
            playerData.inventories?.[fullId] ??
            (playerData.inventories as unknown as Record<number, string[]>)?.[index] ??
            [];
          let processedId: string;
          let isOffline = false;
          let username: string | null = null;
          if (fullId.includes("-") && !fullId.includes("_+_|")) {
            processedId = fullId.split("-")[0];
            isOffline = true;
            username = `${processedId}${t("common.localPlayerSuffix")}`;
          } else {
            processedId = stripSteamIdSuffix(fullId);
          }
          list.push({
            steamId: processedId,
            originalSteamId: fullId,
            inventory: normalizeInventory(rawInv),
            sanity: clampSanity(
              playerData.sanities?.[fullId] ??
                (playerData.sanities as unknown as Record<number, number>)?.[index] ??
                100,
            ),
            username,
            isOfflinePlayer: isOffline,
          });
        });
        return list;
      } catch (err) {
        console.warn("Failed to load player data:", err);
        return [];
      }
    },
    [t],
  );

  useEffect(() => {
    let disposed = false;
    const init = async () => {
      setLoading(true);
      setError(null);
      try {
        let data: ArchiveData | null = null;
        const param = params.archiveData;
        if (param) {
          if (param.trim().startsWith("{")) {
            data = JSON.parse(param) as ArchiveData;
          } else {
            const store = useArchiveStore.getState();
            if (store.archives.length === 0) await store.load({ silent: true });
            data = useArchiveStore.getState().archives.find((item) => String(item.id) === param) ?? null;
          }
        }
        if (disposed) return;
        if (!data) {
          setError(t("editArchive.noArchiveLoaded"));
          setLoading(false);
          return;
        }

        const loadedPlayers = await loadPlayers(data.path);
        if (disposed) return;
        const initialLevel = data.currentLevel || "Level0";
        const initialDifficulty = normalizeDifficulty(data.archiveDifficulty);
        const initialDraft: EditDraftFields = {
          name: data.name,
          currentLevel: initialLevel,
          difficulty: initialDifficulty,
          players: loadedPlayers,
        };

        setArchive(data);
        setName(initialDraft.name);
        setCurrentLevel(initialLevel);
        setDifficulty(initialDifficulty);
        setPlayers(loadedPlayers);
        setActivePlayer(0);
        setNewSteamId("");
        setPlayerError(null);
        setNameConflict(null);
        baselineDraftRef.current = cloneDraft(initialDraft);
        setBaselineSnapshot(createDraftSnapshot(initialDraft));
        setLoading(false);
      } catch (err) {
        if (disposed) return;
        console.error("Failed to initialize archive:", err);
        setError(t("editArchive.parseFailed") + " " + (err instanceof Error ? err.message : String(err)));
        setLoading(false);
      }
    };
    void init();
    return () => {
      disposed = true;
    };
  }, [params.archiveData, loadPlayers, t]);

  const trimmedName = name.trim();
  const hasUnderscore = name.includes("_");
  const currentSnapshot = useMemo(
    () => createDraftSnapshot({ name, currentLevel, difficulty, players }),
    [currentLevel, difficulty, name, players],
  );
  const isDirty = Boolean(archive) && Boolean(baselineSnapshot) && currentSnapshot !== baselineSnapshot;
  const nameFormatError = hasUnderscore ? t("createArchive.archiveNameError") : null;
  const activeConflict =
    nameConflict && nameConflict.value === trimmedName && nameConflict.difficulty === difficulty ? nameConflict : null;

  useEffect(() => {
    setNameConflict(null);
    if (!archive || !trimmedName || hasUnderscore) {
      setCheckingName(false);
      return;
    }
    let cancelled = false;
    setCheckingName(true);
    const timer = window.setTimeout(() => {
      void tauriArchiveAdapter
        .checkArchiveName(trimmedName, formatDifficulty(difficulty), archive.path)
        .then((result) => {
          if (cancelled) return;
          setCheckingName(false);
          if (result.success && result.data && !result.data.available) {
            setNameConflict({ value: trimmedName, difficulty, suggestion: result.data.suggestion ?? null });
          }
        })
        .catch(() => {
          if (!cancelled) setCheckingName(false);
        });
    }, 420);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [archive, difficulty, hasUnderscore, trimmedName]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const addPlayer = useCallback(() => {
    const validation = validateSteamIdInput(newSteamId);
    if (!validation.valid) {
      const messageKey =
        validation.reason === "required"
          ? "editArchive.steamIdRequired"
          : validation.reason === "length"
            ? "editArchive.steamIdLengthError"
            : "editArchive.steamIdInvalid";
      setPlayerError(t(messageKey));
      return;
    }
    if (players.some((player) => player.steamId === validation.processedSteamId)) {
      setPlayerError(t("editArchive.steamIdDuplicate", { steamId: validation.processedSteamId }));
      return;
    }
    const next: EditPlayer = {
      steamId: validation.processedSteamId,
      inventory: Array(12).fill(null),
      sanity: 100,
      username: validation.isOfflinePlayer ? `${validation.processedSteamId}${t("common.localPlayerSuffix")}` : null,
      isOfflinePlayer: validation.isOfflinePlayer,
    };
    setPlayers((prev) => [...prev, next]);
    setActivePlayer(players.length);
    setNewSteamId("");
    setPlayerError(null);
    toast.showSuccess(t("editArchive.playerAddedSuccess"));
  }, [newSteamId, players, t, toast]);

  const removePlayer = useCallback(
    (index: number) => {
      const nextLength = Math.max(0, players.length - 1);
      setPlayers((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
      setActivePlayer((current) => nextActivePlayerIndex(current, index, nextLength));
      setPlayerError(null);
    },
    [players.length],
  );

  const updateInventory = useCallback((playerIndex: number, slot: number, item: string | null) => {
    setPlayers((prev) =>
      prev.map((player, index) => {
        if (index !== playerIndex) return player;
        const nextInventory = normalizeInventory(player.inventory);
        nextInventory[slot] = item;
        return { ...player, inventory: nextInventory };
      }),
    );
  }, []);

  const updateSanity = useCallback((playerIndex: number, value: number) => {
    setPlayers((prev) =>
      prev.map((player, index) => (index === playerIndex ? { ...player, sanity: clampSanity(value) } : player)),
    );
  }, []);

  const unlockHubDoors = async () => {
    if (!archive?.path || savingHub) return;
    setSavingHub(true);
    try {
      await invoke("unlock_all_hub_doors", { filePath: archive.path });
      toast.showSuccess(t("editArchive.hubDoorsUnlocked"));
    } catch (err) {
      toast.showError(String(err));
    } finally {
      setSavingHub(false);
    }
  };

  const save = useCallback(async () => {
    if (!archive || isSaving || !isDirty) return;
    if (!trimmedName || hasUnderscore) {
      toast.showError(t("createArchive.archiveNameError"));
      return;
    }
    setIsSaving(true);
    try {
      const check = await tauriArchiveAdapter.checkArchiveName(trimmedName, formatDifficulty(difficulty), archive.path);
      if (check.success && check.data && !check.data.available) {
        setNameConflict({ value: trimmedName, difficulty, suggestion: check.data.suggestion ?? null });
        toast.showError(t("editArchive.nameTakenConflict", { name: trimmedName }));
        return;
      }

      const { playerInventory, playerSanity } = buildPlayerSaveMaps(players);
      const saveData = {
        path: archive.path,
        name: trimmedName,
        mode: "Multiplayer",
        currentLevel,
        difficulty: formatDifficulty(difficulty),
        actualDifficulty: formatDifficulty(difficulty),
        playerInventory,
        playerSanity,
      };
      const outputDir = `${await invoke<string>("get_local_appdata")}\\EscapeTheBackrooms\\Saved\\SaveGames`;
      await invoke("handle_edit_save", { jsonInput: { saveData: { jsonData: saveData, outputDir } } });
      toast.showSuccess(t("editArchive.saveSuccess"));
      void useArchiveStore.getState().load({ silent: true });
      navigate("/");
    } catch (err) {
      const duplicate = detectDuplicateNameError(err);
      if (duplicate) {
        toast.showError(t("editArchive.nameTakenConflict", { name: duplicate.archiveName || name }));
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        if (/Access is denied|os error 5/i.test(msg)) toast.showError(t("editArchive.saveErrorAccessDenied"));
        else if (/being used|占用/i.test(msg)) toast.showError(t("editArchive.saveErrorFileInUse"));
        else toast.showError(t("editArchive.saveError", { error: msg }));
      }
    } finally {
      setIsSaving(false);
    }
  }, [
    archive,
    currentLevel,
    difficulty,
    hasUnderscore,
    isDirty,
    isSaving,
    name,
    navigate,
    players,
    t,
    toast,
    trimmedName,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void save();
      } else if (["1", "2", "3"].includes(key)) {
        event.preventDefault();
        setTab(TAB_IDS[Number(key) - 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const requestLeave = useCallback(() => {
    if (isSaving) return;
    if (isDirty) setConfirmAction("leave");
    else navigate("/");
  }, [isDirty, isSaving, navigate]);

  const revertDraft = () => {
    const baseline = baselineDraftRef.current;
    if (!baseline) return;
    const restored = cloneDraft(baseline);
    setName(restored.name);
    setCurrentLevel(restored.currentLevel);
    setDifficulty(normalizeDifficulty(restored.difficulty));
    setPlayers(restored.players);
    setActivePlayer(0);
    setNewSteamId("");
    setPlayerError(null);
    setNameConflict(null);
  };

  const tabOptions = useMemo<ReadonlyArray<SpringSegmentedOption<TabId>>>(
    () =>
      TAB_META.map((item) => ({
        value: item.id,
        label: t(item.labelKey),
        icon: item.icon,
        badge:
          item.id === "players" && players.length > 0 ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-pill bg-fg/[0.08] px-1 text-xs tabular-nums text-fg-secondary">
              {players.length}
            </span>
          ) : undefined,
      })),
    [players.length, t],
  );

  const difficultyOptions = useMemo<ReadonlyArray<SpringSegmentedOption<DifficultyKey>>>(
    () =>
      DIFFICULTY_KEYS.map((key) => ({
        value: key,
        label: t(`editArchive.difficultyLevels.${key}`),
        leading: <span className={cn("h-2 w-2 shrink-0 rounded-full", DIFFICULTY_DOT_CLASS[key])} />,
      })),
    [t],
  );

  const canSave = Boolean(trimmedName) && !hasUnderscore && !activeConflict && isDirty;
  const currentPlayer = players[activePlayer];

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-6xl px-6 pt-6 pb-16" aria-busy="true" aria-label={t("common.loading")}>
        <div className="h-10 w-64 animate-pulse rounded-group bg-fg/[0.05]" />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="aspect-[16/10] animate-pulse rounded-surface bg-fg/[0.05] lg:col-span-7" />
          <div className="flex flex-col gap-6 lg:col-span-5">
            <div className="h-56 animate-pulse rounded-surface bg-fg/[0.05]" />
            <div className="h-20 animate-pulse rounded-surface bg-fg/[0.05]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !archive) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-control bg-danger-soft text-danger">
          <Icon icon={TriangleAlert} className="h-6 w-6" />
        </div>
        <p className="text-sm text-fg-secondary">{error || t("editArchive.noArchiveLoaded")}</p>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="h-8 rounded-control bg-primary px-4 text-xs font-medium text-white transition-colors hover:bg-primary-hover"
        >
          {t("common.back")}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              disabled={isSaving}
              onClick={requestLeave}
              title={t("common.back")}
              aria-label={t("common.back")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-fg/[0.05] text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.1] hover:text-fg disabled:opacity-40"
            >
              <Icon icon={ArrowLeft} className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="max-w-56 truncate text-sm font-semibold tracking-tight text-fg">
                  {trimmedName || archive.name}
                </h1>
                {isDirty && (
                  <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-pill bg-primary/12 px-2 text-[10px] font-medium text-primary">
                    <span className="h-1 w-1 rounded-full bg-primary" />
                    {t("editArchive.unsavedBadge")}
                  </span>
                )}
              </div>
              <p className="max-w-64 truncate text-xs text-fg-tertiary">
                {t(`LevelName_Display.${currentLevel}`, currentLevel)}
              </p>
            </div>
          </div>

          <SpringSegmentedControl
            label={t("editArchive.title")}
            options={tabOptions}
            value={tab}
            onChange={setTab}
            className="order-3 w-full lg:order-none lg:w-auto lg:min-w-96"
          />

          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                onClick={() => setConfirmAction("revert")}
                title={t("editArchive.revertChanges")}
                aria-label={t("editArchive.revertChanges")}
                className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg"
              >
                <Icon icon={RotateCcw} className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              disabled={!canSave || isSaving}
              onClick={() => void save()}
              title={`Ctrl+S · ${t("editArchive.saveArchive")}`}
              className="inline-flex h-8 items-center gap-2 rounded-control bg-primary px-3 text-xs font-semibold text-white shadow-[0_2px_8px_color-mix(in_srgb,var(--primary)_22%,transparent)] transition-[background-color,opacity,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-[0.98] disabled:opacity-40"
            >
              {isSaving && <Icon icon={LoaderCircle} className="h-4 w-4" spin />}
              {isSaving ? t("editArchive.saving") : t("editArchive.saveArchive")}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-6 pt-6 pb-16">
        <div ref={panelRef}>
          {tab === "basic" && (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <EditPreviewCard
                  name={name}
                  levelKey={currentLevel}
                  difficulty={difficulty}
                  onOpenLevel={() => setTab("level")}
                />
              </div>

              <div className="flex flex-col gap-6 lg:col-span-5">
                <section className="rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
                  <div className="flex flex-col gap-2">
                    <label htmlFor="edit-archive-name" className="text-xs font-medium text-fg-secondary">
                      {t("editArchive.archiveName")}
                    </label>
                    <div className="relative">
                      <input
                        id="edit-archive-name"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder={t("editArchive.archiveNamePlaceholder")}
                        aria-invalid={Boolean(nameFormatError || activeConflict)}
                        className={cn(
                          "h-10 w-full rounded-control pr-10 pl-3 text-base font-medium text-fg outline-none transition-[background-color,box-shadow] duration-200 placeholder:text-fg-tertiary",
                          nameFormatError || activeConflict
                            ? "bg-danger-soft/50 focus:ring-2 focus:ring-danger/30"
                            : "bg-surface-2/70 focus:bg-elevated focus:ring-2 focus:ring-primary/30",
                        )}
                      />
                      <span className="pointer-events-none absolute top-1 right-1 flex h-8 w-8 items-center justify-center">
                        {checkingName ? (
                          <Icon icon={LoaderCircle} className="h-4 w-4 text-fg-tertiary" spin />
                        ) : nameFormatError || activeConflict ? (
                          <Icon icon={CircleAlert} className="h-4 w-4 text-danger" />
                        ) : trimmedName ? (
                          <Icon icon={ShieldCheck} className="h-4 w-4 text-ok" />
                        ) : null}
                      </span>
                    </div>

                    {nameFormatError && <p className="text-xs leading-4 text-danger">{nameFormatError}</p>}
                    {activeConflict && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-warn-soft px-3 py-2">
                        <span className="text-xs text-fg">
                          {t("editArchive.nameTakenConflict", { name: trimmedName })}
                        </span>
                        {activeConflict.suggestion && (
                          <button
                            type="button"
                            onClick={() => setName(activeConflict.suggestion ?? name)}
                            className="h-6 rounded-control bg-warn px-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                          >
                            {t("editArchive.applySuggestion", { suggestion: activeConflict.suggestion })}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-col gap-2">
                    <span className="text-xs font-medium text-fg-secondary">{t("editArchive.difficulty")}</span>
                    <SpringSegmentedControl
                      label={t("editArchive.difficulty")}
                      options={difficultyOptions}
                      value={difficulty}
                      onChange={setDifficulty}
                    />
                    {difficulty === "nightmare" && (
                      <div className="flex items-start gap-2 rounded-control bg-warn-soft p-3 text-xs leading-5 text-fg-secondary">
                        <Icon icon={CircleAlert} className="mt-1 h-4 w-4 shrink-0 text-warn" />
                        <span>{t("editArchive.difficultyMergeHint")}</span>
                      </div>
                    )}
                  </div>
                </section>

                <section className="flex items-center justify-between gap-3 rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary">
                      <Icon icon={DoorOpen} className="h-5 w-5" />
                    </span>
                    <h2 className="text-sm font-semibold text-fg">{t("editArchive.hubDoors")}</h2>
                  </div>
                  <button
                    type="button"
                    disabled={savingHub || isSaving}
                    onClick={() => void unlockHubDoors()}
                    className="inline-flex h-8 shrink-0 items-center gap-2 rounded-control bg-fg/[0.06] px-3 text-xs font-medium text-fg transition-colors hover:bg-fg/[0.1] disabled:opacity-50"
                  >
                    <Icon icon={savingHub ? LoaderCircle : LockOpen} className="h-4 w-4" spin={savingHub} />
                    {t("editArchive.unlockAllHubDoors")}
                  </button>
                </section>
              </div>
            </div>
          )}

          {tab === "level" && (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <h2 className="text-sm font-semibold text-fg">{t("editArchive.selectLevelTitle")}</h2>
                  <span className="truncate rounded-pill bg-primary/10 px-2 py-1 text-xs font-medium text-primary">
                    {t(`LevelName_Display.${currentLevel}`, currentLevel)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("basic")}
                  className="h-8 rounded-control bg-primary px-3 text-xs font-medium text-white transition-colors hover:bg-primary-hover"
                >
                  {t("common.confirm")}
                </button>
              </div>
              <LevelPicker selected={currentLevel} onSelect={setCurrentLevel} />
            </div>
          )}

          {tab === "players" && (
            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
              <aside className="rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] lg:sticky lg:top-24">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-fg">{t("editArchive.playerManagement")}</h2>
                  <span className="inline-flex h-5 items-center rounded-pill bg-fg/[0.06] px-2 text-xs tabular-nums text-fg-secondary">
                    {players.length}
                  </span>
                </div>

                <div className="mt-4 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input
                      value={newSteamId}
                      onChange={(event) => {
                        setNewSteamId(event.target.value);
                        if (playerError) setPlayerError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addPlayer();
                        }
                      }}
                      placeholder={t("editArchive.steamIdPlaceholder")}
                      aria-label={t("editArchive.steamIdPlaceholder")}
                      className="h-8 min-w-0 flex-1 rounded-control bg-surface-2/70 px-3 font-mono text-xs text-fg outline-none transition-[background-color,box-shadow] focus:bg-elevated focus:ring-2 focus:ring-primary/25 placeholder:font-sans placeholder:text-fg-tertiary"
                    />
                    <button
                      type="button"
                      onClick={addPlayer}
                      title={t("editArchive.add")}
                      aria-label={t("editArchive.add")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary text-white transition-colors hover:bg-primary-hover"
                    >
                      <Icon icon={Plus} className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-xs leading-4 text-fg-tertiary">{t("editArchive.steamIdFormatHint")}</p>
                  {playerError && (
                    <p role="alert" className="text-xs leading-4 text-danger">
                      {playerError}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-col gap-1">
                  {players.length === 0 ? (
                    <div className="rounded-control bg-fg/[0.03] px-3 py-4 text-center text-xs leading-5 text-fg-tertiary">
                      {t("editArchive.noPlayersHint")}
                    </div>
                  ) : (
                    players.map((player, index) => {
                      const selected = index === activePlayer;
                      return (
                        <div
                          key={player.steamId}
                          className={cn(
                            "flex items-center gap-1 rounded-surface p-2 transition-colors duration-150",
                            selected ? "bg-primary/[0.1]" : "hover:bg-fg/[0.04]",
                          )}
                        >
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setActivePlayer(index)}
                            className="flex min-w-0 flex-1 items-center gap-2 rounded-control text-left outline-none"
                          >
                            <span
                              className={cn(
                                "flex h-8 w-8 shrink-0 items-center justify-center rounded-control",
                                player.isOfflinePlayer ? "bg-warn-soft text-warn" : "bg-elevated text-fg-secondary",
                              )}
                            >
                              <Icon icon={UserRound} className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-fg">
                                {player.username || player.steamId}
                              </span>
                              <span className="mt-1 flex items-center gap-2">
                                <span className="h-1 flex-1 overflow-hidden rounded-pill bg-fg/[0.1]">
                                  <span
                                    className={cn(
                                      "block h-full rounded-pill",
                                      player.sanity <= 25 ? "bg-danger" : "bg-primary",
                                    )}
                                    style={{ width: `${player.sanity}%` }}
                                  />
                                </span>
                                <span className="text-[10px] tabular-nums text-fg-tertiary">{player.sanity}</span>
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removePlayer(index)}
                            aria-label={`${t("common.delete")} · ${player.username || player.steamId}`}
                            title={t("common.delete")}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-tertiary transition-colors hover:bg-danger-soft hover:text-danger"
                          >
                            <Icon icon={X} className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>

              <section className="rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
                {currentPlayer ? (
                  <div key={currentPlayer.steamId} ref={playerPanelRef} className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold text-fg">
                          {currentPlayer.username || currentPlayer.steamId}
                        </h2>
                        {currentPlayer.username && (
                          <p className="mt-1 truncate font-mono text-xs text-fg-tertiary">{currentPlayer.steamId}</p>
                        )}
                      </div>
                      {currentPlayer.isOfflinePlayer && (
                        <span className="inline-flex h-6 items-center rounded-pill bg-warn-soft px-2 text-xs font-medium text-warn">
                          {t("createArchive.offlinePlayer")}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 rounded-group bg-surface-2/50 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-xs font-medium text-fg-secondary">
                          <Icon icon={Brain} className="h-4 w-4 text-primary" />
                          {t("editArchive.playerSanity")}
                        </span>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={currentPlayer.sanity}
                            aria-label={t("editArchive.playerSanity")}
                            onChange={(event) => updateSanity(activePlayer, Number(event.target.value))}
                            className="h-8 w-16 rounded-control bg-elevated px-2 text-center text-xs font-semibold tabular-nums text-fg outline-none focus:ring-2 focus:ring-primary/30 [appearance:textfield]"
                          />
                          <span className="text-xs text-fg-tertiary">%</span>
                        </div>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={currentPlayer.sanity}
                        aria-label={t("editArchive.playerSanity")}
                        onChange={(event) => updateSanity(activePlayer, Number(event.target.value))}
                        style={{ "--sanity-progress": `${currentPlayer.sanity}%` } as CSSProperties}
                        className="edit-sanity-range"
                      />

                      <div className="flex items-center justify-end gap-2">
                        {[0, 50, 100].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => updateSanity(activePlayer, preset)}
                            className={cn(
                              "h-8 rounded-control px-3 text-xs font-medium tabular-nums transition-colors",
                              currentPlayer.sanity === preset
                                ? "bg-primary/12 text-primary"
                                : "bg-elevated text-fg-secondary hover:text-fg",
                            )}
                          >
                            {preset}%
                          </button>
                        ))}
                      </div>

                      {currentPlayer.sanity === 0 && (
                        <p className="text-xs leading-4 text-warn">{t("editArchive.sanityZeroHint")}</p>
                      )}
                    </div>

                    <div className="h-px bg-line" />

                    <InventoryEditor
                      label={t("editArchive.inventory")}
                      playerName={currentPlayer.username || currentPlayer.steamId}
                      inventory={currentPlayer.inventory}
                      onChange={(slot, item) => updateInventory(activePlayer, slot, item)}
                    />
                  </div>
                ) : (
                  <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center text-sm text-fg-tertiary">
                    <span className="flex h-12 w-12 items-center justify-center rounded-control bg-fg/[0.05]">
                      <Icon icon={Users} className="h-5 w-5" />
                    </span>
                    <p>{t("editArchive.selectPlayerHint")}</p>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        show={confirmAction !== null}
        type="warning"
        title={confirmAction === "revert" ? t("editArchive.revertChanges") : t("editArchive.unsavedTitle")}
        message={confirmAction === "revert" ? t("editArchive.revertConfirmMessage") : t("editArchive.unsavedMessage")}
        confirmText={confirmAction === "revert" ? t("editArchive.revertChanges") : t("editArchive.unsavedConfirm")}
        cancelText={t("editArchive.unsavedCancel")}
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action === "leave") navigate("/");
          else if (action === "revert") revertDraft();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
