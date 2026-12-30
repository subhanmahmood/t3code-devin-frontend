import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { useBotsStore } from "../../bots/botsStore";
import { cn } from "../../lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useBotsNeedsYouCount } from "./useBots";

/** The rail's Bots button. Its badge counts the bot sessions that wait on the user. */
export function BotsRailButton({ active }: { readonly active: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const needsYou = useBotsNeedsYouCount();
  const label =
    needsYou > 0
      ? gt`Bots (${{ count: needsYou }} need you)`
      : gt({ context: "rail button that opens the Bots section" })`Bots`;
  return (
    <SharedTooltipTrigger
      side="right"
      label={label}
      render={
        <button
          type="button"
          aria-label={label}
          aria-current={active ? "page" : undefined}
          onClick={() => {
            // Returns to the bot last open; a second press goes to All bots.
            const href = active ? null : useBotsStore.getState().lastBotsHref;
            void (href ? navigate({ href }) : navigate({ to: "/bots", search: {} }));
          }}
          className={cn(
            "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none [-webkit-app-region:no-drag] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-[1.0625rem]",
            active
              ? "bg-rail-active text-foreground"
              : "text-rail-icon hover:bg-rail-active/70 hover:text-foreground",
          )}
        />
      }
    >
      <BotIcon className={cn(active && "fill-current/25")} />
      {needsYou > 0 ? (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-attention px-1 font-semibold text-3xs text-white leading-none ring-2 ring-shell tabular-nums"
        >
          {needsYou > 9 ? "9+" : needsYou}
        </span>
      ) : null}
    </SharedTooltipTrigger>
  );
}
