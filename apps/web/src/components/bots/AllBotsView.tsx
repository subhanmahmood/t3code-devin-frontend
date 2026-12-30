import { T, useGT } from "gt-react";
import { LayoutGridIcon, ListIcon, NetworkIcon, PlusIcon, UserIcon } from "lucide-react";
import { useState } from "react";

import { groupBotSessionsByProject, type BotSession, type BotView } from "../../bots/bots.logic";
import { BOTS_LAYOUTS, useBotsStore, type BotsLayout } from "../../bots/botsStore";
import { cn } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { textDirection } from "../../textDirection";
import { RelativeTime } from "../RelativeTime";
import { Button } from "../ui/button";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { BotAvatar } from "./BotAvatar";
import {
  BotSessionGlyph,
  BotStatusLine,
  useBotNavigation,
  useNeedsYouLabel,
} from "./botPresentation";

const CARD_SESSION_LIMIT = 4;

const FOCUS_CLASS_NAME =
  "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** What a card shows first: sessions that wait on the user, then running ones, then the newest. */
function cardSessions(sessions: ReadonlyArray<BotSession>): ReadonlyArray<BotSession> {
  const rank = (session: BotSession) =>
    session.needsYou !== null ? 0 : session.bucket === "working" ? 1 : 2;
  return sessions
    .filter((session) => !session.isChat)
    .toSorted((a, b) => rank(a) - rank(b))
    .slice(0, CARD_SESSION_LIMIT);
}

function SessionLine({ session, onOpen }: { session: BotSession; onOpen: () => void }) {
  const gt = useGT();
  const needsYouLabel = useNeedsYouLabel();
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "-mx-1.5 flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-accent",
        FOCUS_CLASS_NAME,
      )}
    >
      <BotSessionGlyph session={session} />
      <span className="min-w-0 flex-1 truncate" dir={textDirection(session.thread.title) ?? "auto"}>
        {session.thread.title}
      </span>
      <span
        className={cn(
          "shrink-0 text-xs",
          session.needsYou !== null ? "text-attention" : "text-muted-foreground",
        )}
      >
        {session.needsYou !== null ? (
          needsYouLabel(session.needsYou)
        ) : session.bucket === "working" ? (
          gt({ context: "session status" })`Working`
        ) : (
          <RelativeTime timestamp={session.thread.updatedAt} />
        )}
      </span>
    </button>
  );
}

/** The text of the last message a bot's chat shows, or of its newest session without a chat. */
function latestMessage(view: BotView): string | null {
  const session = view.chat ?? view.sessions[0];
  const text = session?.thread.source.latestVisibleMessage?.text.trim();
  return text ? text.slice(0, 280) : null;
}

