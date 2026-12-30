import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { createModelSelection } from "@t3tools/shared/model";
import { useGT } from "gt-react";

import type { BotTemplateModel } from "../../bots/botTemplates";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { providersIgnoringCheckedAtAtom } from "../../state/server";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

export interface BotModelOption {
  readonly key: string;
  /** With the provider's name when the machine has more than one provider. */
  readonly label: string;
  readonly name: string;
  readonly instanceId: ProviderInstanceId;
  readonly slug: string;
}

const NONE = "none";
const optionKey = (instanceId: string, slug: string) => `${instanceId}\n${slug}`;

/** The models a machine can run now, across its providers. */
export function useBotModelOptions(environmentId: EnvironmentId): ReadonlyArray<BotModelOption> {
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const settings = useEnvironmentSettings(environmentId);
  const entries = providerInstanceEntriesFor(providers, settings, null).filter(
    (entry) => entry.enabled && entry.isAvailable,
  );
  return entries.flatMap((entry) =>
    entry.models
      .filter((model) => model.isLegacy !== true)
      .map((model) => ({
        key: optionKey(entry.instanceId, model.slug),
        label: entries.length > 1 ? `${entry.displayName} · ${model.name}` : model.name,
        name: model.shortName ?? model.name,
        instanceId: entry.instanceId,
        slug: model.slug,
      })),
  );
}

/** A template's model on this machine, or null when no provider here offers it. */
export function templateModelSelection(
  options: ReadonlyArray<BotModelOption>,
  wanted: BotTemplateModel,
): ModelSelection | null {
  const option = options.find((candidate) => candidate.slug === wanted.model);
  if (!option) return null;
  return createModelSelection(
    option.instanceId,
    option.slug,
    wanted.effort ? [{ id: "effort", value: wanted.effort }] : null,
  );
}

export function botModelName(
  options: ReadonlyArray<BotModelOption>,
  selection: ModelSelection | null,
): string | null {
  if (selection === null) return null;
  return (
    options.find((option) => option.key === optionKey(selection.instanceId, selection.model))
      ?.name ?? selection.model
  );
}

export function BotModelSelect({
  id,
  options,
  value,
  onChange,
  noneLabel,
  disabled,
}: {
  readonly id?: string | undefined;
  readonly options: ReadonlyArray<BotModelOption>;
  readonly value: ModelSelection | null;
  readonly onChange: (selection: ModelSelection | null) => void;
  /** Offers “no model” under this label. */
  readonly noneLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
}) {
  const gt = useGT();
  const selectedKey = value === null ? NONE : optionKey(value.instanceId, value.model);
  // A saved model this machine no longer offers stays selectable, under its id.
  const unknown =
    value !== null && !options.some((option) => option.key === selectedKey)
      ? [{ key: selectedKey, label: value.model }]
      : [];
  const rows = [
    // Without a "none" choice, an unset model shows as a prompt that cannot be picked again.
    ...(noneLabel !== undefined || value === null
      ? [{ key: NONE, label: noneLabel ?? gt`Choose a model` }]
      : []),
    ...unknown,
    ...options.map(({ key, label }) => ({ key, label })),
  ];
  return (
    <Select
      value={selectedKey}
      items={Object.fromEntries(rows.map((row) => [row.key, row.label]))}
      disabled={disabled === true}
      onValueChange={(key) => {
        if (key === selectedKey) return;
        if (key === NONE) return onChange(null);
        const option = options.find((candidate) => candidate.key === key);
        // Options such as effort belong to the model they were chosen for.
        if (option) onChange(createModelSelection(option.instanceId, option.slug));
      }}
    >
      <SelectTrigger id={id} className="min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {rows
          .filter((row) => row.key !== NONE || noneLabel !== undefined)
          .map((row) => (
            <SelectItem key={row.key} value={row.key}>
              {row.label}
            </SelectItem>
          ))}
      </SelectPopup>
    </Select>
  );
}
