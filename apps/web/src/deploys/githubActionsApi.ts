import type { GitHubJob, GitHubRun } from "./deploys.logic";

const API = "https://api.github.com";

export class GitHubApiError {
  readonly _tag = "GitHubApiError";
  constructor(
    readonly message: string,
    readonly status: number,
  ) {}
}

export function deployErrorMessage(error: unknown): string {
  if (error instanceof GitHubApiError || error instanceof Error) return error.message;
  return String(error);
}

// Conditional requests answered 304 don't count against GitHub's rate limit.
const cache = new Map<string, { readonly etag: string; readonly data: unknown }>();

async function request<T>(
  token: string,
  path: string,
  init?: { readonly method?: string; readonly conditional?: boolean },
): Promise<T> {
  const url = path.startsWith("http") ? path : `${API}${path}`;
  const method = init?.method ?? "GET";
  const cached = method === "GET" && init?.conditional !== false ? cache.get(url) : undefined;
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(cached ? { "If-None-Match": cached.etag } : {}),
    },
  });
  if (response.status === 304 && cached) return cached.data as T;
  if (!response.ok) {
    let message = `GitHub answered ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message = body.message;
    } catch {}
    throw new GitHubApiError(message, response.status);
  }
  if (response.status === 201 || response.status === 204) return undefined as T;
  const data: unknown = await response.json();
  const etag = response.headers.get("ETag");
  if (method === "GET" && etag) cache.set(url, { etag, data });
  return data as T;
}

const repoPath = (repo: string) => `/repos/${repo.split("/").map(encodeURIComponent).join("/")}`;

export async function listWorkflowRuns(
  token: string,
  repo: string,
  workflow: string,
  branch: string,
): Promise<ReadonlyArray<GitHubRun>> {
  const query = new URLSearchParams({ branch, event: "push", per_page: "10" });
  const result = await request<{ workflow_runs: GitHubRun[] }>(
    token,
    `${repoPath(repo)}/actions/workflows/${encodeURIComponent(workflow)}/runs?${query}`,
  );
  return result.workflow_runs;
}

export async function listRunJobs(
  token: string,
  repo: string,
  runId: number,
): Promise<ReadonlyArray<GitHubJob>> {
  const result = await request<{ jobs: GitHubJob[] }>(
    token,
    `${repoPath(repo)}/actions/runs/${runId}/jobs?filter=latest&per_page=100`,
  );
  return result.jobs;
}

export async function compareCommits(token: string, repo: string, base: string, head: string) {
  const result = await request<{ ahead_by: number }>(
    token,
    `${repoPath(repo)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
  );
  return result.ahead_by;
}

export async function environmentUrl(
  token: string,
  repo: string,
  environment: string,
): Promise<string | null> {
  const deployments = await request<Array<{ id: number }>>(
    token,
    `${repoPath(repo)}/deployments?${new URLSearchParams({ environment, per_page: "1" })}`,
  );
  const deployment = deployments[0];
  if (!deployment) return null;
  const statuses = await request<Array<{ environment_url?: string | null }>>(
    token,
    `${repoPath(repo)}/deployments/${deployment.id}/statuses?per_page=5`,
  );
  return statuses.find((status) => status.environment_url)?.environment_url ?? null;
}

/** The job's plain-text log. GitHub redirects to a signed storage URL that allows any origin. */
export async function jobLog(token: string, repo: string, jobId: number): Promise<string> {
  const response = await fetch(`${API}${repoPath(repo)}/actions/jobs/${jobId}/logs`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new GitHubApiError(`GitHub answered ${response.status}`, response.status);
  return response.text();
}

export async function jobAnnotations(
  token: string,
  repo: string,
  jobId: number,
): Promise<ReadonlyArray<string>> {
  const annotations = await request<
    Array<{ annotation_level: string; message: string; path: string; start_line: number }>
  >(token, `${repoPath(repo)}/check-runs/${jobId}/annotations`);
  return annotations
    .filter((annotation) => annotation.annotation_level === "failure")
    .map((annotation) =>
      annotation.path === ".github"
        ? annotation.message
        : `${annotation.path}:${annotation.start_line} ${annotation.message}`,
    );
}

export function rerunFailedJobs(token: string, repo: string, runId: number) {
  return request<void>(token, `${repoPath(repo)}/actions/runs/${runId}/rerun-failed-jobs`, {
    method: "POST",
  });
}

export async function listWorkflows(token: string, repo: string) {
  const result = await request<{
    workflows: Array<{ name: string; path: string; state: string }>;
  }>(token, `${repoPath(repo)}/actions/workflows?per_page=100`);
  return result.workflows
    .filter((workflow) => workflow.state === "active" && workflow.path.startsWith(".github/"))
    .map((workflow) => ({ name: workflow.name, file: workflow.path.split("/").at(-1)! }));
}

export async function repositoryInfo(token: string, repo: string) {
  return request<{ default_branch: string; full_name: string }>(token, repoPath(repo), {
    conditional: false,
  });
}

export async function listEnvironments(token: string, repo: string) {
  const result = await request<{ environments: Array<{ name: string }> }>(
    token,
    `${repoPath(repo)}/environments?per_page=100`,
  );
  return result.environments.map((environment) => environment.name);
}

export async function viewerLogin(token: string): Promise<string | null> {
  try {
    const user = await request<{ login: string }>(token, "/user", { conditional: false });
    return user.login;
  } catch (error) {
    // A fine-grained token limited to some repositories may not read the user.
    if (error instanceof GitHubApiError && error.status === 403) return null;
    throw error;
  }
}
