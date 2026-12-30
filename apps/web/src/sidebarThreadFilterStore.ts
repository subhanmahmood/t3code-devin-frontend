import { create } from "zustand";

import {
  EMPTY_SIDEBAR_THREAD_FILTER,
  SIDEBAR_PULL_REQUEST_FILTERS,
  SIDEBAR_STATUS_FILTERS,
  SIDEBAR_UPDATED_FILTERS,
  type SidebarThreadFilter,
} from "./components/sidebar/sidebarThreadFilter";
import { subscribeLocalStorageKey } from "./hooks/useLocalStorage";

const STORAGE_KEY = "t3code:devin-sidebar-thread-filter:v1";
let lastStoredValue: string | null | undefined;

function readFilter(fallback: SidebarThreadFilter): SidebarThreadFilter {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === lastStoredValue) return fallback;
    lastStoredValue = raw;
    const saved: unknown = JSON.parse(raw ?? "null");
    if (!saved || typeof saved !== "object") return EMPTY_SIDEBAR_THREAD_FILTER;
    const record = saved as Record<string, unknown>;
    const strings = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    const oneOf = <Value extends string>(value: unknown, values: ReadonlyArray<Value>) =>
      values.find((candidate) => candidate === value) ?? values[0]!;
    return {
      statuses: strings(record.statuses).flatMap((status) => {
        const known = SIDEBAR_STATUS_FILTERS.find((candidate) => candidate === status);
        return known ? [known] : [];
      }),
      agents: strings(record.agents),
      updated: oneOf(record.updated, SIDEBAR_UPDATED_FILTERS),
      pullRequest: oneOf(record.pullRequest, SIDEBAR_PULL_REQUEST_FILTERS),
    };
  } catch {
    return fallback;
  }
}

function persistFilter(filter: SidebarThreadFilter) {
  try {
    const raw = JSON.stringify(filter);
    window.localStorage.setItem(STORAGE_KEY, raw);
    lastStoredValue = raw;
  } catch {}
}

function toggled<Value>(values: ReadonlyArray<Value>, value: Value): ReadonlyArray<Value> {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export const useSidebarThreadFilterStore = create<{
  readonly filter: SidebarThreadFilter;
  readonly toggleStatus: (status: SidebarThreadFilter["statuses"][number]) => void;
  readonly toggleAgent: (agent: string) => void;
  readonly setUpdated: (updated: SidebarThreadFilter["updated"]) => void;
  readonly setPullRequest: (pullRequest: SidebarThreadFilter["pullRequest"]) => void;
  readonly clear: (part?: keyof SidebarThreadFilter) => void;
}>()((set, get) => {
  const update = (filter: SidebarThreadFilter) => {
    set({ filter });
    persistFilter(filter);
  };
  const current = () => get().filter;
  return {
    filter:
      typeof window === "undefined"
        ? EMPTY_SIDEBAR_THREAD_FILTER
        : readFilter(EMPTY_SIDEBAR_THREAD_FILTER),
    toggleStatus: (status) =>
      update({ ...current(), statuses: toggled(current().statuses, status) }),
    toggleAgent: (agent) => update({ ...current(), agents: toggled(current().agents, agent) }),
    setUpdated: (updated) => update({ ...current(), updated }),
    setPullRequest: (pullRequest) => update({ ...current(), pullRequest }),
    clear: (part) =>
      update(
        part === undefined
          ? EMPTY_SIDEBAR_THREAD_FILTER
          : { ...current(), [part]: EMPTY_SIDEBAR_THREAD_FILTER[part] },
      ),
  };
});

if (typeof window !== "undefined") {
  const unsubscribe = subscribeLocalStorageKey(STORAGE_KEY, () => {
    useSidebarThreadFilterStore.setState((state) => ({ filter: readFilter(state.filter) }));
  });
  import.meta.hot?.dispose(unsubscribe);
}
