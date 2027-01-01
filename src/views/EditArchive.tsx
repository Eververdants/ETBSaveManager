import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  CircleAlert,
  Cog,
  DoorOpen,
  LoaderCircle,
  LockOpen,
  Map as MapIcon,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { useArchiveStore } from "@/stores/archiveStore";
import { normalizeInvokeError, tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import { validateArchiveNameInput, type PlayerDraft } from "@/domain/archive/creation";
import { formatDifficulty } from "@/utils/archiveCreationUtils";
import { stripSteamIdSuffix } from "@/utils/steamIdUtils";
import {
  buildPlayerSaveMaps,
  clampSanity,
  createDraftSnapshot,
  DIFFICULTY_KEYS,
  normalizeDifficulty,
  normalizeInventory,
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
import LoadoutBoard, { LOADOUT_BOARD_HEIGHT } from "@/components/loadout/LoadoutBoard";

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
  const [playersLoadFailed, setPlayersLoadFailed] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [savingHub, setSavingHub] = useState(false);

  const [baselineSnapshot, setBaselineSnapshot] = useState("");
  const baselineDraftRef = useRef<EditDraftFields | null>(null);
  const [confirmAction, setConfirmAction] = useState<"leave" | "revert" | null>(null);

  const [nameConflict, setNameConflict] = useState<NameConflict | null>(null);
  const [checkingName, setCheckingName] = useState(false);

  const panelRef = useInterruptibleReveal(tab);

  const loadPlayers = useCallback(
    async (path: string): Promise<{ list: EditPlayer[]; failed: boolean }> => {
      try {
        const playerData = await invoke<{
          ids: string[];
          sanities: Record<string, number>;
          inventories: Record<string, string[]>;
        }>("get_player_data", { filePath: path });
        const list: EditPlayer[] = [];
        if (!playerData?.ids) return { list, failed: false };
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
            id: fullId,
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
        return { list, failed: false };
      } catch (err) {
        // Never report "no players" on a failed read: saving an empty player
        // list would strip every PlayerData entry from the archive.
        console.warn("Failed to load player data:", err);
        return { list: [], failed: true };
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

        const loaded = await loadPlayers(data.path);
        if (disposed) return;
        const loadedPlayers = loaded.list;
        setPlayersLoadFailed(loaded.failed);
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
        setNameConflict(null);
        baselineDraftRef.current = cloneDraft(initialDraft);
        setBaselineSnapshot(createDraftSnapshot(initialDraft));
        setLoading(false);
      } catch (err) {
        if (disposed) return;
        console.error("Failed to initialize archive:", err);
        setError(t("editArchive.parseFailed") + " " + normalizeInvokeError(err));
        setLoading(false);
      }
    };
    void init();
    return () => {
      disposed = true;
    };
  }, [params.archiveData, loadPlayers, t]);

  const trimmedName = name.trim();
  const nameValidation = validateArchiveNameInput(name);
  const currentSnapshot = useMemo(
    () => createDraftSnapshot({ name, currentLevel, difficulty, players }),
    [currentLevel, difficulty, name, players],
  );
  const isDirty = Boolean(archive) && Boolean(baselineSnapshot) && currentSnapshot !== baselineSnapshot;
  const nameFormatError = !trimmedName
    ? null
    : nameValidation.valid
      ? null
      : nameValidation.error === "underscore"
        ? t("createStudio.name.invalidUnderscore")
        : nameValidation.error === "tooLong"
          ? t("createStudio.name.tooLong", { max: 64 })
          : t("createStudio.name.invalidChars");
  const activeConflict =
    nameConflict && nameConflict.value === trimmedName && nameConflict.difficulty === difficulty ? nameConflict : null;

  useEffect(() => {
    setNameConflict(null);
    if (!archive || !trimmedName || !nameValidation.valid) {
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
  }, [archive, difficulty, nameValidation.valid, trimmedName]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const boardPlayers = useMemo<PlayerDraft[]>(
    () =>
      players.map((player) => ({
        id: player.id ?? player.steamId,
        steamId: player.steamId,
        isOfflinePlayer: player.isOfflinePlayer,
        username: player.username,
        sanity: clampSanity(player.sanity),
        inventory: normalizeInventory(player.inventory),
        originalSteamId: player.originalSteamId,
      })),
    [players],
  );

  const handleBoardChange = useCallback((next: PlayerDraft[]) => {
    setPlayers(
      next.map((player) => ({
        id: player.id,
        steamId: player.steamId,
        originalSteamId: player.originalSteamId,
        inventory: normalizeInventory(player.inventory),
        sanity: clampSanity(player.sanity),
        username: player.username,
        isOfflinePlayer: player.isOfflinePlayer,
      })),
    );
  }, []);

  const unlockHubDoors = async () => {
    if (!archive?.path || savingHub) return;
    setSavingHub(true);
    try {
      await invoke("unlock_all_hub_doors", { filePath: archive.path });
      toast.showSuccess(t("editArchive.hubDoorsUnlocked"));
    } catch (err) {
      toast.showError(normalizeInvokeError(err));
    } finally {
      setSavingHub(false);
    }
  };

  const save = useCallback(async () => {
    if (!archive || isSaving || !isDirty) return;
    if (playersLoadFailed) {
      toast.showError(t("editArchive.playersLoadFailed"));
      return;
    }
    if (!nameValidation.valid) {
      toast.showError(nameFormatError ?? t("createArchive.archiveNameError"));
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
        const msg = normalizeInvokeError(err);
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
    isDirty,
    isSaving,
    name,
    nameFormatError,
    nameValidation.valid,
    navigate,
    players,
    playersLoadFailed,
    t,
    toast,
    trimmedName,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const isEditing =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (key === "s") {
        event.preventDefault();
        void save();
      } else if (!isEditing && ["1", "2", "3"].includes(key)) {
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

  const canSave = Boolean(trimmedName) && nameValidation.valid && !activeConflict && isDirty && !playersLoadFailed;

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
            <section className="rounded-surface bg-surface p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
              {playersLoadFailed && (
                <p className="mb-3 rounded-control bg-danger-soft px-3 py-2 text-xs leading-4 text-danger">
                  {t("editArchive.playersLoadFailed")}
                </p>
              )}
              <div style={{ height: LOADOUT_BOARD_HEIGHT }}>
                <LoadoutBoard players={boardPlayers} onChange={handleBoardChange} className="h-full" />
              </div>
            </section>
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
