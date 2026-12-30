import { cn } from "~/lib/utils";

/**
 * A session's state as a small hexagon split into six wedges. The shape carries the state too, so
 * it never depends on color alone: working sweeps, waiting is half filled, done is full, needing
 * the user has a solid core, and idle keeps two wedges.
 */
export type SessionGlyphState = "working" | "waiting" | "attention" | "failed" | "done" | "idle";

// Corner points of a pointy-top hexagon, clockwise from the top, in a 16x16 box.
const CORNERS = [
  [8, 1.6],
  [13.55, 4.8],
  [13.55, 11.2],
  [8, 14.4],
  [2.45, 11.2],
  [2.45, 4.8],
] as const;

const WEDGES = CORNERS.map((corner, index) => {
  const next = CORNERS[(index + 1) % CORNERS.length]!;
  return `M8 8L${corner[0]} ${corner[1]}L${next[0]} ${next[1]}Z`;
});

const OUTLINE = `M${CORNERS.map(([x, y]) => `${x} ${y}`).join("L")}Z`;

const STATE_CLASS: Record<SessionGlyphState, string> = {
  working: "text-info-foreground",
  waiting: "text-info-foreground/70",
  attention: "text-attention",
  failed: "text-error-foreground",
  done: "text-success-foreground",
  idle: "text-icon-muted/70",
};

const filledWedges = (state: SessionGlyphState) =>
  state === "done" || state === "failed" ? 6 : state === "waiting" ? 3 : state === "idle" ? 2 : 0;

export function SessionStatusGlyph({
  state,
  className,
}: {
  readonly state: SessionGlyphState;
  readonly className?: string | undefined;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cn("size-3 shrink-0", STATE_CLASS[state], className)}
      data-session-glyph={state}
    >
      <path
        d={OUTLINE}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
        opacity={state === "idle" ? 1 : 0.55}
      />
      {state === "working"
        ? WEDGES.map((path, index) => (
            <path
              key={path}
              d={path}
              fill="currentColor"
              data-session-glyph-wedge=""
              style={{ animationDelay: `${index * 200 - 1200}ms` }}
            />
          ))
        : WEDGES.slice(0, filledWedges(state)).map((path) => (
            <path key={path} d={path} fill="currentColor" />
          ))}
      {state === "attention" ? <circle cx="8" cy="8" r="3.1" fill="currentColor" /> : null}
    </svg>
  );
}
