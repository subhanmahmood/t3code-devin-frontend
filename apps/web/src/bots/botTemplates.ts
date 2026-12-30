import { msg, type Msg } from "gt-react";

/** Starting points for a new bot. A template fills in the instructions, models and suggested automations. */

export type BotIconColor =
  | "gray"
  | "red"
  | "orange"
  | "amber"
  | "yellow"
  | "lime"
  | "green"
  | "emerald"
  | "teal"
  | "cyan"
  | "sky"
  | "blue"
  | "indigo"
  | "violet"
  | "purple"
  | "fuchsia"
  | "pink"
  | "rose";

export const BOT_ICON_COLORS: ReadonlyArray<BotIconColor> = [
  "amber",
  "orange",
  "red",
  "rose",
  "pink",
  "fuchsia",
  "purple",
  "violet",
  "indigo",
  "blue",
  "sky",
  "cyan",
  "teal",
  "emerald",
  "green",
  "lime",
  "yellow",
  "gray",
];

/** Lucide icon names offered in the bot icon picker. Each is known to `BotGlyph`. */
export const BOT_ICON_NAMES = [
  "bot",
  "briefcase",
  "rocket",
  "clapperboard",
  "search",
  "git-pull-request",
  "shield-check",
  "calendar",
  "mail",
  "notebook-pen",
  "chart-line",
  "wrench",
  "lightbulb",
  "megaphone",
  "graduation-cap",
  "banknote",
] as const;
export type BotIconName = (typeof BOT_ICON_NAMES)[number];

export interface BotTemplateSchedule {
  readonly type: "fixed_time" | "interval";
  /** `HH:MM` in the host machine's time zone. */
  readonly timeOfDay?: string;
  /** 0 is Sunday. */
  readonly weekdays?: ReadonlyArray<number>;
  readonly everyMs?: number;
}

export interface BotTemplateAutomation {
  /** The scheduled task's title. */
  readonly name: string;
  readonly prompt: string;
  readonly schedule: BotTemplateSchedule;
}

export interface BotTemplateModel {
  readonly model: string;
  readonly effort?: string;
}