function BotCard({ view }: { readonly view: BotView }) {
  const gt = useGT();
  const navigation = useBotNavigation();
  const projects = useProjects();
  const shown = new Set(cardSessions(view.sessions).map((session) => session.key));
  const groups = groupBotSessionsByProject(view, projects)
    .map((group) => ({
      ...group,
      sessions: group.sessions.filter((session) => shown.has(session.key)),
    }))
    .filter((group) => group.sessions.length > 0);
  const sessionCount = view.sessions.filter((session) => !session.isChat).length;
  const message = latestMessage(view);
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
      <button
        type="button"
        onClick={() => void navigation.openBot(view)}
        className={cn(
          "-m-1 flex min-w-0 cursor-pointer items-center gap-2 rounded-md p-1 text-left hover:bg-accent",
          FOCUS_CLASS_NAME,
        )}
      >
        <BotAvatar icon={view.bot.icon} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className="truncate font-semibold text-sm"
            dir={textDirection(view.bot.name) ?? "auto"}
          >
            {view.bot.name}
          </span>
          <BotStatusLine view={view} className="truncate text-muted-foreground text-xs" />
        </span>
        <span
          className="shrink-0 text-muted-foreground text-xs tabular-nums"
          aria-label={sessionCount === 1 ? gt`1 session` : gt`${{ count: sessionCount }} sessions`}
        >
          {sessionCount}
        </span>
      </button>
      {message ? (
        <p
          className="line-clamp-2 text-muted-foreground text-xs"
          dir={textDirection(message) ?? "auto"}
        >
          {message}
        </p>
      ) : view.bot.role ? (
        <p className="line-clamp-2 text-muted-foreground text-xs">{view.bot.role}</p>
      ) : null}
      {groups.length > 0 ? (
        <div className="flex min-w-0 flex-col border-t pt-2">
          {groups.map((group) => (
            <div key={group.projectKey} className="flex min-w-0 flex-col">
              {group.projectTitle !== null ? (
                <span className="truncate pt-1 text-muted-foreground text-xs">
                  {group.projectTitle}
                </span>
              ) : null}
              {group.sessions.map((session) => (
                <SessionLine
                  key={session.key}
                  session={session}
                  onOpen={() => void navigation.openSession(session)}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {sessionCount > shown.size ? (
        <button
          type="button"
          onClick={() => void navigation.openTab(view.bot, "sessions")}
          className={cn(
            "cursor-pointer self-start rounded-sm text-muted-foreground text-xs hover:text-foreground",
            FOCUS_CLASS_NAME,
          )}
        >
          {gt`All ${{ count: sessionCount }} sessions`}
        </button>
      ) : null}
    </article>
  );
}

function BotListRow({ view }: { readonly view: BotView }) {
  const navigation = useBotNavigation();
  const sessionCount = view.sessions.filter((session) => !session.isChat).length;
  return (
    <li>
      <button
        type="button"
        onClick={() => void navigation.openBot(view)}
        className={cn(
          "flex w-full min-w-0 cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-accent/50",
          FOCUS_CLASS_NAME,
        )}
      >
        <BotAvatar icon={view.bot.icon} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className="truncate font-medium text-sm"
            dir={textDirection(view.bot.name) ?? "auto"}
          >
            {view.bot.name}
          </span>
          {view.bot.role ? (
            <span className="truncate text-muted-foreground text-xs">{view.bot.role}</span>
          ) : null}
        </span>
        <BotStatusLine view={view} className="shrink-0 text-muted-foreground text-xs" />
        <span className="w-8 shrink-0 text-right text-muted-foreground text-xs tabular-nums">
          {sessionCount}
        </span>
      </button>
    </li>
  );
}

function BotTile({ view }: { readonly view: BotView }) {
  const navigation = useBotNavigation();
  return (
    <button
      type="button"
      onClick={() => void navigation.openBot(view)}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-xl border bg-card p-3 text-left hover:bg-accent/50",
        FOCUS_CLASS_NAME,
      )}
    >
      <BotAvatar icon={view.bot.icon} size="lg" />
      <span className="flex w-full min-w-0 flex-col">
        <span
          className="truncate font-semibold text-sm"
          dir={textDirection(view.bot.name) ?? "auto"}
        >
          {view.bot.name}
        </span>
        {view.bot.role ? (
          <span className="line-clamp-2 text-muted-foreground text-xs">{view.bot.role}</span>
        ) : null}
      </span>
      <BotStatusLine view={view} className="truncate text-muted-foreground text-xs" />
    </button>
  );
}

function YouNode({ needsYou }: { readonly needsYou: number }) {
  const gt = useGT();
  const openNeedsYou = useBotsStore((state) => state.setNeedsYouOpen);
  const label =
    needsYou === 0
      ? gt`Nothing needs you`
      : needsYou === 1
        ? gt`1 needs you`
        : gt`${{ count: needsYou }} need you`;
  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        disabled={needsYou === 0}
        onClick={() => openNeedsYou(true)}
        className={cn(
          "flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-left enabled:cursor-pointer enabled:hover:bg-accent/50",
          FOCUS_CLASS_NAME,
        )}
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground">
          <UserIcon className="size-3.5" />
        </span>
        <span className="flex flex-col">
          <span className="font-medium text-sm">
            <T context="the person using the app">You</T>
          </span>
          <span
            className={cn("text-xs", needsYou > 0 ? "text-attention" : "text-muted-foreground")}
          >
            {label}
          </span>
        </span>
      </button>
      <span aria-hidden className="h-5 w-px bg-border" />
    </div>
  );
}

const LAYOUT_ICONS = { canvas: NetworkIcon, list: ListIcon, gallery: LayoutGridIcon } as const;

/** Every bot, as a canvas of cards, a list or a gallery. */
export function AllBotsView({ views }: { readonly views: ReadonlyArray<BotView> }) {
  const gt = useGT();
  const layout = useBotsStore((state) => state.prefs.layout);
  const updatePrefs = useBotsStore((state) => state.updatePrefs);
  const openCreate = useBotsStore((state) => state.setCreateDialogOpen);
  const [archivedShown, setArchivedShown] = useState(false);
  const yours = views.filter((view) => !view.bot.archived);
  const archived = views.filter((view) => view.bot.archived);
  const shown = archivedShown && archived.length > 0 ? archived : yours;
  const needsYou = yours.reduce((count, view) => count + view.needsYouCount, 0);
  const layoutLabels: Record<BotsLayout, string> = {
    canvas: gt({ context: "layout of the bots page" })`Canvas`,
    list: gt({ context: "layout of the bots page" })`List`,
    gallery: gt({ context: "layout of the bots page" })`Gallery`,
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={gt`Which bots to show`}
          value={[archivedShown && archived.length > 0 ? "archived" : "yours"]}
          onValueChange={(next) => {
            if (next[0] === "archived" || next[0] === "yours") {
              setArchivedShown(next[0] === "archived");
            }
          }}
        >
          <Toggle value="yours">{gt`Yours ${{ count: yours.length }}`}</Toggle>
          {archived.length > 0 ? (
            <Toggle value="archived">{gt`Archived ${{ count: archived.length }}`}</Toggle>
          ) : null}
        </ToggleGroup>
        <span className="flex-1" />
        <ToggleGroup
          aria-label={gt`Layout`}
          value={[layout]}
          onValueChange={(next) => {
            const picked = BOTS_LAYOUTS.find((candidate) => candidate === next[0]);
            if (picked) updatePrefs({ layout: picked });
          }}
        >
          {BOTS_LAYOUTS.map((candidate) => {
            const Icon = LAYOUT_ICONS[candidate];
            return (
              <Toggle key={candidate} value={candidate} aria-label={layoutLabels[candidate]}>
                <Icon />
                <span className="hidden sm:inline">{layoutLabels[candidate]}</span>
              </Toggle>
            );
          })}
        </ToggleGroup>
        <Button type="button" size="sm" onClick={() => openCreate(true)}>
          <PlusIcon />
          <T>Create bot</T>
        </Button>
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground text-sm">
          <T>No bots here.</T>
        </p>
      ) : layout === "list" ? (
        <ul className="divide-y rounded-xl border">
          {shown.map((view) => (
            <BotListRow key={view.bot.key} view={view} />
          ))}
        </ul>
      ) : layout === "gallery" ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {shown.map((view) => (
            <BotTile key={view.bot.key} view={view} />
          ))}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col">
          {archivedShown ? null : <YouNode needsYou={needsYou} />}
          <div
            className={cn(
              "grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3",
              !archivedShown && "border-t pt-4",
            )}
          >
            {shown.map((view) => (
              <BotCard key={view.bot.key} view={view} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
