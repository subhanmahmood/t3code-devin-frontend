import type { OrchestrationV2RunStatus } from "@t3tools/contracts/orchestrationV2";
import { T, Var, useGT } from "gt-react";

import { SessionStatusGlyph, type SessionGlyphState } from "../shell/SessionStatusGlyph";

/** Ends an idle session's conversation by saying whose turn it is. */
export function SessionStatusLine({
  agentName,
  runStatus,
  awaiting,
}: {
  readonly agentName: string;
  readonly runStatus: OrchestrationV2RunStatus;
  readonly awaiting: "approval" | "input" | null;
}) {
  const gt = useGT();
  const failed = awaiting === null && runStatus === "failed";
  const glyph: SessionGlyphState = failed ? "failed" : "attention";
  return (
    <div className="chat-content-lane">
      <div className="flex min-h-7 items-center gap-2 px-1 pt-1 pb-2 text-muted-foreground text-sm">
        <SessionStatusGlyph state={glyph} className="size-4" />
        <span className="min-w-0 truncate">
          {awaiting === "approval" ? (
            gt`Waiting for your approval`
          ) : awaiting === "input" ? (
            gt`Waiting for your answer`
          ) : failed ? (
            gt`Stopped by an error`
          ) : (
            <T>
              <Var>{agentName}</Var> is awaiting instructions
            </T>
          )}
        </span>
      </div>
    </div>
  );
}
