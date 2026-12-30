import { useGT } from "gt-react";
import { ClockIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useStore } from "zustand";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { SidebarInput, SidebarMenuButton } from "../ui/sidebar";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { textDirection } from "~/textDirection";
import {
  activeSearchResultIndex,
  searchResultElementId,
  type SearchHighlight,
} from "./SidebarSearchResults";

export interface SidebarThreadHeaderProps {
  hasProjects: boolean;
  projectScope: ReactNode;
  filterMenu?: ReactNode;
  filterChips?: ReactNode;
  onNewThread: (event: ReactMouseEvent) => void;
  newThreadDisabled: boolean;
  newThreadShortcutLabel: string | null | undefined;
  newThreadInProjectShortcutLabel: string | null | undefined;
  showNewThreadInProjectHint: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchFocus: () => void;
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  searchResultKeys: ReadonlyArray<string>;
  searchHighlight: SearchHighlight;
  onClearSearch: () => void;
}

export function SidebarThreadHeader({
  hasProjects,
  projectScope,
  filterMenu,
  filterChips,
  onNewThread,
  newThreadDisabled,
  newThreadShortcutLabel,
  newThreadInProjectShortcutLabel,
  showNewThreadInProjectHint,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchFocus,
  onSearchKeyDown,
  isSearching,
  searchResultKeys,
  searchHighlight,
  onClearSearch,
}: SidebarThreadHeaderProps) {
  const gt = useGT();
  const newThreadLabel = newThreadShortcutLabel
    ? gt`New session (${{ shortcut: newThreadShortcutLabel }})`
    : gt`New session`;

  return (
    <div className="isolate flex flex-col gap-2">
      <SharedTooltipTrigger
        side="right"
        render={
          <button
            type="button"
            aria-label={gt`New thread`}
            disabled={newThreadDisabled}
            onClick={onNewThread}
            className="group/new-session flex h-8 not-pointer-fine:h-10 w-full cursor-pointer items-center gap-2 rounded-md bg-sidebar-row-active px-2.5 text-left font-medium text-sidebar-foreground text-sm outline-none hover:bg-sidebar-control-surface focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-50 dark:hover:bg-accent"
          />
        }
        label={
          showNewThreadInProjectHint ? (
            <span className="flex flex-col gap-0.5">
              <span>{newThreadLabel}</span>
              <span className="text-muted-foreground">
                {newThreadInProjectShortcutLabel
                  ? gt`New session in current project: Shift+click (${{ shortcut: newThreadInProjectShortcutLabel }})`
                  : gt`New session in current project: Shift+click`}
              </span>
            </span>
          ) : (
            newThreadLabel
          )
        }
      >
        <PlusIcon aria-hidden className="size-4 shrink-0 text-(--sidebar-icon-color)" />
        <span className="min-w-0 flex-1 truncate">{gt`New session`}</span>
        {newThreadShortcutLabel ? (
          <span
            aria-hidden
            className="shrink-0 font-normal text-secondary-label text-xs opacity-0 transition-opacity group-hover/new-session:opacity-100"
          >
            {newThreadShortcutLabel}
          </span>
        ) : null}
      </SharedTooltipTrigger>
      {/* Reads as the list's heading until it is focused or holds a search. */}
      <div className="flex items-center gap-0.5 pl-2.5">
        <div
          className="group/session-search relative flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md text-sidebar-muted-foreground text-sm focus-within:bg-sidebar-row-hover focus-within:px-2 focus-within:text-sidebar-foreground data-searching:bg-sidebar-row-hover data-searching:px-2 data-searching:text-sidebar-foreground"
          data-searching={isSearching || undefined}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center gap-2 text-sidebar-muted-foreground group-focus-within/session-search:hidden group-data-searching/session-search:hidden"
          >
            <ClockIcon className="size-3.5 shrink-0" />
            {gt({ context: "heading over the list of recent sessions" })`Recent`}
          </span>
          <SearchIcon className="hidden size-3.5 shrink-0 text-(--sidebar-icon-color) group-focus-within/session-search:block group-data-searching/session-search:block" />
          {/* Kept in the page while it reads as a heading, so the search shortcut can focus it. */}
          <span className="flex min-w-0 flex-1 opacity-0 group-focus-within/session-search:opacity-100 group-data-searching/session-search:opacity-100">
            <SidebarSearchInput
              inputRef={searchInputRef}
              query={searchQuery}
              onQueryChange={onSearchQueryChange}
              onFocus={onSearchFocus}
              onKeyDown={onSearchKeyDown}
              isSearching={isSearching}
              resultKeys={searchResultKeys}
              highlight={searchHighlight}
            />
          </span>
          {isSearching ? (
            <Button
              type="button"
              size="icon-micro"
              variant="ghost-muted"
              className="shrink-0"
              aria-label={gt`Clear thread search`}
              onClick={() => {
                onClearSearch();
                searchInputRef.current?.focus();
              }}
            >
              <XIcon className="size-3" />
            </Button>
          ) : null}
        </div>
        <SidebarHeaderIconButton
          label={gt`Search threads`}
          onClick={() => searchInputRef.current?.focus()}
        >
          <SearchIcon />
        </SidebarHeaderIconButton>
        {filterMenu}
        {hasProjects ? projectScope : null}
      </div>
      {filterChips}
    </div>
  );
}

/** The part of the header that follows the highlighted result. */
function SidebarSearchInput({
  inputRef,
  ...props
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  onFocus: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  isSearching: boolean;
  resultKeys: ReadonlyArray<string>;
  highlight: SearchHighlight;
}) {
  const gt = useGT();
  const activeIndex = useStore(props.highlight, ({ key }) =>
    activeSearchResultIndex(props.resultKeys, key, !props.isSearching),
  );
  const resultsVisible = props.resultKeys.length > 0;
  return (
    <SidebarInput
      ref={inputRef}
      nativeInput
      type="search"
      dir={textDirection(props.query) ?? "auto"}
      value={props.query}
      onChange={(event) => props.onQueryChange(event.currentTarget.value)}
      onFocus={props.onFocus}
      onKeyDown={props.onKeyDown}
      placeholder={gt`Search sessions`}
      aria-label={gt`Search threads`}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={resultsVisible}
      aria-controls={resultsVisible ? "sidebar-thread-search-results" : undefined}
      aria-activedescendant={
        resultsVisible && activeIndex >= 0 ? searchResultElementId(activeIndex) : undefined
      }
      className="min-w-0 flex-1"
    />
  );
}

export function SidebarHeaderIconButton({
  label,
  tooltip = label,
  className,
  children,
  ...rest
}: {
  label: string;
  tooltip?: ReactNode;
  className?: string | undefined;
  children?: ReactNode;
} & Omit<
  ComponentProps<typeof SidebarMenuButton>,
  "children" | "className" | "tooltip" | "isActive" | "aria-label"
>) {
  return (
    <SharedTooltipTrigger
      render={
        <SidebarMenuButton
          size="icon"
          type="button"
          aria-label={label}
          {...rest}
          className={cn("relative size-7 shrink-0 not-pointer-fine:overflow-visible", className)}
        />
      }
      label={tooltip}
    >
      {children}
      <span
        aria-hidden
        className="absolute left-1/2 top-1/2 -z-10 size-[max(100%,3rem)] -translate-1/2 pointer-fine:hidden"
      />
    </SharedTooltipTrigger>
  );
}
