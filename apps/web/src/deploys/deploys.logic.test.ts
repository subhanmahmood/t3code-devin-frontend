import { describe, expect, it } from "vite-plus/test";

import {
  currentJob,
  deployNotices,
  deployRailState,
  errorLinesFromLog,
  fixDeployPrompt,
  jobLabel,
  parseDeployPipelines,
  pipelinesForExport,
  ranJobs,
  runPhase,
  workflowRunsUrl,
  type DeployPipeline,
  type GitHubJob,
  type GitHubRun,
} from "./deploys.logic";

const EXAMPLE_PIPELINES: ReadonlyArray<DeployPipeline> = ["web", "docs"].map((name) => ({
  id: name,
  name,
  repo: "acme/platform",
  workflow: `ci-${name}.yml`,
  branch: "main",
  environment: `production-${name}`,
  enabled: true,
}));

const run = (overrides: Partial<GitHubRun>): GitHubRun => ({
  id: 1,
  status: "completed",
  conclusion: "success",
  head_sha: "abbb1e2c0ffee",
  display_title: "perf(content): prioritise thumbnails",
  html_url: "https://github.com/o/r/actions/runs/1",
  created_at: "2026-12-20T14:25:42Z",
  updated_at: "2026-12-20T14:28:51Z",
  ...overrides,
});

const job = (overrides: Partial<GitHubJob>): GitHubJob => ({
  id: 10,
  name: "ci / lint-test / lint",
  status: "completed",
  conclusion: "success",
  started_at: "2026-12-20T14:25:49Z",
  completed_at: "2026-12-20T14:26:20Z",
  html_url: null,
  ...overrides,
});

describe("runPhase", () => {
  it("reads GitHub's status and conclusion", () => {
    expect(runPhase(run({ status: "in_progress", conclusion: null }))).toBe("running");
    expect(runPhase(run({ status: "queued", conclusion: null }))).toBe("queued");
    expect(runPhase(run({}))).toBe("passed");
    expect(runPhase(run({ conclusion: "failure" }))).toBe("failed");
    expect(runPhase(run({ conclusion: "timed_out" }))).toBe("failed");
    expect(runPhase(run({ conclusion: "cancelled" }))).toBe("cancelled");
  });
});

describe("jobs", () => {
  it("labels a job by the last part of its name", () => {
    expect(jobLabel("ci / deploy-production / build-web-image")).toBe("Build web image");
    expect(jobLabel("lint")).toBe("Lint");
  });

  it("leaves out skipped jobs and finds the one running", () => {
    const jobs = [
      job({ id: 3, name: "ci / deploy", status: "queued", conclusion: null, started_at: null }),
      job({ id: 1, name: "ci / migrate", conclusion: "skipped" }),
      job({ id: 2, name: "ci / build", status: "in_progress", conclusion: null }),
    ];
    expect(ranJobs(jobs).map((item) => item.id)).toEqual([2, 3]);
    expect(currentJob(jobs)?.id).toBe(2);
  });
});

describe("deployRailState", () => {
  it("shows running over failed over passed", () => {
    expect(deployRailState([run({}), run({ conclusion: "failure" })])).toBe("failed");
    expect(
      deployRailState([
        run({ conclusion: "failure" }),
        run({ status: "queued", conclusion: null }),
      ]),
    ).toBe("running");
    expect(deployRailState([run({}), null])).toBe("passed");
    expect(deployRailState([null])).toBe("none");
  });
});

describe("deployNotices", () => {
  const since = Date.parse("2026-12-20T14:00:00Z");

  it("announces runs that finished after the app started, once", () => {
    const latest = new Map([
      ["content", run({ id: 5, conclusion: "failure" })],
      ["web", run({ id: 6 })],
      ["old", run({ id: 7, updated_at: "2026-12-20T13:00:00Z", conclusion: "failure" })],
      ["running", run({ id: 8, status: "in_progress", conclusion: null })],
      ["none", null],
    ]);
    expect(deployNotices(latest, new Set(), since)).toEqual([
      { pipelineId: "content", runId: 5, kind: "failed" },
      { pipelineId: "web", runId: 6, kind: "live" },
    ]);
    expect(deployNotices(latest, new Set([5, 6]), since)).toEqual([]);
  });
});

describe("errorLinesFromLog", () => {
  it("keeps the lines before the first error, without timestamps or groups", () => {
    const log = [
      "2026-12-20T02:22:58.3462349Z ##[group]Run pnpm build",
      "2026-12-20T02:22:58.3462349Z shell: /usr/bin/bash -e {0}",
      "2026-12-20T02:23:00.0000000Z ##[endgroup]",
      "2026-12-20T02:23:01.0000000Z src/a.ts(4,2): error TS2345: bad",
      "2026-12-20T02:23:02.0000000Z ##[error]Process completed with exit code 1.",
      "2026-12-20T02:23:03.0000000Z Post job cleanup.",
    ].join("\n");
    expect(errorLinesFromLog(log)).toEqual([
      "src/a.ts(4,2): error TS2345: bad",
      "Error: Process completed with exit code 1.",
    ]);
  });

  it("falls back to the last lines when there is no error marker", () => {
    expect(errorLinesFromLog("a\nb\n\nc", 2)).toEqual(["b", "c"]);
  });
});

describe("pipelines as JSON", () => {
  it("round-trips and gives repeated workflows their own ids", () => {
    const parsed = parseDeployPipelines(pipelinesForExport(EXAMPLE_PIPELINES));
    expect(parsed?.map((pipeline) => pipeline.workflow)).toEqual(
      EXAMPLE_PIPELINES.map((pipeline) => pipeline.workflow),
    );
    const twice = parseDeployPipelines(
      JSON.stringify([
        { repo: "o/r", workflow: "ci.yml" },
        { repo: "o/r", workflow: "ci.yml", branch: "release" },
      ]),
    );
    expect(twice?.map((pipeline) => pipeline.id)).toEqual(["o/r:ci.yml", "o/r:ci.yml#2"]);
    expect(twice?.[0]).toMatchObject({ name: "ci", branch: "main", enabled: true });
  });

  it("refuses a list it can't use", () => {
    expect(parseDeployPipelines("{")).toBeNull();
    expect(
      parseDeployPipelines(JSON.stringify([{ repo: "no-owner", workflow: "a.yml" }])),
    ).toBeNull();
    expect(parseDeployPipelines(JSON.stringify({}))).toBeNull();
  });
});

describe("fixDeployPrompt", () => {
  it("names the failing step and includes the log", () => {
    const prompt = fixDeployPrompt(
      { name: "content", branch: "master" },
      run({ id: 42, conclusion: "failure" }),
      { jobId: 1, job: "ci / build", step: "Build image", lines: ["error TS2345"] },
    );
    expect(prompt).toContain('failed at ci / build, step "Build image"');
    expect(prompt).toContain("gh run view 42 --log-failed");
    expect(prompt).toContain("error TS2345");
  });
});

describe("workflowRunsUrl", () => {
  it("opens the workflow's runs on its branch", () => {
    expect(
      workflowRunsUrl({
        repo: "acme/platform",
        workflow: "ci-web.yml",
        branch: "master",
      }),
    ).toBe("https://github.com/acme/platform/actions/workflows/ci-web.yml?query=branch%3Amaster");
  });
});
