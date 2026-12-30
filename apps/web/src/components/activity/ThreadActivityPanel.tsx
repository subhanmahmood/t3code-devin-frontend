import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { msg, useGT, useMessages, type Msg } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CircleDashedIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { useIncrementalTimelineEntries } from "~/hooks/useIncrementalTimelineEntries";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";
import { useQuietThreadProjection, useTimelineVisibleTurnItems } from "~/state/entities";
import { textDirection } from "~/textDirection";
import { formatShortTimestamp } from "~/timestampFormat";
import {
  findLatestTaskList,
  workEntryDisplayIndicatesToolFailure,
  type TaskListPlan,
  type WorkLogEntry,
} from "../../session-logic";
import { workEntryDisplayLabel } from "../chat/MessagesTimeline.logic";
import { ToolActivityIconView } from "../chat/TimelineToolActivityIcon";
import { workEntryIconName } from "@t3tools/client-runtime/work-log/entry-icon";
import { V2ItemInspector } from "../chat/V2ItemInspector";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import {
  ACTIVITY_FILTERS,
  activityDurationMs,
  countActivity,
  filterThreadActivity,
  groupThreadActivity,
  type ActivityFilter,
  type ActivityGroup,
  type ActivityRow,
} from "./threadActivity.logic";

const FILTER_LABELS: Record<ActivityFilter, string | Msg> = {
  shell: msg({ context: "filter: terminal commands the agent ran" })`Shell`,
  edits: msg({ context: "filter: files the agent changed" })`Edits`,
  reads: msg({ context: "filter: files read and searches" })`Reads`,
  thoughts: msg({ context: "filter: the agent's reasoning" })`Thoughts`,
  agents: msg({ context: "filter: subagents and threads the agent started" })`Agents`,
  other: msg({ context: "filter: everything else" })`Other`,
};

const NO_OPTIMISTIC_MESSAGES: ReadonlyArray<never> = [];

