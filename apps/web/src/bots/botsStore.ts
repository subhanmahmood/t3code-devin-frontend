import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { create } from "zustand";

import { subscribeLocalStorageKey } from "../hooks/useLocalStorage";
import { readBotFileResult, writeBotFile, type BotFileRead } from "./botFilesApi";
import {
  BOT_CONFIG_FILE,
  DEFAULT_BOTS_ROOT,
  botLocationKey,
  isInBotsFolder,
  parseBotConfig,
  resolveBots,
  serializeBotConfig,
  type Bot,
  type BotConfig,
  type BotRecord,
} from "./bots.logic";

export const BOTS_LAYOUTS = ["canvas", "list", "gallery"] as const;
export type BotsLayout = (typeof BOTS_LAYOUTS)[number];

export interface BotsPrefs {
  /** Bot sessions also appear in the main session sidebar. */
  readonly showInMainSidebar: boolean;
  readonly pinnedBotIds: ReadonlyArray<string>;
  readonly layout: BotsLayout;
  /** Where Create bot puts a new bot's folder. */
  readonly botsRoot: string;
}

const DEFAULT_PREFS: BotsPrefs = {
  showInMainSidebar: false,
  pinnedBotIds: [],
  layout: "canvas",
  botsRoot: DEFAULT_BOTS_ROOT,
};

interface StoredBots {
  readonly prefs: BotsPrefs;
  readonly records: ReadonlyArray<BotRecord>;
}

const STORAGE_KEY = "t3code:devin-bots:v1";
let lastStoredValue: string | null | undefined;

function readStored(fallback: StoredBots): StoredBots {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === lastStoredValue) return fallback;
    lastStoredValue = raw;
    const saved: unknown = JSON.parse(raw ?? "null");
    if (!saved || typeof saved !== "object") return { prefs: DEFAULT_PREFS, records: [] };
    const record = saved as Record<string, unknown>;
    const prefs = (record.prefs ?? {}) as Record<string, unknown>;
    const records = Array.isArray(record.records) ? record.records : [];
    return {
      prefs: {
        showInMainSidebar: prefs.showInMainSidebar === true,
        pinnedBotIds: Array.isArray(prefs.pinnedBotIds)
          ? prefs.pinnedBotIds.filter((id): id is string => typeof id === "string")
          : [],
        layout: BOTS_LAYOUTS.find((layout) => layout === prefs.layout) ?? DEFAULT_PREFS.layout,
        botsRoot:
          typeof prefs.botsRoot === "string" && prefs.botsRoot.trim()
            ? prefs.botsRoot.trim()
            : DEFAULT_PREFS.botsRoot,
      },
      // Cached for the first paint only; discovery replaces them from each bot.json.
      records: records.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const cached = entry as Record<string, unknown>;
        const config = parseBotConfig(JSON.stringify(cached.config ?? null));
        return config &&
          typeof cached.environmentId === "string" &&
          typeof cached.projectId === "string" &&
          typeof cached.workspaceRoot === "string"
          ? [
              {
                environmentId: cached.environmentId as EnvironmentId,
                projectId: cached.projectId as ProjectId,
                workspaceRoot: cached.workspaceRoot,
                config,
              },
            ]
          : [];
      }),
    };
  } catch {
    return fallback;
  }
}

function persist(stored: StoredBots) {
  try {
    const raw = JSON.stringify(stored);
    window.localStorage.setItem(STORAGE_KEY, raw);
    lastStoredValue = raw;
  } catch {}
}

interface BotsState {
  readonly prefs: BotsPrefs;
  readonly records: ReadonlyArray<BotRecord>;
  readonly bots: ReadonlyArray<Bot>;
  /** False until the first discovery pass over the loaded projects finishes. */
  readonly discovered: boolean;
  readonly discovering: boolean;
  /** The last bot page or bot session shown, for the rail's Bots button. */
  readonly lastBotsHref: string | null;
  /** The last page outside Bots, for the rail's Home button. */
  readonly lastHomeHref: string | null;
  /** The bot whose sessions the Bots sidebar lists. */
  readonly selectedBotKey: string | null;
  readonly createDialogOpen: boolean;
  readonly needsYouOpen: boolean;
  readonly updatePrefs: (patch: Partial<BotsPrefs>) => void;
  readonly togglePinned: (botId: string) => void;
  readonly setRecords: (records: ReadonlyArray<BotRecord>) => void;
  readonly upsertRecord: (record: BotRecord) => void;
  readonly setLocation: (patch: {
    lastBotsHref?: string;
    lastHomeHref?: string;
    selectedBotKey?: string | null;
  }) => void;
  readonly setCreateDialogOpen: (open: boolean) => void;
  readonly setNeedsYouOpen: (open: boolean) => void;
}

