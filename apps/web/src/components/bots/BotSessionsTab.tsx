import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { groupBotSessionsByProject, type BotSession, type BotView } from "../../bots/bots.logic";
import { cn } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { useEnvironmentLabel } from "../../state/environments";
import { textDirection } from "../../textDirection";
import { RelativeTime } from "../RelativeTime";
import { Button } from "../ui/button";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { BotSessionGlyph, useBotNavigation, useNeedsYouLabel } from "./botPresentation";

const FILTERS = ["all", "needs-you", "working", "done"] as const;
type SessionFilter = (typeof FILTERS)[number];

const matches = (session: BotSession, filter: SessionFilter) =>
  filter === "all"
    ? true
    : filter === "needs-you"
      ? session.needsYou !== null
      : filter === "working"
        ? session.bucket === "working"
        : session.needsYou === null && session.bucket !== "working";

function SessionRow({
  session,
  hostEnvironmentId,
  onOpen,
}: {
  readonly session: BotSession;
  readonly hostEnvironmentId: string;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const needsYouLabel = useNeedsYouLabel();
  // Named only when the session runs somewhere other than the bot's own machine.
  const machine = useEnvironmentLabel(
    session.thread.environmentId === hostEnvironmentId ? null : session.thread.environmentId,
  );
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <BotSessionGlyph session={session} />
        <span
          className="min-w-0 flex-1 truncate text-sm"
          dir={textDirection(session.thread.title) ?? "auto"}
        >
          {session.thread.title}
        </span>
        {machine ? (
          <span className="hidden shrink-0 text-muted-foreground text-xs sm:inline">{machine}</span>
        ) : null}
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
    </li>
  );
}

/** A bot's sessions, by the project each runs in. The chat is not listed. */
export function BotSessionsTab({ view }: { readonly view: BotView }) {
  const gt = useGT();
  const navigation = useBotNavigation();
  const projects = useProjects();
  const [filter, setFilter] = useState<SessionFilter>("all");
  const sessions = view.sessions.filter((session) => !session.isChat);
  const groups = groupBotSessionsByProject(view, projects)
    .map((group) => ({
      ...group,
      sessions: group.sessions.filter((session) => !session.isChat && matches(session, filter)),
    }))
    .filter((group) => group.sessions.length > 0);
  const labels: Record<SessionFilter, string> = {
    all: gt({ context: "session filter" })`All`,
    "needs-you": gt({ context: "session filter" })`Needs you`,
    working: gt({ context: "session filter" })`Working`,
    done: gt({ context: "session filter" })`Done`,
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ToggleGroup
          aria-label={gt`Filter sessions`}
          value={[filter]}
          onValueChange={(next) => {
            const picked = FILTERS.find((candidate) => candidate === next[0]);
            if (picked) setFilter(picked);
          }}
        >
          {FILTERS.map((candidate) => (
            <Toggle key={candidate} value={candidate}>
              {labels[candidate]}
            </Toggle>
          ))}
        </ToggleGroup>
        <span className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void navigation.newSession(view.bot)}
        >
          <PlusIcon />
          <T>New session</T>
        </Button>
      </div>
      {groups.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground text-sm">
          {sessions.length === 0 ? (
            <T>
              No sessions yet. Sessions the bot starts, and ones you start here, are listed on this
              page.
            </T>
          ) : (
            <T>No sessions match this filter.</T>
          )}
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.projectKey} className="flex min-w-0 flex-col gap-1.5">
            <h2 className="truncate text-muted-foreground text-xs">
              {group.projectTitle ?? <T>In the bot's own folder</T>}
            </h2>
            <ul className="divide-y rounded-xl border">
              {group.sessions.map((session) => (
                <SessionRow
                  key={session.key}
                  session={session}
                  hostEnvironmentId={view.bot.environmentId}
                  onOpen={() => void navigation.openSession(session)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
