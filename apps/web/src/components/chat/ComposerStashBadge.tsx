import { useGT } from "gt-react";
import { BookmarkIcon } from "lucide-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** The stash's button in the composer toolbar, beside the paperclip: a bookmark and its count. */
export const ComposerStashBadge = memo(function ComposerStashBadge(props: {
  count: number;
  menuOpen: boolean;
  /** Bumped per stash; each new key replays the pulse. 0 means never pulsed. */
  pulseKey: number;
  shortcutLabel?: string | null | undefined;
  onToggleMenu: () => void;
}) {
  const gt = useGT();
  if (props.count === 0) return null;
  const pulsed = props.pulseKey > 0;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-prompt-stash-badge="true"
          aria-label={gt`Stashed prompts: ${{ count: props.count }}. Open stash.`}
          aria-expanded={props.menuOpen}
          data-pressed={props.menuOpen || undefined}
          className={cn(props.menuOpen && "pointer-events-none")}
          onPointerDown={(event) => event.preventDefault()}
          onClick={props.onToggleMenu}
        />
      }
      label={
        props.shortcutLabel
          ? gt`Stash (${{ shortcut: props.shortcutLabel }} to stash the prompt)`
          : gt({ context: "noun, saved prompts set aside for later" })`Stash`
      }
    >
      <BookmarkIcon />
      <span
        // Remounting the count per stash restarts its CSS pulse; no timer has to end it.
        key={props.pulseKey}
        className={cn(
          "tabular-nums",
          pulsed &&
            "animate-stash-pulse-count transition-[opacity,translate] duration-180 ease-out starting:translate-y-0.5 starting:opacity-0 motion-reduce:transition-none",
        )}
      >
        {props.count}
      </span>
    </SharedTooltipTrigger>
  );
});
