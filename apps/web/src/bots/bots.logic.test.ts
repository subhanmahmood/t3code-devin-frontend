import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { describe, expect, it } from "vite-plus/test";

import {
  botAutomations,
  botGroupId,
  botHomeFolder,
  botMemoryDirectory,
  botOwnerOf,
  buildBotOwnershipIndex,
  buildBotViews,
  groupBotSessionsByProject,
  isInBotsFolder,
  memoryFirstLine,
  nextAutomationRunAt,
  parseBotConfig,
  removeFromMemoryIndex,
  resolveBots,
  serializeBotConfig,
  slugifyBotName,
  templateScheduleToTaskSchedule,
  type BotConfig,
  type BotRecord,
} from "./bots.logic";

const MAC = "mac" as EnvironmentId;
const SERVER = "server" as EnvironmentId;

function config(overrides: Partial<BotConfig> = {}): BotConfig {
  return {
    version: 1,
    id: "chief-of-staff",
    name: "Chief of Staff",
    role: "Morning brief",
    icon: { kind: "lucide", name: "briefcase", color: "amber" },
    groupId: "bot-chief-of-staff",
    chatThreadId: null,
    host: SERVER,
    model: null,
    childModel: null,
    runtimeMode: "full-access",
    template: "chief-of-staff",
    archived: false,
    ...overrides,
  };
}

function record(
  environmentId: EnvironmentId,
  projectId: string,
  overrides: Partial<BotConfig> = {},
): BotRecord {
  return {
    environmentId,
    projectId: projectId as ProjectId,
    workspaceRoot: `/home/${environmentId}/bots/${overrides.id ?? "chief-of-staff"}`,
    config: config(overrides),
  };
}

function thread(
  id: string,
  overrides: Partial<Record<keyof EnvironmentThreadShell, unknown>> & { tags?: string[] } = {},
): EnvironmentThreadShell {
  const { tags, ...rest } = overrides;
  return {
    environmentId: SERVER,
    id,
    projectId: "other-project",
    title: id,
    group: null,
    lineage: { rootThreadId: id, parentThreadId: null, relationshipToParent: null },
    delegatedFrom: null,
    updatedAt: "2026-12-23T08:00:00.000Z",
    archivedAt: null,
    deletedAt: null,
    snoozedUntil: null,
    pullRequests: [],
    linkedPullRequest: null,
    branchPullRequest: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    pendingSubagentRequest: null,
    runtime: null,
    latestRun: null,
    source: { tags: tags ?? [] },
    ...rest,
  } as unknown as EnvironmentThreadShell;
}

const neverVisited = () => undefined;

describe("slugifyBotName", () => {
  it("makes a folder-safe id from a name", () => {
    expect(slugifyBotName("Chief of Staff")).toBe("chief-of-staff");
    expect(slugifyBotName("  PR Reviewer #2! ")).toBe("pr-reviewer-2");
    expect(slugifyBotName("Café Bot")).toBe("cafe-bot");
    expect(slugifyBotName("???")).toBe("");
  });
});

describe("parseBotConfig", () => {
  it("round-trips what serializeBotConfig writes", () => {
    const original = config({
      chatThreadId: "thread-1",
      model: { instanceId: "claude", model: "claude-fable-5-2" } as BotConfig["model"],
    });
    expect(parseBotConfig(serializeBotConfig(original))).toEqual(original);
  });

  it("accepts model options written by hand as an object", () => {
    const parsed = parseBotConfig(
      JSON.stringify({
        id: "researcher",
        name: "Researcher",
        model: { instanceId: "claude", model: "claude-opus-5-6", options: { effort: "high" } },
      }),
    );
    expect(parsed?.model).toEqual({
      instanceId: "claude",
      model: "claude-opus-5-6",
      options: [{ id: "effort", value: "high" }],
    });
  });

  it("fills in what a short file leaves out", () => {
    expect(parseBotConfig(JSON.stringify({ id: "researcher", name: "Researcher" }))).toEqual(
      config({
        id: "researcher",
        name: "Researcher",
        role: "",
        icon: { kind: "lucide", name: "bot", color: "gray" },
        groupId: botGroupId("researcher"),
        host: null,
        template: null,
      }),
    );
  });

  it("rejects text that is not a bot file", () => {
    expect(parseBotConfig("not json")).toBeNull();
    expect(parseBotConfig("[]")).toBeNull();
    expect(parseBotConfig(JSON.stringify({ name: "No id" }))).toBeNull();
    expect(parseBotConfig(JSON.stringify({ id: "Bad Id", name: "Bad" }))).toBeNull();
  });
});

