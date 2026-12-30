import { useGT, useMessages } from "gt-react";

import type { BotConfig } from "../../bots/bots.logic";
import { BOT_ICON_COLORS, BOT_ICON_NAMES } from "../../bots/botTemplates";
import { cn } from "../../lib/utils";
import { PROJECT_ICON_COLORS } from "../../projectIconColors";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { BotAvatar } from "./BotAvatar";

const CHOICE_CLASS_NAME =
  "flex size-7 cursor-pointer items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** The bot's avatar as a button that opens its icon and colour choices. */
export function BotIconPicker({
  icon,
  onChange,
  disabled,
}: {
  readonly icon: BotConfig["icon"];
  readonly onChange: (icon: BotConfig["icon"]) => void;
  readonly disabled?: boolean | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled === true}
        render={
          <button
            type="button"
            aria-label={gt`Change icon`}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-input outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-60 sm:size-8"
          />
        }
      >
        <BotAvatar icon={icon} size="sm" />
      </PopoverTrigger>
      <PopoverPopup align="start" aria-label={gt`Bot icon`}>
        <div className="flex w-56 flex-col gap-3">
          <div role="radiogroup" aria-label={gt`Icon`} className="grid grid-cols-8 gap-0.5">
            {BOT_ICON_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={icon.name === name}
                aria-label={name.replaceAll("-", " ")}
                onClick={() => onChange({ ...icon, name })}
                className={cn(CHOICE_CLASS_NAME, icon.name === name && "bg-accent")}
              >
                <BotAvatar icon={{ ...icon, name }} size="sm" />
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label={gt`Colour`} className="grid grid-cols-9 gap-0.5">
            {BOT_ICON_COLORS.map((color) => {
              const entry = PROJECT_ICON_COLORS.find((candidate) => candidate.value === color);
              return (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={icon.color === color}
                  aria-label={entry ? m(entry.label) : color}
                  onClick={() => onChange({ ...icon, color })}
                  className={cn(CHOICE_CLASS_NAME, "size-6", icon.color === color && "bg-accent")}
                >
                  <span className={cn("size-3.5 rounded-full", entry?.swatchClassName)} />
                </button>
              );
            })}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
