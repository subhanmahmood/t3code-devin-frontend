import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { T, useGT } from "gt-react";

import type { BotSession, BotView } from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { useThreadActions } from "../../hooks/useThreadActions";
import { textDirection } from "../../textDirection";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { toastManager } from "../ui/toast";
import { BotAvatar } from "./BotAvatar";
import { useBotNavigation, useNeedsYouLabel } from "./botPresentation";
import { useBotViews } from "./useBots";

const DAY_MS = 24 * 60 * 60 * 1000;

function NeedsYouRow({
  view,
  session,
  onOpen,
}: {
  readonly view: BotView;
  readonly session: BotSession;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const label = useNeedsYouLabel();
  const { snoozeThread } = useThreadActions();
  const snooze = async () => {
    const result = await snoozeThread(
      scopeThreadRef(session.thread.environmentId, session.thread.id),
      new Date(Date.now() + DAY_MS).toISOString(),
    );
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Could not snooze the session`,
        description: gt`A session that is running or waiting on an approval cannot be snoozed.`,
      });
    }
  };
  return (
    <li className="flex min-w-0 items-center gap-3 px-3 py-2.5">
      <BotAvatar icon={view.bot.icon} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm" dir={textDirection(session.thread.title) ?? "auto"}>
          {session.thread.title}
        </span>
        <span className="truncate text-muted-foreground text-xs">
          {view.bot.name}
          {session.needsYou ? ` · ${label(session.needsYou)}` : null}
        </span>
      </span>
      <Button type="button" variant="ghost-muted" size="sm" onClick={() => void snooze()}>
        <T context="verb, hide a session for a day">Snooze a day</T>
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={onOpen}>
        <T context="verb, open a session">Open</T>
      </Button>
    </li>
  );
}

/** Every bot session that waits on the user, across bots. */
export function NeedsYouDialog() {
  const setOpen = useBotsStore((state) => state.setNeedsYouOpen);
  const views = useBotViews();
  const navigation = useBotNavigation();
  const rows = views.flatMap((view) =>
    view.sessions
      .filter((session) => session.needsYou !== null)
      .map((session) => ({ view, session })),
  );
  const close = () => setOpen(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <T>Needs you</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              Bot sessions that wait on an approval, an answer or a plan review, or that failed.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground text-sm">
              <T>Nothing is waiting on you.</T>
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {rows.map(({ view, session }) => (
                <NeedsYouRow
                  key={session.key}
                  view={view}
                  session={session}
                  onOpen={() => {
                    close();
                    void navigation.openSession(session);
                  }}
                />
              ))}
            </ul>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            <T>Close</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