const initial: StoredBots =
  typeof window === "undefined"
    ? { prefs: DEFAULT_PREFS, records: [] }
    : readStored({ prefs: DEFAULT_PREFS, records: [] });

export const useBotsStore = create<BotsState>()((set, get) => {
  const save = (patch: Partial<StoredBots>) => {
    const stored = { prefs: get().prefs, records: get().records, ...patch };
    set({ ...patch, ...(patch.records ? { bots: resolveBots(patch.records) } : {}) });
    persist(stored);
  };
  return {
    prefs: initial.prefs,
    records: initial.records,
    bots: resolveBots(initial.records),
    discovered: false,
    discovering: false,
    lastBotsHref: null,
    lastHomeHref: null,
    selectedBotKey: null,
    createDialogOpen: false,
    needsYouOpen: false,
    updatePrefs: (patch) => save({ prefs: { ...get().prefs, ...patch } }),
    togglePinned: (botId) => {
      const pinned = get().prefs.pinnedBotIds;
      save({
        prefs: {
          ...get().prefs,
          pinnedBotIds: pinned.includes(botId)
            ? pinned.filter((id) => id !== botId)
            : [...pinned, botId],
        },
      });
    },
    setRecords: (records) => save({ records }),
    upsertRecord: (record) => {
      const key = botLocationKey(record);
      const records = get().records;
      save({
        records: records.some((existing) => botLocationKey(existing) === key)
          ? records.map((existing) => (botLocationKey(existing) === key ? record : existing))
          : [...records, record],
      });
    },
    setLocation: (patch) => set(patch),
    setCreateDialogOpen: (createDialogOpen) => set({ createDialogOpen }),
    setNeedsYouOpen: (needsYouOpen) => set({ needsYouOpen }),
  };
});

if (typeof window !== "undefined") {
  const unsubscribe = subscribeLocalStorageKey(STORAGE_KEY, () => {
    const state = useBotsStore.getState();
    const stored = readStored({ prefs: state.prefs, records: state.records });
    if (stored.prefs === state.prefs && stored.records === state.records) return;
    useBotsStore.setState({
      prefs: stored.prefs,
      records: stored.records,
      bots: resolveBots(stored.records),
    });
  });
  import.meta.hot?.dispose(unsubscribe);
}

type DiscoverableProject = Pick<
  EnvironmentProject,
  "environmentId" | "id" | "workspaceRoot" | "isScratch" | "archivedAt"
>;

const projectKeyOf = (project: Pick<EnvironmentProject, "environmentId" | "id">) =>
  botLocationKey({ environmentId: project.environmentId, projectId: project.id });

// Projects already checked this session, by `environmentId:projectId`, with the folder checked.
const checkedFolders = new Map<string, string>();
let discoveryRun = 0;

const DISCOVERY_CONCURRENCY = 4;
const READ_TIMEOUT_MS = 10_000;

/** Forgets every bot and what discovery has checked, so one test's bots do not reach the next. */
export function __resetBotsForTests(): void {
  checkedFolders.clear();
  discoveryRun += 1;
  lastStoredValue = undefined;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
  useBotsStore.setState({
    prefs: DEFAULT_PREFS,
    records: [],
    bots: [],
    discovered: false,
    discovering: false,
    lastBotsHref: null,
    lastHomeHref: null,
    selectedBotKey: null,
    createDialogOpen: false,
    needsYouOpen: false,
  });
}

/**
 * Reads `bot.json` from the projects not yet checked and updates the store. A project found to
 * be a bot, or one inside a `bots` folder, is read again on every pass so edits made on another
 * device show up; `force` reads every project again.
 */
