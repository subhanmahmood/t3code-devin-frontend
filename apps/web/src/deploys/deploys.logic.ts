/** One GitHub Actions workflow whose runs on a branch are an app's deploys. */
export interface DeployPipeline {
  readonly id: string;
  readonly name: string;
  /** `owner/name`. */
  readonly repo: string;
  /** The workflow's file name, such as `ci-web.yml`. */
  readonly workflow: string;
  readonly branch: string;
  /** The GitHub environment the deploy writes to; its latest deployment gives the site URL. */
  readonly environment: string;
  readonly enabled: boolean;
}

export interface GitHubRun {
  readonly id: number;
  readonly status: string;
  readonly conclusion: string | null;
  readonly head_sha: string;
  readonly display_title: string;
  readonly html_url: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly run_started_at?: string;
  readonly run_attempt?: number;
}

export interface GitHubJobStep {
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly number: number;
}

export interface GitHubJob {
  readonly id: number;
  readonly name: string;
  readonly status: string;
  readonly conclusion: string | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly html_url: string | null;
  readonly steps?: ReadonlyArray<GitHubJobStep>;
}

export interface DeployFailure {
  readonly jobId: number;
  readonly job: string;
  readonly step: string | null;
  readonly lines: ReadonlyArray<string>;
}

export interface DeployStatus {
  readonly runs: ReadonlyArray<GitHubRun>;
  readonly jobs: ReadonlyArray<GitHubJob>;
  /** Commits the latest run is ahead of the live one, when the latest isn't live. */
  readonly behind: number | null;
  readonly siteUrl: string | null;
  readonly failure: DeployFailure | null;
  readonly error: string | null;
  readonly fetchedAt: number;
}

export type DeployPhase = "queued" | "running" | "passed" | "failed" | "cancelled";

export function runPhase(run: Pick<GitHubRun, "status" | "conclusion">): DeployPhase {
  if (run.status !== "completed") {
    return run.status === "in_progress" ? "running" : "queued";
  }
  if (run.conclusion === "success") return "passed";
  if (run.conclusion === "cancelled" || run.conclusion === "skipped") return "cancelled";
  return "failed";
}

export function isActivePhase(phase: DeployPhase) {
  return phase === "running" || phase === "queued";
}

