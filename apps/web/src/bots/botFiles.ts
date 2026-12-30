/** The text of the files a bot's home folder starts with. */

export interface BotInstructionsInput {
  readonly name: string;
  readonly groupId: string;
  readonly owns: ReadonlyArray<string>;
  readonly rules: ReadonlyArray<string>;
  readonly limits: ReadonlyArray<string>;
  /** Display name of the model for sessions the bot starts, or null to leave it unstated. */
  readonly childModelLabel: string | null;
}

const bullets = (lines: ReadonlyArray<string>) => lines.map((line) => `- ${line}`).join("\n");

export function renderBotInstructions(input: BotInstructionsInput): string {
  const childModel = input.childModelLabel
    ? `, on ${input.childModelLabel} unless the work needs more`
    : "";
  return `# ${input.name}

## Role

You are the bot “${input.name}”. You own:

${bullets(input.owns)}
${input.rules.length > 0 ? `\n${bullets(input.rules)}\n` : ""}
## How to work in T3

- Your sessions belong to the thread group with id \`${input.groupId}\`. Never move them to another group. This overrides any other grouping rule.
- Start each piece of work as its own session with \`t3_thread_launch\`, in the project the work belongs to${childModel}. Give it a complete brief: it does not have these instructions.
- Work that needs another machine is launched on that machine. If it is unreachable, add the item to \`notes/waiting.md\`, say so in your report, and try again on your next run. Do not wait for it.
- Report in this chat. When you need a decision, ask one question.

## Limits

${bullets(input.limits)}

## Memory

Your memory directory is \`memory/\` in this folder. Save one fact per file and add a line to \`memory/MEMORY.md\`.

## Sync

When this folder is a git repository with a remote, hooks pull when a session starts and commit and push when a turn ends; do not run git here yourself. If \`SYNC-CONFLICT.md\` exists, tell the user and do not edit files until it is resolved.

@roster.md
`;
}

export interface BotSettingsInput {
  /** Where Claude Code keeps this bot's memory, e.g. `~/bots/chief-of-staff/memory`. */
  readonly memoryDirectory: string;
  readonly deny: ReadonlyArray<string>;
}

/** `.claude/settings.json`: memory location, deny rules and the sync hooks. */
export function renderBotSettings(input: BotSettingsInput): string {
  return `${JSON.stringify(
    {
      autoMemoryDirectory: input.memoryDirectory,
      permissions: { deny: [...input.deny] },
      hooks: {
        SessionStart: [
          { hooks: [{ type: "command", command: 'sh "$CLAUDE_PROJECT_DIR/sync.sh" pull' }] },
        ],
        Stop: [{ hooks: [{ type: "command", command: 'sh "$CLAUDE_PROJECT_DIR/sync.sh" push' }] }],
      },
    },
    null,
    2,
  )}\n`;
}

export const BOT_GITATTRIBUTES = "memory/** merge=union\nnotes/** merge=union\n";
export const BOT_GITIGNORE = "hook.log\nSYNC-CONFLICT.md\n.claude/settings.local.json\n";

/** Pulls at session start, commits and pushes at turn end. Tested against GitHub on 23 Dec 2026. */
export const BOT_SYNC_SCRIPT = String.raw`#!/bin/sh
# Keeps this bot folder in step with its git remote. Called by the Claude Code hooks
# in .claude/settings.json: "sync.sh pull" when a session starts, "sync.sh push" when
# a turn ends. Always exits 0 so a sync problem never blocks a session.

cd "$(dirname "$0")" || exit 0
log() { printf '%s %s %s\n' "$(date -u +%FT%TZ)" "$1" "$2" >> hook.log; }

# Only the main checkout on the default branch syncs. A worktree or another branch
# has no upstream, so it is skipped. A folder that is not a repository is skipped too.
[ "$(git rev-parse --git-dir 2>/dev/null)" = ".git" ] || exit 0
branch=$(git symbolic-ref --short -q HEAD) || exit 0
default=$(git symbolic-ref --short -q refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')
[ -n "$default" ] || default=main
[ "$branch" = "$default" ] || exit 0

# Fetch and rebase local commits onto the remote. Returns 1 when offline, 2 on a conflict.
update() {
  if ! git fetch -q origin "$default" 2>>hook.log; then
    log "$1" "offline, skipped"
    return 1
  fi
  if git rebase -q --autostash "origin/$default" >>hook.log 2>&1; then
    rm -f SYNC-CONFLICT.md
    return 0
  fi
  files=$(git diff --name-only --diff-filter=U 2>/dev/null)
  git rebase --abort >>hook.log 2>&1
  {
    echo "# Sync conflict"
    echo
    echo "$(date -u +%FT%TZ) on $(hostname -s): this folder and the remote both changed the same lines."
    echo "Local commits are kept and not pushed. Files:"
    echo
    echo "$files" | sed 's/^/- /'
    echo
    echo "Fix: run git pull --rebase here, resolve the files, git rebase --continue, git push. Then delete this file."
  } > SYNC-CONFLICT.md
  log "$1" "conflict: $(echo $files)"
  return 2
}

case "$1" in
  pull)
    update pull && log pull "ok head=$(git rev-parse --short HEAD)"
    ;;
  push)
    git add -A
    git diff --cached --quiet || git commit -qm "bot: autosave on $(hostname -s)"
    for attempt in 1 2 3; do
      update push || exit 0
      if [ -z "$(git rev-list "origin/$default..HEAD")" ]; then
        log push "nothing to push head=$(git rev-parse --short HEAD)"
        exit 0
      fi
      if git push -q origin "$default" 2>>hook.log; then
        log push "ok head=$(git rev-parse --short HEAD)"
        exit 0
      fi
    done
    log push "failed after 3 attempts"
    ;;
esac
exit 0
`;

export interface BotRosterEntry {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly environmentId: string;
  readonly chatThreadId: string | null;
}

/** `roster.md`: the other bots, so a bot can hand work to one with `t3_thread_send`. */
export function renderBotRoster(bots: ReadonlyArray<BotRosterEntry>, selfId: string): string {
  const others = bots.filter((bot) => bot.id !== selfId);
  if (others.length === 0) return "# Other bots\n\nNone yet.\n";
  const rows = others.map((bot) => {
    const role = bot.role ? `: ${bot.role}` : "";
    const chat = bot.chatThreadId
      ? `Chat thread \`${bot.chatThreadId}\` on environment \`${bot.environmentId}\`.`
      : "No chat thread yet.";
    return `- **${bot.name}**${role}. ${chat}`;
  });
  return `# Other bots

To hand work to another bot, send a message to its chat thread with \`t3_thread_send\`. Read its reply with \`t3_thread_read\`.

${rows.join("\n")}
`;
}

/** The first message in a new bot's chat. */
export function botFirstMessage(name: string, hasRole: boolean): string {
  const lines = hasRole
    ? [
        `You are set up as the bot “${name}”. Your instructions are in CLAUDE.md in this folder.`,
        "In two or three lines, say what you own and what you will do on your own, then ask me what to look at first.",
      ]
    : [
        `You are set up as a new bot named “${name}” with no role yet. Ask me what you should own.`,
        "When I answer, rewrite the Role section of CLAUDE.md in this folder to match, and tell me what you changed.",
      ];
  return lines.join(" ");
}
