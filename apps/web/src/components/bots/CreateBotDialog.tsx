import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useId, useState } from "react";

import { createBot, type CreateBotStep } from "../../bots/botActions";
import {
  botHomeFolder,
  botLocationKey,
  slugifyBotName,
  type BotConfig,
} from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { BOT_TEMPLATES, type BotTemplate } from "../../bots/botTemplates";
import { cn } from "../../lib/utils";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { buildThreadRouteParams } from "../../threadRoutes";
import { runtimeModeConfig, runtimeModeOptions } from "../chat/runtimeModeConfig";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { BotAvatar } from "./BotAvatar";
import { BotIconPicker } from "./BotIconPicker";
import {
  BotModelSelect,
  botModelName,
  templateModelSelection,
  useBotModelOptions,
} from "./BotModelSelect";

const FIELD_CLASS_NAME = "flex min-w-0 flex-col items-stretch gap-1.5";

function TemplateCard({
  template,
  selected,
  onSelect,
}: {
  readonly template: BotTemplate;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const m = useMessages();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "flex min-w-0 cursor-pointer flex-col gap-1 rounded-lg border p-2.5 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected ? "border-foreground" : "border-border",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <BotAvatar icon={{ kind: "lucide", ...template.icon }} size="sm" />
        <span className="truncate font-semibold text-sm">{template.name}</span>
      </span>
      <span className="text-muted-foreground text-xs">{m(template.summary)}</span>
    </button>
  );
}

