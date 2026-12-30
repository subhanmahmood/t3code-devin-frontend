import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";

import type { Bot, BotSession, BotView, NeedsYouKind } from "../../bots/bots.logic";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { cn } from "../../lib/utils";
import { readEnvironmentThreadGroupsEnabled } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { RelativeTime } from "../RelativeTime";
import { SessionStatusGlyph, type SessionGlyphState } from "../shell/SessionStatusGlyph";
import { useSidebarMobile } from "../ui/sidebar";

export const BOT_TABS = ["sessions", "automations", "memory", "settings"] as const;
export type BotTab = (typeof BOT_TABS)[number];

export interface BotsSearch {
  /** `environmentId:projectId` of a bot's host project. Absent: the All bots page. */
  readonly bot?: string | undefined;
  readonly tab?: BotTab | undefined;
}

const BUCKET_GLYPH: Record<BotSession["bucket"], SessionGlyphState> = {
  attention: "attention",
  working: "working",
  unread: "done",
  failed: "failed",
  idle: "idle",
};

export function botSessionGlyphState(session: BotSession): SessionGlyphState {
  return session.needsYou === "plan" ? "attention" : BUCKET_GLYPH[session.bucket];
}

export function BotSessionGlyph({
  session,
  className,
}: {
  readonly session: BotSession;
  readonly className?: string | undefined;
}) {
  return <SessionStatusGlyph state={botSessionGlyphState(session)} className={className} />;
}

export function useNeedsYouLabel(): (kind: NeedsYouKind) => string {
  const gt = useGT();
  return (kind) =>
    kind === "approval"
      ? gt({ context: "why a session waits on the user" })`Approval needed`
      : kind === "decision"
        ? gt({ context: "why a session waits on the user" })`Question for you`
        : kind === "plan"
          ? gt({ context: "why a session waits on the user" })`Plan to review`
          : gt({ context: "why a session waits on the user" })`Failed`;
}

/** The line under a bot's name: what it waits on, what it is doing, or when it last did anything. */
export function BotStatusLine({
  view,
  className,
}: {
  readonly view: BotView;
  readonly className?: string | undefined;
}) {
  const gt = useGT();
  if (view.needsYouCount > 0) {
    return (
      <span className={cn("text-attention", className)}>
        {view.needsYouCount === 1 ? gt`1 needs you` : gt`${{ count: view.needsYouCount }} need you`}
      </span>
    );
  }
  if (view.workingCount > 0) {
    return (
      <span className={cn("text-info-foreground", className)}>
        {view.workingCount === 1
          ? gt`Working · 1 session`
          : gt`Working · ${{ count: view.workingCount }} sessions`}
      </span>
    );
  }
  if (view.lastActivityAt === null) {
    return (
      <span className={className}>
        <T>No sessions yet</T>
      </span>
    );
  }
  return (
    <span className={className}>
      <T>
        Idle · <RelativeTime timestamp={view.lastActivityAt} />
      </T>
    </span>
  );
}

/** The thread group a bot's sessions carry, or undefined when the machine has groups switched off. */
export function botThreadGroup(bot: Bot): ThreadGroup | undefined {
  return readEnvironmentThreadGroupsEnabled(bot.environmentId)
    ? { id: bot.groupId, name: bot.name, icon: bot.icon }
    : undefined;
}

/** Navigation inside the Bots section. Each closes the phone sidebar first. */
export function useBotNavigation() {
  const navigate = useNavigate();
  const newThread = useNewThreadHandler();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const openSession = (session: {
    readonly thread: Pick<BotSession["thread"], "environmentId" | "id">;
  }) => {
    closeMobile();
    return navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(
        scopeThreadRef(session.thread.environmentId, session.thread.id),
      ),
    });
  };
  const openTab = (bot: Bot, tab: BotTab) => {
    closeMobile();
    return navigate({ to: "/bots", search: { bot: bot.key, tab } });
  };
  return {
    openSession,
    openTab,
    openAllBots: () => {
      closeMobile();
      return navigate({ to: "/bots", search: {} });
    },
    /** The bot's chat, or its Sessions tab when it has no chat yet. */
    openBot: (view: BotView) =>
      view.chat ? openSession(view.chat) : openTab(view.bot, "sessions"),
    /** A draft session in the bot's own folder, in its group. */
    newSession: (bot: Bot) => {
      closeMobile();
      const group = botThreadGroup(bot);
      return newThread(scopeProjectRef(bot.environmentId, bot.projectId), {
        envMode: "local",
        ...(group ? { group } : {}),
      });
    },
  };
}
