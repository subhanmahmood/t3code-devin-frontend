import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  runAtomCommand,
  squashAtomCommandFailure,
  type AtomCommand,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ScheduledTask, ScheduledTaskUpsertInput } from "@t3tools/contracts/scheduledTask";

import { newMessageId, newProjectId, newThreadId } from "../lib/utils";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readEnvironmentThreadGroupsEnabled, readProject, waitForProject } from "../state/entities";
import { readEnvironment } from "../state/environments";
import { projectEnvironment } from "../state/projects";
import { serverEnvironment } from "../state/server";
import { threadEnvironment } from "../state/threads";
import {
  BOT_GITATTRIBUTES,
  BOT_GITIGNORE,
  BOT_SYNC_SCRIPT,
  botFirstMessage,
  renderBotInstructions,
  renderBotRoster,
  renderBotSettings,
} from "./botFiles";
import { readBotFile, writeBotFile, type BotFolder } from "./botFilesApi";
import {
  BOT_CONFIG_FILE,
  botGroupId,
  botMemoryDirectory,
  parseBotConfig,
  serializeBotConfig,
  templateScheduleToTaskSchedule,
  type Bot,
  type BotConfig,
} from "./bots.logic";
import { saveBotConfig, useBotsStore } from "./botsStore";
import type { BotTemplate } from "./botTemplates";

/** Runs a command and returns its value; throws the server's reason when it fails. */
async function run<W, A, E>(command: AtomCommand<W, A, E>, value: W): Promise<A> {
  const result = await runAtomCommand(appAtomRegistry, command, value, { reportFailure: false });
  if (result._tag === "Failure") {
    const error = squashAtomCommandFailure(result);
    throw error instanceof Error ? error : new Error(String(error), { cause: error });
  }
  return result.value;
}

async function writeIfMissing(folder: BotFolder, relativePath: string, contents: string) {
  if ((await readBotFile(folder, relativePath)) === null) {
    await writeBotFile(folder, relativePath, contents);
  }
}

/** The model a bot's own sessions use: its own, else its project's default. */
export function botModelSelection(
  bot: Pick<Bot, "model" | "environmentId" | "projectId">,
): ModelSelection | null {
  return (
    bot.model ??
    readProject(scopeProjectRef(bot.environmentId, bot.projectId))?.defaultModelSelection ??
    null
  );
}

type ChatBot = Pick<
  Bot,
  "environmentId" | "projectId" | "name" | "groupId" | "icon" | "runtimeMode"
>;

/** Starts the bot's chat in its own folder with a first message, and returns the new thread's id. */
export async function startBotChat(
  bot: ChatBot,
  modelSelection: ModelSelection,
  text: string,
): Promise<ThreadId> {
  const threadId = newThreadId();
  const createdAt = new Date().toISOString();
  const group: ThreadGroup | undefined = readEnvironmentThreadGroupsEnabled(bot.environmentId)
    ? { id: bot.groupId, name: bot.name, icon: bot.icon }
    : undefined;
  await run(threadEnvironment.startTurn, {
    environmentId: bot.environmentId,
    input: {
      threadId,
      message: { messageId: newMessageId(), role: "user", text, attachments: [] },
      modelSelection,
      runtimeMode: bot.runtimeMode,
      interactionMode: "default",
      bootstrap: {
        createThread: {
          projectId: bot.projectId,
          title: bot.name,
          modelSelection,
          runtimeMode: bot.runtimeMode,
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdAt,
          ...(group ? { group } : {}),
        },
      },
      createdAt,
    },
  });
  return threadId;
}

/** Starts a chat for a bot that has none and saves its id in `bot.json`. */
export async function startChatForBot(bot: Bot, modelSelection: ModelSelection): Promise<ThreadId> {
  const threadId = await startBotChat(
    bot,
    modelSelection,
    botFirstMessage(bot.name, bot.role.length > 0),
  );
  await saveBotConfig(bot, { chatThreadId: threadId, host: bot.host ?? bot.environmentId });
  return threadId;
}

/** Rewrites `roster.md` in every bot's host folder. A folder that cannot be written is skipped. */
export async function writeBotRosters(): Promise<void> {
  const bots = useBotsStore.getState().bots.filter((bot) => !bot.archived);
  await Promise.all(
    bots.map((bot) =>
      writeBotFile(bot, "roster.md", renderBotRoster(bots, bot.id)).catch(() => undefined),
    ),
  );
}

