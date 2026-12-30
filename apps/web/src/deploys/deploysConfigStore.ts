import { create } from "zustand";

import { subscribeLocalStorageKey } from "../hooks/useLocalStorage";
import { parseDeployPipelines, type DeployPipeline } from "./deploys.logic";

export interface DeploysConfig {
  /** A fine-grained GitHub token. Kept on this device only. */
  readonly token: string;
  readonly pipelines: ReadonlyArray<DeployPipeline>;
  readonly notifyFailure: boolean;
  readonly notifyLive: boolean;
  readonly showInRail: boolean;
}

const DEFAULT_CONFIG: DeploysConfig = {
  token: "",
  pipelines: [],
  notifyFailure: true,
  notifyLive: false,
  showInRail: true,
};

const STORAGE_KEY = "t3code:devin-deploys:v1";
let lastStoredValue: string | null | undefined;

function readConfig(fallback: DeploysConfig): DeploysConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === lastStoredValue) return fallback;
    lastStoredValue = raw;
    if (raw === null) return DEFAULT_CONFIG;
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return DEFAULT_CONFIG;
    const record = saved as Record<string, unknown>;
    const flag = (value: unknown, fallbackValue: boolean) =>
      typeof value === "boolean" ? value : fallbackValue;
    return {
      token: typeof record.token === "string" ? record.token : "",
      pipelines:
        parseDeployPipelines(JSON.stringify(record.pipelines ?? null)) ?? DEFAULT_CONFIG.pipelines,
      notifyFailure: flag(record.notifyFailure, DEFAULT_CONFIG.notifyFailure),
      notifyLive: flag(record.notifyLive, DEFAULT_CONFIG.notifyLive),
      showInRail: flag(record.showInRail, DEFAULT_CONFIG.showInRail),
    };
  } catch {
    return fallback;
  }
}

function persistConfig(config: DeploysConfig) {
  try {
    const raw = JSON.stringify(config);
    window.localStorage.setItem(STORAGE_KEY, raw);
    lastStoredValue = raw;
  } catch {}
}

export const useDeploysConfigStore = create<{
  readonly config: DeploysConfig;
  readonly update: (patch: Partial<DeploysConfig>) => void;
  readonly savePipeline: (pipeline: DeployPipeline) => void;
  readonly removePipeline: (id: string) => void;
  readonly movePipeline: (id: string, offset: -1 | 1) => void;
}>()((set, get) => {
  const update = (patch: Partial<DeploysConfig>) => {
    const config = { ...get().config, ...patch };
    set({ config });
    persistConfig(config);
  };
  return {
    config: typeof window === "undefined" ? DEFAULT_CONFIG : readConfig(DEFAULT_CONFIG),
    update,
    savePipeline: (pipeline) => {
      const pipelines = get().config.pipelines;
      const index = pipelines.findIndex((existing) => existing.id === pipeline.id);
      update({
        pipelines:
          index === -1
            ? [...pipelines, pipeline]
            : pipelines.map((existing) => (existing.id === pipeline.id ? pipeline : existing)),
      });
    },
    removePipeline: (id) =>
      update({ pipelines: get().config.pipelines.filter((pipeline) => pipeline.id !== id) }),
    movePipeline: (id, offset) => {
      const pipelines = [...get().config.pipelines];
      const index = pipelines.findIndex((pipeline) => pipeline.id === id);
      const target = index + offset;
      if (index === -1 || target < 0 || target >= pipelines.length) return;
      [pipelines[index], pipelines[target]] = [pipelines[target]!, pipelines[index]!];
      update({ pipelines });
    },
  };
});

if (typeof window !== "undefined") {
  const unsubscribe = subscribeLocalStorageKey(STORAGE_KEY, () => {
    useDeploysConfigStore.setState((state) => ({ config: readConfig(state.config) }));
  });
  import.meta.hot?.dispose(unsubscribe);
}
