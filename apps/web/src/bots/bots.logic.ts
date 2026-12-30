import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";

import {
  sidebarStatusBucket,
  type SidebarStatusFilter,
} from "../components/sidebar/sidebarThreadFilter";
import { BOT_ICON_COLORS, type BotTemplateSchedule } from "./botTemplates";

export const BOT_CONFIG_FILE = "bot.json";
export const DEFAULT_BOTS_ROOT = "~/bots";

/** The contents of a bot's `bot.json`. */
export interface BotConfig {
  readonly version: 1;
  /** Slug; the same on every machine the bot is mirrored to. */
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly icon: Extract<ProjectIconOverride, { kind: "lucide" }>;
  /** Thread group id of the sessions this bot owns. */
  readonly groupId: string;
  readonly chatThreadId: string | null;
  /** Environment that holds the bot's chat and automations. Null: wherever it was found first. */
  readonly host: string | null;
  readonly model: ModelSelection | null;
  /** Model for sessions the bot starts. */
  readonly childModel: ModelSelection | null;
  readonly runtimeMode: RuntimeMode;
  readonly template: string | null;
  readonly archived: boolean;
}

/** One project that holds a `bot.json`. */
export interface BotRecord {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
  readonly config: BotConfig;
}

export interface BotLocation {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceRoot: string;
}

/** A bot as the app shows it: its host project, plus the mirrors of it on other machines. */
export interface Bot extends BotConfig, BotLocation {
  /** `environmentId:projectId` of the host project. */
  readonly key: string;
  readonly mirrors: ReadonlyArray<BotLocation>;
}

const RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseModelSelection(value: unknown): ModelSelection | null {
  if (!isRecord(value)) return null;
  const instanceId = text(value.instanceId);
  const model = text(value.model);
  if (instanceId === null || model === null) return null;
  // Hand-written files use `{ effort: "high" }`; the app writes the `[{ id, value }]` form.
  const rawOptions = value.options;
  const options = Array.isArray(rawOptions)
    ? rawOptions.flatMap((option) =>
        isRecord(option) && typeof option.id === "string"
          ? [{ id: option.id, value: option.value }]
          : [],
      )
    : isRecord(rawOptions)
      ? Object.entries(rawOptions).map(([id, optionValue]) => ({ id, value: optionValue }))
      : [];
  return {
    instanceId,
    model,
    ...(options.length > 0 ? { options } : {}),
  } as unknown as ModelSelection;
}

export function slugifyBotName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export const botGroupId = (id: string) => `bot-${id}`.slice(0, 64);