describe("resolveBots", () => {
  it("makes the record on the named machine the host and the others mirrors", () => {
    const bots = resolveBots([record(MAC, "p-mac"), record(SERVER, "p-server")]);
    expect(bots).toHaveLength(1);
    expect(bots[0]).toMatchObject({ environmentId: SERVER, projectId: "p-server" });
    expect(bots[0]?.key).toBe("server:p-server");
    expect(bots[0]?.mirrors).toEqual([
      { environmentId: MAC, projectId: "p-mac", workspaceRoot: "/home/mac/bots/chief-of-staff" },
    ]);
  });

  it("falls back to the record that holds the chat, then the first found", () => {
    const withChat = resolveBots([
      record(MAC, "p-mac", { host: null }),
      record(SERVER, "p-server", { host: null, chatThreadId: "t" }),
    ]);
    expect(withChat[0]?.environmentId).toBe(SERVER);
    const neither = resolveBots([
      record(MAC, "p-mac", { host: null }),
      record(SERVER, "p-server", { host: null }),
    ]);
    expect(neither[0]?.environmentId).toBe(MAC);
  });

  it("keeps bots with different ids apart, sorted by name", () => {
    const bots = resolveBots([
      record(SERVER, "p1", { id: "researcher", name: "Researcher", groupId: "bot-researcher" }),
      record(SERVER, "p2"),
    ]);
    expect(bots.map((bot) => bot.name)).toEqual(["Chief of Staff", "Researcher"]);
  });
});

describe("botOwnerOf", () => {
  const bots = resolveBots([record(MAC, "p-mac"), record(SERVER, "p-server")]);
  const index = buildBotOwnershipIndex(bots);

  it("finds the owner by host project, mirror project, group and tag", () => {
    expect(botOwnerOf(thread("a", { projectId: "p-server" }), index)?.id).toBe("chief-of-staff");
    expect(botOwnerOf(thread("b", { environmentId: MAC, projectId: "p-mac" }), index)?.id).toBe(
      "chief-of-staff",
    );
    expect(
      botOwnerOf(thread("c", { group: { id: "bot-chief-of-staff", name: "x" } }), index)?.id,
    ).toBe("chief-of-staff");
    expect(botOwnerOf(thread("d", { tags: ["bot:chief-of-staff"] }), index)?.id).toBe(
      "chief-of-staff",
    );
  });

  it("leaves other sessions unowned", () => {
    expect(botOwnerOf(thread("e"), index)).toBeNull();
    expect(
      botOwnerOf(thread("f", { group: { id: "side-projects", name: "x" } }), index),
    ).toBeNull();
    // The same project id on another machine is a different project.
    expect(
      botOwnerOf(thread("g", { environmentId: MAC, projectId: "p-server" }), index),
    ).toBeNull();
  });
});

describe("buildBotViews", () => {
  const bots = resolveBots([record(SERVER, "p-server", { chatThreadId: "chat" })]);

  it("lists a bot's sessions newest first with counts", () => {
    const [view] = buildBotViews(
      bots,
      [
        thread("chat", { projectId: "p-server", updatedAt: "2026-12-23T07:00:00.000Z" }),
        thread("approval", {
          group: { id: "bot-chief-of-staff", name: "x" },
          hasPendingApprovals: true,
          updatedAt: "2026-12-23T09:00:00.000Z",
        }),
        thread("plan", { projectId: "p-server", hasActionableProposedPlan: true }),
        thread("running", { projectId: "p-server", runtime: { status: "running" } }),
        thread("mine"),
      ],
      neverVisited,
    );
    expect(view?.sessions.map((session) => session.thread.id)).toEqual([
      "approval",
      "plan",
      "running",
      "chat",
    ]);
    expect(view?.chat?.thread.id).toBe("chat");
    expect(view?.needsYouCount).toBe(2);
    expect(view?.workingCount).toBe(1);
    expect(view?.lastActivityAt).toBe("2026-12-23T09:00:00.000Z");
    expect(view?.sessions.find((session) => session.thread.id === "plan")?.needsYou).toBe("plan");
  });

  it("leaves out archived sessions and subagents", () => {
    const [view] = buildBotViews(
      bots,
      [
        thread("archived", { projectId: "p-server", archivedAt: "2026-12-22T00:00:00.000Z" }),
        thread("child", {
          projectId: "p-server",
          lineage: {
            rootThreadId: "chat",
            parentThreadId: "chat",
            relationshipToParent: "subagent",
          },
        }),
      ],
      neverVisited,
    );
    expect(view?.sessions).toEqual([]);
    expect(view?.lastActivityAt).toBeNull();
  });

  it("does not count a snoozed session as waiting on the user", () => {
    const waiting = thread("approval", {
      projectId: "p-server",
      hasPendingApprovals: true,
      snoozedUntil: "2026-12-24T00:00:00.000Z",
    });
    const during = buildBotViews(bots, [waiting], neverVisited, "2026-12-23T12:00:00.000Z");
    expect(during[0]?.needsYouCount).toBe(0);
    const after = buildBotViews(bots, [waiting], neverVisited, "2026-12-24T12:00:00.000Z");
    expect(after[0]?.needsYouCount).toBe(1);
  });
});

