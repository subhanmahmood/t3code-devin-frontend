import { useGT } from "gt-react";
import { BookmarkIcon, XIcon } from "lucide-react";
import type { RefObject } from "react";

import { usePromptStashStore } from "../../promptStashStore";
import { RelativeTime } from "../RelativeTime";
import { Button } from "../ui/button";
import type { ChatComposerHandle } from "./ChatComposer";
import { stashEntrySnippet } from "./ComposerStashMenu";

const SHOWN_ENTRIES = 3;

/**
 * Stashed prompts listed under the new session composer, newest first. Picking one loads it into
 * the composer; the rest stay in the stash, which the toolbar button opens in full.
 */
export function NewSessionStashList({
  composerRef,
}: {
  composerRef: RefObject<ChatComposerHandle | null>;
}) {
  const gt = useGT();
  const entries = usePromptStashStore((state) => state.entries);
  if (entries.length === 0) return null;
  const shown = entries.slice(0, SHOWN_ENTRIES);
  const hidden = entries.length - shown.length;

  return (
    <section aria-label={gt`Stashed prompts`} className="flex flex-col gap-1.5">
      <ul className="flex flex-col gap-1.5">
        {shown.map((entry) => {
          const { text: snippet, direction } = stashEntrySnippet(entry);
          return (
            <li
              key={entry.id}
              className="group/stash-row relative flex h-10 items-center gap-2.5 rounded-xl border border-border/70 ps-3 pe-1.5 text-muted-foreground text-sm transition-colors hover:border-border hover:bg-accent/40 hover:text-foreground"
            >
              <BookmarkIcon aria-hidden className="size-3.5 shrink-0" />
              <button
                type="button"
                className="min-w-0 flex-1 cursor-pointer truncate text-start text-foreground outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                dir={direction}
                aria-label={gt`Restore stashed prompt: ${{ snippet }}`}
                onClick={() => composerRef.current?.restoreStashEntry(entry)}
              >
                {snippet}
              </button>
              <time
                dateTime={entry.createdAt}
                className="shrink-0 text-muted-foreground text-xs tabular-nums"
              >
                <RelativeTime timestamp={entry.createdAt} />
              </time>
              <span className="relative z-10 flex shrink-0 opacity-0 group-focus-within/stash-row:opacity-100 group-hover/stash-row:opacity-100">
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Delete stashed prompt`}
                  onClick={() => composerRef.current?.deleteStashEntry(entry)}
                >
                  <XIcon />
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <Button
          type="button"
          size="xs"
          variant="ghost-muted"
          className="self-start"
          onClick={() => composerRef.current?.toggleStashMenu()}
        >
          {gt`${{ count: hidden }} more in stash`}
        </Button>
      ) : null}
    </section>
  );
}
