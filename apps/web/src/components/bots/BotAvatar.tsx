import type { ProjectIconOverride } from "@t3tools/contracts/project";
import {
  BanknoteIcon,
  BotIcon,
  BriefcaseIcon,
  CalendarIcon,
  ChartLineIcon,
  ClapperboardIcon,
  GraduationCapIcon,
  MailIcon,
  MegaphoneIcon,
  NotebookPenIcon,
  RocketIcon,
  SearchIcon,
  ShieldCheckIcon,
  LightbulbIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";

import type { BotIconName } from "../../bots/botTemplates";
import { cn } from "../../lib/utils";
import { PROJECT_ICON_COLORS } from "../../projectIconColors";
import { ProjectIconGlyph } from "../ProjectFavicon";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";

const GLYPHS: Record<BotIconName, LucideIcon | typeof PullRequestGlyph.pullRequest> = {
  bot: BotIcon,
  briefcase: BriefcaseIcon,
  rocket: RocketIcon,
  clapperboard: ClapperboardIcon,
  search: SearchIcon,
  "git-pull-request": PullRequestGlyph.pullRequest,
  "shield-check": ShieldCheckIcon,
  calendar: CalendarIcon,
  mail: MailIcon,
  "notebook-pen": NotebookPenIcon,
  "chart-line": ChartLineIcon,
  wrench: WrenchIcon,
  lightbulb: LightbulbIcon,
  megaphone: MegaphoneIcon,
  "graduation-cap": GraduationCapIcon,
  banknote: BanknoteIcon,
};

const SIZES = {
  xs: { box: "size-4 rounded-sm", glyph: "size-2.5" },
  sm: { box: "size-5 rounded-md", glyph: "size-3" },
  md: { box: "size-6 rounded-md", glyph: "size-3.5" },
  lg: { box: "size-9 rounded-lg", glyph: "size-5" },
} as const;

/** A bot's icon on its colour, as the Bots list, headers and cards show it. */
export function BotAvatar({
  icon,
  size = "md",
  className,
}: {
  readonly icon: Extract<ProjectIconOverride, { kind: "lucide" }>;
  readonly size?: keyof typeof SIZES;
  readonly className?: string | undefined;
}) {
  const Glyph = (GLYPHS as Record<string, (typeof GLYPHS)[BotIconName] | undefined>)[icon.name];
  const swatch =
    PROJECT_ICON_COLORS.find((color) => color.value === icon.color)?.swatchClassName ??
    "bg-muted-foreground";
  const { box, glyph } = SIZES[size];
  if (!Glyph) {
    // An icon picked outside the bot picker: its own colour on a neutral square.
    return (
      <span
        aria-hidden
        className={cn("flex shrink-0 items-center justify-center bg-accent", box, className)}
      >
        <ProjectIconGlyph icon={icon} className={glyph} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center text-white", box, swatch, className)}
    >
      <Glyph className={glyph} />
    </span>
  );
}
