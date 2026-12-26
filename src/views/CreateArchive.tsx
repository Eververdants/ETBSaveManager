import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  Cog,
  Frown,
  LoaderCircle,
  Map as MapIcon,
  Meh,
  PackageOpen,
  Skull,
  Smile,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/i18n/loader";
import { useToast } from "@/hooks/useToast";
import { tauriArchiveAdapter } from "@/adapters/tauri/archiveAdapter";
import { tauriPlayerAdapter } from "@/adapters/tauri/playerAdapter";
import { detectDuplicateNameError } from "@/domain/archive/nameConflict";
import {
  loadBasicArchive,
  formatDifficulty,
  isSideStoryline,
  MAIN_STORYLINE_LEVELS,
  MEG_LOCKED_LEVELS,
} from "@/utils/archiveCreationUtils";
import { useArchiveStore } from "@/stores/archiveStore";
import { cn } from "@/lib/utils";
import BaseModal from "@/components/ui/BaseModal";
import Icon from "@/components/ui/Icon";
import LevelPicker from "@/components/archive/LevelPicker";
import InventoryEditor from "@/components/feature/InventoryEditor";

interface PlayerDraft {
  steamId: string;
  inventory: Array<string | null>;
  sanity: number;
  username: string | null;
  isOfflinePlayer: boolean;
}

interface ValidationResult {
  valid: boolean;
  message?: string;
  processedSteamId?: string;
  isOfflinePlayer?: boolean;
}

const STEPS: Array<{ id: number; key: string; icon: LucideIcon }> = [
  { id: 1, key: "createArchive.steps.selectLevel", icon: MapIcon },
  { id: 2, key: "createArchive.steps.configureArchive", icon: Cog },
  { id: 3, key: "createArchive.steps.editInventory", icon: PackageOpen },
];

const DIFFICULTIES: Array<{ value: string; icon: LucideIcon }> = [
  { value: "easy", icon: Smile },
  { value: "normal", icon: Meh },
  { value: "hard", icon: Frown },
  { value: "nightmare", icon: Skull },
];