describe("groupBotSessionsByProject", () => {
  it("puts the bot's own folder first and names the other projects", () => {
    const bots = resolveBots([record(MAC, "p-mac"), record(SERVER, "p-server")]);
    const [view] = buildBotViews(
      bots,
      [
        thread("platform", {
          projectId: "platform",
          group: { id: "bot-chief-of-staff", name: "x" },
          updatedAt: "2026-12-23T10:00:00.000Z",
        }),
        thread("own", { projectId: "p-server" }),
        thread("mirror", { environmentId: MAC, projectId: "p-mac" }),
      ],
      neverVisited,
    );
    const groups = groupBotSessionsByProject(view!, [
      { environmentId: SERVER, id: "platform" as ProjectId, title: "acme-platform" },
    ]);
    expect(
      groups.map((group) => [group.projectTitle, group.sessions.map((s) => s.thread.id)]),
    ).toEqual([
      [null, ["own", "mirror"]],
      ["acme-platform", ["platform"]],
    ]);
  });
});

describe("automations", () => {
  const task = (overrides: Partial<ScheduledTask>) =>
    ({
      title: "Task",
      enabled: true,
      nextRunAt: null,
      projectId: "p-server",
      ...overrides,
    }) as ScheduledTask;

  it("keeps the tasks saved in the bot's project, by title", () => {
    const tasks = [
      task({ title: "Morning brief" }),
      task({ title: "Other", projectId: "elsewhere" as ProjectId }),
      task({ title: "Friday review" }),
    ];
    expect(
      botAutomations({ projectId: "p-server" as ProjectId }, tasks).map((t) => t.title),
    ).toEqual(["Friday review", "Morning brief"]);
  });

  it("finds the earliest next run among enabled tasks", () => {
    expect(
      nextAutomationRunAt([
        task({ nextRunAt: "2026-12-24T08:00:00.000Z" }),
        task({ nextRunAt: "2026-12-23T16:00:00.000Z" }),
        task({ nextRunAt: "2026-12-23T09:00:00.000Z", enabled: false }),
      ]),
    ).toBe("2026-12-23T16:00:00.000Z");
    expect(nextAutomationRunAt([task({ enabled: false })])).toBeNull();
  });

  it("turns a template schedule into a task schedule", () => {
    expect(templateScheduleToTaskSchedule({ type: "interval", everyMs: 60_000 })).toEqual({
      type: "interval",
      everyMs: 60_000,
    });
    expect(
      templateScheduleToTaskSchedule({ type: "fixed_time", timeOfDay: "16:00", weekdays: [5] }),
    ).toEqual({ type: "fixed_time", timeOfDay: "16:00", weekdays: [5] });
    expect(templateScheduleToTaskSchedule({ type: "fixed_time" })).toEqual({
      type: "fixed_time",
      timeOfDay: "08:00",
    });
  });
});

describe("folders", () => {
  it("builds a home folder under the bots root", () => {
    expect(botHomeFolder("~/bots", "researcher")).toBe("~/bots/researcher");
    expect(botHomeFolder("~/bots/", "researcher")).toBe("~/bots/researcher");
  });

  it("writes the memory directory with ~ when it is under the home folder", () => {
    expect(botMemoryDirectory("/home/me/bots/cos", "/home/me")).toBe("~/bots/cos/memory");
    expect(botMemoryDirectory("/srv/bots/cos/", "/home/me")).toBe("/srv/bots/cos/memory");
    expect(botMemoryDirectory("~/bots/cos", undefined)).toBe("~/bots/cos/memory");
  });

  it("recognises a project directly inside a bots folder", () => {
    expect(isInBotsFolder("/home/me/bots/chief-of-staff")).toBe(true);
    expect(isInBotsFolder("/home/me/bots/chief-of-staff/")).toBe(true);
    expect(isInBotsFolder("/home/me/code/robots")).toBe(false);
    expect(isInBotsFolder("/home/me/bots/a/b")).toBe(false);
  });
});

describe("memory files", () => {
  it("shows the description from front matter, else the first line of text", () => {
    expect(memoryFirstLine("---\nname: x\ndescription: Deploys fail on Mondays\n---\n\nBody")).toBe(
      "Deploys fail on Mondays",
    );
    expect(memoryFirstLine("---\nname: x\n---\n\n# Heading\nBody")).toBe("Heading");
    expect(memoryFirstLine("\n\nPlain first line\nSecond")).toBe("Plain first line");
    expect(memoryFirstLine("")).toBe("");
  });

  it("removes a deleted file's line from the index", () => {
    const index = "- [Quirks](deploy-quirks.md) — notes\n- [Prefs](preferences.md) — likes\n";
    expect(removeFromMemoryIndex(index, "deploy-quirks.md")).toBe(
      "- [Prefs](preferences.md) — likes\n",
    );
  });
});
