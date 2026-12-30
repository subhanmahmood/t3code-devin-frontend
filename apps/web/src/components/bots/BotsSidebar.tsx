import { useLocation } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { LayoutGridIcon, PinIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { BotSession, BotView } from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { isElectron } from "../../env";
import { cn } from "../../lib/utils";
import { textDirection } from "../../textDirection";
import { SessionStatusGlyph } from "../shell/SessionStatusGlyph";
import { SidebarChromeFooter, SidebarChromeHeader } from "../sidebar/SidebarChrome";
import { SidebarHeaderIconButton } from "../sidebar/SidebarThreadHeader";
import { SidebarContent, SidebarGroup } from "../ui/sidebar";
import { BotAvatar } from "./BotAvatar";
import { BotSessionGlyph, BotStatusLine, useBotNavigation } from "./botPresentation";
import { isBotsPage, useBotViews, useBotsMode, useShownBot } from "./useBots";
import { useThreadRouteRef } from "../../hooks/useThreadRouteTarget";

const ROW_CLASS_NAME =
  "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

const SESSION_LIMIT = 40;

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-7 items-center gap-1 pt-1 pr-0.5 pl-2 text-sidebar-muted-foreground text-xs">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {action}
    </div>
  );
}

function BotRow({
  view,
  selected,
  pinned,
  onOpen,
}: {
  readonly view: BotView;
  readonly selected: boolean;
  readonly pinned: boolean;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const togglePinned = useBotsStore((state) => state.togglePinned);
  return (
    <li className="group/bot-row relative list-none">
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onOpen}
        className={cn(ROW_CLASS_NAME, "py-1.5 pr-7", selected && "bg-sidebar-row-active")}
      >
        <BotAvatar icon={view.bot.icon} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium" dir={textDirection(view.bot.name) ?? "auto"}>
            {view.bot.name}
          </span>
          <BotStatusLine view={view} className="truncate text-xs text-sidebar-muted-foreground" />
        </span>
      </button>
      <button
        type="button"
        aria-label={
          pinned ? gt`Unpin ${{ name: view.bot.name }}` : gt`Pin ${{ name: view.bot.name }}`
        }
        aria-pressed={pinned}
        onClick={() => togglePinned(view.bot.id)}
        className={cn(
          "absolute top-1/2 right-1 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground outline-none hover:bg-sidebar-control-surface hover:text-sidebar-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          pinned ? "opacity-70" : "opacity-0 group-hover/bot-row:opacity-100",
        )}
      >
        <PinIcon className={cn("size-3.5", pinned && "fill-current")} />
      </button>
    </li>
  );
}

function SessionRow({
  session,
  active,
  onOpen,
}: {
  readonly session: BotSession;
  readonly active: boolean;
  readonly onOpen: () => void;
}) {
  const quiet = session.bucket === "idle" && session.needsYou === null;
  return (
    <li className="list-none">
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={onOpen}
        className={cn(
          ROW_CLASS_NAME,
          "h-7 not-pointer-fine:h-9",
          active && "bg-sidebar-row-active",
          quiet && !active && "text-sidebar-muted-foreground",
        )}
      >
        <BotSessionGlyph session={session} />
        <span
          className="min-w-0 flex-1 truncate"
          dir={textDirection(session.thread.title) ?? "auto"}
        >
          {session.thread.title}
        </span>
      </button>
    </li>
  );
}