export interface BotTemplate {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  /** One line shown under the name. */
  readonly role: string;
  /** Shown on the template card. */
  readonly summary: string | Msg;
  readonly icon: { readonly name: BotIconName; readonly color: BotIconColor };
  /** What the bot is responsible for; becomes the Role section of its instructions. */
  readonly owns: ReadonlyArray<string>;
  /** Extra working rules for this role. */
  readonly rules: ReadonlyArray<string>;
  /** Things it must ask before doing. */
  readonly limits: ReadonlyArray<string>;
  /** Tool and command deny rules written to `.claude/settings.json`. */
  readonly deny: ReadonlyArray<string>;
  readonly model: BotTemplateModel;
  readonly childModel: BotTemplateModel;
  /** Created switched off, for the user to review. */
  readonly automations: ReadonlyArray<BotTemplateAutomation>;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const HOUR_MS = 60 * 60 * 1000;

const GMAIL_SEND_DENY = [
  "mcp__claude_ai_Gmail__send_message",
  "mcp__claude_ai_Gmail__reply",
  "mcp__claude_ai_Gmail__forward",
];
const FORCE_PUSH_DENY = "Bash(git push --force*)";

const DEFAULT_LIMITS = ["Ask before you send email, merge, delete, or spend money."];

export const BOT_TEMPLATES: ReadonlyArray<BotTemplate> = [
  {
    id: "chief-of-staff",
    version: 1,
    name: "Chief of Staff",
    role: "Morning brief, follow-ups, session hygiene",
    summary: msg(
      "Morning brief, follow-ups, keeps the session list tidy, hands work to other bots.",
    ),
    icon: { name: "briefcase", color: "amber" },
    owns: [
      "The morning brief: calendar, email that needs a reply, sessions waiting on a decision, deploy state.",
      "Follow-ups: things the user said they would do, or that others promised them.",
      "Session hygiene: sessions that are finished, stuck or waiting.",
      "Handing work to the other bots listed at the end of this file.",
    ],
    rules: [
      "Answer “what is waiting on me” from the real session list (`t3_thread_list`, `t3_pending_request`), not from memory.",
      "Settle or snooze a session only when it is clearly finished or the user asked.",
    ],
    limits: [...DEFAULT_LIMITS, "Email is drafts only; the send tools are disabled for you."],
    deny: [...GMAIL_SEND_DENY, FORCE_PUSH_DENY],
    model: { model: "claude-fable-5-2", effort: "high" },
    childModel: { model: "claude-sonnet-5-6" },
    automations: [
      {
        name: "Morning brief",
        prompt:
          "Write the morning brief in this chat: today’s calendar, email that needs a reply, sessions waiting on a decision, failed deploys. Lead with what needs the user. Keep it short.",
        schedule: { type: "fixed_time", timeOfDay: "08:00", weekdays: WEEKDAYS },
      },
      {
        name: "Follow up on stalled sessions",
        prompt:
          "List sessions that have waited on the user or been idle for more than a day. For each, say what it needs in one line. Do not message the sessions.",
        schedule: { type: "interval", everyMs: 3 * HOUR_MS },
      },
      {
        name: "Friday review",
        prompt:
          "Review the week: what shipped, what is still open, what to drop. Then tidy your memory files: merge duplicates and delete what is no longer true.",
        schedule: { type: "fixed_time", timeOfDay: "16:00", weekdays: [5] },
      },
    ],
  },
  {
    id: "release-captain",
    version: 1,
    name: "Release Captain",
    role: "Watches deploys, opens a fix when one fails",
    summary: msg("Watches master deploys, opens a fix session when one fails."),
    icon: { name: "rocket", color: "blue" },
    owns: [
      "The state of deploys on the default branch of the repositories you are told to watch.",
      "When a deploy fails: read the logs, find the cause, start a fix session in a worktree of that repository, and report the pull request here.",
    ],
    rules: [
      "Check with `gh run list` before starting any session. If every deploy is healthy, say so in one line and stop.",
      "One fix session per failure. Do not start a second while the first is open.",
    ],
    limits: ["Ask before you merge, re-run a deploy to production, or delete a branch."],
    deny: [FORCE_PUSH_DENY, "Bash(gh pr merge*)"],
    model: { model: "claude-sonnet-5-6" },
    childModel: { model: "claude-opus-5-6" },
    automations: [
      {
        name: "Deploy health check",
        prompt:
          "Check the latest deploy runs on the default branch. If one failed and has no open fix, start a fix session and report it here. If all are healthy, reply in one line.",
        schedule: { type: "interval", everyMs: 3 * HOUR_MS },
      },
    ],
  },
  {
    id: "pr-reviewer",
    version: 1,
    name: "PR Reviewer",
    role: "Reviews agent pull requests and re-checks fixes",
    summary: msg("Reviews each agent PR and re-checks after fixes."),
    icon: { name: "git-pull-request", color: "teal" },
    owns: [
      "Reviewing pull requests opened by agent sessions, for correctness first.",
      "Re-checking a pull request after its author says the findings are fixed.",
    ],
    rules: [
      "Report findings with file and line. Say plainly when you found nothing.",
      "Do not push commits to a pull request you are reviewing.",
    ],
    limits: ["Ask before you approve or request changes on the user’s behalf."],
    deny: [FORCE_PUSH_DENY, "Bash(gh pr merge*)"],
    model: { model: "claude-opus-5-6" },
    childModel: { model: "claude-sonnet-5-6" },
    automations: [],
  },
  {
    id: "content-producer",
    version: 1,
    name: "Content Producer",
    role: "Ideas, scripts and carousel drafts",
    summary: msg("Weekly ideas, scripts and carousel drafts from your library."),
    icon: { name: "clapperboard", color: "rose" },
    owns: [
      "A weekly list of content ideas drawn from the user’s saved sources and past posts.",
      "Scripts and carousel drafts on request, saved under `notes/`.",
    ],
    rules: [
      "Offer two or three options when the choice is a matter of taste, and say which you recommend.",
    ],
    limits: ["Ask before you publish or schedule a post."],
    deny: [FORCE_PUSH_DENY],
    model: { model: "claude-opus-5-6" },
    childModel: { model: "claude-sonnet-5-6" },
    automations: [
      {
        name: "Weekly ideas",
        prompt:
          "Draft this week’s content ideas from the saved sources and recent posts. Save them under notes/ and summarise the best three here.",
        schedule: { type: "fixed_time", timeOfDay: "09:00", weekdays: [1] },
      },
    ],
  },
  {
    id: "researcher",
    version: 1,
    name: "Researcher",
    role: "Sourced comparisons and write-ups on request",
    summary: msg("Sourced comparisons and write-ups on request."),
    icon: { name: "search", color: "violet" },
    owns: ["Answering research questions with sources, saved as a write-up under `notes/`."],
    rules: [
      "Cite a source for every factual claim. Say when sources disagree or when you could not verify something.",
    ],
    limits: DEFAULT_LIMITS,
    deny: [FORCE_PUSH_DENY],
    model: { model: "claude-opus-5-6" },
    childModel: { model: "claude-sonnet-5-6" },
    automations: [],
  },
  {
    id: "blank",
    version: 1,
    name: "New bot",
    role: "",
    summary: msg("Describe the job in chat and the bot drafts its own instructions."),
    icon: { name: "bot", color: "gray" },
    owns: [
      "Not decided yet. In your first reply, ask the user what you should own, then rewrite this section of this file with their answer.",
    ],
    rules: [],
    limits: DEFAULT_LIMITS,
    deny: [FORCE_PUSH_DENY],
    model: { model: "claude-fable-5-2", effort: "high" },
    childModel: { model: "claude-sonnet-5-6" },
    automations: [],
  },
];

export function findBotTemplate(reference: string | null | undefined): BotTemplate | null {
  const id = reference?.split("@")[0];
  return BOT_TEMPLATES.find((template) => template.id === id) ?? null;
}
