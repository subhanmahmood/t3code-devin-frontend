import type { ScheduledTask, ScheduledTaskUpsertInput } from "@t3tools/contracts/scheduledTask";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { PencilIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";

import { addBotAutomation, botModelSelection } from "../../bots/botActions";
import type { Bot, BotView } from "../../bots/bots.logic";
import { requestConfirmDialog } from "../../confirmDialog";
import { useClientSettings } from "../../hooks/useSettings";
import { useEnvironmentConnectedWithConfig } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { textDirection } from "../../textDirection";
import { ScheduledRelativeLabel } from "../settings/ScheduledRelativeLabel";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { useBotAutomations } from "./BotHeaderStrip";

const HOUR_MS = 60 * 60 * 1000;
const REPEATS = ["hours", "daily", "weekdays"] as const;
type Repeat = (typeof REPEATS)[number];

function AutomationRow({
  bot,
  task,
  timeZone,
  disabled,
}: {
  readonly bot: Bot;
  readonly task: ScheduledTask;
  readonly timeZone: string | undefined;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const setEnabled = useAtomCommand(serverEnvironment.setScheduledTaskEnabled, {
    reportFailure: false,
  });
  const runNow = useAtomCommand(serverEnvironment.runScheduledTaskNow, { reportFailure: false });
  const deleteTask = useAtomCommand(serverEnvironment.deleteScheduledTask, {
    reportFailure: false,
  });
  const [busy, setBusy] = useState(false);
  const { environmentId } = bot;

  const act = async (action: () => Promise<{ readonly _tag: string }>, failure: string) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (result._tag === "Failure") toastManager.add({ type: "error", title: failure });
  };
  const remove = async () => {
    const confirmed = await requestConfirmDialog(
      gt`Delete the automation “${{ title: task.title }}”?`,
      { variant: "destructive" },
    );
    if (!confirmed) return;
    await act(
      () => deleteTask({ environmentId, input: { id: task.id } }),
      gt`Could not delete the automation`,
    );
  };
  const blocked = disabled || busy;

  return (
    <li className="flex min-w-0 items-center gap-2 px-3 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={task.enabled ? "truncate text-sm" : "truncate text-muted-foreground text-sm"}
          dir={textDirection(task.title) ?? "auto"}
        >
          {task.title}
        </span>
        <span className="truncate text-muted-foreground text-xs">
          {scheduleLabel(task.schedule, timestampFormat, timeZone, task.nextRunAt, m)}
          {task.enabled ? null : <T> · paused</T>}
        </span>
      </span>
      <span className="hidden shrink-0 text-muted-foreground text-xs sm:inline">
        {task.lastRunStatus === "running" ? (
          <T>running</T>
        ) : task.enabled && task.nextRunAt ? (
          <T>
            next <ScheduledRelativeLabel value={task.nextRunAt} />
          </T>
        ) : task.lastRunAt ? (
          <T>
            ran <ScheduledRelativeLabel value={task.lastRunAt} />
          </T>
        ) : null}
      </span>
      {task.schedule.type === "webhook" ? null : (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Run ${{ title: task.title }} now`}
          disabled={blocked || task.lastRunStatus === "running"}
          onClick={() =>
            void act(
              () => runNow({ environmentId, input: { id: task.id } }),
              gt`Could not start the run`,
            )
          }
        >
          <PlayIcon />
        </Button>
      )}
      <Button
        type="button"
        size="icon-xs"
        variant="ghost-muted"
        aria-label={gt`Edit ${{ title: task.title }}`}
        onClick={() =>
          void navigate({
            to: "/settings/scheduled-tasks",
            search: { environmentId, taskId: task.id },
          })
        }
      >
        <PencilIcon />
      </Button>
      <Button
        type="button"
        size="icon-xs"
        variant="ghost-destructive"
        aria-label={gt`Delete ${{ title: task.title }}`}
        disabled={blocked}
        onClick={() => void remove()}
      >
        <Trash2Icon />
      </Button>
      <Switch
        size="sm"
        aria-label={gt`Run ${{ title: task.title }} on its schedule`}
        checked={task.enabled}
        disabled={blocked}
        onCheckedChange={(enabled) =>
          void act(
            () => setEnabled({ environmentId, input: { id: task.id, enabled } }),
            gt`Could not change the automation`,
          )
        }
      />
    </li>
  );
}

function AddAutomationForm({ bot, onDone }: { readonly bot: Bot; readonly onDone: () => void }) {
  const gt = useGT();
  const id = useId();
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("daily");
  const [hours, setHours] = useState("3");
  const [time, setTime] = useState("08:00");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const repeatLabels: Record<Repeat, string> = {
    hours: gt({ context: "how often an automation runs" })`Every few hours`,
    daily: gt({ context: "how often an automation runs" })`Every day`,
    weekdays: gt({ context: "how often an automation runs" })`Monday to Friday`,
  };

  const save = async () => {
    const everyHours = Number(hours);
    const schedule: ScheduledTaskUpsertInput["schedule"] | null =
      repeat === "hours"
        ? Number.isFinite(everyHours) && everyHours > 0
          ? { type: "interval", everyMs: Math.round(everyHours * HOUR_MS) }
          : null
        : /^\d{2}:\d{2}$/.test(time)
          ? {
              type: "fixed_time",
              timeOfDay: time,
              ...(repeat === "weekdays" ? { weekdays: [1, 2, 3, 4, 5] } : {}),
            }
          : null;
    const modelSelection = botModelSelection(bot);
    if (!title.trim() || !prompt.trim()) return setError(gt`Enter a name and what to do.`);
    if (schedule === null) return setError(gt`Enter when it should run.`);
    if (modelSelection === null) return setError(gt`Choose the bot's model in Settings first.`);
    setError(null);
    setSaving(true);
    try {
      await addBotAutomation(bot, modelSelection, {
        title: title.trim(),
        prompt: prompt.trim(),
        schedule,
        enabled: true,
      });
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
    }
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-3 rounded-xl border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-title`}>
          <T context="name of an automation">Name</T>
        </Label>
        <Input
          id={`${id}-title`}
          value={title}
          disabled={saving}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-prompt`}>
          <T>What the bot should do each run</T>
        </Label>
        <Textarea
          id={`${id}-prompt`}
          rows={3}
          value={prompt}
          disabled={saving}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={`${id}-repeat`}>
            <T context="how often an automation runs">Repeats</T>
          </Label>
          <Select
            value={repeat}
            items={repeatLabels}
            disabled={saving}
            onValueChange={(value) => {
              const picked = REPEATS.find((candidate) => candidate === value);
              if (picked) setRepeat(picked);
            }}
          >
            <SelectTrigger id={`${id}-repeat`} className="min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {REPEATS.map((candidate) => (
                <SelectItem key={candidate} value={candidate}>
                  {repeatLabels[candidate]}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        {repeat === "hours" ? (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-hours`}>
              <T>Hours between runs</T>
            </Label>
            <Input
              id={`${id}-hours`}
              type="number"
              min={1}
              step={1}
              value={hours}
              disabled={saving}
              onChange={(event) => setHours(event.target.value)}
            />
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-time`}>
              <T>Time, on the bot's machine</T>
            </Label>
            <Input
              id={`${id}-time`}
              type="time"
              value={time}
              disabled={saving}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onDone}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          <T>Add automation</T>
        </Button>
      </div>
    </form>
  );
}

/** A bot's scheduled tasks: each runs in its chat, on the bot's own machine. */
export function BotAutomationsTab({ view }: { readonly view: BotView }) {
  const { bot } = view;
  const automations = useBotAutomations(bot);
  const connected = useEnvironmentConnectedWithConfig(bot.environmentId);
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-muted-foreground text-sm">
        {bot.chatThreadId === null ? (
          <T>Each run starts a new session in the bot's folder, on its own machine.</T>
        ) : (
          <T>
            Each run posts in the bot's chat and starts from its current instructions and memory.
            Runs happen on the bot's own machine.
          </T>
        )}
      </p>
      {!connected ? (
        <p className="py-6 text-center text-muted-foreground text-sm">
          <T>The bot's machine is not connected, so its automations cannot be shown.</T>
        </p>
      ) : automations.error !== null ? (
        <p role="alert" className="py-6 text-center text-destructive text-sm">
          {automations.error}
        </p>
      ) : automations.tasks.length === 0 ? (
        automations.isPending ? (
          <div className="flex justify-center py-6">
            <Spinner className="size-4" />
          </div>
        ) : (
          <p className="py-6 text-center text-muted-foreground text-sm">
            <T>No automations yet.</T>
          </p>
        )
      ) : (
        <ul className="divide-y rounded-xl border">
          {automations.tasks.map((task) => (
            <AutomationRow
              key={task.id}
              bot={bot}
              task={task}
              timeZone={automations.timeZone}
              disabled={!connected}
            />
          ))}
        </ul>
      )}
      {adding ? (
        <AddAutomationForm bot={bot} onDone={() => setAdding(false)} />
      ) : (
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!connected}
            onClick={() => setAdding(true)}
          >
            <PlusIcon />
            <T>Add automation</T>
          </Button>
          <span className="min-w-0 truncate text-muted-foreground text-xs">
            <T>or ask the bot in its chat</T>
          </span>
        </div>
      )}
    </div>
  );
}
