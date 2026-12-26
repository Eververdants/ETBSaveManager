import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { ArrowLeft, Cog, LoaderCircle, Map as MapIcon, TriangleAlert, Users, X, type LucideIcon } from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { useArchiveStore } from "@/stores/archiveStore";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import { formatDifficulty } from "@/utils/archiveCreationUtils";
import { stripSteamIdSuffix } from "@/utils/steamIdUtils";
import type { ArchiveData } from "@/types";
import { cn } from "@/lib/utils";
import Icon from "@/components/ui/Icon";
import LevelPicker from "@/components/archive/LevelPicker";
import InventoryEditor from "@/components/feature/InventoryEditor";

interface EditPlayer {
  steamId: string;
  originalSteamId?: string;
  inventory: Array<string | null>;
  sanity: number;
  username: string | null;
  isOfflinePlayer: boolean;
}

const TABS: Array<{ id: string; labelKey: string; icon: LucideIcon }> = [
  { id: "basic", labelKey: "editArchive.tabs.basic", icon: Cog },
  { id: "level", labelKey: "editArchive.tabs.level", icon: MapIcon },
  { id: "players", labelKey: "editArchive.tabs.players", icon: Users },
];

const DIFFICULTIES = ["easy", "normal", "hard", "nightmare"] as const;

