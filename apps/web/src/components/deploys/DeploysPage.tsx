import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  BotIcon,
  ExternalLinkIcon,
  GlobeIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  Settings2Icon,
} from "lucide-react";
import { useState } from "react";

import {
  durationMs,
  formatDuration,
  liveRun,
  runPhase,
  shortSha,
  workflowRunsUrl,
  type DeployPipeline,
  type DeployStatus,
} from "../../deploys/deploys.logic";
import { useDeploysConfigStore } from "../../deploys/deploysConfigStore";
import { refreshDeploys, useDeployStatusStore } from "../../deploys/deployStatusStore";
import { deployErrorMessage, rerunFailedJobs } from "../../deploys/githubActionsApi";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { RelativeTime } from "../RelativeTime";
import { WorkspaceBreadcrumb, WorkspaceBreadcrumbItem } from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { toastManager } from "../ui/toast";
import {
  DeployHistoryBars,
  DeployPhaseIcon,
  DeployStepChips,
  useDeployPhaseLabel,
} from "./deployPresentation";
import { useFixDeployInSession } from "./useFixDeployInSession";

function ExternalButton({
  href,
  children,
}: {
  readonly href: string;
  readonly children: React.ReactNode;
}) {
  return (
    <Button size="xs" variant="outline" render={<a href={href} target="_blank" rel="noreferrer" />}>
      {children}
    </Button>
  );
}

