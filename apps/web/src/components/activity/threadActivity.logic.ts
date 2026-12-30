import { toolGroupAction } from "@t3tools/client-runtime/work-log/presentation";

import type { TimelineEntry, WorkLogEntry } from "../../session-logic";

export const ACTIVITY_FILTERS = ["shell", "edits", "reads", "thoughts", "agents", "other"] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

/** One line of the activity list. Repeats of the same action in a row share a line. */
export interface ActivityRow {
  readonly id: string;
  readonly filter: ActivityFilter;
  readonly label: string;
  /** Oldest first. The line shows the last one's state. */
  readonly entries: ReadonlyArray<WorkLogEntry>;
}

/** Everything that happened after one user message, or before the first one. */
export interface ActivityGroup {
  readonly id: string;
  readonly message: string | null;
  readonly createdAt: string | null;
  readonly rows: ReadonlyArray<ActivityRow>;
}

export function activityFilter(entry: WorkLogEntry): ActivityFilter {
  switch (entry.itemType) {
    case "reasoning":
      return "thoughts";
    case "command_execution":
      return "shell";
    case "file_change":
      return "edits";
    case "subagent":
    case "thread_created":
      return "agents";
    default:
  }
  if (entry.tone === "thinking") return "thoughts";
  switch (toolGroupAction(entry)) {
    case "command":
      return "shell";
    case "edit":
      return "edits";
    case "read":
    case "search":
    case "file-search":
    case "code-search":
      return "reads";
    case "thread-create":
      return "agents";
    default:
      return entry.command?.trim() ? "shell" : "other";
  }
}

/** How long an entry ran, or null while it runs or when its provider does not say. */
export function activityDurationMs(entry: WorkLogEntry): number | null {
  const item = entry.projectedItem?.item;
  if (!item || item.startedAt === null || item.completedAt === null) return null;
  const duration = item.completedAt.epochMilliseconds - item.startedAt.epochMilliseconds;
  return duration > 0 ? duration : null;
}

export function groupThreadActivity(
  entries: ReadonlyArray<TimelineEntry>,
  labelOf: (entry: WorkLogEntry) => string,
): ReadonlyArray<ActivityGroup> {
  const groups: Array<{
    id: string;
    message: string | null;
    createdAt: string | null;
    rows: ActivityRow[];
  }> = [];
  for (const entry of entries) {
    if (entry.kind === "message" && entry.message.role === "user") {
      groups.push({
        id: entry.id,
        message: entry.message.text.trim().replace(/\s+/g, " "),
        createdAt: entry.createdAt,
        rows: [],
      });
      continue;
    }
    if (entry.kind !== "work") continue;
    const work = entry.entry;
    const label = labelOf(work).trim();
    if (!label) continue;
    let group = groups.at(-1);
    if (!group) {
      group = { id: "start", message: null, createdAt: null, rows: [] };
      groups.push(group);
    }
    const filter = activityFilter(work);
    const last = group.rows.at(-1);
    if (last && last.filter === filter && last.label === label) {
      group.rows[group.rows.length - 1] = { ...last, entries: [...last.entries, work] };
    } else {
      group.rows.push({ id: work.id, filter, label, entries: [work] });
    }
  }
  return groups;
}

/** Null `filter` keeps every kind. A search also matches commands behind a friendlier label. */
export function filterThreadActivity(
  groups: ReadonlyArray<ActivityGroup>,
  filter: ActivityFilter | null,
  query: string,
): ReadonlyArray<ActivityGroup> {
  const needle = query.trim().toLowerCase();
  if (filter === null && !needle) return groups;
  return groups.flatMap((group) => {
    const rows = group.rows.filter(
      (row) =>
        (filter === null || row.filter === filter) &&
        (!needle ||
          row.label.toLowerCase().includes(needle) ||
          row.entries.some(
            (entry) =>
              entry.command?.toLowerCase().includes(needle) ||
              entry.changedFiles?.some((path) => path.toLowerCase().includes(needle)),
          )),
    );
    return rows.length > 0 ? [{ ...group, rows }] : [];
  });
}

export function countActivity(
  groups: ReadonlyArray<ActivityGroup>,
): Readonly<Record<ActivityFilter, number>> {
  const counts = { shell: 0, edits: 0, reads: 0, thoughts: 0, agents: 0, other: 0 };
  for (const group of groups) {
    for (const row of group.rows) counts[row.filter] += row.entries.length;
  }
  return counts;
}