/** The sidebar while the Bots section is open: the bots, then the selected bot's sessions. */
export function BotsSidebar() {
  const gt = useGT();
  const views = useBotViews();
  const shownBot = useShownBot();
  const routeThreadRef = useThreadRouteRef();
  const selectedBotKey = useBotsStore((state) => state.selectedBotKey);
  const pinnedBotIds = useBotsStore((state) => state.prefs.pinnedBotIds);
  const discovered = useBotsStore((state) => state.discovered);
  const openCreate = useBotsStore((state) => state.setCreateDialogOpen);
  const openNeedsYou = useBotsStore((state) => state.setNeedsYouOpen);
  const navigation = useBotNavigation();
  const onAllBots = useLocation({
    select: (location) =>
      isBotsPage(location.pathname) && (location.search as { bot?: unknown }).bot === undefined,
  });

  const selectedKey = shownBot?.key ?? selectedBotKey;
  const selected = views.find((view) => view.bot.key === selectedKey) ?? null;
  const pinned = views.filter((view) => pinnedBotIds.includes(view.bot.id));
  const others = views.filter((view) => !pinnedBotIds.includes(view.bot.id));
  const needsYou = views.reduce((count, view) => count + view.needsYouCount, 0);
  const sessions = selected?.sessions.filter((session) => !session.isChat) ?? [];
  const isActive = (session: BotSession) =>
    routeThreadRef !== null &&
    routeThreadRef.threadId === session.thread.id &&
    routeThreadRef.environmentId === session.thread.environmentId;

  const botRows = (list: ReadonlyArray<BotView>) =>
    list.map((view) => (
      <BotRow
        key={view.bot.key}
        view={view}
        selected={view.bot.key === selectedKey}
        pinned={pinnedBotIds.includes(view.bot.id)}
        onOpen={() => void navigation.openBot(view)}
      />
    ));

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" data-bots-sidebar="">
      <SidebarChromeHeader
        isElectron={isElectron}
        title={<T context="heading over the list of bots">Bots</T>}
      />
      <SidebarContent
        className="min-h-full"
        fixedHeader={
          <SidebarGroup className="z-[1]">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex h-8 items-center gap-0.5">
                <button
                  type="button"
                  aria-current={onAllBots ? "page" : undefined}
                  onClick={() => void navigation.openAllBots()}
                  className={cn(ROW_CLASS_NAME, "h-8 flex-1", onAllBots && "bg-sidebar-row-active")}
                >
                  <LayoutGridIcon className="size-4 shrink-0 text-sidebar-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">
                    <T>All bots</T>
                  </span>
                </button>
                <SidebarHeaderIconButton label={gt`Create bot`} onClick={() => openCreate(true)}>
                  <PlusIcon />
                </SidebarHeaderIconButton>
              </div>
              {needsYou > 0 ? (
                <button
                  type="button"
                  onClick={() => openNeedsYou(true)}
                  className={cn(ROW_CLASS_NAME, "h-8 bg-sidebar-row-hover")}
                >
                  <SessionStatusGlyph state="attention" />
                  <span className="min-w-0 flex-1 truncate">
                    <T>Needs you</T>
                  </span>
                  <span className="text-attention text-xs tabular-nums">{needsYou}</span>
                </button>
              ) : null}
            </div>
          </SidebarGroup>
        }
      >
        <SidebarGroup className="flex-1" role="presentation">
          <div className="flex min-w-0 flex-col gap-px">
            {views.length === 0 ? (
              <div className="px-2 py-6 text-center text-sidebar-muted-foreground text-xs">
                <p className="mb-3">
                  {discovered ? (
                    <T>
                      No bots yet. A bot has its own instructions, memory, schedule and sessions.
                    </T>
                  ) : (
                    <T>Looking for bots…</T>
                  )}
                </p>
                {discovered ? (
                  <button
                    type="button"
                    onClick={() => openCreate(true)}
                    className="cursor-pointer rounded-md bg-sidebar-row-active px-2.5 py-1 font-medium text-sidebar-foreground outline-none hover:bg-sidebar-control-surface focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <T>Create bot</T>
                  </button>
                ) : null}
              </div>
            ) : null}
            {pinned.length > 0 ? (
              <>
                <SectionLabel>
                  <T context="sidebar section of pinned bots">Pinned</T>
                </SectionLabel>
                <ul className="flex flex-col gap-px">{botRows(pinned)}</ul>
                {others.length > 0 ? (
                  <SectionLabel>
                    <T context="sidebar section of the user's bots">Your bots</T>
                  </SectionLabel>
                ) : null}
              </>
            ) : null}
            <ul className="flex flex-col gap-px">{botRows(others)}</ul>
            {selected ? (
              <>
                <SectionLabel
                  action={
                    <SidebarHeaderIconButton
                      label={gt`New session with ${{ name: selected.bot.name }}`}
                      onClick={() => void navigation.newSession(selected.bot)}
                    >
                      <PlusIcon />
                    </SidebarHeaderIconButton>
                  }
                >
                  {gt`Sessions · ${{ name: selected.bot.name }}`}
                </SectionLabel>
                {sessions.length === 0 ? (
                  <p className="px-2 py-1 text-sidebar-muted-foreground text-xs">
                    <T>Sessions this bot starts appear here.</T>
                  </p>
                ) : (
                  <ul className="flex flex-col gap-px">
                    {sessions.slice(0, SESSION_LIMIT).map((session) => (
                      <SessionRow
                        key={session.key}
                        session={session}
                        active={isActive(session)}
                        onOpen={() => void navigation.openSession(session)}
                      />
                    ))}
                  </ul>
                )}
                {sessions.length > SESSION_LIMIT ? (
                  <button
                    type="button"
                    onClick={() => void navigation.openTab(selected.bot, "sessions")}
                    className={cn(ROW_CLASS_NAME, "h-7 text-sidebar-muted-foreground text-xs")}
                  >
                    {gt`Show all ${{ count: sessions.length }}`}
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        </SidebarGroup>
      </SidebarContent>
      <SidebarChromeFooter isElectron={isElectron} />
    </div>
  );
}

/** Shows the Bots sidebar in place of the session sidebar while the Bots section is open. */
export function BotsSidebarSwitch({ children }: { readonly children: ReactNode }) {
  const botsMode = useBotsMode();
  return (
    <>
      {/* Kept mounted so the session list keeps its scroll position, search and shortcuts. */}
      <div className={botsMode ? "hidden" : "contents"}>{children}</div>
      {botsMode ? <BotsSidebar /> : null}
    </>
  );
}
