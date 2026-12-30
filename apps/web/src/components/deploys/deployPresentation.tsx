import { useGT } from "gt-react";
import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleSlashIcon,
  CircleXIcon,
  LoaderCircleIcon,
} from "lucide-react";

import {
  durationMs,
  formatDuration,
  jobLabel,
  ranJobs,
  runPhase,
  type DeployPhase,
  type GitHubJob,
  type GitHubRun,
} from "../../deploys/deploys.logic";
import { cn } from "../../lib/utils";

export function DeployPhaseIcon({
  phase,
  className,
}: {
  readonly phase: DeployPhase;
  readonly className?: string;
}) {
  const shared = cn("size-3.5 shrink-0", className);
  switch (phase) {
    case "passed":
      return <CircleCheckIcon aria-hidden className={cn(shared, "text-success")} />;
    case "failed":
      return <CircleXIcon aria-hidden className={cn(shared, "text-destructive")} />;
    case "running":
      return <LoaderCircleIcon aria-hidden className={cn(shared, "animate-spin text-info")} />;
    case "queued":
      return <CircleDashedIcon aria-hidden className={cn(shared, "text-info")} />;
    case "cancelled":
      return <CircleSlashIcon aria-hidden className={cn(shared, "text-muted-foreground")} />;
  }
}

export function useDeployPhaseLabel() {
  const gt = useGT();
  return (phase: DeployPhase) =>
    phase === "passed"
      ? gt`Passed`
      : phase === "failed"
        ? gt`Failed`
        : phase === "running"
          ? gt`Running`
          : phase === "queued"
            ? gt`Queued`
            : gt`Cancelled`;
}

/** The last runs as bars, oldest first, so a flaky app shows. */
export function DeployHistoryBars({
  runs,
  linked = true,
  className,
}: {
  readonly runs: ReadonlyArray<GitHubRun>;
  /** Off inside something that is already a link. */
  readonly linked?: boolean;
  readonly className?: string;
}) {
  const label = useDeployPhaseLabel();
  return (
    <span className={cn("inline-flex items-end gap-0.5", className)}>
      {runs.toReversed().map((run) => {
        const phase = runPhase(run);
        const barClassName = cn(
          "block h-2.5 w-1 rounded-xs",
          phase === "passed" && "bg-success/70",
          phase === "failed" && "bg-destructive",
          (phase === "running" || phase === "queued") && "bg-info",
          phase === "cancelled" && "bg-muted-foreground/40",
        );
        return linked ? (
          <a
            key={run.id}
            href={run.html_url}
            target="_blank"
            rel="noreferrer"
            aria-label={`${label(phase)} · ${run.display_title}`}
            className={cn(barClassName, "hover:opacity-70")}
          />
        ) : (
          <span key={run.id} aria-hidden className={barClassName} />
        );
      })}
    </span>
  );
}

function jobPhase(job: GitHubJob): DeployPhase {
  return runPhase(job);
}

export function DeployStepChips({ jobs }: { readonly jobs: ReadonlyArray<GitHubJob> }) {
  const ran = ranJobs(jobs);
  return (
    <ol className="flex flex-wrap items-center gap-1">
      {ran.map((job, index) => {
        const phase = jobPhase(job);
        const duration = formatDuration(durationMs(job.started_at, job.completed_at));
        return (
          <li key={job.id} className="flex items-center gap-1">
            {index > 0 ? (
              <span aria-hidden className="text-3xs text-muted-foreground/60">
                ›
              </span>
            ) : null}
            <a
              href={job.html_url ?? undefined}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-2xs text-muted-foreground hover:bg-accent",
                phase === "failed" && "border-destructive/45 text-foreground",
                (phase === "running" || phase === "queued") && "border-info/45 text-foreground",
              )}
            >
              <DeployPhaseIcon phase={phase} className="size-3" />
              {jobLabel(job.name)}
              {duration && phase !== "running" ? (
                <span className="tabular-nums text-muted-foreground/70">{duration}</span>
              ) : null}
            </a>
          </li>
        );
      })}
    </ol>
  );
}