export interface BotAutomationInput {
  readonly title: string;
  readonly prompt: string;
  readonly schedule: ScheduledTaskUpsertInput["schedule"];
  readonly enabled: boolean;
}

/**
 * Saves a scheduled task that runs in the bot's chat. Each run starts a fresh session there, so
 * it reads the bot's current instructions and memory, where the machine supports that.
 */
export async function addBotAutomation(
  bot: Pick<Bot, "environmentId" | "projectId" | "chatThreadId" | "runtimeMode">,
  modelSelection: ModelSelection,
  automation: BotAutomationInput,
): Promise<ScheduledTask> {
  const capabilities = readEnvironment(bot.environmentId)?.serverConfig?.environment.capabilities;
  const chatThreadId = bot.chatThreadId as ThreadId | null;
  const saved = await run(serverEnvironment.upsertScheduledTask, {
    environmentId: bot.environmentId,
    input: {
      title: automation.title,
      prompt: automation.prompt,
      enabled: automation.enabled,
      schedule: automation.schedule,
      projectId: bot.projectId,
      threadId: chatThreadId,
      ...(chatThreadId !== null && capabilities?.scheduledTaskThreadModes === true
        ? { threadMode: "fresh_session" as const }
        : {}),
      workspaceStrategy: { type: "root" },
      modelSelection,
      runtimeMode: bot.runtimeMode,
      interactionMode: "default",
      creationSource: "web",
    },
  });
  return saved.task;
}

export interface CreateBotInput {
  readonly environmentId: EnvironmentId;
  /** Slug; also the folder name under the bots root. */
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly icon: BotConfig["icon"];
  readonly template: BotTemplate;
  /** The bot's home folder; `~` is expanded on its machine. */
  readonly folder: string;
  readonly model: ModelSelection;
  readonly childModel: ModelSelection | null;
  readonly childModelLabel: string | null;
  readonly runtimeMode: RuntimeMode;
  /** Create the template's automations, switched off. */
  readonly withAutomations: boolean;
}

export type CreateBotStep = "project" | "files" | "chat" | "automations";

export interface CreateBotResult {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly chatThreadId: ThreadId | null;
  /** The folder already held a bot, which was added as it is. */
  readonly adopted: boolean;
  /** Why the chat did not start, when it did not. */
  readonly chatError: string | null;
  readonly automationsFailed: number;
}

/**
 * Makes a bot: a project in a new folder, its instruction and settings files, a chat with a
 * first message, and the template's automations. Throws when the project or its files cannot be
 * made; a chat or automation that fails is reported in the result and can be retried from the
 * bot's page.
 */
