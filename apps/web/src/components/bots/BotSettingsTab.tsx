import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { T, useGT, useMessages } from "gt-react";
import { useId, useState } from "react";

import { updateBot } from "../../bots/botActions";
import type { Bot, BotConfig, BotLocation, BotView } from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { useEnvironmentLabel } from "../../state/environments";
import { runtimeModeConfig, runtimeModeOptions } from "../chat/runtimeModeConfig";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { BotIconPicker } from "./BotIconPicker";
import { BotModelSelect, useBotModelOptions } from "./BotModelSelect";

const FIELD_CLASS_NAME = "flex min-w-0 flex-col items-stretch gap-1.5";

function FolderRow({ location, host }: { readonly location: BotLocation; readonly host: boolean }) {
  const machine = useEnvironmentLabel(location.environmentId);
  return (
    <li className="flex min-w-0 items-center gap-3 px-3 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-mono text-sm">{location.workspaceRoot}</span>
        <span className="truncate text-muted-foreground text-xs">
          {machine}
          {host ? <T> · chat and automations run here</T> : <T> · mirror</T>}
        </span>
      </span>
    </li>
  );
}

function sameModel(a: ModelSelection | null, b: ModelSelection | null) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function BotSettingsForm({ bot }: { readonly bot: Bot }) {
  const gt = useGT();
  const m = useMessages();
  const id = useId();
  const modelOptions = useBotModelOptions(bot.environmentId);
  const [name, setName] = useState(bot.name);
  const [role, setRole] = useState(bot.role);
  const [icon, setIcon] = useState<BotConfig["icon"]>(bot.icon);
  const [model, setModel] = useState<ModelSelection | null>(bot.model);
  const [childModel, setChildModel] = useState<ModelSelection | null>(bot.childModel);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>(bot.runtimeMode);
  const [saving, setSaving] = useState(false);

  const patch = {
    ...(name.trim() !== bot.name && name.trim() ? { name: name.trim() } : {}),
    ...(role.trim() !== bot.role ? { role: role.trim() } : {}),
    ...(icon.name !== bot.icon.name || icon.color !== bot.icon.color ? { icon } : {}),
    ...(sameModel(model, bot.model) ? {} : { model }),
    ...(sameModel(childModel, bot.childModel) ? {} : { childModel }),
    ...(runtimeMode !== bot.runtimeMode ? { runtimeMode } : {}),
  };
  const changed = Object.keys(patch).length > 0;

  const run = async (change: Parameters<typeof updateBot>[1], done: string) => {
    setSaving(true);
    try {
      await updateBot(bot, change);
      toastManager.add({ type: "success", title: done });
    } catch (cause) {
      toastManager.add({
        type: "error",
        title: gt`Could not save the bot`,
        description: cause instanceof Error ? cause.message : String(cause),
      });
    }
    setSaving(false);
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) void run(patch, gt`Saved`);
      }}
    >
      <div className={FIELD_CLASS_NAME}>
        <Label htmlFor={`${id}-name`}>
          <T>Name and icon</T>
        </Label>
        <div className="flex min-w-0 items-center gap-2">
          <BotIconPicker icon={icon} onChange={setIcon} disabled={saving} />
          <Input
            id={`${id}-name`}
            value={name}
            disabled={saving}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      <div className={FIELD_CLASS_NAME}>
        <Label htmlFor={`${id}-role`}>
          <T>What it does, in one line</T>
        </Label>
        <Input
          id={`${id}-role`}
          value={role}
          disabled={saving}
          onChange={(event) => setRole(event.target.value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={FIELD_CLASS_NAME}>
          <Label htmlFor={`${id}-model`}>
            <T>Bot model</T>
          </Label>
          <BotModelSelect
            id={`${id}-model`}
            options={modelOptions}
            value={model}
            disabled={saving}
            onChange={setModel}
          />
        </div>
        <div className={FIELD_CLASS_NAME}>
          <Label htmlFor={`${id}-child-model`}>
            <T>Model for sessions it starts</T>
          </Label>
          <BotModelSelect
            id={`${id}-child-model`}
            options={modelOptions}
            value={childModel}
            disabled={saving}
            noneLabel={gt`Same as the bot`}
            onChange={setChildModel}
          />
        </div>
        <div className={FIELD_CLASS_NAME}>
          <Label htmlFor={`${id}-mode`}>
            <T>Permissions</T>
          </Label>
          <Select
            value={runtimeMode}
            items={Object.fromEntries(
              runtimeModeOptions.map((mode) => [mode, m(runtimeModeConfig[mode].label)]),
            )}
            disabled={saving}
            onValueChange={(value) => {
              const next = runtimeModeOptions.find((mode) => mode === value);
              if (next) setRuntimeMode(next);
            }}
          >
            <SelectTrigger id={`${id}-mode`} className="min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {runtimeModeOptions.map((mode) => (
                <SelectItem key={mode} value={mode}>
                  {m(runtimeModeConfig[mode].label)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        <T>
          The model and permissions apply to the bot's new sessions and to automations added from
          now on. The model for sessions it starts is a note in its settings; to change what the bot
          is told, edit its instructions on the Memory tab.
        </T>
      </p>
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={saving || !changed}>
          <T>Save</T>
        </Button>
        <span className="flex-1" />
        <Button
          type="button"
          size="sm"
          variant={bot.archived ? "outline" : "destructive-outline"}
          disabled={saving}
          onClick={() =>
            void run(
              { archived: !bot.archived },
              bot.archived ? gt`Bot restored` : gt`Bot archived`,
            )
          }
        >
          {bot.archived ? <T>Restore bot</T> : <T>Archive bot</T>}
        </Button>
      </div>
    </form>
  );
}

/** A bot's name, models and permissions, where its folder is, and the Bots section's own options. */
export function BotSettingsTab({ view }: { readonly view: BotView }) {
  const gt = useGT();
  const { bot } = view;
  const showInMainSidebar = useBotsStore((state) => state.prefs.showInMainSidebar);
  const updatePrefs = useBotsStore((state) => state.updatePrefs);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* Keyed so the fields start again from the saved values after a save or a sync. */}
      <BotSettingsForm
        key={`${bot.key}:${bot.name}:${bot.role}:${bot.icon.name}:${bot.icon.color}:${bot.runtimeMode}`}
        bot={bot}
      />
      <section className="flex min-w-0 flex-col gap-1.5">
        <h2 className="font-semibold text-sm">
          <T>Folder</T>
        </h2>
        <ul className="divide-y rounded-xl border">
          <FolderRow location={bot} host />
          {bot.mirrors.map((mirror) => (
            <FolderRow
              key={`${mirror.environmentId}:${mirror.projectId}`}
              location={mirror}
              host={false}
            />
          ))}
        </ul>
        <p className="text-muted-foreground text-xs">
          <T>
            To use the bot from another machine, make this folder a git repository with a private
            remote, clone it there, and add the clone as a project. The hooks in the folder then
            keep the copies in step.
          </T>
        </p>
      </section>
      <section className="flex min-w-0 flex-col gap-1.5">
        <h2 className="font-semibold text-sm">
          <T>All bots</T>
        </h2>
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
          <span className="flex min-w-0 flex-col gap-1">
            <span className="font-medium text-sm">
              <T>Show bot sessions in the main session list</T>
            </span>
            <span className="font-normal text-muted-foreground text-xs">
              <T>Off by default: bot sessions stay in the Bots section.</T>
            </span>
          </span>
          <Switch
            aria-label={gt`Show bot sessions in the main session list`}
            checked={showInMainSidebar}
            onCheckedChange={(checked) => updatePrefs({ showInMainSidebar: checked })}
          />
        </div>
      </section>
    </div>
  );
}
