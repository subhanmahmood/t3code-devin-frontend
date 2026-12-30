import { describe, expect, it } from "vite-plus/test";

import {
  EMPTY_SIDEBAR_THREAD_FILTER,
  filterSidebarThreads,
  sidebarStatusBucket,
  sidebarThreadFilterCount,
  type SidebarThreadFilter,
} from "./sidebarThreadFilter";

const NOW = Date.parse("2026-12-17T12:00:00.000Z");

type TestThread = Parameters<typeof filterSidebarThreads>[0][number] & { agent: string };

function thread(id: string, overrides: Partial<TestThread> = {}): TestThread {
  return {
    environmentId: "env",
    id,
    agent: "codex",
    lineage: { rootThreadId: id, parentThreadId: null, relationshipToParent: null },
    delegatedFrom: null,
    updatedAt: "2026-12-17T11:00:00.000Z",
    pullRequests: [],
    linkedPullRequest: null,
    branchPullRequest: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    pendingSubagentRequest: null,
    runtime: null,
    latestRun: null,
    ...overrides,
  } as unknown as TestThread;
}

const context = {
  now: NOW,
  keyOf: (t: TestThread) => `${t.environmentId}:${t.id}`,
  lastVisitedAtOf: () => "2026-12-17T10:00:00.000Z",
  agentOf: (t: TestThread) => t.agent,
};

const filterOf = (overrides: Partial<SidebarThreadFilter>): SidebarThreadFilter => ({
  ...EMPTY_SIDEBAR_THREAD_FILTER,
  ...overrides,
});

const ids = (threads: ReadonlyArray<TestThread>) => threads.map((t) => t.id);

describe("sidebarStatusBucket", () => {
  it("sorts threads into Devin-style status buckets", () => {
    const visited = "2026-12-17T10:00:00.000Z";
    expect(sidebarStatusBucket(thread("a", { hasPendingApprovals: true }), visited)).toBe(
      "attention",
    );
    expect(
      sidebarStatusBucket(
        thread("b", { runtime: { status: "running" } as TestThread["runtime"] }),
        visited,
      ),
    ).toBe("working");
    expect(
      sidebarStatusBucket(
        thread("c", {
          latestRun: { status: "completed", completedAt: "2026-12-17T11:00:00.000Z" },
        } as Partial<TestThread>),
        visited,
      ),
    ).toBe("unread");
    expect(sidebarStatusBucket(thread("d"), visited)).toBe("idle");
  });
});

describe("filterSidebarThreads", () => {
  it("returns the list untouched with no filter", () => {
    const threads = [thread("a"), thread("b")];
    expect(sidebarThreadFilterCount(EMPTY_SIDEBAR_THREAD_FILTER)).toBe(0);
    expect(filterSidebarThreads(threads, EMPTY_SIDEBAR_THREAD_FILTER, context)).toBe(threads);
  });

  it("filters by agent, update time and pull request together", () => {
    const threads = [
      thread("codex-recent-pr", {
        pullRequests: [{}] as unknown as TestThread["pullRequests"],
      }),
      thread("codex-recent"),
      thread("codex-old-pr", {
        updatedAt: "2026-11-01T00:00:00.000Z",
        pullRequests: [{}] as unknown as TestThread["pullRequests"],
      }),
      thread("claude-recent-pr", {
        agent: "claudeAgent",
        pullRequests: [{}] as unknown as TestThread["pullRequests"],
      }),
    ];
    const filter = filterOf({ agents: ["codex"], updated: "week", pullRequest: "with" });
    expect(sidebarThreadFilterCount(filter)).toBe(3);
    expect(ids(filterSidebarThreads(threads, filter, context))).toEqual(["codex-recent-pr"]);
    expect(
      ids(filterSidebarThreads(threads, filterOf({ pullRequest: "without" }), context)),
    ).toEqual(["codex-recent"]);
  });

  it("keeps children with their parent and keeps the open thread", () => {
    const threads = [
      thread("parent", { agent: "claudeAgent" }),
      thread("child", {
        lineage: {
          rootThreadId: "parent",
          parentThreadId: "parent",
          relationshipToParent: "subagent",
        },
      } as Partial<TestThread>),
      thread("other", { agent: "claudeAgent" }),
      thread("open", { agent: "codex" }),
    ];
    const filter = filterOf({ agents: ["claudeAgent"] });
    expect(ids(filterSidebarThreads(threads, filter, context))).toEqual([
      "parent",
      "child",
      "other",
    ]);
    expect(ids(filterSidebarThreads(threads, filterOf({ agents: ["codex"] }), context))).toEqual([
      "open",
    ]);
    expect(
      ids(
        filterSidebarThreads(threads, filterOf({ agents: ["nobody"] }), {
          ...context,
          keepKey: "env:open",
        }),
      ),
    ).toEqual(["open"]);
  });
});
