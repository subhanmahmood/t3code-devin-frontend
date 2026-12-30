import { useGT } from "gt-react";
import {
  ActivityIcon,
  BotIcon,
  FileDiffIcon,
  FolderIcon,
  GlobeIcon,
  TerminalIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";

interface Artifact {
  readonly label: string;
  readonly icon: ReactNode;
  readonly open: () => void;
  readonly badge?: ReactNode;
}

/**
 * What a session has to look at, as icons beside the conversation; hovering names them. Each opens
 * its tab in the workspace, so the rail steps aside while the workspace is open.
 */
export function SessionArtifactsRail({
  changes,
  linkedCount,
  subagentsRunning,
  onOpenActivity,
  onOpenChanges,
  onOpenFiles,
  onOpenTerminal,
  onOpenBrowser,
  onOpenLinked,
  onOpenSubagents,
}: {
  readonly changes: ReactNode;
  readonly linkedCount: number;
  readonly subagentsRunning: boolean;
  readonly onOpenActivity: () => void;
  readonly onOpenChanges: (() => void) | undefined;
  readonly onOpenFiles: (() => void) | undefined;
  readonly onOpenTerminal: (() => void) | undefined;
  readonly onOpenBrowser: (() => void) | undefined;
  readonly onOpenLinked: (() => void) | undefined;
  readonly onOpenSubagents: (() => void) | undefined;
}) {
  const gt = useGT();
  const artifacts: ReadonlyArray<Artifact> = [
    {
      label: gt({ context: "panel listing everything the agent did" })`Activity`,
      icon: <ActivityIcon />,
      open: onOpenActivity,
    },
    ...(onOpenLinked
      ? [
          {
            label: gt`Linked items`,
            icon: <PullRequestGlyph.link />,
            open: onOpenLinked,
            badge: linkedCount,
          },
        ]
      : []),
    ...(onOpenChanges
      ? [
          {
            label: gt({ context: "panel showing the diff" })`Changes`,
            icon: <FileDiffIcon />,
            open: onOpenChanges,
            badge: changes,
          },
        ]
      : []),
    ...(onOpenSubagents
      ? [
          {
            label: gt`Subagents`,
            icon: <BotIcon />,
            open: onOpenSubagents,
            badge: subagentsRunning ? (
              <span className="size-1.5 rounded-full bg-info" role="img" aria-label={gt`Running`} />
            ) : undefined,
          },
        ]
      : []),
    ...(onOpenFiles
      ? [
          {
            label: gt({ context: "panel with the project's files" })`Files`,
            icon: <FolderIcon />,
            open: onOpenFiles,
          },
        ]
      : []),
    ...(onOpenTerminal
      ? [{ label: gt`Terminal`, icon: <TerminalIcon />, open: onOpenTerminal }]
      : []),
    ...(onOpenBrowser
      ? [
          {
            label: gt({ context: "panel with a browser preview" })`Browser`,
            icon: <GlobeIcon />,
            open: onOpenBrowser,
          },
        ]
      : []),
  ];

  return (
    <div className="relative hidden w-11 shrink-0 md:block" data-session-artifacts="">
      <nav
        aria-label={gt`Session workspace`}
        // Grows leftward over the conversation's margin, so hovering never moves the text.
        className="group/artifacts absolute top-2 right-2 z-10 flex flex-col items-stretch gap-0.5 rounded-xl border border-transparent p-1 transition-colors hover:border-border hover:bg-popover hover:shadow-lg/5 focus-within:border-border focus-within:bg-popover"
      >
        {artifacts.map((artifact) => (
          <button
            key={artifact.label}
            type="button"
            aria-label={artifact.label}
            onClick={artifact.open}
            className={cn(
              "flex h-7 cursor-pointer items-center gap-2 rounded-md px-1.5 text-muted-foreground text-sm outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
            )}
          >
            {artifact.icon}
            <span
              aria-hidden
              className="hidden min-w-0 flex-1 whitespace-nowrap pe-4 text-left group-focus-within/artifacts:block group-hover/artifacts:block"
            >
              {artifact.label}
            </span>
            {artifact.badge ? (
              <span className="hidden shrink-0 items-center text-secondary-label text-xs tabular-nums group-focus-within/artifacts:flex group-hover/artifacts:flex">
                {artifact.badge}
              </span>
            ) : null}
          </button>
        ))}
      </nav>
    </div>
  );
}
