import { useAtomValue } from "@effect/atom-react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  ChartNoAxesColumnIcon,
  GiftIcon,
  HouseIcon,
  KeyboardIcon,
  PaletteIcon,
  SearchIcon,
  SettingsIcon,
  WorkflowIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { shortcutLabelForCommand } from "../../keybindings";
import { cn } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { hasMcpFailuresAtom } from "../../state/presentation";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useWrappedUnopened } from "../../state/wrappedNotice";
import { T3Wordmark } from "../T3Wordmark";
import { BotsRailButton } from "../bots/BotsRailButton";
import { useBotsMode } from "../bots/useBots";
import { useBotsStore } from "../../bots/botsStore";
import { DeploysRailButton } from "../deploys/DeploysRailButton";
import { useDeploysConfigStore } from "../../deploys/deploysConfigStore";
import { IssueGlyph } from "../issue/issuePresentation";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { isSidebarUtilityPage, useNavigateToMainApp } from "../sidebar/mainAppLocation";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useWorkflowEnvironmentIds } from "../workflows/useWorkflowEnvironmentIds";

function RailButton({
  label,
  active = false,
  children,
  className,
  ...props
}: {
  readonly label: string;
  readonly active?: boolean;
  readonly children: ReactNode;
} & Omit<ComponentProps<"button">, "aria-label">) {
  return (
    <SharedTooltipTrigger
      side="right"
      label={label}
      render={
        <button
          type="button"
          {...props}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none [-webkit-app-region:no-drag] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&_svg]:size-[1.0625rem]",
            active
              ? "bg-rail-active text-foreground"
              : "text-rail-icon hover:bg-rail-active/70 hover:text-foreground",
            className,
          )}
        />
      }
    >
      {children}
    </SharedTooltipTrigger>
  );
}

/** The icon rail at the window's left edge. Phones keep these links in the sidebar's footer. */
export function AppRail() {
  const gt = useGT();
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const pathname = useLocation({ select: (location) => location.pathname });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const hasMcpFailures = useAtomValue(hasMcpFailuresAtom);
  const isWrappedUnopened = useWrappedUnopened();
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();
  const workflowsAvailable = useWorkflowEnvironmentIds().length > 0;
  const [hiddenEntries] = useHiddenNavigationEntries();
  const showDeploys = useDeploysConfigStore((state) => state.config.showInRail);

  const onUtilityPage = isSidebarUtilityPage(pathname);
  const onSettings = pathname.startsWith("/settings");
  const onUsage = pathname.startsWith("/usage");
  const onDeploys = pathname.startsWith("/deploys");
  const onBots = useBotsMode();
  const onHome = !onUtilityPage && !onSettings && !onUsage && !onDeploys && !onBots;
  const paletteShortcut = shortcutLabelForCommand(keybindings, "commandPalette.toggle");
  const appearanceActive = pathname.startsWith("/settings/appearance");
  const shortcutsActive = pathname.startsWith("/settings/keybindings");

  return (
    <nav
      aria-label={gt`Main`}
      data-app-rail=""
      className="drag-region hidden w-(--app-rail-width) shrink-0 flex-col items-center gap-1 pb-2.5 md:flex"
    >
      <Link
        to="/"
        aria-label={gt`T3 Code home`}
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground outline-none [-webkit-app-region:no-drag] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        data-app-rail-brand=""
      >
        <T3Wordmark aria-hidden className="h-[0.8125rem] w-auto" />
      </Link>
      <RailButton
        label={onHome ? gt`New session` : gt({ context: "the home screen" })`Home`}
        active={onHome}
        onClick={() =>
          void (onHome
            ? navigate({ to: "/" })
            : onBots
              ? // The last page outside Bots; the main-app location may itself be a bot's chat.
                navigate({ href: useBotsStore.getState().lastHomeHref ?? "/" })
              : navigateToMainApp())
        }
      >
        <HouseIcon className={cn(onHome && "fill-current/25")} />
      </RailButton>
      <BotsRailButton active={onBots && !onSettings && !onUsage && !onDeploys} />
      <RailButton
        label={
          paletteShortcut
            ? gt`Search (${{ shortcut: paletteShortcut }})`
            : gt({ context: "button that opens search" })`Search`
        }
        onClick={() => openCommandPalette()}
      >
        <SearchIcon />
      </RailButton>
      {pullRequestsSupported && !hiddenEntries.includes("pullRequests") ? (
        <RailButton
          label={gt`Pull requests`}
          active={pathname.startsWith("/pull-requests")}
          onClick={() =>
            void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() })
          }
        >
          <PullRequestGlyph.pullRequest />
        </RailButton>
      ) : null}
      {issuesSupported && !hiddenEntries.includes("issues") ? (
        <RailButton
          label={gt({ context: "sidebar link to the list of issues" })`Issues`}
          active={pathname.startsWith("/issues")}
          onClick={() => void navigate({ to: "/issues", search: readIssueListPreferences() })}
        >
          <IssueGlyph.issue />
        </RailButton>
      ) : null}
      {workflowsAvailable ? (
        <RailButton
          label={gt`Workflows`}
          active={pathname.startsWith("/workflows")}
          onClick={() => void navigate({ to: "/workflows" })}
        >
          <WorkflowIcon />
        </RailButton>
      ) : null}
      {showDeploys ? <DeploysRailButton active={onDeploys} /> : null}
      {!hiddenEntries.includes("usage") ? (
        <>
          <span aria-hidden className="my-1.5 h-px w-5 shrink-0 bg-shell-border" />
          <RailButton
            label={gt`Usage`}
            active={onUsage}
            onClick={() => void navigate({ to: "/usage" })}
          >
            <ChartNoAxesColumnIcon />
          </RailButton>
        </>
      ) : null}
      <div aria-hidden className="min-h-2 flex-1" />
      <RailButton
        label={gt`Wrapped 2026`}
        active={pathname === "/wrapped"}
        className="[@media(max-height:30rem)]:hidden"
        onClick={() => void navigate({ to: "/wrapped" })}
      >
        <GiftIcon />
        {isWrappedUnopened ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-shell"
          />
        ) : null}
      </RailButton>
      <RailButton
        label={gt`Keyboard shortcuts`}
        active={shortcutsActive}
        className="[@media(max-height:30rem)]:hidden"
        onClick={() => void navigate({ to: "/settings/keybindings" })}
      >
        <KeyboardIcon />
      </RailButton>
      <RailButton
        label={gt`Appearance`}
        active={appearanceActive}
        className="[@media(max-height:30rem)]:hidden"
        onClick={() => void navigate({ to: "/settings/appearance" })}
      >
        <PaletteIcon />
      </RailButton>
      <RailButton
        label={gt`Settings`}
        active={onSettings && !appearanceActive && !shortcutsActive}
        onClick={() => void navigate({ to: "/settings" })}
      >
        <SettingsIcon />
        {hasMcpFailures ? (
          <span
            aria-hidden
            className="absolute right-1.5 top-1.5 size-2 rounded-full bg-warning ring-2 ring-shell"
          />
        ) : null}
      </RailButton>
    </nav>
  );
}
