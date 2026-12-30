import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListRowStatusInput,
} from "@t3tools/client-runtime/state/thread-status";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

/** The status buckets the sidebar's Filter menu offers. */
export const SIDEBAR_STATUS_FILTERS = ["attention", "working", "unread", "failed", "idle"] as const;
export type SidebarStatusFilter = (typeof SIDEBAR_STATUS_FILTERS)[number];

export const SIDEBAR_UPDATED_FILTERS = ["any", "day", "week", "month"] as const;
export type SidebarUpdatedFilter = (typeof SIDEBAR_UPDATED_FILTERS)[number];

export const SIDEBAR_PULL_REQUEST_FILTERS = ["any", "with", "without"] as const;
export type SidebarPullRequestFilter = (typeof SIDEBAR_PULL_REQUEST_FILTERS)[number];

export interface SidebarThreadFilter {
  /** Empty means every status. */
  readonly statuses: ReadonlyArray<SidebarStatusFilter>;
  /** Provider driver kinds; empty means every agent. */
  readonly agents: ReadonlyArray<string>;
  readonly updated: SidebarUpdatedFilter;
  readonly pullRequest: SidebarPullRequestFilter;
}

export const EMPTY_SIDEBAR_THREAD_FILTER: SidebarThreadFilter = {
  statuses: [],
  agents: [],
  updated: "any",
  pullRequest: "any",
};

export function sidebarThreadFilterCount(filter: SidebarThreadFilter): number {
  return (
    (filter.statuses.length > 0 ? 1 : 0) +
    (filter.agents.length > 0 ? 1 : 0) +
    (filter.updated === "any" ? 0 : 1) +
    (filter.pullRequest === "any" ? 0 : 1)
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UPDATED_WINDOW_MS: Record<Exclude<SidebarUpdatedFilter, "any">, number> = {
  day: DAY_MS,
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
};

export function sidebarStatusBucket(
  thread: ThreadListRowStatusInput,
  lastVisitedAt: string | undefined,
): SidebarStatusFilter {
  const input = { ...thread, lastVisitedAt };
  switch (resolveThreadListRowStatus(input)) {
    case "approval":
    case "input":
    case "action":
    case "request":
      return "attention";
    case "preparing":
    case "working":
    case "waiting":
    case "connecting":
    case "reconnecting":
      return "working";
    case "failed":
    case "limited":
      return "failed";
    default:
      return hasUnseenCompletion(input) ? "unread" : "idle";
  }
}

type FilterableThread = ThreadListRowStatusInput &
  Pick<
    EnvironmentThreadShell,
    | "environmentId"
    | "id"
    | "lineage"
    | "delegatedFrom"
    | "updatedAt"
    | "pullRequests"
    | "linkedPullRequest"
    | "branchPullRequest"
  >;

export interface SidebarThreadFilterContext<Thread extends FilterableThread> {
  readonly now: number;
  readonly keyOf: (thread: Thread) => string;
  readonly lastVisitedAtOf: (thread: Thread) => string | undefined;
  /** The thread's current provider driver kind, or null if it is not known. */
  readonly agentOf: (thread: Thread) => string | null;
  /** Kept whatever the filter says, such as the open thread. */
  readonly keepKey?: string | null;
}

function matchesSidebarThreadFilter<Thread extends FilterableThread>(
  thread: Thread,
  filter: SidebarThreadFilter,
  context: SidebarThreadFilterContext<Thread>,
): boolean {
  if (
    filter.statuses.length > 0 &&
    !filter.statuses.includes(sidebarStatusBucket(thread, context.lastVisitedAtOf(thread)))
  ) {
    return false;
  }
  if (filter.agents.length > 0) {
    const agent = context.agentOf(thread);
    if (agent === null || !filter.agents.includes(agent)) return false;
  }
  if (filter.updated !== "any") {
    const updatedAt = Date.parse(thread.updatedAt);
    if (Number.isNaN(updatedAt) || context.now - updatedAt > UPDATED_WINDOW_MS[filter.updated]) {
      return false;
    }
  }
  if (filter.pullRequest !== "any") {
    const hasPullRequest =
      thread.pullRequests.length > 0 ||
      thread.linkedPullRequest != null ||
      thread.branchPullRequest != null;
    if (hasPullRequest !== (filter.pullRequest === "with")) return false;
  }
  return true;
}

/**
 * The threads the sidebar lists under the filter. Subagents, side chats and delegated tasks
 * follow the row they sit under, so a parent never loses its children or leaves them orphaned.
 */
export function filterSidebarThreads<Thread extends FilterableThread>(
  threads: ReadonlyArray<Thread>,
  filter: SidebarThreadFilter,
  context: SidebarThreadFilterContext<Thread>,
): ReadonlyArray<Thread> {
  if (sidebarThreadFilterCount(filter) === 0) return threads;
  const byKey = new Map(threads.map((thread) => [context.keyOf(thread), thread] as const));
  const byRef = new Map(
    threads.map((thread) => [`${thread.environmentId}\u0000${thread.id}`, thread] as const),
  );
  const parentOf = (thread: Thread): Thread | undefined => {
    const parentId = thread.lineage.parentThreadId;
    if (!isListedThreadLineage(thread.lineage) && parentId !== null) {
      return byRef.get(`${thread.environmentId}\u0000${parentId}`);
    }
    const from = thread.delegatedFrom;
    return from == null ? undefined : byRef.get(`${from.environmentId}\u0000${from.threadId}`);
  };
  const rootByKey = new Map<string, string>();
  const rootOf = (thread: Thread): string => {
    const key = context.keyOf(thread);
    const known = rootByKey.get(key);
    if (known !== undefined) return known;
    const seen = new Set<string>([key]);
    let current = thread;
    let root = key;
    for (;;) {
      const parent = parentOf(current);
      if (parent === undefined) break;
      const parentKey = context.keyOf(parent);
      if (seen.has(parentKey)) break;
      seen.add(parentKey);
      current = parent;
      root = parentKey;
    }
    for (const visited of seen) rootByKey.set(visited, root);
    return root;
  };
  const verdictByRoot = new Map<string, boolean>();
  return threads.filter((thread) => {
    const root = rootOf(thread);
    let verdict = verdictByRoot.get(root);
    if (verdict === undefined) {
      const rootThread = byKey.get(root) ?? thread;
      verdict = root === context.keepKey || matchesSidebarThreadFilter(rootThread, filter, context);
      verdictByRoot.set(root, verdict);
    }
    return verdict;
  });
}
