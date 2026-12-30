import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { RocketIcon } from "lucide-react";
import { useState } from "react";

import {
  currentJob,
  deployRailState,
  durationMs,
  formatDuration,
  isActivePhase,
  jobLabel,
  liveRun,
  runPhase,
  shortSha,
  workflowRunsUrl,
} from "../../deploys/deploys.logic";
import { useDeploysConfigStore } from "../../deploys/deploysConfigStore";
import { useDeployStatusStore } from "../../deploys/deployStatusStore";
import { cn } from "../../lib/utils";
import { RelativeTime } from "../RelativeTime";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { DeployHistoryBars, DeployPhaseIcon } from "./deployPresentation";

export function DeploysRailButton({ active }: { readonly active: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const config = useDeploysConfigStore((state) => state.config);
  const statuses = useDeployStatusStore((state) => state.statuses);
  const lastRefreshAt = useDeployStatusStore((state) => state.lastRefreshAt);
  const tokenError = useDeployStatusStore((state) => state.tokenError);
  const pipelines = config.pipelines.filter((pipeline) => pipeline.enabled);
  const railState = deployRailState(
    pipelines.map((pipeline) => statuses[pipeline.id]?.runs[0] ?? null),
  );
  const go = (to: "/deploys" | "/settings/deploys") => {
    setOpen(false);
    void navigate({ to });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={200}
        render={
          <button
            type="button"
            aria-label={gt`Deploys`}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none [-webkit-app-region:no-drag] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-[1.0625rem]",
              active || open
                ? "bg-rail-active text-foreground"
                : "text-rail-icon hover:bg-rail-active/70 hover:text-foreground",
            )}
          />
        }
      >
        <RocketIcon />
        {railState === "running" || railState === "failed" ? (
          <span
            aria-hidden
            className={cn(
              "absolute right-1.5 top-1.5 size-2 rounded-full ring-2 ring-shell",
              railState === "running" ? "bg-info" : "bg-destructive",
            )}
          />
        ) : null}
      </PopoverTrigger>
      <PopoverPopup side="right" align="start" sideOffset={8} padding="none" className="w-88">
        <div className="flex items-center justify-between px-3 pb-1 pt-2.5 text-2xs text-muted-foreground">
          <span>
            <T>Deploys</T>
          </span>
          {lastRefreshAt ? (
            <span>
              <T>
                updated <RelativeTime timestamp={new Date(lastRefreshAt).toISOString()} />
              </T>
            </span>
          ) : null}
        </div>
        {!config.token || tokenError ? (
          <div className="px-3 pb-3 pt-1 text-xs text-muted-foreground">
            <p className="mb-2">
              {tokenError
                ? gt`GitHub turned down the token: ${{ error: tokenError }}`
                : gt`Add a GitHub token to see your deploys.`}
            </p>
            <Button size="xs" variant="outline" onClick={() => go("/settings/deploys")}>
              <T>Set up Deploys</T>
            </Button>
          </div>
        ) : pipelines.length === 0 ? (
          <p className="px-3 pb-3 pt-1 text-xs text-muted-foreground">
            <T>No pipelines are turned on.</T>
          </p>
        ) : (
          <ul className="pb-1">
            {pipelines.map((pipeline) => {
              const status = statuses[pipeline.id];
              const latest = status?.runs[0] ?? null;
              const phase = latest ? runPhase(latest) : null;
              const live = status ? liveRun(status.runs) : null;
              const running = phase !== null && isActivePhase(phase);
              const step = running && status ? currentJob(status.jobs) : null;
              const detail = !latest
                ? status?.error
                  ? status.error
                  : gt`Loading…`
                : running
                  ? `${step ? jobLabel(step.name) : phase === "running" ? gt`Running` : gt`Queued`} · ${shortSha(latest.head_sha)} ${latest.display_title}`
                  : phase === "failed"
                    ? `${status?.failure?.step ?? gt`Failed`} · ${shortSha(latest.head_sha)} ${latest.display_title}`
                    : `${shortSha((live ?? latest).head_sha)} ${(live ?? latest).display_title}`;
              return (
                <li key={pipeline.id}>
                  <a
                    href={workflowRunsUrl(pipeline)}
                    target="_blank"
                    rel="noreferrer"
                    className="grid grid-cols-[0.875rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 px-3 py-1.5 outline-none hover:bg-accent focus-visible:bg-accent"
                  >
                    {phase ? (
                      <DeployPhaseIcon phase={phase} />
                    ) : (
                      <span aria-hidden className="size-3.5" />
                    )}
                    <span className="truncate text-xs font-medium text-foreground">
                      {pipeline.name}
                    </span>
                    <span className="text-2xs tabular-nums text-muted-foreground">
                      {running && latest ? (
                        formatDuration(
                          durationMs(
                            latest.run_started_at ?? latest.created_at,
                            new Date().toISOString(),
                          ),
                        )
                      ) : status ? (
                        <DeployHistoryBars runs={status.runs.slice(0, 8)} linked={false} />
                      ) : null}
                    </span>
                    <span className="col-start-2 col-end-4 truncate text-2xs text-muted-foreground">
                      {!running && phase !== "failed" && latest ? (
                        <>
                          <T>
                            Live <RelativeTime timestamp={(live ?? latest).updated_at} />
                          </T>
                          {" · "}
                        </>
                      ) : null}
                      {detail}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center gap-1 border-t px-1.5 py-1.5">
          <Button size="xs" variant="ghost" onClick={() => go("/deploys")}>
            <T>Open Deploys</T>
          </Button>
          <Button size="xs" variant="ghost" onClick={() => go("/settings/deploys")}>
            <T>Settings</T>
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