export async function discoverBots(
  projects: ReadonlyArray<DiscoverableProject>,
  options: {
    readonly force?: boolean;
    /** Machines that can answer now. Projects on any other machine keep what is cached. */
    readonly connected?: ReadonlySet<EnvironmentId>;
  } = {},
): Promise<void> {
  const run = (discoveryRun += 1);
  const candidates = projects.filter(
    (project) =>
      !project.isScratch &&
      !project.archivedAt &&
      (options.connected === undefined || options.connected.has(project.environmentId)),
  );
  const liveKeys = new Set(candidates.map(projectKeyOf));
  const known = new Map(
    useBotsStore.getState().records.map((record) => [botLocationKey(record), record] as const),
  );
  const pending = candidates.filter((project) => {
    const key = projectKeyOf(project);
    return (
      options.force === true ||
      checkedFolders.get(key) !== project.workspaceRoot ||
      known.has(key) ||
      isInBotsFolder(project.workspaceRoot)
    );
  });
  if (pending.length === 0 && [...known.keys()].every((key) => liveKeys.has(key))) {
    // Before the projects load there is nothing to conclude from an empty list.
    if (projects.length > 0 && !useBotsStore.getState().discovered) {
      useBotsStore.setState({ discovered: true });
    }
    return;
  }
  useBotsStore.setState({ discovering: true });
  const found = new Map<string, BotRecord | null>();
  let next = 0;
  const worker = async () => {
    while (next < pending.length) {
      const project = pending[next]!;
      next += 1;
      const key = projectKeyOf(project);
      // A machine that stops answering must not hold up the projects on the others.
      const read = await Promise.race([
        readBotFileResult(
          { environmentId: project.environmentId, workspaceRoot: project.workspaceRoot },
          BOT_CONFIG_FILE,
        ),
        new Promise<BotFileRead>((resolve) => {
          setTimeout(() => resolve({ status: "failed" }), READ_TIMEOUT_MS);
        }),
      ]);
      // A read that failed says nothing about the folder: keep what is known and look again next pass.
      if (read.status === "failed") continue;
      const config = read.status === "found" ? parseBotConfig(read.contents) : null;
      checkedFolders.set(key, project.workspaceRoot);
      found.set(
        key,
        config === null
          ? null
          : {
              environmentId: project.environmentId,
              projectId: project.id,
              workspaceRoot: project.workspaceRoot,
              config,
            },
      );
    }
  };
  await Promise.all(Array.from({ length: DISCOVERY_CONCURRENCY }, worker));
  // A newer pass started while this one read files; its result is the one to keep.
  if (run !== discoveryRun) return;
  const liveEnvironments = new Set(candidates.map((project) => project.environmentId));
  const records = [
    ...[...known.entries()].flatMap(([key, record]) =>
      // Kept: a record whose file could not be read this pass, and one on a machine whose
      // projects are not loaded. Dropped: one whose project is gone from a loaded machine.
      found.has(key) || (!liveKeys.has(key) && liveEnvironments.has(record.environmentId))
        ? []
        : [record],
    ),
    ...[...found.values()].flatMap((record) => (record === null ? [] : [record])),
  ];
  const before = JSON.stringify(useBotsStore.getState().records);
  if (JSON.stringify(records) !== before) useBotsStore.getState().setRecords(records);
  useBotsStore.setState({
    discovering: false,
    ...(projects.length > 0 ? { discovered: true } : {}),
  });
}

/**
 * Writes a changed `bot.json` to the bot's host folder and updates the store. Mirrors on other
 * machines get the file through the folder's git sync.
 */
export async function saveBotConfig(bot: Bot, patch: Partial<BotConfig>): Promise<void> {
  const { key: _key, mirrors: _mirrors, environmentId, projectId, workspaceRoot, ...current } = bot;
  const config: BotConfig = { ...current, ...patch };
  await writeBotFile({ environmentId, workspaceRoot }, BOT_CONFIG_FILE, serializeBotConfig(config));
  useBotsStore.getState().upsertRecord({ environmentId, projectId, workspaceRoot, config });
}