function CreateBotForm({
  environmentId,
  environments,
  onEnvironmentChange,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly environments: ReadonlyArray<{ environmentId: EnvironmentId; label: string }>;
  readonly onEnvironmentChange: (environmentId: EnvironmentId) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const id = useId();
  const navigate = useNavigate();
  const bots = useBotsStore((state) => state.bots);
  const botsRoot = useBotsStore((state) => state.prefs.botsRoot);
  const modelOptions = useBotModelOptions(environmentId);

  const [templateId, setTemplateId] = useState(BOT_TEMPLATES[0]!.id);
  // What the user typed or picked; null leaves the template's value in place.
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [roleEdit, setRoleEdit] = useState<string | null>(null);
  const [iconEdit, setIconEdit] = useState<BotConfig["icon"] | null>(null);
  const [folderEdit, setFolderEdit] = useState<string | null>(null);
  const [modelEdit, setModelEdit] = useState<ModelSelection | null>(null);
  const [childModelEdit, setChildModelEdit] = useState<ModelSelection | null | undefined>(
    undefined,
  );
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("full-access");
  const [withAutomations, setWithAutomations] = useState(true);
  const [step, setStep] = useState<CreateBotStep | null>(null);
  const [error, setError] = useState<string | null>(null);

  const template = BOT_TEMPLATES.find((candidate) => candidate.id === templateId)!;
  const blank = template.id === "blank";
  const name = nameEdit ?? (blank ? "" : template.name);
  const role = roleEdit ?? template.role;
  const icon: BotConfig["icon"] = iconEdit ?? { kind: "lucide", ...template.icon };
  const slug = slugifyBotName(name);
  const folder = folderEdit ?? (slug ? botHomeFolder(botsRoot, slug) : "");
  const model =
    modelEdit ??
    templateModelSelection(modelOptions, template.model) ??
    (modelOptions[0]
      ? templateModelSelection(modelOptions, { model: modelOptions[0].slug })
      : null);
  const childModel =
    childModelEdit === undefined
      ? templateModelSelection(modelOptions, template.childModel)
      : childModelEdit;
  const taken = slug.length > 0 && bots.some((bot) => bot.id === slug);
  const busy = step !== null;
  const problem =
    name.trim().length === 0
      ? gt`Give the bot a name.`
      : slug.length === 0
        ? gt`Use at least one letter or number in the name.`
        : taken
          ? gt`A bot named ${{ name: name.trim() }} already exists.`
          : folder.trim().length === 0
            ? gt`Choose a home folder.`
            : model === null
              ? gt`This machine has no model to run the bot on.`
              : null;

  const stepLabel: Record<CreateBotStep, string> = {
    project: gt`Creating the project…`,
    files: gt`Writing the bot's files…`,
    chat: gt`Starting the chat…`,
    automations: gt`Adding automations…`,
  };

  const submit = async () => {
    if (problem !== null || model === null) {
      setError(problem);
      return;
    }
    setError(null);
    setStep("project");
    try {
      const result = await createBot(
        {
          environmentId,
          id: slug,
          name: name.trim(),
          role: role.trim(),
          icon,
          template,
          folder: folder.trim(),
          model,
          childModel,
          childModelLabel: botModelName(modelOptions, childModel),
          runtimeMode,
          withAutomations,
        },
        setStep,
      );
      if (result.adopted) {
        toastManager.add({
          type: "info",
          title: gt`That folder already held a bot`,
          description: gt`It was added as it is. Its files were not changed.`,
        });
      } else if (result.chatError !== null) {
        toastManager.add({
          type: "error",
          title: gt`The bot was created, but its chat did not start`,
          description: result.chatError,
        });
      } else if (result.automationsFailed > 0) {
        toastManager.add({
          type: "error",
          title: gt`Some automations could not be added`,
          description: gt`Add them from the bot's Automations tab.`,
        });
      }
      onClose();
      if (result.chatThreadId !== null) {
        await navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, result.chatThreadId)),
        });
      } else {
        await navigate({
          to: "/bots",
          search: { bot: botLocationKey(result), tab: "sessions" },
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStep(null);
    }
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          <T>Create bot</T>
        </DialogTitle>
        <DialogDescription>
          <T>
            A bot is a folder with instructions, memory and a chat. Its sessions stay in the Bots
            section.
          </T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <div
            role="radiogroup"
            aria-label={gt`Template`}
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          >
            {BOT_TEMPLATES.map((candidate) => (
              <TemplateCard
                key={candidate.id}
                template={candidate}
                selected={candidate.id === templateId}
                onSelect={() => {
                  setTemplateId(candidate.id);
                  setError(null);
                }}
              />
            ))}
          </div>

          <div className={FIELD_CLASS_NAME}>
            <Label htmlFor={`${id}-name`}>
              <T>Name and icon</T>
            </Label>
            <div className="flex min-w-0 items-center gap-2">
              <BotIconPicker icon={icon} onChange={setIconEdit} disabled={busy} />
              <Input
                id={`${id}-name`}
                value={name}
                disabled={busy}
                placeholder={gt`Chief of Staff`}
                onChange={(event) => {
                  setNameEdit(event.target.value);
                  setError(null);
                }}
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
              disabled={busy}
              onChange={(event) => setRoleEdit(event.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className={FIELD_CLASS_NAME}>
              <Label htmlFor={`${id}-machine`}>
                <T>Runs on</T>
              </Label>
              <Select
                value={environmentId}
                items={Object.fromEntries(
                  environments.map((environment) => [environment.environmentId, environment.label]),
                )}
                disabled={busy}
                onValueChange={(value) => {
                  const next = environments.find(
                    (environment) => environment.environmentId === value,
                  );
                  if (!next) return;
                  // Models are per machine; the template's are looked up again there.
                  setModelEdit(null);
                  setChildModelEdit(undefined);
                  onEnvironmentChange(next.environmentId);
                }}
              >
                <SelectTrigger id={`${id}-machine`} className="min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {environments.map((environment) => (
                    <SelectItem key={environment.environmentId} value={environment.environmentId}>
                      {environment.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className={FIELD_CLASS_NAME}>
              <Label htmlFor={`${id}-folder`}>
                <T>Home folder</T>
              </Label>
              <Input
                id={`${id}-folder`}
                value={folder}
                disabled={busy}
                onChange={(event) => setFolderEdit(event.target.value)}
              />
            </div>
            <div className={FIELD_CLASS_NAME}>
              <Label htmlFor={`${id}-model`}>
                <T>Bot model</T>
              </Label>
              <BotModelSelect
                id={`${id}-model`}
                options={modelOptions}
                value={model}
                disabled={busy}
                onChange={setModelEdit}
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
                disabled={busy}
                noneLabel={gt`Same as the bot`}
                onChange={setChildModelEdit}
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
                disabled={busy}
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
            {runtimeMode === "full-access" ? (
              <T>
                Full access lets scheduled runs finish without waiting for approval. The template's
                deny rules still apply.
              </T>
            ) : (
              <T>A scheduled run that needs approval waits until you answer it.</T>
            )}
          </p>

          {template.automations.length > 0 ? (
            <div className="flex min-w-0 items-center justify-between gap-3">
              <span className="flex min-w-0 flex-col gap-1">
                <span className="font-medium text-sm">
                  {template.automations.length === 1
                    ? gt`Add 1 suggested automation`
                    : gt`Add ${{ count: template.automations.length }} suggested automations`}
                </span>
                <span className="font-normal text-muted-foreground text-xs">
                  {template.automations.map((automation) => automation.name).join(" · ")}.{" "}
                  <T>They start switched off.</T>
                </span>
              </span>
              <Switch
                aria-label={gt`Add the suggested automations`}
                checked={withAutomations}
                disabled={busy}
                onCheckedChange={setWithAutomations}
              />
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground text-xs sm:mr-auto">
          {step !== null ? (
            <>
              <Spinner className="size-3.5" />
              {stepLabel[step]}
            </>
          ) : null}
        </span>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" disabled={busy}>
          <T>Create</T>
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreateBotDialog() {
  const setOpen = useBotsStore((state) => state.setCreateDialogOpen);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const connected = useEnvironments()
    .environments.filter(
      (environment) =>
        environment.connection.phase === "connected" && environment.serverConfig !== null,
    )
    .map(({ environmentId, label }) => ({ environmentId, label }));
  const [picked, setPicked] = useState<EnvironmentId | null>(null);
  const environmentId =
    connected.find((environment) => environment.environmentId === picked)?.environmentId ??
    connected.find((environment) => environment.environmentId === primaryEnvironmentId)
      ?.environmentId ??
    connected[0]?.environmentId ??
    null;
  const close = () => setOpen(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        {environmentId === null ? (
          <>
            <DialogHeader>
              <DialogTitle>
                <T>Create bot</T>
              </DialogTitle>
              <DialogDescription>
                <T>No machine is connected. Connect one, then create the bot.</T>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                <T>Close</T>
              </Button>
            </DialogFooter>
          </>
        ) : (
          <CreateBotForm
            environmentId={environmentId}
            environments={connected}
            onEnvironmentChange={setPicked}
            onClose={close}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}