export async function createBot(
  input: CreateBotInput,
  onStep: (step: CreateBotStep) => void,
): Promise<CreateBotResult> {
  const { environmentId } = input;
  onStep("project");
  const projectId = newProjectId();
  await run(projectEnvironment.create, {
    environmentId,
    input: {
      projectId,
      title: input.name,
      workspaceRoot: input.folder,
      createWorkspaceRootIfMissing: true,
      defaultModelSelection: null,
    },
  });
  const project = await waitForProject(scopeProjectRef(environmentId, projectId));
  const folder: BotFolder = { environmentId, workspaceRoot: project.workspaceRoot };
  const record = (config: BotConfig) => ({
    environmentId,
    projectId,
    workspaceRoot: project.workspaceRoot,
    config,
  });

  const existing = await readBotFile(folder, BOT_CONFIG_FILE);
  const existingConfig = existing === null ? null : parseBotConfig(existing);
  if (existingConfig !== null) {
    useBotsStore.getState().upsertRecord(record(existingConfig));
    return {
      environmentId,
      projectId,
      chatThreadId: existingConfig.chatThreadId as ThreadId | null,
      adopted: true,
      chatError: null,
      automationsFailed: 0,
    };
  }

  onStep("files");
  const groupId = botGroupId(input.id);
  const { template } = input;
  await writeIfMissing(
    folder,
    "CLAUDE.md",
    renderBotInstructions({
      name: input.name,
      groupId,
      owns: template.owns,
      rules: template.rules,
      limits: template.limits,
      childModelLabel: input.childModelLabel,
    }),
  );
  await writeIfMissing(folder, "memory/MEMORY.md", "");
  await writeIfMissing(folder, "notes/.gitkeep", "");
  await writeIfMissing(
    folder,
    ".claude/settings.json",
    renderBotSettings({
      memoryDirectory: botMemoryDirectory(
        project.workspaceRoot,
        readEnvironment(environmentId)?.serverConfig?.homeDirectory,
      ),
      deny: template.deny,
    }),
  );
  await writeIfMissing(folder, ".gitattributes", BOT_GITATTRIBUTES);
  await writeIfMissing(folder, ".gitignore", BOT_GITIGNORE);
  await writeIfMissing(folder, "sync.sh", BOT_SYNC_SCRIPT);
  let config: BotConfig = {
    version: 1,
    id: input.id,
    name: input.name,
    role: input.role,
    icon: input.icon,
    groupId,
    chatThreadId: null,
    host: environmentId,
    model: input.model,
    childModel: input.childModel,
    runtimeMode: input.runtimeMode,
    template: template.id,
    archived: false,
  };
  await writeBotFile(folder, BOT_CONFIG_FILE, serializeBotConfig(config));
  useBotsStore.getState().upsertRecord(record(config));
  await writeBotRosters();
  await run(projectEnvironment.update, {
    environmentId,
    input: {
      projectId,
      projectIcon: input.icon,
      defaultModelSelection: input.model,
      // Bot sessions run in the folder itself; a worktree would not carry its memory or sync.
      defaultThreadEnvMode: "local",
    },
  });

  onStep("chat");
  let chatThreadId: ThreadId | null = null;
  let chatError: string | null = null;
  try {
    chatThreadId = await startBotChat(
      { ...config, environmentId, projectId },
      input.model,
      botFirstMessage(input.name, template.id !== "blank"),
    );
    config = { ...config, chatThreadId };
    await writeBotFile(folder, BOT_CONFIG_FILE, serializeBotConfig(config));
    useBotsStore.getState().upsertRecord(record(config));
    await writeBotRosters();
  } catch (error) {
    chatError = error instanceof Error ? error.message : String(error);
  }

  let automationsFailed = 0;
  if (input.withAutomations && template.automations.length > 0) {
    onStep("automations");
    for (const automation of template.automations) {
      await addBotAutomation(
        { environmentId, projectId, chatThreadId, runtimeMode: input.runtimeMode },
        input.model,
        {
          title: automation.name,
          prompt: automation.prompt,
          schedule: templateScheduleToTaskSchedule(automation.schedule),
          enabled: false,
        },
      ).catch(() => {
        automationsFailed += 1;
      });
    }
  }
  return { environmentId, projectId, chatThreadId, adopted: false, chatError, automationsFailed };
}

export type BotSettingsPatch = Partial<
  Pick<BotConfig, "name" | "role" | "icon" | "model" | "childModel" | "runtimeMode" | "archived">
>;

/**
 * Saves changed bot settings to `bot.json`, and the name, icon and model to the bot's project on
 * its host machine and on each mirror that is connected.
 */
export async function updateBot(bot: Bot, patch: BotSettingsPatch): Promise<void> {
  await saveBotConfig(bot, patch);
  const projectPatch = {
    ...(patch.name !== undefined ? { title: patch.name } : {}),
    ...(patch.icon !== undefined ? { projectIcon: patch.icon } : {}),
    ...(patch.model !== undefined ? { defaultModelSelection: patch.model } : {}),
  };
  if (Object.keys(projectPatch).length > 0) {
    await run(projectEnvironment.update, {
      environmentId: bot.environmentId,
      input: { projectId: bot.projectId, ...projectPatch },
    });
    const { defaultModelSelection: _model, ...mirrorPatch } = projectPatch;
    if (Object.keys(mirrorPatch).length > 0) {
      await Promise.all(
        bot.mirrors.map((mirror) =>
          // A mirror's machine may be offline; its project keeps the old name until edited there.
          run(projectEnvironment.update, {
            environmentId: mirror.environmentId,
            input: { projectId: mirror.projectId, ...mirrorPatch },
          }).catch(() => undefined),
        ),
      );
    }
  }
  if (patch.name !== undefined || patch.role !== undefined || patch.archived !== undefined) {
    await writeBotRosters();
  }
}
