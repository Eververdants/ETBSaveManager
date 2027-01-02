import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleAlert,
  DoorOpen,
  LoaderCircle,
  LockOpen,
  RotateCcw,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { useArchiveStore } from "@/stores/archiveStore";
import { normalizeInvokeError, tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import { validateArchiveNameInput, type PlayerDraft } from "@/domain/archive/creation";
import { formatDifficulty } from "@/utils/archive/creation";
import { stripSteamIdSuffix } from "@/utils/archive/steamId";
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
} from "@/utils/archive/editState";
import type { ArchiveData } from "@/types";
import { cn } from "@/utils/ui/format";
import Icon from "@/components/ui/Icon";
import ConfirmModal from "@/components/ui/ConfirmModal";
import SpringSegmentedControl, { type SpringSegmentedOption } from "@/components/ui/SpringSegmentedControl";
import { LevelGallery } from "@/components/create/LevelGallery";
import { CreationPreviewCard, DIFFICULTY_DOT_CLASS } from "@/components/create/CreationPreviewCard";
import { PlayerLoadoutPage } from "@/components/loadout/PlayerLoadoutPage";

type EditPlayer = EditablePlayer;
type NameConflict = { value: string; difficulty: string; suggestion: string | null };

const EMPTY_BATCH_SELECTION: string[] = [];

function cloneDraft(fields: EditDraftFields): EditDraftFields {
  return {
    name: fields.name,
    currentLevel: fields.currentLevel,
    difficulty: fields.difficulty,
    players: fields.players.map((player) => ({ ...player, inventory: player.inventory.slice() })),
  };
}