export function parseBotConfig(contents: string): BotConfig | null {
  let raw: unknown;
  try {
    raw = JSON.parse(contents);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  if (id === null || name === null || !/^[a-z0-9][a-z0-9-]*$/.test(id)) return null;
  const icon = isRecord(raw.icon) ? raw.icon : {};
  const color = BOT_ICON_COLORS.find((candidate) => candidate === icon.color) ?? "gray";
  const groupId = text(raw.groupId);
  return {
    version: 1,
    id,
    name,
    role: text(raw.role) ?? "",
    icon: {
      kind: "lucide",
      name: text(icon.name) ?? "bot",
      color: color satisfies ProjectIconColor,
    },
    groupId: groupId !== null && /^[a-zA-Z0-9_-]{1,64}$/.test(groupId) ? groupId : botGroupId(id),
    chatThreadId: text(raw.chatThreadId),
    host: text(raw.host),
    model: parseModelSelection(raw.model),
    childModel: parseModelSelection(raw.childModel),
    runtimeMode: RUNTIME_MODES.find((mode) => mode === raw.runtimeMode) ?? "full-access",
    template: text(raw.template),
    archived: raw.archived === true,
  };
}

export function serializeBotConfig(config: BotConfig): string {
  const ordered: BotConfig = {
    version: 1,
    id: config.id,
    name: config.name,
    role: config.role,
    icon: config.icon,
    groupId: config.groupId,
    chatThreadId: config.chatThreadId,
    host: config.host,
    model: config.model,
    childModel: config.childModel,
    runtimeMode: config.runtimeMode,
    template: config.template,
    archived: config.archived,
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

export const botLocationKey = (location: Pick<BotLocation, "environmentId" | "projectId">) =>
  `${location.environmentId}:${location.projectId}`;

/**
 * One bot per id. The host is the record on the environment `bot.json` names; without one, the
 * record that holds the chat, then the first found. The other records are mirrors.
 */
export function resolveBots(records: ReadonlyArray<BotRecord>): ReadonlyArray<Bot> {
  const byId = new Map<string, BotRecord[]>();
  for (const record of records) {
    const group = byId.get(record.config.id);
    if (group) group.push(record);
    else byId.set(record.config.id, [record]);
  }
  return [...byId.values()]
    .map((group) => {
      const host =
        group.find((record) => record.config.host === record.environmentId) ??
        group.find(
          (record) => record.config.host === null && record.config.chatThreadId !== null,
        ) ??
        group[0]!;
      return {
        ...host.config,
        environmentId: host.environmentId,
        projectId: host.projectId,
        workspaceRoot: host.workspaceRoot,
        key: botLocationKey(host),
        mirrors: group
          .filter((record) => record !== host)
          .map(({ environmentId, projectId, workspaceRoot }) => ({
            environmentId,
            projectId,
            workspaceRoot,
          })),
      };
    })
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

export interface BotOwnershipIndex {
  readonly byProjectKey: ReadonlyMap<string, Bot>;
  readonly byGroupId: ReadonlyMap<string, Bot>;
  readonly byId: ReadonlyMap<string, Bot>;
}

export const EMPTY_BOT_OWNERSHIP_INDEX: BotOwnershipIndex = {
  byProjectKey: new Map(),
  byGroupId: new Map(),
  byId: new Map(),
};

export function buildBotOwnershipIndex(bots: ReadonlyArray<Bot>): BotOwnershipIndex {
  const byProjectKey = new Map<string, Bot>();
  const byGroupId = new Map<string, Bot>();
  const byId = new Map<string, Bot>();
  for (const bot of bots) {
    byId.set(bot.id, bot);
    byGroupId.set(bot.groupId, bot);
    byProjectKey.set(bot.key, bot);
    for (const mirror of bot.mirrors) byProjectKey.set(botLocationKey(mirror), bot);
  }
  return { byProjectKey, byGroupId, byId };
}

type OwnableThread = Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "group"> & {
  readonly source?: { readonly tags?: ReadonlyArray<string> | undefined } | undefined;
};

/** The bot that owns a session: by project, then thread group, then a `bot:<id>` tag. */
export function botOwnerOf(thread: OwnableThread, index: BotOwnershipIndex): Bot | null {
  if (index.byId.size === 0) return null;
  const byProject = index.byProjectKey.get(`${thread.environmentId}:${thread.projectId}`);
  if (byProject) return byProject;
  const byGroup = thread.group ? index.byGroupId.get(thread.group.id) : undefined;
  if (byGroup) return byGroup;
  for (const tag of thread.source?.tags ?? []) {
    const byTag = tag.startsWith("bot:") ? index.byId.get(tag.slice(4)) : undefined;
    if (byTag) return byTag;
  }
  return null;
}

/** Why a session is waiting on the user. */
export type NeedsYouKind = "approval" | "decision" | "plan" | "failure";

type StatusThread = Parameters<typeof sidebarStatusBucket>[0] &
  Pick<EnvironmentThreadShell, "hasActionableProposedPlan">;

export function needsYouKind(
  thread: StatusThread,
  lastVisitedAt: string | undefined,
): NeedsYouKind | null {
  const request = resolveThreadRequest(thread);
  if (request === "approval") return "approval";
  if (request !== null) return "decision";
  if (thread.hasActionableProposedPlan) return "plan";
  return sidebarStatusBucket(thread, lastVisitedAt) === "failed" ? "failure" : null;
}

export type BotSessionBucket = SidebarStatusFilter;

export interface BotSession {
  readonly thread: EnvironmentThreadShell;
  readonly key: string;
  readonly bucket: BotSessionBucket;
  readonly needsYou: NeedsYouKind | null;
  readonly isChat: boolean;
}

export interface BotView {
  readonly bot: Bot;
  /** Newest first. The chat is included. */
  readonly sessions: ReadonlyArray<BotSession>;
  readonly chat: BotSession | null;
  readonly needsYouCount: number;
  readonly workingCount: number;
  readonly unreadCount: number;
  readonly lastActivityAt: string | null;
}

export const threadShellKey = (thread: Pick<EnvironmentThreadShell, "environmentId" | "id">) =>
  `${thread.environmentId}:${thread.id}`;

/** Sessions a bot's lists show: not archived, not deleted, and not a subagent or side chat. */
function isListedBotSession(thread: EnvironmentThreadShell): boolean {
  return (
    thread.archivedAt === null && thread.deletedAt === null && isListedThreadLineage(thread.lineage)
  );
}

export function buildBotViews(
  bots: ReadonlyArray<Bot>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
  lastVisitedAtOf: (thread: EnvironmentThreadShell) => string | undefined,
  /** ISO time; a session snoozed past it does not count as waiting on the user. */
  now?: string,
): ReadonlyArray<BotView> {
  const index = buildBotOwnershipIndex(bots);
  const sessionsByBot = new Map<string, BotSession[]>(bots.map((bot) => [bot.key, []]));
  for (const thread of threads) {
    if (!isListedBotSession(thread)) continue;
    const owner = botOwnerOf(thread, index);
    if (owner === null) continue;
    const lastVisitedAt = lastVisitedAtOf(thread);
    sessionsByBot.get(owner.key)?.push({
      thread,
      key: threadShellKey(thread),
      bucket: sidebarStatusBucket(thread, lastVisitedAt),
      needsYou:
        now !== undefined && thread.snoozedUntil != null && thread.snoozedUntil > now
          ? null
          : needsYouKind(thread, lastVisitedAt),
      isChat: owner.chatThreadId === thread.id && owner.environmentId === thread.environmentId,
    });
  }
  return bots.map((bot) => {
    const sessions = (sessionsByBot.get(bot.key) ?? []).toSorted((a, b) =>
      b.thread.updatedAt.localeCompare(a.thread.updatedAt),
    );
    return {
      bot,
      sessions,
      chat: sessions.find((session) => session.isChat) ?? null,
      needsYouCount: sessions.filter((session) => session.needsYou !== null).length,
      workingCount: sessions.filter((session) => session.bucket === "working").length,
      unreadCount: sessions.filter((session) => session.bucket === "unread").length,
      lastActivityAt: sessions[0]?.thread.updatedAt ?? null,
    };
  });
}

export interface BotSessionGroup {
  readonly projectKey: string;
  /** Null for the bot's own folder. */
  readonly projectTitle: string | null;
  readonly sessions: ReadonlyArray<BotSession>;
}

/** A bot's sessions by the project each runs in; its own folder first. */
export function groupBotSessionsByProject(
  view: BotView,
  projects: ReadonlyArray<Pick<EnvironmentProject, "environmentId" | "id" | "title">>,
): ReadonlyArray<BotSessionGroup> {
  const own = new Set([view.bot.key, ...view.bot.mirrors.map(botLocationKey)]);
  const titleByKey = new Map<string, string>(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project.title]),
  );
  const groups = new Map<string, BotSession[]>();
  for (const session of view.sessions) {
    const projectKey = `${session.thread.environmentId}:${session.thread.projectId}`;
    const key = own.has(projectKey) ? view.bot.key : projectKey;
    const group = groups.get(key);
    if (group) group.push(session);
    else groups.set(key, [session]);
  }
  return [...groups.entries()]
    .map(([projectKey, sessions]) => ({
      projectKey,
      projectTitle: projectKey === view.bot.key ? null : (titleByKey.get(projectKey) ?? null),
      sessions,
    }))
    .toSorted(
      (a, b) => Number(b.projectKey === view.bot.key) - Number(a.projectKey === view.bot.key),
    );
}

/** The bot's scheduled tasks: those saved in its host project. */
export function botAutomations(
  bot: Pick<Bot, "projectId">,
  tasks: ReadonlyArray<ScheduledTask>,
): ReadonlyArray<ScheduledTask> {
  return tasks
    .filter((task) => task.projectId === bot.projectId)
    .toSorted((a, b) => a.title.localeCompare(b.title));
}

export function nextAutomationRunAt(tasks: ReadonlyArray<ScheduledTask>): string | null {
  const times = tasks.flatMap((task) => (task.enabled && task.nextRunAt ? [task.nextRunAt] : []));
  return times.length === 0 ? null : times.reduce((a, b) => (a < b ? a : b));
}

export function templateScheduleToTaskSchedule(
  schedule: BotTemplateSchedule,
): ScheduledTask["schedule"] {
  return schedule.type === "interval"
    ? { type: "interval", everyMs: schedule.everyMs ?? 3 * 60 * 60 * 1000 }
    : {
        type: "fixed_time",
        timeOfDay: schedule.timeOfDay ?? "08:00",
        ...(schedule.weekdays ? { weekdays: [...schedule.weekdays] } : {}),
      };
}

/** `~/bots/<id>` under a bots root written with or without a trailing slash. */
export function botHomeFolder(root: string, id: string): string {
  return `${root.replace(/\/+$/, "")}/${id}`;
}

/** The path Claude Code keeps the bot's memory at, written with `~` when it is under the home folder. */
export function botMemoryDirectory(
  workspaceRoot: string,
  homeDirectory: string | undefined,
): string {
  const root = workspaceRoot.replace(/\/+$/, "");
  const home = homeDirectory?.replace(/\/+$/, "");
  if (root.startsWith("~/")) return `${root}/memory`;
  return home && root.startsWith(`${home}/`)
    ? `~${root.slice(home.length)}/memory`
    : `${root}/memory`;
}

/** Whether a project folder sits directly inside a folder named `bots`. */
export function isInBotsFolder(workspaceRoot: string): boolean {
  return /[\\/]bots[\\/][^\\/]+[\\/]*$/.test(workspaceRoot);
}

export interface MemoryFile {
  readonly path: string;
  readonly firstLine: string;
}

/** The first line of a memory file worth showing: the first that is not front matter or blank. */
export function memoryFirstLine(contents: string): string {
  const lines = contents.split("\n");
  let index = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.indexOf("---", 1);
    const description = lines
      .slice(1, end === -1 ? lines.length : end)
      .find((line) => line.startsWith("description:"));
    if (description) return description.slice("description:".length).trim();
    index = end === -1 ? lines.length : end + 1;
  }
  return (
    lines
      .slice(index)
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find((line) => line.length > 0) ?? ""
  );
}

/** `memory/MEMORY.md` without the lines that link to a deleted file. */
export function removeFromMemoryIndex(index: string, fileName: string): string {
  return index
    .split("\n")
    .filter((line) => !line.includes(`](${fileName})`))
    .join("\n");
}
