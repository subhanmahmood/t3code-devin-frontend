import { useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { useBotsStore } from "../../bots/botsStore";
import { useBotViews } from "./useBots";

/** Under the main session list: how many bot sessions it leaves out, with a way to show them. */
export function BotSessionsHiddenNote() {
  const gt = useGT();
  const shown = useBotsStore((state) => state.prefs.showInMainSidebar);
  const updatePrefs = useBotsStore((state) => state.updatePrefs);
  const count = useBotViews().reduce((total, view) => total + view.sessions.length, 0);
  if (count === 0) return null;
  return (
    <div className="mx-2 mb-1 flex shrink-0 items-center gap-2 rounded-md border border-sidebar-border border-dashed px-2 py-1.5 text-sidebar-muted-foreground text-xs">
      <BotIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {shown
          ? count === 1
            ? gt`1 bot session shown`
            : gt`${{ count }} bot sessions shown`
          : count === 1
            ? gt`1 bot session hidden`
            : gt`${{ count }} bot sessions hidden`}
      </span>
      <button
        type="button"
        onClick={() => updatePrefs({ showInMainSidebar: !shown })}
        className="shrink-0 cursor-pointer rounded-sm text-sidebar-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {shown
          ? gt({ context: "button, hides bot sessions from the session list" })`Hide`
          : gt({ context: "button, shows bot sessions in the session list" })`Show`}
      </button>
    </div>
  );
}