/** Everything the agent did in a session as one searchable list, with its plan on top. */
export function ThreadActivityPanel({
  threadRef,
  cwd,
  workspaceRoot,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly workspaceRoot: string | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const visibleTurnItems = useTimelineVisibleTurnItems(threadRef);
  const entries = useIncrementalTimelineEntries(`activity:${scopedThreadKey(threadRef)}`, {
    visibleTurnItems,
    optimisticMessages: NO_OPTIMISTIC_MESSAGES,
    ...(projection === null
      ? {}
      : { attempts: projection.attempts, nodes: projection.nodes, plans: projection.plans }),
  });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ActivityFilter | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRepeat, setSelectedRepeat] = useState<number | null>(null);
  // Messages the user folded or unfolded; the rest follow the default below.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);

  const groups = groupThreadActivity(entries, (entry) =>
    workEntryDisplayLabel(entry, workspaceRoot, m),
  );
  const counts = countActivity(groups);
  const total = ACTIVITY_FILTERS.reduce((sum, kind) => sum + counts[kind], 0);
  const shown = filterThreadActivity(groups, filter, query);
  const filtering = filter !== null || query.trim() !== "";
  const rows = shown.flatMap((group) => group.rows);
  const selectedIndex = rows.findIndex((row) => row.id === selectedId);
  const selected = rows[selectedIndex];
  const taskList = findLatestTaskList(projection);

  const isOpen = (group: ActivityGroup, index: number) => {
    if (filtering) return true;
    const openByDefault = index >= shown.length - 2;
    return toggled.has(group.id) ? !openByDefault : openByDefault;
  };
  const select = (row: ActivityRow | undefined) => {
    setSelectedId(row?.id ?? null);
    setSelectedRepeat(null);
  };
  const step = (offset: number) => {
    const next = rows[selectedIndex + offset];
    if (!next) return;
    select(next);
    listRef.current
      ?.querySelector(`[data-activity-row="${CSS.escape(next.id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 px-3 pt-3 pb-2">
        <Input
          type="search"
          size="sm"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={gt`Search activity`}
          aria-label={gt`Search activity`}
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label={gt`Show`}>
          <FilterChip
            label={gt({ context: "filter: no filter" })`All`}
            count={total}
            active={filter === null}
            onClick={() => setFilter(null)}
          />
          {ACTIVITY_FILTERS.filter((kind) => counts[kind] > 0 || kind === filter).map((kind) => (
            <FilterChip
              key={kind}
              label={m(FILTER_LABELS[kind])}
              count={counts[kind]}
              active={filter === kind}
              onClick={() => setFilter(filter === kind ? null : kind)}
            />
          ))}
        </div>
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {taskList && !filtering ? <ActivityPlan plan={taskList} /> : null}
        {rows.length === 0 ? (
          <Empty size="compact">
            <EmptyHeader>
              <EmptyTitle>{filtering ? gt`Nothing matches` : gt`No activity yet`}</EmptyTitle>
              <EmptyDescription>
                {filtering
                  ? gt`Try another word or filter.`
                  : gt`Commands, edits and thoughts show here as the agent works.`}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          shown.map((group, index) =>
            group.rows.length === 0 ? null : (
              <section key={group.id} className="pb-2">
                <button
                  type="button"
                  aria-expanded={isOpen(group, index)}
                  disabled={filtering}
                  onClick={() =>
                    setToggled((current) => {
                      const next = new Set(current);
                      if (!next.delete(group.id)) next.add(group.id);
                      return next;
                    })
                  }
                  className="sticky top-0 z-1 flex h-8 w-full min-w-0 cursor-pointer items-center gap-1.5 bg-background text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
                >
                  {isOpen(group, index) ? (
                    <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
                  ) : (
                    <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
                  )}
                  <span
                    className="min-w-0 flex-1 truncate font-medium"
                    dir={textDirection(group.message ?? "")}
                  >
                    {group.message || gt`Before the first message`}
                  </span>
                  <span className="shrink-0 text-secondary-label text-xs tabular-nums">
                    {group.createdAt
                      ? formatShortTimestamp(group.createdAt, timestampFormat)
                      : group.rows.length}
                  </span>
                </button>
                {isOpen(group, index) ? (
                  <ul className="ms-1.5 flex flex-col border-border border-s ps-2">
                    {group.rows.map((row) => (
                      <ActivityListRow
                        key={row.id}
                        row={row}
                        selected={row.id === selected?.id}
                        onSelect={() => select(row.id === selected?.id ? undefined : row)}
                      />
                    ))}
                  </ul>
                ) : null}
              </section>
            ),
          )
        )}
      </div>
      {selected ? (
        <ActivityDetails
          key={selected.id}
          row={selected}
          repeat={Math.min(
            selectedRepeat ?? selected.entries.length - 1,
            selected.entries.length - 1,
          )}
          onRepeatChange={setSelectedRepeat}
          threadRef={threadRef}
          cwd={cwd}
          workspaceRoot={workspaceRoot}
          onPrevious={selectedIndex > 0 ? () => step(-1) : undefined}
          onNext={selectedIndex < rows.length - 1 ? () => step(1) : undefined}
          onClose={() => select(undefined)}
        />
      ) : null}
    </div>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
}: {
  readonly label: string;
  readonly count: number;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex h-6 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active
          ? "border-transparent bg-foreground text-background"
          : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {label}
      <span className={cn("tabular-nums", active ? "opacity-70" : "text-secondary-label")}>
        {count}
      </span>
    </button>
  );
}

function ActivityPlan({ plan }: { readonly plan: TaskListPlan }) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(true);
  const done = plan.steps.filter((step) => step.status === "completed").length;
  return (
    <section className="mb-3 rounded-xl border border-border bg-card px-3 py-2">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="tabular-nums">
          {gt`${{ done }} / ${{ total: plan.steps.length }} tasks`}
        </span>
        {expanded ? (
          <ChevronDownIcon aria-hidden className="size-3.5 text-icon-muted" />
        ) : (
          <ChevronRightIcon aria-hidden className="size-3.5 text-icon-muted" />
        )}
      </button>
      {expanded ? (
        <ol className="flex flex-col gap-1.5 pt-1.5 pb-1 text-sm">
          {plan.steps.map((step) => (
            <li key={step.id} className="flex min-w-0 items-start gap-2">
              {step.status === "completed" ? (
                <span
                  role="img"
                  aria-label={gt`Completed`}
                  className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success text-background"
                >
                  <CheckIcon className="size-3 stroke-3" />
                </span>
              ) : step.status === "running" ? (
                <span className="mt-0.5 shrink-0 text-info-foreground">
                  <Spinner size="md" />
                </span>
              ) : (
                <CircleDashedIcon
                  role="img"
                  aria-label={gt({ context: "task step that has not started" })`Pending`}
                  className="mt-0.5 size-4 shrink-0 text-icon-muted"
                />
              )}
              <span
                className={cn("min-w-0", step.status === "pending" && "text-muted-foreground")}
                dir={textDirection(step.text)}
              >
                {step.text}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function ActivityEntryIcon({ entry }: { readonly entry: WorkLogEntry }) {
  if (entry.toolLifecycleStatus === "inProgress") {
    return (
      <span className="shrink-0 text-info-foreground">
        <Spinner size="sm" />
      </span>
    );
  }
  return (
    <ToolActivityIconView
      icon={undefined}
      fallbackName={workEntryIconName(entry)}
      className={cn(
        "size-3.5 shrink-0",
        workEntryDisplayIndicatesToolFailure(entry) ? "text-error-foreground" : "text-icon-muted",
      )}
      muted={false}
    />
  );
}

function ActivityListRow({
  row,
  selected,
  onSelect,
}: {
  readonly row: ActivityRow;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const last = row.entries.at(-1)!;
  const durations = row.entries.flatMap((entry) => activityDurationMs(entry) ?? []);
  const failed = row.entries.some((entry) => workEntryDisplayIndicatesToolFailure(entry));
  return (
    <li className="[contain-intrinsic-size:auto_--spacing(7)] [content-visibility:auto]">
      <button
        type="button"
        data-activity-row={row.id}
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          "flex h-7 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          selected
            ? "bg-accent text-foreground"
            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        )}
      >
        <ActivityEntryIcon entry={last} />
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            row.filter === "shell" && "font-mono text-xs",
            row.filter === "thoughts" && "italic",
          )}
          dir={row.filter === "shell" ? "ltr" : textDirection(row.label)}
        >
          {row.label}
        </span>
        {row.entries.length > 1 ? (
          <span className="shrink-0 rounded-sm bg-secondary px-1 text-2xs tabular-nums">
            ×{row.entries.length}
          </span>
        ) : null}
        {failed ? (
          <span className="shrink-0 text-error-foreground text-xs">
            {gt({ context: "a tool call failed" })`Failed`}
          </span>
        ) : null}
        {durations.length > 0 && row.filter !== "thoughts" ? (
          <span className="shrink-0 text-secondary-label text-xs tabular-nums">
            {formatDuration(
              durations.reduce((sum, duration) => sum + duration, 0),
              m,
            )}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function ActivityDetails({
  row,
  repeat,
  onRepeatChange,
  threadRef,
  cwd,
  workspaceRoot,
  onPrevious,
  onNext,
  onClose,
}: {
  readonly row: ActivityRow;
  readonly repeat: number;
  readonly onRepeatChange: (repeat: number) => void;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | undefined;
  readonly workspaceRoot: string | undefined;
  readonly onPrevious: (() => void) | undefined;
  readonly onNext: (() => void) | undefined;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const entry = row.entries[repeat]!;
  const text = entry.detail?.trim();
  return (
    <section
      aria-label={gt`Activity details`}
      className="flex max-h-[55%] min-h-40 shrink-0 flex-col border-border border-t bg-card"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 ps-3 pe-2">
        <ActivityEntryIcon entry={entry} />
        <span className="min-w-0 flex-1 truncate font-medium text-sm">{row.label}</span>
        {row.entries.length > 1 ? (
          <span className="flex shrink-0 items-center text-secondary-label text-xs tabular-nums">
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-label={gt`Earlier repeat`}
              disabled={repeat === 0}
              onClick={() => onRepeatChange(repeat - 1)}
            >
              <ChevronLeftIcon />
            </Button>
            {repeat + 1}/{row.entries.length}
            <Button
              size="icon-micro"
              variant="ghost-muted"
              aria-label={gt`Later repeat`}
              disabled={repeat === row.entries.length - 1}
              onClick={() => onRepeatChange(repeat + 1)}
            >
              <ChevronRightIcon />
            </Button>
          </span>
        ) : null}
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Previous activity`}
          disabled={!onPrevious}
          onClick={onPrevious}
        >
          <ChevronUpIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Next activity`}
          disabled={!onNext}
          onClick={onNext}
        >
          <ChevronDownIcon />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Close details`}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 text-sm">
        {row.filter === "thoughts" ? (
          <p
            className="whitespace-pre-wrap text-muted-foreground leading-relaxed"
            dir={textDirection(text ?? "")}
          >
            {text}
          </p>
        ) : entry.projectedItem ? (
          <V2ItemInspector
            key={entry.id}
            projectedItem={entry.projectedItem}
            environmentId={threadRef.environmentId}
            cwd={cwd}
            workspaceRoot={workspaceRoot}
          />
        ) : (
          <pre className="whitespace-pre-wrap font-mono text-xs">{entry.command ?? text}</pre>
        )}
      </div>
    </section>
  );
}