export default function EditArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();
  const params = useParams<{ archiveData?: string }>();

  const [archive, setArchive] = useState<ArchiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("basic");
  const [name, setName] = useState("");
  const [currentLevel, setCurrentLevel] = useState("Level0");
  const [difficulty, setDifficulty] = useState("normal");
  const [players, setPlayers] = useState<EditPlayer[]>([]);
  const [activePlayer, setActivePlayer] = useState(0);
  const [newSteamId, setNewSteamId] = useState("");
  const [playerMessage, setPlayerMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savingHub, setSavingHub] = useState(false);

  const showMessage = useCallback((text: string, type: "success" | "error") => {
    setPlayerMessage({ text, type });
    setTimeout(() => setPlayerMessage((cur) => (cur?.text === text ? null : cur)), 3000);
  }, []);

  const loadPlayers = useCallback(
    async (path: string) => {
      try {
        const playerData = await invoke<{
          ids: string[];
          sanities: Record<string, number>;
          inventories: Record<string, string[] | string[]>;
        }>("get_player_data", { filePath: path });
        const list: EditPlayer[] = [];
        if (playerData?.ids) {
          playerData.ids.forEach((fullId, index) => {
            if (!fullId?.trim()) return;
            const rawInv =
              ((playerData.inventories as Record<string, string[]>)[fullId] as string[] | undefined) ??
              (playerData.inventories as unknown as Record<number, string[]>)[index] ??
              [];
            const inv: Array<string | null> = rawInv.map((item) => (item && item !== "None" ? item : null));
            while (inv.length < 12) inv.push(null);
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
              inventory: inv.slice(0, 12),
              sanity:
                playerData.sanities?.[fullId] ??
                (playerData.sanities as unknown as Record<number, number>)?.[index] ??
                100,
              username,
              isOfflinePlayer: isOffline,
            });
          });
        }
        setPlayers(list);
        setActivePlayer(0);
      } catch (err) {
        console.warn("Failed to load player data:", err);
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
            data = useArchiveStore.getState().archives.find((a) => String(a.id) === param) ?? null;
          }
        }
        if (disposed) return;
        if (!data) {
          setError(t("editArchive.noArchiveLoaded"));
          setLoading(false);
          return;
        }
        setArchive(data);
        setName(data.name);
        setCurrentLevel(data.currentLevel || "Level0");
        setDifficulty(data.archiveDifficulty || "normal");
        await loadPlayers(data.path);
        if (!disposed) setLoading(false);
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

  const validateSteam = (raw: string) => {
    const steamId = raw.trim();
    if (!steamId) return { valid: false, message: t("editArchive.steamIdRequired") };
    if (steamId.includes("-")) {
      const parts = steamId.split("-");
      if (parts.length === 2 && parts[0].length === 5 && parts[1].length === 15) {
        return { valid: true, isOfflinePlayer: true, processedSteamId: parts[0] };
      }
      return { valid: false, message: t("editArchive.steamIdInvalid") };
    }
    if (!/^\d+$/.test(steamId)) return { valid: false, message: t("editArchive.steamIdInvalid") };
    if (steamId.length !== 17) return { valid: false, message: t("editArchive.steamIdLengthError") };
    return { valid: true, isOfflinePlayer: false, processedSteamId: steamId };
  };

  const addPlayer = () => {
    const steamId = newSteamId.trim();
    if (!steamId) return;
    const validation = validateSteam(steamId);
    if (!validation.valid || !validation.processedSteamId) {
      showMessage(validation.message ?? t("editArchive.steamIdInvalid"), "error");
      return;
    }
    if (players.some((p) => p.steamId === validation.processedSteamId)) {
      showMessage(t("editArchive.steamIdDuplicate", { steamId: validation.processedSteamId }), "error");
      return;
    }
    const next: EditPlayer = {
      steamId: validation.processedSteamId,
      inventory: Array(12).fill(null),
      sanity: 100,
      username: validation.isOfflinePlayer ? `${validation.processedSteamId}${t("common.localPlayerSuffix")}` : null,
      isOfflinePlayer: Boolean(validation.isOfflinePlayer),
    };
    setPlayers((prev) => [...prev, next]);
    setActivePlayer(players.length);
    setNewSteamId("");
    showMessage(t("editArchive.playerAddedSuccess"), "success");
  };

  const updateInventory = (playerIndex: number, slot: number, item: string | null) => {
    setPlayers((prev) =>
      prev.map((p, i) => {
        if (i !== playerIndex) return p;
        const nextInv = p.inventory.slice();
        nextInv[slot] = item;
        return { ...p, inventory: nextInv };
      }),
    );
  };

  const updateSanity = (playerIndex: number, value: number) => {
    setPlayers((prev) =>
      prev.map((p, i) => (i === playerIndex ? { ...p, sanity: Math.max(0, Math.min(100, value)) } : p)),
    );
  };

  const unlockHubDoors = async () => {
    if (!archive?.path) return;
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

  const save = async () => {
    if (!archive || isSaving) return;
    if (!name.trim() || name.includes("_")) {
      toast.showError(t("createArchive.archiveNameError"));
      return;
    }
    setIsSaving(true);
    try {
      const check = await tauriArchiveAdapter.checkArchiveName(name.trim(), formatDifficulty(difficulty), archive.path);
      let finalName = name.trim();
      if (check.success && check.data && !check.data.available) {
        if (!check.data.suggestion) {
          toast.showError(t("editArchive.nameTakenConflict", { name: finalName }));
          setIsSaving(false);
          return;
        }
        finalName = check.data.suggestion;
        toast.showInfo(t("createArchive.nameTakenSuggestion", { name: name.trim(), suggestion: finalName }));
        setName(finalName);
      }

      const playerInventory: Record<string, Array<{ item: { name: string } }>> = {};
      const playerSanity: Record<string, number> = {};
      for (const player of players) {
        const originalBase = player.originalSteamId ? stripSteamIdSuffix(player.originalSteamId).split("-")[0] : "";
        const steamId =
          player.originalSteamId && originalBase === player.steamId.trim()
            ? player.originalSteamId
            : player.steamId.trim();
        playerInventory[steamId] = player.inventory.map((item) => ({ item: { name: item || "None" } }));
        playerSanity[steamId] = player.sanity ?? 100;
      }

      const saveData = {
        path: archive.path,
        name: finalName,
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
  };

  const currentPlayer = players[activePlayer];
  const hotkeyHint = useMemo(() => `Ctrl+S · ${t("editArchive.saveArchive")}`, [t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-3 text-fg-secondary">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-line border-t-primary" />
        {t("common.loading")}
      </div>
    );
  }

  if (error || !archive) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-group bg-danger-soft text-danger">
          <Icon icon={TriangleAlert} />
        </div>
        <p className="text-sm text-fg-secondary">{error || t("editArchive.noArchiveLoaded")}</p>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="rounded-pill bg-primary px-5 py-2 text-sm text-white"
        >
          {t("common.back")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex h-9 w-9 items-center justify-center rounded-pill border border-line bg-surface text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
            aria-label={t("common.back")}
          >
            <Icon icon={ArrowLeft} className="text-xs" />
          </button>
          <div>
            <h1 className="text-base font-bold tracking-tight text-fg">{t("editArchive.title")}</h1>
            <p className="max-w-[260px] truncate text-[11px] text-fg-tertiary">{archive.name}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-pill border border-line bg-surface p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-pill px-3.5 py-1.5 text-xs font-medium transition",
                tab === item.id ? "bg-primary text-white shadow-card" : "text-fg-secondary hover:text-fg",
              )}
            >
              <Icon icon={item.icon} className="text-xs" strokeWidth={2} />
              {t(item.labelKey)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => navigate("/")}
            className="rounded-pill border border-line bg-surface px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void save()}
            title={hotkeyHint}
            className="inline-flex items-center gap-2 rounded-pill bg-primary px-5 py-2 text-xs font-semibold text-white shadow-card transition hover:bg-primary-hover disabled:opacity-50"
          >
            {isSaving && <Icon icon={LoaderCircle} spin />}
            {isSaving ? t("editArchive.saving") : t("editArchive.saveArchive")}
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {tab === "basic" && (
          <div className="mx-auto flex max-w-xl flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-fg" htmlFor="edit-name">
                {t("editArchive.archiveName")}
              </label>
              <input
                id="edit-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-pill border border-line bg-surface px-5 py-3 text-sm text-fg outline-none focus:border-primary"
              />
              {name.includes("_") && <p className="px-2 text-xs text-danger">{t("createArchive.archiveNameError")}</p>}
            </div>

            <div className="rounded-surface border border-line bg-surface p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-medium text-fg">
                <Icon icon={MapIcon} className="text-fg-tertiary" />
                {t("editArchive.selectLevelTitle")}
              </h3>
              <div className="flex items-center gap-3 rounded-group bg-surface-2 px-4 py-3 text-sm text-fg">
                <span>{t(`LevelName_Display.${currentLevel}`, currentLevel)}</span>
                <button
                  type="button"
                  onClick={() => setTab("level")}
                  className="ml-auto rounded-pill bg-primary px-3 py-1 text-xs text-white"
                >
                  {t("common.edit")}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg">{t("editArchive.difficulty")}</span>
              <div className="grid grid-cols-4 gap-2.5">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={cn(
                      "rounded-group border px-2 py-3 text-xs font-medium transition",
                      difficulty === d
                        ? "border-primary bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] text-fg"
                        : "border-line bg-surface text-fg-secondary hover:bg-surface-hover",
                    )}
                  >
                    {t(`editArchive.difficultyLevels.${d}`)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs leading-5 text-fg-tertiary">{t("editArchive.difficultyMergeHint")}</p>
            </div>

            <div className="rounded-surface border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-fg">{t("editArchive.hubDoors")}</h3>
                </div>
                <button
                  type="button"
                  disabled={savingHub}
                  onClick={() => void unlockHubDoors()}
                  className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover disabled:opacity-50"
                >
                  {savingHub && <Icon icon={LoaderCircle} spin />}
                  {t("editArchive.unlockAllHubDoors")}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "level" && (
          <div className="mx-auto flex max-w-4xl flex-col gap-4">
            <h2 className="text-sm font-semibold text-fg">{t("editArchive.selectLevelTitle")}</h2>
            <LevelPicker selected={currentLevel} onSelect={setCurrentLevel} />
          </div>
        )}

        {tab === "players" && (
          <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2 rounded-surface border border-line bg-surface p-4">
                <span className="text-sm font-medium text-fg">{t("editArchive.playerManagement")}</span>
                <p className="text-[11px] leading-5 text-fg-tertiary">{t("editArchive.steamIdInfo")}</p>
                <div className="flex gap-2">
                  <input
                    value={newSteamId}
                    onChange={(e) => setNewSteamId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addPlayer();
                    }}
                    placeholder={t("editArchive.steamIdPlaceholder")}
                    className="min-w-0 flex-1 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs text-fg outline-none placeholder:text-fg-tertiary"
                  />
                  <button
                    type="button"
                    onClick={addPlayer}
                    className="shrink-0 rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover"
                  >
                    {t("editArchive.add")}
                  </button>
                </div>
                {playerMessage && (
                  <p className={cn("text-[11px]", playerMessage.type === "error" ? "text-danger" : "text-ok")}>
                    {playerMessage.text}
                  </p>
                )}
              </div>

              {players.length === 0 ? (
                <p className="rounded-group bg-surface-2/60 px-4 py-3 text-xs text-fg-tertiary">
                  {t("editArchive.noPlayersHint")}
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {players.map((p, index) => (
                    <div
                      key={p.steamId + index}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-group border px-3 py-2.5 text-xs transition",
                        index === activePlayer
                          ? "border-primary bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]"
                          : "border-line bg-surface hover:bg-surface-hover",
                      )}
                    >
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setActivePlayer(index)}>
                        <div className="truncate font-medium text-fg">{p.username || p.steamId}</div>
                        <div className="truncate text-[10px] text-fg-tertiary">{p.steamId}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlayers((prev) => prev.filter((_, i) => i !== index));
                          setActivePlayer((cur) => Math.max(0, Math.min(cur, players.length - 2)));
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-pill text-fg-tertiary transition hover:bg-danger-soft hover:text-danger"
                        aria-label={t("common.delete")}
                      >
                        <Icon icon={X} className="text-xs" strokeWidth={2} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-5 rounded-surface border border-line bg-surface p-5">
              {currentPlayer ? (
                <>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-fg-secondary">{t("editArchive.playerSanity")}</span>
                      <span className="font-semibold text-fg">{currentPlayer.sanity}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={currentPlayer.sanity}
                      onChange={(e) => updateSanity(activePlayer, Number(e.target.value))}
                      className="w-full accent-[var(--primary)]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateSanity(activePlayer, 0)}
                        className="rounded-pill border border-line bg-surface-2 px-3 py-1 text-[11px] text-fg-secondary hover:bg-surface-hover"
                      >
                        {t("editArchive.setMinSanity")}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSanity(activePlayer, 100)}
                        className="rounded-pill border border-line bg-surface-2 px-3 py-1 text-[11px] text-fg-secondary hover:bg-surface-hover"
                      >
                        {t("editArchive.setMaxSanity")}
                      </button>
                    </div>
                    <p className="text-[11px] text-fg-tertiary">{t("editArchive.sanityZeroHint")}</p>
                  </div>
                  <InventoryEditor
                    playerName={currentPlayer.username || currentPlayer.steamId}
                    inventory={currentPlayer.inventory}
                    onChange={(slot, item) => updateInventory(activePlayer, slot, item)}
                  />
                </>
              ) : (
                <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-sm text-fg-tertiary">
                  <Icon icon={Users} className="text-2xl" />
                  {t("editArchive.selectPlayerHint")}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
