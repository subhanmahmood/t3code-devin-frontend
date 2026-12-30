import { useGT } from "gt-react";
import { CalendarClockIcon, CircleDashedIcon, ListFilterIcon, BotIcon, XIcon } from "lucide-react";

import { useBotsStore } from "../../bots/botsStore";
import { useSidebarThreadFilterStore } from "../../sidebarThreadFilterStore";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SessionStatusGlyph, type SessionGlyphState } from "../shell/SessionStatusGlyph";
import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import {
  SIDEBAR_PULL_REQUEST_FILTERS,
  SIDEBAR_STATUS_FILTERS,
  SIDEBAR_UPDATED_FILTERS,
  sidebarThreadFilterCount,
  type SidebarPullRequestFilter,
  type SidebarStatusFilter,
  type SidebarUpdatedFilter,
} from "./sidebarThreadFilter";
import type { SidebarProviderEntry } from "./SidebarThreadRow";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";

export interface SidebarAgentFilterOption {
  /** The provider driver kind the filter matches. */
  readonly kind: string;
  readonly entry: SidebarProviderEntry;
}

const STATUS_GLYPH: Record<SidebarStatusFilter, SessionGlyphState> = {
  attention: "attention",
  working: "working",
  unread: "done",
  failed: "failed",
  idle: "idle",
};

function useFilterLabels() {
  const gt = useGT();
  const status: Record<SidebarStatusFilter, string> = {
    attention: gt({ context: "session filter status" })`Needs you`,
    working: gt({ context: "session filter status" })`Working`,
    unread: gt({ context: "session filter status: finished and not opened yet" })`Unread`,
    failed: gt({ context: "session filter status" })`Failed`,
    idle: gt({ context: "session filter status" })`Idle`,
  };
  const updated: Record<SidebarUpdatedFilter, string> = {
    any: gt`Any time`,
    day: gt`Last 24 hours`,
    week: gt`Last 7 days`,
    month: gt`Last 30 days`,
  };
  const pullRequest: Record<SidebarPullRequestFilter, string> = {
    any: gt({ context: "pull request filter" })`Any`,
    with: gt`Has a pull request`,
    without: gt`No pull request`,
  };
  return { status, updated, pullRequest };
}

function AgentIcon({ entry }: { entry: SidebarProviderEntry }) {
  return (
    <ProviderInstanceIcon
      driverKind={entry.driverKind}
      displayName={entry.displayName}
      accentColor={entry.accentColor}
      acpRegistryAgentId={entry.acpRegistryAgentId}
      acpRegistryIconUrl={entry.acpRegistryIconUrl}
      size="compact"
      iconClassName="size-3.5"
    />
  );
}

