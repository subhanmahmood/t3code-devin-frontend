import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useMatches } from "@tanstack/react-router";

import {
  botOwnerOf,
  buildBotOwnershipIndex,
  buildBotViews,
  type Bot,
  type BotView,
} from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { useQuietThreadShell, useQuietThreadShells } from "../../state/entities";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

/** Bots that are not archived. */
export function useActiveBots(): ReadonlyArray<Bot> {
  const bots = useBotsStore((state) => state.bots);
  return bots.filter((bot) => !bot.archived);
}

function useLastVisitedAtOf() {
  const localById = useUiStateStore((state) => state.threadLastVisitedAtById);
  return (thread: EnvironmentThreadShell) =>
    resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
    );
}

/** Every bot with its sessions and counts, archived bots included. */
export function useAllBotViews(): ReadonlyArray<BotView> {
  const bots = useBotsStore((state) => state.bots);
  const threads = useQuietThreadShells();
  const nowMinute = useNowMinute();
  return buildBotViews(bots, threads, useLastVisitedAtOf(), `${nowMinute}:00.000Z`);
}

export function useBotViews(): ReadonlyArray<BotView> {
  return useAllBotViews().filter((view) => !view.bot.archived);
}

export function useBotView(botKey: string | null): BotView | null {
  const views = useAllBotViews();
  return botKey === null ? null : (views.find((view) => view.bot.key === botKey) ?? null);
}

/** Sessions across all bots that wait on the user. */
export function useBotsNeedsYouCount(): number {
  return useBotViews().reduce((count, view) => count + view.needsYouCount, 0);
}

/** The bot that owns the thread or draft the app shows, or null. */
export function useShownBot(): Bot | null {
  const bots = useBotsStore((state) => state.bots);
  const { shownTarget } = useShownThreadRouteTarget();
  const thread = useQuietThreadShell(shownTarget?.kind === "server" ? shownTarget.threadRef : null);
  const draftId = shownTarget?.kind === "draft" ? shownTarget.draftId : null;
  const draft = useComposerDraftStore((store) =>
    draftId === null ? null : store.getDraftSession(draftId),
  );
  if (bots.length === 0) return null;
  const index = buildBotOwnershipIndex(bots.filter((bot) => !bot.archived));
  if (thread) return botOwnerOf(thread, index);
  if (draft) return index.byProjectKey.get(`${draft.environmentId}:${draft.projectId}`) ?? null;
  return null;
}

export const isBotsPage = (pathname: string) => /^\/bots\/?$/.test(pathname);

/** Whether the app shows the Bots section: the Bots page, or a session a bot owns. */
export function useBotsMode(): boolean {
  const onBotsPage = useMatches({
    select: (matches) => matches.some((match) => isBotsPage(match.pathname)),
  });
  const shownBot = useShownBot();
  return onBotsPage || shownBot !== null;
}

/** The main session list's threads: without bot sessions, unless the user chose to show them. */
export function useWithoutBotSessions<Thread extends EnvironmentThreadShell>(
  threads: ReadonlyArray<Thread>,
): ReadonlyArray<Thread> {
  const bots = useBotsStore((state) => state.bots);
  const shown = useBotsStore((state) => state.prefs.showInMainSidebar);
  if (shown || bots.length === 0) return threads;
  const index = buildBotOwnershipIndex(bots.filter((bot) => !bot.archived));
  return threads.filter((thread) => botOwnerOf(thread, index) === null);
}