export default function EditArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ archiveData?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const playersView = searchParams.get("view") === "players";
  const toast = useToast();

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

  const [archive, setArchive] = useState<ArchiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const handleLevelToggle = useCallback((levelKey: string) => {
    setCurrentLevel(levelKey);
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
      if (key !== "s" && key !== "enter") return;
      if (playersView || confirmAction !== null) return;
      event.preventDefault();
      void save();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmAction, playersView, save]);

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

  const difficultyOptions: ReadonlyArray<SpringSegmentedOption<DifficultyKey>> = DIFFICULTY_KEYS.map((key) => ({
    value: key,
    label: t(`editArchive.difficultyLevels.${key}`),
    leading: <span className={cn("h-2 w-2 shrink-0 rounded-full", DIFFICULTY_DOT_CLASS[key])} />,
  }));

  const canSave = Boolean(trimmedName) && nameValidation.valid && !activeConflict && isDirty && !playersLoadFailed;
  const filledPlayerSlots = boardPlayers.reduce((sum, player) => sum + player.inventory.filter(Boolean).length, 0);
  const levelLabel = t(`LevelName_Display.${currentLevel}`, currentLevel);
  const filePreview = `MULTIPLAYER_${trimmedName || "Archive"}_${formatDifficulty(difficulty)}.sav`;

  if (loading) {
    return (
      <div
        className="mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col px-6 pt-5 pb-6"
        aria-busy="true"
        aria-label={t("common.loading")}
      >
        <div className="mb-4 flex items-center gap-3">
          <div className="h-8 w-8 animate-pulse rounded-control bg-fg/[0.05]" />
          <div className="flex flex-col gap-1">
            <div className="h-4 w-40 animate-pulse rounded-mark bg-fg/[0.05]" />
            <div className="h-3 w-24 animate-pulse rounded-mark bg-fg/[0.05]" />
          </div>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
          <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="h-10 w-full max-w-md animate-pulse rounded-group bg-fg/[0.05]" />
              <div className="h-10 w-44 animate-pulse rounded-surface bg-fg/[0.05]" />
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(192px,1fr))] content-start gap-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="aspect-[16/10] animate-pulse rounded-surface bg-fg/[0.05]" />
              ))}
            </div>
          </div>
          <div className="flex min-h-0 flex-col gap-4 rounded-surface bg-surface p-4">
            <div className="aspect-[16/10] w-full animate-pulse rounded-surface bg-fg/[0.05]" />
            <div className="h-10 w-full animate-pulse rounded-group bg-fg/[0.05]" />
            <div className="h-10 w-full animate-pulse rounded-control bg-fg/[0.05]" />
            <div className="h-12 w-full animate-pulse rounded-group bg-fg/[0.05]" />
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

  if (playersView) {
    return (
      <PlayerLoadoutPage
        players={boardPlayers}
        onChange={handleBoardChange}
        onBack={closePlayersPage}
        subtitle={trimmedName || archive.name}
        notice={playersLoadFailed ? t("editArchive.playersLoadFailed") : null}
      />
    );
  }

  return (
    <div className="mx-auto flex h-full min-h-[560px] w-full max-w-[1600px] flex-col px-6 pt-5 pb-6">
      <header className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-4">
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
            <p className="max-w-64 truncate text-xs text-fg-tertiary">{levelLabel}</p>
          </div>
        </div>

        {isDirty && (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => setConfirmAction("revert")}
            title={t("editArchive.revertChanges")}
            aria-label={t("editArchive.revertChanges")}
            className="flex h-8 w-8 items-center justify-center rounded-control text-fg-secondary transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg disabled:opacity-40"
          >
            <Icon icon={RotateCcw} className="h-4 w-4" />
          </button>
        )}
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_352px]">
        <LevelGallery
          multi={false}
          singleSelected={currentLevel}
          batchSelected={EMPTY_BATCH_SELECTION}
          onToggle={handleLevelToggle}
        />

        <aside
          aria-label={t("editArchive.title")}
          className="flex min-h-0 flex-col overflow-hidden rounded-surface bg-surface p-4 shadow-[0_2px_16px_-4px_rgba(0,0,0,0.07)]"
        >
          {/* Scrollport bleeds over the panel padding with compensating padding, so the
              preview card's hover lift, tilt and shadow are not clipped by the surface. */}
          <div className="search-scrollbar -mt-4 -mr-4 -ml-4 flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pt-4 pr-4 pl-4">
            <div className="mod-detail-panel">
              <CreationPreviewCard
                levelKey={currentLevel}
                title={trimmedName || t("createStudio.preview.unnamed")}
                subtitle={levelLabel}
                difficulty={difficulty}
                difficultyLabel={t(`editArchive.difficultyLevels.${difficulty}`)}
                fileNamePreview={filePreview}
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-fg-secondary">{t("editArchive.difficulty")}</span>
              <SpringSegmentedControl<DifficultyKey>
                label={t("editArchive.difficulty")}
                options={difficultyOptions}
                value={difficulty}
                onChange={setDifficulty}
                className="w-full"
              />
              {difficulty === "nightmare" && (
                <p className="text-[11px] leading-4 text-warn">{t("createStudio.nightmareHint")}</p>
              )}
            </div>

            <div className="mod-detail-panel flex flex-col gap-4">
              {/* Name */}
              <div className="flex flex-col gap-2">
                <label htmlFor="edit-archive-name" className="text-xs font-medium text-fg-secondary">
                  {t("createStudio.name.label")}
                </label>
                <div className="relative flex items-center">
                  <input
                    id="edit-archive-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("createStudio.name.placeholder")}
                    aria-invalid={Boolean(nameFormatError || activeConflict)}
                    className={cn(
                      "h-10 w-full rounded-control bg-fg/[0.05] pr-10 pl-3 text-sm text-fg outline-none transition-[background-color,box-shadow] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus:bg-elevated focus:ring-2 placeholder:text-fg-tertiary",
                      nameFormatError ? "focus:ring-danger/30" : "focus:ring-primary/25",
                    )}
                  />
                  <span className="pointer-events-none absolute right-3 flex items-center">
                    {checkingName && trimmedName && (
                      <Icon icon={LoaderCircle} spin className="h-4 w-4 text-fg-tertiary" />
                    )}
                    {!checkingName && activeConflict && <Icon icon={CircleAlert} className="h-4 w-4 text-warn" />}
                    {!checkingName && !activeConflict && nameValidation.valid && (
                      <Icon icon={Check} className="h-4 w-4 text-ok" />
                    )}
                  </span>
                </div>
                {nameFormatError && <p className="text-xs text-danger">{nameFormatError}</p>}
                {activeConflict && !nameFormatError && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-surface bg-warn-soft p-2">
                    <span className="text-xs text-fg">{t("createStudio.name.unavailable")}</span>
                    {activeConflict.suggestion && (
                      <button
                        type="button"
                        onClick={() => setName(activeConflict.suggestion ?? name)}
                        className="rounded-control bg-elevated px-2 py-1 text-xs font-medium text-fg shadow-sm transition hover:bg-surface-hover"
                      >
                        {t("createStudio.name.useSuggestion", { suggestion: activeConflict.suggestion })}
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
                    {boardPlayers.length > 0
                      ? `${t("createStudio.players.count", { count: boardPlayers.length })}${
                          filledPlayerSlots > 0 ? ` · ${filledPlayerSlots}` : ""
                        }`
                      : t("createStudio.players.empty")}
                  </span>
                  <Icon icon={ChevronRight} className="h-4 w-4" />
                </span>
              </button>
              {playersLoadFailed && (
                <p className="rounded-control bg-danger-soft px-3 py-2 text-xs leading-4 text-danger">
                  {t("editArchive.playersLoadFailed")}
                </p>
              )}

              {/* Hub doors */}
              <button
                type="button"
                disabled={savingHub || isSaving}
                onClick={() => void unlockHubDoors()}
                className="flex h-12 w-full items-center justify-between gap-3 rounded-group bg-fg/[0.04] px-3 text-left transition-colors duration-150 hover:bg-fg/[0.07] disabled:opacity-40"
              >
                <span className="flex items-center gap-2">
                  <Icon icon={DoorOpen} className="h-4 w-4 text-fg-secondary" />
                  <span className="text-xs font-medium text-fg">{t("editArchive.hubDoors")}</span>
                </span>
                <span className="flex items-center gap-2 text-xs text-fg-tertiary">
                  {t("editArchive.unlockAllHubDoors")}
                  <Icon icon={savingHub ? LoaderCircle : LockOpen} spin={savingHub} className="h-4 w-4" />
                </span>
              </button>
            </div>
          </div>

          {/* Action footer — outside the scroll area so CTA is never clipped */}
          <div className="mt-4 flex shrink-0 flex-col gap-2">
            <button
              type="button"
              disabled={!canSave || isSaving}
              onClick={() => void save()}
              title={`Ctrl+S · ${t("editArchive.saveArchive")}`}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-white transition-[background-color,opacity,transform] duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary-hover active:scale-[0.99] disabled:opacity-40 disabled:active:scale-100"
            >
              {isSaving && <Icon icon={LoaderCircle} spin className="h-4 w-4" />}
              {isSaving ? t("editArchive.saving") : t("editArchive.saveArchive")}
            </button>
          </div>
        </aside>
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
