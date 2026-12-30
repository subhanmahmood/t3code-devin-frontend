import { describe, expect, it } from "vite-plus/test";

import type { TimelineEntry, WorkLogEntry } from "../../session-logic";
import { countActivity, filterThreadActivity, groupThreadActivity } from "./threadActivity.logic";

const AT = "2026-12-16T10:00:00.000Z";

function user(id: string, text: string): TimelineEntry {
  return {
    id,
    kind: "message",
    createdAt: AT,
    message: { id, role: "user", text },
  } as unknown as TimelineEntry;
}

function work(id: string, entry: Partial<WorkLogEntry>): TimelineEntry {
  return {
    id,
    kind: "work",
    createdAt: AT,
    entry: { id, createdAt: AT, label: id, tone: "tool", ...entry },
  } as unknown as TimelineEntry;
}

const entries = [
  work("boot", { label: "Started", tone: "info" }),
  user("m1", "Fix   the\nbuild"),
  work("c1", { label: "Ran build", itemType: "command_execution", command: "vp build" }),
  work("c2", { label: "Ran build", itemType: "command_execution", command: "vp build --force" }),
  work("e1", { label: "Edited math", itemType: "file_change", changedFiles: ["src/math.ts"] }),
  user("m2", "Thanks"),
];
const groups = groupThreadActivity(entries, (entry) => entry.label);

describe("thread activity", () => {
  it("groups work under the message that asked for it", () => {
    expect(groups.map((group) => [group.message, group.rows.length])).toEqual([
      [null, 1],
      ["Fix the build", 2],
      ["Thanks", 0],
    ]);
  });

  it("joins repeats in a row but counts each one", () => {
    expect(groups[1]?.rows[0]?.entries.map((entry) => entry.id)).toEqual(["c1", "c2"]);
    expect(countActivity(groups)).toMatchObject({ shell: 2, edits: 1, other: 1 });
  });

  it("filters by kind, and searches commands and paths behind a label", () => {
    const ids = (filter: "edits" | null, query: string) =>
      filterThreadActivity(groups, filter, query).flatMap((group) => group.rows.map((r) => r.id));
    expect(ids("edits", "")).toEqual(["e1"]);
    expect(ids(null, "--FORCE")).toEqual(["c1"]);
    expect(ids(null, "src/math")).toEqual(["e1"]);
    expect(ids("edits", "build")).toEqual([]);
  });
});
