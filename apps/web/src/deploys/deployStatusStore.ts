import { create } from "zustand";

import {
  errorLinesFromLog,
  isActivePhase,
  liveRun,
  runPhase,
  type DeployFailure,
  type DeployPipeline,
  type DeployStatus,
} from "./deploys.logic";
import { useDeploysConfigStore } from "./deploysConfigStore";
import {
  GitHubApiError,
  compareCommits,
  deployErrorMessage,
  environmentUrl,
  jobAnnotations,
  jobLog,
  listRunJobs,
  listWorkflowRuns,
} from "./githubActionsApi";

export const useDeployStatusStore = create<{
  readonly statuses: Readonly<Record<string, DeployStatus>>;
  readonly refreshing: boolean;
  readonly lastRefreshAt: number | null;
  /** Set when GitHub turns the token down, so every pipeline would fail the same way. */
  readonly tokenError: string | null;
}>()(() => ({ statuses: {}, refreshing: false, lastRefreshAt: null, tokenError: null }));

const siteUrls = new Map<string, string | null>();
const failures = new Map<number, DeployFailure>();
const behindCounts = new Map<string, number>();

async function readFailure(
  token: string,
  repo: string,
  job: {
    id: number;
    name: string;
    steps?: ReadonlyArray<{ name: string; conclusion: string | null }>;
  },
): Promise<DeployFailure> {
  const known = failures.get(job.id);
  if (known) return known;
  const step = job.steps?.find((candidate) => candidate.conclusion === "failure")?.name ?? null;
  let lines: ReadonlyArray<string> = [];
  try {
    lines = errorLinesFromLog(await jobLog(token, repo, job.id));
  } catch {
    try {
      lines = await jobAnnotations(token, repo, job.id);
    } catch {}
  }
  const failure: DeployFailure = { jobId: job.id, job: job.name, step, lines };
  failures.set(job.id, failure);
  return failure;
}

async function fetchStatus(token: string, pipeline: DeployPipeline): Promise<DeployStatus> {
  const runs = await listWorkflowRuns(token, pipeline.repo, pipeline.workflow, pipeline.branch);
  const latest = runs[0] ?? null;
  const jobs = latest ? await listRunJobs(token, pipeline.repo, latest.id) : [];
  const live = liveRun(runs);
  let behind: number | null = null;
  if (latest && live && live.id !== latest.id && live.head_sha !== latest.head_sha) {
    const key = `${pipeline.repo}|${live.head_sha}|${latest.head_sha}`;
    behind = behindCounts.get(key) ?? null;
    if (behind === null) {
      try {
        behind = await compareCommits(token, pipeline.repo, live.head_sha, latest.head_sha);
        behindCounts.set(key, behind);
      } catch {}
    }
  }
  let siteUrl: string | null = null;
  if (pipeline.environment) {
    const key = `${pipeline.repo}|${pipeline.environment}`;
    if (!siteUrls.has(key)) {
      try {
        siteUrls.set(key, await environmentUrl(token, pipeline.repo, pipeline.environment));
      } catch {
        siteUrls.set(key, null);
      }
    }
    siteUrl = siteUrls.get(key) ?? null;
  }
  let failure: DeployFailure | null = null;
  if (latest && runPhase(latest) === "failed") {
    const failedJob = jobs.find((job) => job.conclusion === "failure");
    if (failedJob) failure = await readFailure(token, pipeline.repo, failedJob);
  }
  return { runs, jobs, behind, siteUrl, failure, error: null, fetchedAt: Date.now() };
}

let inFlight: Promise<void> | null = null;

/** Reads every enabled pipeline once. Calls made while a refresh runs share it. */
export function refreshDeploys(): Promise<void> {
  if (inFlight) return inFlight;
  const { token, pipelines } = useDeploysConfigStore.getState().config;
  const enabled = pipelines.filter((pipeline) => pipeline.enabled);
  if (!token || enabled.length === 0) {
    useDeployStatusStore.setState({ statuses: {}, tokenError: null });
    return Promise.resolve();
  }
  useDeployStatusStore.setState({ refreshing: true });
  inFlight = (async () => {
    let tokenError: string | null = null;
    const results = await Promise.all(
      enabled.map(async (pipeline) => {
        try {
          const status = await fetchStatus(token, pipeline);
          // Show each pipeline as soon as it is read, rather than after the slowest one.
          useDeployStatusStore.setState((state) => ({
            statuses: { ...state.statuses, [pipeline.id]: status },
          }));
          return [pipeline.id, status] as const;
        } catch (error) {
          // GitHub answers 404, not 403, for a private repository the token can't see.
          const message =
            error instanceof GitHubApiError && error.status === 404
              ? `The token can't see ${pipeline.repo} or ${pipeline.workflow}. Add the repository to the token's repository access.`
              : deployErrorMessage(error);
          if (error instanceof GitHubApiError && error.status === 401) tokenError = message;
          const previous = useDeployStatusStore.getState().statuses[pipeline.id];
          return [
            pipeline.id,
            {
              runs: previous?.runs ?? [],
              jobs: previous?.jobs ?? [],
              behind: previous?.behind ?? null,
              siteUrl: previous?.siteUrl ?? null,
              failure: previous?.failure ?? null,
              error: message,
              fetchedAt: Date.now(),
            } satisfies DeployStatus,
          ] as const;
        }
      }),
    );
    useDeployStatusStore.setState({
      statuses: Object.fromEntries(results),
      refreshing: false,
      lastRefreshAt: Date.now(),
      tokenError,
    });
  })().finally(() => {
    inFlight = null;
    useDeployStatusStore.setState({ refreshing: false });
  });
  return inFlight;
}

export function anyDeployActive(statuses: Readonly<Record<string, DeployStatus>>) {
  return Object.values(statuses).some((status) => {
    const latest = status.runs[0];
    return latest ? isActivePhase(runPhase(latest)) : false;
  });
}

/** Forget cached site URLs, so an edited environment is read again. */
export function clearDeploySiteUrls() {
  siteUrls.clear();
}