/** `ci / deploy-production / build-web-image` reads as `Build web image`. */
export function jobLabel(name: string): string {
  const last = name.split(" / ").at(-1)?.trim() || name;
  const words = last.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The jobs a run actually ran, in the order they started. Skipped jobs are left out. */
export function ranJobs(jobs: ReadonlyArray<GitHubJob>): ReadonlyArray<GitHubJob> {
  return jobs
    .filter((job) => job.conclusion !== "skipped")
    .toSorted((a, b) => (a.started_at ?? "￿").localeCompare(b.started_at ?? "￿"));
}

/** The step a running deploy is on: the first unfinished job. */
export function currentJob(jobs: ReadonlyArray<GitHubJob>): GitHubJob | null {
  const ran = ranJobs(jobs);
  return (
    ran.find((job) => job.status === "in_progress") ??
    ran.find((job) => job.status !== "completed") ??
    null
  );
}

export function liveRun(runs: ReadonlyArray<GitHubRun>): GitHubRun | null {
  return runs.find((run) => run.conclusion === "success") ?? null;
}

export function durationMs(start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end) return null;
  const ms = Date.parse(end) - Date.parse(start);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

export type DeployRailState = "running" | "failed" | "passed" | "none";

/** The rail icon's dot: blue while any deploy runs, red while any latest run failed. */
export function deployRailState(
  latestRuns: ReadonlyArray<Pick<GitHubRun, "status" | "conclusion"> | null>,
): DeployRailState {
  const phases = latestRuns.flatMap((run) => (run ? [runPhase(run)] : []));
  if (phases.some(isActivePhase)) return "running";
  if (phases.includes("failed")) return "failed";
  return phases.length > 0 ? "passed" : "none";
}

export interface DeployNotice {
  readonly pipelineId: string;
  readonly runId: number;
  readonly kind: "failed" | "live";
}

/**
 * Runs that finished since the app started and haven't been announced. A run already finished
 * when first seen is announced only if it finished after `since`, so a reload stays quiet.
 */
export function deployNotices(
  latestByPipeline: ReadonlyMap<string, GitHubRun | null>,
  announced: ReadonlySet<number>,
  since: number,
): ReadonlyArray<DeployNotice> {
  const notices: DeployNotice[] = [];
  for (const [pipelineId, run] of latestByPipeline) {
    if (!run || run.status !== "completed" || announced.has(run.id)) continue;
    if (Date.parse(run.updated_at) < since) continue;
    const phase = runPhase(run);
    if (phase === "failed") notices.push({ pipelineId, runId: run.id, kind: "failed" });
    if (phase === "passed") notices.push({ pipelineId, runId: run.id, kind: "live" });
  }
  return notices;
}

const LOG_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z ?/;

/** The lines around a job log's first error, without timestamps or group markers. */
export function errorLinesFromLog(log: string, context = 10): ReadonlyArray<string> {
  const lines = log
    .split(/\r?\n/)
    .map((line) => line.replace(LOG_TIMESTAMP, ""))
    .filter((line) => !/^##\[(group|endgroup)\]/.test(line) && !/^shell: /.test(line));
  const errorIndex = lines.findIndex((line) => line.startsWith("##[error]"));
  if (errorIndex === -1) return lines.filter((line) => line.trim()).slice(-context);
  const before = lines.slice(Math.max(0, errorIndex - context), errorIndex);
  const errors = lines
    .slice(errorIndex)
    .filter((line) => line.startsWith("##[error]"))
    .slice(0, 3)
    .map((line) => line.replace("##[error]", "Error: "));
  return [...before.filter((line) => line.trim()), ...errors];
}

/** The workflow's page in the repository's Actions tab, showing only runs on its branch. */
export function workflowRunsUrl(pipeline: Pick<DeployPipeline, "repo" | "workflow" | "branch">) {
  const query = new URLSearchParams({ query: `branch:${pipeline.branch}` });
  return `https://github.com/${pipeline.repo}/actions/workflows/${encodeURIComponent(pipeline.workflow)}?${query}`;
}

export function shortSha(sha: string) {
  return sha.slice(0, 7);
}

export function fixDeployPrompt(
  pipeline: Pick<DeployPipeline, "name" | "branch">,
  run: Pick<GitHubRun, "id" | "head_sha" | "html_url" | "display_title">,
  failure: DeployFailure | null,
): string {
  const where = failure
    ? `${failure.job}${failure.step ? `, step "${failure.step}"` : ""}`
    : "an unknown step";
  const log =
    failure && failure.lines.length > 0
      ? `\n\nEnd of the failing log:\n\n\`\`\`\n${failure.lines.join("\n")}\n\`\`\``
      : "";
  return (
    `The ${pipeline.name} deploy on ${pipeline.branch} failed at ${where}.\n` +
    `Run: ${run.html_url}\nCommit: ${shortSha(run.head_sha)} ${run.display_title}${log}\n\n` +
    `Find the cause (read the full log with \`gh run view ${run.id} --log-failed\` if you need it), ` +
    `fix it and open a pull request.`
  );
}

/** Reads a pipelines list someone pasted or edited, dropping what doesn't fit. */
export function parseDeployPipelines(text: string): ReadonlyArray<DeployPipeline> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const string = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const pipelines: DeployPipeline[] = [];
  const ids = new Set<string>();
  for (const item of parsed) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const repo = string(record.repo);
    const workflow = string(record.workflow);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !workflow) return null;
    const name = string(record.name) || workflow.replace(/\.ya?ml$/, "");
    const baseId = string(record.id) || `${repo}:${workflow}`;
    let id = baseId;
    for (let n = 2; ids.has(id); n += 1) id = `${baseId}#${n}`;
    ids.add(id);
    pipelines.push({
      id,
      name,
      repo,
      workflow,
      branch: string(record.branch) || "main",
      environment: string(record.environment),
      enabled: record.enabled !== false,
    });
  }
  return pipelines;
}

export function pipelinesForExport(pipelines: ReadonlyArray<DeployPipeline>) {
  return JSON.stringify(
    pipelines.map(({ id: _id, ...rest }) => rest),
    null,
    2,
  );
}
