import type { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { T, useGT, useMessages } from "gt-react";

import {
  botAutomations,
  botOwnerOf,
  buildBotOwnershipIndex,
  nextAutomationRunAt,
  type Bot,
  type BotView,
} from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { cn } from "../../lib/utils";
import { useQuietThreadShellSelector } from "../../state/entities";
import { useEnvironmentConnectedWithConfig, useEnvironmentLabel } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { textDirection } from "../../textDirection";
import { ScheduledRelativeLabel } from "../settings/ScheduledRelativeLabel";
import { SessionStatusGlyph } from "../shell/SessionStatusGlyph";
import { BotAvatar } from "./BotAvatar";
import { useBotNavigation, type BotTab } from "./botPresentation";
import { useBotView } from "./useBots";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";

const EMPTY_TASKS: ReadonlyArray<ScheduledTask> = [];

/** The bot's scheduled tasks, live. Empty while its machine is not connected. */
export function useBotAutomations(bot: Bot | null): {
  readonly tasks: ReadonlyArray<ScheduledTask>;
  readonly timeZone: string | undefined;
  readonly isPending: boolean;
  readonly error: string | null;
} {
  const connected = useEnvironmentConnectedWithConfig(bot?.environmentId ?? null);
  const query = useEnvironmentQuery(
    bot !== null && connected
      ? serverEnvironment.scheduledTasksLive({ environmentId: bot.environmentId, input: {} })
      : null,
    useMessages(),
  );
  return {
    tasks: bot === null || !query.data ? EMPTY_TASKS : botAutomations(bot, query.data.tasks),
    timeZone: query.data?.timeZone,
    isPending: query.isPending,
    error: query.error,
  };
}

export type BotStripTab = "chat" | BotTab;

/** A bot's name, what waits on the user, its next run, and the tabs of its pages. */
export function BotHeaderStrip({
  view,
  active,
}: {
  readonly view: BotView;
  /** The tab shown; null on a session that is not the bot's chat. */
  readonly active: BotStripTab | null;
}) {
  const gt = useGT();
  const { bot } = view;
  const navigation = useBotNavigation();
  const openNeedsYou = useBotsStore((state) => state.setNeedsYouOpen);
  const automations = useBotAutomations(bot);
  const machine = useEnvironmentLabel(bot.environmentId);
  const nextRunAt = nextAutomationRunAt(automations.tasks);
  const tabs: ReadonlyArray<{ tab: BotStripTab; label: string; count?: number }> = [
    { tab: "chat", label: gt({ context: "tab, the bot's chat" })`Chat` },
    {
      tab: "sessions",
      label: gt({ context: "tab, the bot's sessions" })`Sessions`,
      count: view.sessions.filter((session) => !session.isChat).length,
    },
    {
      tab: "automations",
      label: gt({ context: "tab, the bot's scheduled tasks" })`Automations`,
      count: automations.tasks.length,
    },
    { tab: "memory", label: gt({ context: "tab, the bot's memory files" })`Memory` },
    { tab: "settings", label: gt({ context: "tab, the bot's settings" })`Settings` },
  ];
  const open = (tab: BotStripTab) =>
    void (tab === "chat" ? navigation.openBot(view) : navigation.openTab(bot, tab));

  return (
    <div className="shrink-0 border-b bg-background" data-bot-header="">
      <div className="flex min-w-0 items-center gap-2 px-4 pt-2 pb-1.5 sm:px-5">
        <BotAvatar icon={bot.icon} />
        <span
          className="min-w-0 shrink truncate font-semibold text-sm"
          dir={textDirection(bot.name) ?? "auto"}
        >
          {bot.name}
        </span>
        {view.needsYouCount > 0 ? (
          <button
            type="button"
            onClick={() => openNeedsYou(true)}
            className="inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-attention/50 px-2 text-attention text-xs outline-none hover:bg-attention/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <SessionStatusGlyph state="attention" className="size-2.5" />
            {gt`Needs you ${{ count: view.needsYouCount }}`}
          </button>
        ) : null}
        {bot.role ? (
          <span className="hidden min-w-0 flex-1 truncate text-muted-foreground text-xs md:block">
            {bot.role}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        <span className="ml-auto shrink-0 truncate text-muted-foreground text-xs">
          {nextRunAt ? (
            <T>
              next run <ScheduledRelativeLabel value={nextRunAt} />
            </T>
          ) : null}
          {nextRunAt && machine ? " · " : null}
          {machine}
        </span>
      </div>
      <div
        role="tablist"
        aria-label={gt`${{ name: bot.name }} pages`}
        className="flex gap-4 px-4 sm:px-5"
      >
        {tabs.map(({ tab, label, count }) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={active === tab}
            onClick={() => open(tab)}
            className={cn(
              "-mb-px flex h-8 cursor-pointer items-center gap-1.5 border-b-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active === tab
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
            {count ? (
              <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function BotThreadStripInner({
  botKey,
  threadId,
}: {
  readonly botKey: string;
  readonly threadId: ThreadId;
}) {
  const view = useBotView(botKey);
  if (view === null) return null;
  const isChat = view.bot.chatThreadId === threadId;
  return <BotHeaderStrip view={view} active={isChat ? "chat" : null} />;
}

/** Above a conversation: the header of the bot that owns the thread or draft, or nothing. */
export function BotThreadStrip({
  environmentId,
  threadId,
  projectId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The project of a draft, which has no thread on the server yet. */
  readonly projectId: ProjectId;
}) {
  const bots = useBotsStore((state) => state.bots);
  const ownerKey = useQuietThreadShellSelector(
    scopeThreadRef(environmentId, threadId),
    (thread) => {
      if (bots.length === 0) return null;
      const index = buildBotOwnershipIndex(bots.filter((bot) => !bot.archived));
      const owner =
        thread === null
          ? index.byProjectKey.get(`${environmentId}:${projectId}`)
          : botOwnerOf(thread, index);
      return owner?.key ?? null;
    },
  );
  return ownerKey === null ? null : <BotThreadStripInner botKey={ownerKey} threadId={threadId} />;
}