export function SidebarThreadFilterMenu({
  agentOptions,
}: {
  agentOptions: ReadonlyArray<SidebarAgentFilterOption>;
}) {
  const gt = useGT();
  const labels = useFilterLabels();
  const filter = useSidebarThreadFilterStore((state) => state.filter);
  const store = useSidebarThreadFilterStore.getState;
  const count = sidebarThreadFilterCount(filter);
  const hasBots = useBotsStore((state) => state.bots.length > 0);
  const showBotSessions = useBotsStore((state) => state.prefs.showInMainSidebar);

  return (
    <Menu>
      <MenuTrigger
        render={
          <SidebarHeaderIconButton
            label={count > 0 ? gt`Filter: ${{ count }} active` : gt`Filter`}
          />
        }
      >
        <ListFilterIcon />
        {count > 0 ? (
          <span
            aria-hidden
            className="absolute top-1 right-1 size-1.5 rounded-full bg-info-foreground"
          />
        ) : null}
      </MenuTrigger>
      <MenuPopup align="start" side="bottom" className="w-56">
        <MenuGroup>
          <MenuGroupLabel>{gt`Filter sessions`}</MenuGroupLabel>
          <MenuSub>
            <MenuSubTrigger>
              <CircleDashedIcon />
              <span className="min-w-0 flex-1 truncate">{gt`Status`}</span>
              {filter.statuses.length > 0 ? (
                <span className="text-muted-foreground text-xs tabular-nums">
                  {filter.statuses.length}
                </span>
              ) : null}
            </MenuSubTrigger>
            <MenuSubPopup>
              {SIDEBAR_STATUS_FILTERS.map((status) => (
                <MenuCheckboxItem
                  key={status}
                  checked={filter.statuses.includes(status)}
                  onCheckedChange={() => store().toggleStatus(status)}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <SessionStatusGlyph state={STATUS_GLYPH[status]} />
                    {labels.status[status]}
                  </span>
                </MenuCheckboxItem>
              ))}
            </MenuSubPopup>
          </MenuSub>
          {agentOptions.length > 1 || filter.agents.length > 0 ? (
            <MenuSub>
              <MenuSubTrigger>
                <BotIcon />
                <span className="min-w-0 flex-1 truncate">{gt`Agent`}</span>
                {filter.agents.length > 0 ? (
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {filter.agents.length}
                  </span>
                ) : null}
              </MenuSubTrigger>
              <MenuSubPopup>
                {agentOptions.map((option) => (
                  <MenuCheckboxItem
                    key={option.kind}
                    checked={filter.agents.includes(option.kind)}
                    onCheckedChange={() => store().toggleAgent(option.kind)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AgentIcon entry={option.entry} />
                      <span className="truncate">{option.entry.displayName}</span>
                    </span>
                  </MenuCheckboxItem>
                ))}
              </MenuSubPopup>
            </MenuSub>
          ) : null}
          <MenuSub>
            <MenuSubTrigger>
              <CalendarClockIcon />
              <span className="min-w-0 flex-1 truncate">{gt`Updated`}</span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={filter.updated}
                onValueChange={(value) => store().setUpdated(value as SidebarUpdatedFilter)}
              >
                {SIDEBAR_UPDATED_FILTERS.map((updated) => (
                  <MenuRadioItem key={updated} value={updated}>
                    {labels.updated[updated]}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
          <MenuSub>
            <MenuSubTrigger>
              <PullRequestGlyph.pullRequest />
              <span className="min-w-0 flex-1 truncate">{gt`Pull request`}</span>
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuRadioGroup
                value={filter.pullRequest}
                onValueChange={(value) => store().setPullRequest(value as SidebarPullRequestFilter)}
              >
                {SIDEBAR_PULL_REQUEST_FILTERS.map((pullRequest) => (
                  <MenuRadioItem key={pullRequest} value={pullRequest}>
                    {labels.pullRequest[pullRequest]}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuSubPopup>
          </MenuSub>
        </MenuGroup>
        {hasBots ? (
          <>
            <MenuSeparator />
            <MenuCheckboxItem
              checked={showBotSessions}
              onCheckedChange={(checked) =>
                useBotsStore.getState().updatePrefs({ showInMainSidebar: checked })
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                <BotIcon />
                {gt`Show bot sessions`}
              </span>
            </MenuCheckboxItem>
          </>
        ) : null}
        {count > 0 ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => store().clear()}>
              <XIcon />
              {gt`Clear filters`}
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/** Active filters as chips under the search row, each with its own remove button. */
export function SidebarThreadFilterChips({
  agentOptions,
  hidesAll,
}: {
  agentOptions: ReadonlyArray<SidebarAgentFilterOption>;
  /** Every loaded session is filtered out. */
  hidesAll: boolean;
}) {
  const gt = useGT();
  const labels = useFilterLabels();
  const filter = useSidebarThreadFilterStore((state) => state.filter);
  const store = useSidebarThreadFilterStore.getState;
  if (sidebarThreadFilterCount(filter) === 0) return null;
  const agentName = (kind: string) =>
    agentOptions.find((option) => option.kind === kind)?.entry.displayName ?? kind;
  const chips = [
    filter.statuses.length > 0
      ? {
          key: "statuses" as const,
          name: gt`Status`,
          value: filter.statuses.map((status) => labels.status[status]).join(", "),
        }
      : null,
    filter.agents.length > 0
      ? { key: "agents" as const, name: gt`Agent`, value: filter.agents.map(agentName).join(", ") }
      : null,
    filter.updated === "any"
      ? null
      : { key: "updated" as const, name: gt`Updated`, value: labels.updated[filter.updated] },
    filter.pullRequest === "any"
      ? null
      : {
          key: "pullRequest" as const,
          name: gt`PR`,
          value: labels.pullRequest[filter.pullRequest],
        },
  ].flatMap((chip) => (chip === null ? [] : [chip]));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1 pl-2.5">
        {chips.map((chip) => (
          <span
            key={chip.key}
            className="inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md border border-sidebar-border bg-sidebar-row-hover ps-2 pe-0.5 text-2xs text-sidebar-foreground"
          >
            <span className="shrink-0 text-sidebar-muted-foreground">{chip.name}</span>
            <span className="min-w-0 truncate">{chip.value}</span>
            <Button
              type="button"
              size="icon-micro"
              variant="ghost-muted"
              className="shrink-0"
              aria-label={gt`Remove ${{ filter: chip.name }} filter`}
              onClick={() => store().clear(chip.key)}
            >
              <XIcon className="size-3" />
            </Button>
          </span>
        ))}
        {chips.length > 1 ? (
          <button
            type="button"
            className="h-6 cursor-pointer rounded-md px-1.5 text-2xs text-sidebar-muted-foreground outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => store().clear()}
          >
            {gt`Clear`}
          </button>
        ) : null}
      </div>
      {hidesAll ? (
        <p className="pl-2.5 text-sidebar-muted-foreground text-xs">
          {gt`No sessions match these filters.`}
        </p>
      ) : null}
    </div>
  );
}