export default function CreateArchive() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toast = useToast();

  const [step, setStep] = useState(1);
  const [levelKey, setLevelKey] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [difficulty, setDifficulty] = useState("normal");
  const [players, setPlayers] = useState<PlayerDraft[]>([]);
  const [newSteamId, setNewSteamId] = useState("");
  const [playerMessage, setPlayerMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [activePlayer, setActivePlayer] = useState(0);
  const [isCreating, setIsCreating] = useState(false);
  const [conflict, setConflict] = useState<{ suggestion: string } | null>(null);
  const [created, setCreated] = useState<{ name: string; path: string; id: number | null } | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  const showPlayerMessage = useCallback((text: string, type: "success" | "error") => {
    setPlayerMessage({ text, type });
    setTimeout(() => setPlayerMessage((cur) => (cur?.text === text ? null : cur)), 3500);
  }, []);

  useEffect(() => {
    if (step !== 2) {
      setConflict(null);
      return;
    }
    const trimmed = name.trim();
    if (!trimmed || trimmed.includes("_")) {
      setConflict(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await tauriArchiveAdapter.checkArchiveName(trimmed, formatDifficulty(difficulty));
      if (cancelled) return;
      if (result.success && result.data && !result.data.available && result.data.suggestion) {
        setConflict({ suggestion: result.data.suggestion });
      } else {
        setConflict(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, difficulty, step]);

  const validateSteam = (raw: string): ValidationResult => {
    const steamId = raw.trim();
    if (!steamId) return { valid: false, message: t("createArchive.steamIdRequired") };
    if (steamId.includes("-")) {
      const parts = steamId.split("-");
      if (parts.length === 2 && parts[0].length === 5 && parts[1].length === 15) {
        return { valid: true, isOfflinePlayer: true, processedSteamId: parts[0] };
      }
      return { valid: false, message: t("createArchive.steamIdInvalid") };
    }
    if (!/^\d+$/.test(steamId)) return { valid: false, message: t("createArchive.steamIdInvalid") };
    if (steamId.length !== 17) return { valid: false, message: t("createArchive.steamIdLengthError") };
    return { valid: true, isOfflinePlayer: false, processedSteamId: steamId };
  };

  const addPlayer = async () => {
    const steamId = newSteamId.trim();
    if (!steamId) return;
    const validation = validateSteam(steamId);
    if (!validation.valid || !validation.processedSteamId) {
      showPlayerMessage(validation.message ?? t("createArchive.steamIdInvalid"), "error");
      return;
    }
    if (players.some((p) => p.steamId === validation.processedSteamId)) {
      showPlayerMessage(t("createArchive.steamIdDuplicate", { steamId: validation.processedSteamId }), "error");
      return;
    }
    if (!validation.isOfflinePlayer) {
      try {
        const res = await invoke<{ map?: Record<string, string> }>("get_player_unique_ids", {
          steamIds: [validation.processedSteamId],
        });
        const foundKey = res?.map?.[validation.processedSteamId];
        if (!foundKey || !foundKey.includes("_+_|")) {
          showPlayerMessage(t("createArchive.playerMissingEosKey", { steamId: validation.processedSteamId }), "error");
          return;
        }
      } catch {
        /* query failure should not block creation */
      }
    }
    const player: PlayerDraft = {
      steamId: validation.processedSteamId,
      inventory: Array(12).fill(null),
      sanity: 100,
      username: validation.isOfflinePlayer ? `${validation.processedSteamId}${t("common.localPlayerSuffix")}` : null,
      isOfflinePlayer: Boolean(validation.isOfflinePlayer),
    };
    setActivePlayer(players.length);
    setPlayers((prev) => [...prev, player]);
    setNewSteamId("");
    showPlayerMessage(t("createArchive.playerAddedSuccess"), "success");
  };

  const removePlayer = (index: number) => {
    setPlayers((prev) => prev.filter((_, i) => i !== index));
    setActivePlayer((cur) => Math.max(0, Math.min(cur, players.length - 2)));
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

  const canProceed = useMemo(() => {
    if (isCreating) return false;
    if (step === 1) return Boolean(levelKey);
    if (step === 2) return name.trim() !== "" && !name.includes("_") && !conflict;
    return true;
  }, [step, levelKey, name, conflict, isCreating]);

  const resetForm = () => {
    setStep(1);
    setLevelKey(null);
    setName("");
    setDifficulty("normal");
    setPlayers([]);
    setNewSteamId("");
    setActivePlayer(0);
    setConflict(null);
    setIsCreating(false);
  };

  const createArchive = async () => {
    if (!levelKey || isCreating) return;
    setIsCreating(true);
    try {
      const basicArchive = (await loadBasicArchive()) || {};
      let savedName = name.trim() || "Unnamed Archive";

      const nameCheck = await tauriArchiveAdapter.checkArchiveName(savedName, formatDifficulty(difficulty));
      if (nameCheck.success && nameCheck.data && !nameCheck.data.available) {
        const suggestion = nameCheck.data.suggestion;
        if (!suggestion) {
          toast.showError(t("createArchive.nameTakenConflict", { name: savedName }));
          setIsCreating(false);
          return;
        }
        toast.showInfo(t("createArchive.nameTakenSuggestion", { name: savedName, suggestion }));
        savedName = suggestion;
        setName(suggestion);
      }

      let uniqueIdMap: Record<string, string> = {};
      const ids = players.map((p) => p.steamId).filter(Boolean);
      if (ids.length > 0) {
        try {
          const idResult = await tauriPlayerAdapter.getPlayerUniqueIds(ids);
          if (idResult.success && idResult.data) uniqueIdMap = idResult.data;
        } catch {
          /* fallback to raw ids */
        }
      }

      const isSide = !MAIN_STORYLINE_LEVELS.includes(levelKey) || isSideStoryline(levelKey);
      const result = await tauriArchiveAdapter.createArchive({
        archiveName: savedName,
        level: levelKey,
        gameMode: "multiplayer",
        difficulty: formatDifficulty(difficulty),
        actualDifficulty: formatDifficulty(difficulty),
        players: players.map((p) => ({
          steamId: uniqueIdMap[p.steamId] || p.steamId,
          inventory: p.inventory.filter((item): item is string => Boolean(item)),
          sanity: p.sanity,
        })),
        basicArchive: basicArchive as Record<string, unknown>,
        mainEnding: isSide,
        megUnlocked: !MEG_LOCKED_LEVELS.includes(levelKey) || isSide,
      });

      if (!result.success) throw new Error(result.error || "Failed to create archive");
      const path = result.data || "";

      await useArchiveStore.getState().load({ silent: true });
      const found = useArchiveStore
        .getState()
        .archives.find((a) => path && a.path.toLowerCase() === path.toLowerCase());
      setCreated({ name: savedName, path, id: found?.id ?? null });
      setIsCreating(false);
      setShowSuccess(true);
    } catch (error) {
      const duplicate = detectDuplicateNameError(error);
      const msg = duplicate
        ? t("createArchive.nameTakenConflict", { name: duplicate.archiveName || name })
        : error instanceof Error
          ? error.message
          : String(error);
      toast.showError(t("createArchive.createFailed", { error: msg }));
      setIsCreating(false);
    }
  };

  const next = () => {
    if (step < 3) {
      if (!canProceed) return;
      setStep((s) => s + 1);
    } else {
      void createArchive();
    }
  };

  const currentPlayer = players[activePlayer];

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col px-6 py-5">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((s) => s - 1) : navigate("/select-create-mode"))}
            className="flex h-9 w-9 items-center justify-center rounded-pill border border-line bg-surface text-fg-secondary transition hover:bg-surface-hover hover:text-fg"
            aria-label={t("createArchive.previous")}
          >
            <Icon icon={ArrowLeft} className="text-xs" />
          </button>
          <h1 className="text-xl font-bold tracking-tight text-fg">{t("createArchive.title")}</h1>
        </div>
        <div className="flex items-center gap-1.5 rounded-pill border border-line bg-surface p-1.5">
          {STEPS.map((s) => (
            <div
              key={s.id}
              className={cn(
                "flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-medium transition",
                s.id === step ? "bg-primary text-white shadow-card" : s.id < step ? "text-fg" : "text-fg-tertiary",
              )}
            >
              <Icon icon={s.icon} className="text-xs" strokeWidth={2} />
              <span className="hidden sm:inline">{t(s.key)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {step === 1 && (
          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-semibold text-fg">{t("createArchive.selectLevelTitle")}</h2>
            <LevelPicker selected={levelKey} onSelect={setLevelKey} />
          </div>
        )}

        {step === 2 && (
          <div className="mx-auto flex max-w-xl flex-col gap-5">
            <div className="flex flex-col gap-2">
              <label className="text-sm font-medium text-fg" htmlFor="archive-name">
                {t("createArchive.archiveName")}
              </label>
              <input
                id="archive-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("createArchive.archiveNamePlaceholder")}
                className={cn(
                  "rounded-pill border bg-surface px-5 py-3 text-sm text-fg outline-none transition placeholder:text-fg-tertiary",
                  name.includes("_") || conflict ? "border-danger" : "border-line focus:border-primary",
                )}
              />
              {name.includes("_") && <p className="px-2 text-xs text-danger">{t("createArchive.archiveNameError")}</p>}
              {conflict && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-group bg-warn-soft px-4 py-2.5 text-xs text-fg">
                  <span>{t("createArchive.nameTakenConflict", { name: name.trim() })}</span>
                  <button
                    type="button"
                    onClick={() => setName(conflict.suggestion)}
                    className="rounded-pill bg-warn/80 px-3 py-1 font-medium text-white"
                  >
                    {t("createArchive.useSuggestedAndCreate", { suggestion: conflict.suggestion })}
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-fg">{t("createArchive.difficulty")}</span>
              <div className="grid grid-cols-4 gap-2.5">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDifficulty(d.value)}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-group border px-2 py-3 text-xs font-medium transition",
                      difficulty === d.value
                        ? "border-primary bg-[color-mix(in_srgb,var(--primary)_14%,transparent)] text-fg"
                        : "border-line bg-surface text-fg-secondary hover:bg-surface-hover",
                    )}
                  >
                    <Icon icon={d.icon} className="text-base" />
                    {t(`createArchive.difficultyLevels.${d.value}`)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs leading-5 text-fg-tertiary">{t("createArchive.difficultyMergeHint")}</p>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2 rounded-surface border border-line bg-surface p-4">
                <span className="text-sm font-medium text-fg">{t("createArchive.playerManagement")}</span>
                <p className="text-[11px] leading-5 text-fg-tertiary">{t("createArchive.steamIdInfo")}</p>
                <div className="flex gap-2">
                  <input
                    value={newSteamId}
                    onChange={(e) => setNewSteamId(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void addPlayer();
                    }}
                    placeholder={t("createArchive.steamIdPlaceholder")}
                    className="min-w-0 flex-1 rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs text-fg outline-none placeholder:text-fg-tertiary"
                  />
                  <button
                    type="button"
                    onClick={() => void addPlayer()}
                    className="shrink-0 rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover"
                  >
                    {t("createArchive.add")}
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
                  {t("createArchive.noPlayersHint")}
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
                        onClick={() => removePlayer(index)}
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

            <div className="rounded-surface border border-line bg-surface p-5">
              {currentPlayer ? (
                <InventoryEditor
                  playerName={currentPlayer.username || currentPlayer.steamId}
                  inventory={currentPlayer.inventory}
                  onChange={(slot, item) => updateInventory(activePlayer, slot, item)}
                />
              ) : (
                <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-sm text-fg-tertiary">
                  <Icon icon={Users} className="text-2xl" />
                  {t("createArchive.selectPlayerMessage")}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <button
          type="button"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface px-5 py-2.5 text-sm text-fg transition hover:bg-surface-hover disabled:opacity-40"
        >
          <Icon icon={ArrowLeft} className="text-xs" />
          {t("createArchive.previous")}
        </button>
        <button
          type="button"
          disabled={!canProceed}
          onClick={next}
          className="inline-flex items-center gap-2 rounded-pill bg-primary px-6 py-2.5 text-sm font-medium text-white shadow-card transition hover:bg-primary-hover disabled:opacity-40"
        >
          {isCreating && <Icon icon={LoaderCircle} spin />}
          {step === 3
            ? isCreating
              ? t("createArchive.creating")
              : t("createArchive.createArchive")
            : t("createArchive.next")}
          {step < 3 && <Icon icon={ArrowRight} className="text-xs" />}
        </button>
      </div>

      <BaseModal visible={showSuccess} showClose={false} maxWidth="440px" onClose={() => setShowSuccess(false)}>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-pill bg-ok-soft text-2xl text-ok">
            <Icon icon={CircleCheck} />
          </div>
          <h3 className="text-lg font-semibold text-fg">{t("createArchive.archiveCreated")}</h3>
          <p className="text-sm text-fg-secondary">{t("createArchive.archiveCreatedMessage")}</p>
          {created && (
            <p className="max-w-full truncate rounded-pill bg-surface-2 px-4 py-1.5 text-xs font-medium text-fg">
              {created.name}
            </p>
          )}
          <div className="mt-3 flex w-full flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowSuccess(false);
                setCreated(null);
                resetForm();
              }}
              className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover"
            >
              {t("createArchive.createAnother")}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSuccess(false);
                if (created?.id !== null && created?.id !== undefined) navigate(`/edit-archive/${created.id}`);
                else navigate("/");
              }}
              className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-fg transition hover:bg-surface-hover"
            >
              {t("createArchive.editArchive")}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSuccess(false);
                navigate("/");
              }}
              className="rounded-pill bg-primary px-4 py-2 text-xs font-medium text-white transition hover:bg-primary-hover"
            >
              {t("createArchive.goHome")}
            </button>
          </div>
        </div>
      </BaseModal>
    </div>
  );
}