function DeployCard({
  pipeline,
  status,
  token,
}: {
  readonly pipeline: DeployPipeline;
  readonly status: DeployStatus | undefined;
  readonly token: string;
}) {
  const gt = useGT();
  const phaseLabel = useDeployPhaseLabel();
  const fixInSession = useFixDeployInSession();
  const [rerunning, setRerunning] = useState(false);
  const latest = status?.runs[0] ?? null;
  const phase = latest ? runPhase(latest) : null;
  const live = status ? liveRun(status.runs) : null;
  const upToDate = latest !== null && live !== null && live.head_sha === latest.head_sha;
  const rerun = async () => {
    if (!latest) return;
    setRerunning(true);
    try {
      await rerunFailedJobs(token, pipeline.repo, latest.id);
      toastManager.add({ type: "success", title: gt`Re-running the failed jobs` });
      await refreshDeploys();
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Could not re-run the jobs`,
        description: deployErrorMessage(error),
      });
    }
    setRerunning(false);
  };

  return (
    <section className="border-b px-4 py-3.5 last:border-b-0">
      <div className="flex items-center gap-2">
        {phase ? <DeployPhaseIcon phase={phase} /> : <span className="size-3.5" />}
        <h2 className="text-sm font-semibold">
          <a
            href={workflowRunsUrl(pipeline)}
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
          >
            {pipeline.name}
          </a>
        </h2>
        {latest && phase ? (
          <span className="text-xs text-muted-foreground">
            {phase === "passed" ? <T>live</T> : phaseLabel(phase).toLowerCase()}{" "}
            <RelativeTime
              timestamp={
                phase === "running" || phase === "queued"
                  ? (latest.run_started_at ?? latest.created_at)
                  : latest.updated_at
              }
            />
            {phase !== "running" && phase !== "queued"
              ? ` · ${formatDuration(durationMs(latest.run_started_at ?? latest.created_at, latest.updated_at))}`
              : null}
          </span>
        ) : null}
        <span className="flex-1" />
        {status ? <DeployHistoryBars runs={status.runs} /> : null}
      </div>
      {!latest ? (
        <p className="ms-5.5 mt-1 text-xs text-muted-foreground">{status?.error ?? gt`Loading…`}</p>
      ) : (
        <>
          <p className="ms-5.5 mt-1 mb-2.5 truncate text-xs text-muted-foreground">
            <a
              href={latest.html_url}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-2xs hover:text-foreground"
            >
              {shortSha(latest.head_sha)}
            </a>{" "}
            {latest.display_title}
            {" · "}
            {upToDate || phase === "passed" ? (
              <T>up to date</T>
            ) : live ? (
              status?.behind ? (
                status.behind === 1 ? (
                  gt`live is ${{ sha: shortSha(live.head_sha) }}, 1 commit behind`
                ) : (
                  gt`live is ${{ sha: shortSha(live.head_sha) }}, ${{ count: status.behind }} commits behind`
                )
              ) : (
                gt`live is still ${{ sha: shortSha(live.head_sha) }}`
              )
            ) : (
              <T>nothing live yet</T>
            )}
          </p>
          <div className="ms-5.5 flex flex-wrap items-center gap-2">
            <DeployStepChips jobs={status?.jobs ?? []} />
            <span className="flex-1" />
            {phase !== "failed" ? (
              <>
                {status?.siteUrl ? (
                  <ExternalButton href={status.siteUrl}>
                    <GlobeIcon />
                    <T>Open site</T>
                  </ExternalButton>
                ) : null}
                <ExternalButton href={latest.html_url}>
                  <ExternalLinkIcon />
                  <T>Run</T>
                </ExternalButton>
              </>
            ) : null}
          </div>
          {phase === "failed" ? (
            <>
              {status?.failure && status.failure.lines.length > 0 ? (
                <pre className="ms-5.5 mt-2.5 max-h-48 overflow-auto rounded-md bg-destructive/8 px-2.5 py-2 font-mono text-2xs leading-4 whitespace-pre-wrap text-muted-foreground">
                  {status.failure.lines.join("\n")}
                </pre>
              ) : null}
              <div className="ms-5.5 mt-2.5 flex flex-wrap gap-1.5">
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => void fixInSession(pipeline, latest, status?.failure ?? null)}
                >
                  <BotIcon />
                  <T>Fix in new session</T>
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={rerunning}
                  onClick={() => void rerun()}
                >
                  <RotateCcwIcon />
                  <T>Re-run failed</T>
                </Button>
                <ExternalButton href={latest.html_url}>
                  <ExternalLinkIcon />
                  <T>Open run</T>
                </ExternalButton>
                {status?.siteUrl ? (
                  <ExternalButton href={status.siteUrl}>
                    <GlobeIcon />
                    <T>Open site</T>
                  </ExternalButton>
                ) : null}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}

export function DeploysPage() {
  const gt = useGT();
  const navigate = useNavigate();
  const config = useDeploysConfigStore((state) => state.config);
  const statuses = useDeployStatusStore((state) => state.statuses);
  const refreshing = useDeployStatusStore((state) => state.refreshing);
  const lastRefreshAt = useDeployStatusStore((state) => state.lastRefreshAt);
  const tokenError = useDeployStatusStore((state) => state.tokenError);
  const pipelines = config.pipelines.filter((pipeline) => pipeline.enabled);
  const repos = [...new Set(pipelines.map((pipeline) => pipeline.repo))];
  const branches = [...new Set(pipelines.map((pipeline) => pipeline.branch))];

  return (
    <AppRouteModal label={gt`Deploys`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-2 border-b ps-5 pe-2">
          <WorkspaceBreadcrumb ariaLabel={gt`Deploys breadcrumb`} className="min-w-0">
            <WorkspaceBreadcrumbItem current>
              <h1>
                <T>Deploys</T>
              </h1>
            </WorkspaceBreadcrumbItem>
          </WorkspaceBreadcrumb>
          <span className="truncate text-xs text-muted-foreground">
            {[
              repos.length === 1 ? repos[0]!.split("/")[1] : null,
              branches.length === 1 ? branches[0] : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <span className="flex-1" />
          {lastRefreshAt ? (
            <span className="text-xs text-muted-foreground">
              <T>
                updated <RelativeTime timestamp={new Date(lastRefreshAt).toISOString()} />
              </T>
            </span>
          ) : null}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={gt`Refresh`}
            disabled={refreshing || !config.token}
            onClick={() => void refreshDeploys()}
          >
            <RefreshCwIcon className={refreshing ? "animate-spin" : undefined} />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void navigate({ to: "/settings/deploys" })}
          >
            <Settings2Icon />
            <T>Configure</T>
          </Button>
          <AppRouteModalClose />
        </header>
        <ScrollArea className="min-h-0 flex-1" observeContent>
          <WorkspacePageContainer width="wide">
            {!config.token || tokenError ? (
              <div className="space-y-3 py-12 text-center text-sm text-muted-foreground">
                <p>
                  {tokenError
                    ? gt`GitHub turned down the token: ${{ error: tokenError }}`
                    : gt`Add a GitHub token in Settings to see your deploys here.`}
                </p>
                <Button size="sm" onClick={() => void navigate({ to: "/settings/deploys" })}>
                  <T>Set up Deploys</T>
                </Button>
              </div>
            ) : pipelines.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                <T>No pipelines are turned on. Add one in Settings.</T>
              </p>
            ) : (
              <div className="overflow-hidden rounded-xl border bg-card">
                {pipelines.map((pipeline) => (
                  <DeployCard
                    key={pipeline.id}
                    pipeline={pipeline}
                    status={statuses[pipeline.id]}
                    token={config.token}
                  />
                ))}
              </div>
            )}
          </WorkspacePageContainer>
        </ScrollArea>
      </div>
    </AppRouteModal>
  );
}
