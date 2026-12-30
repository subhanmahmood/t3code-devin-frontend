import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { deployNotices, shortSha } from "../../deploys/deploys.logic";
import { useDeploysConfigStore } from "../../deploys/deploysConfigStore";
import {
  anyDeployActive,
  refreshDeploys,
  useDeployStatusStore,
} from "../../deploys/deployStatusStore";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { useFixDeployInSession } from "./useFixDeployInSession";

const ACTIVE_INTERVAL_MS = 15_000;
const IDLE_INTERVAL_MS = 120_000;

/** Polls GitHub for the configured deploys and announces the ones that finish. */
export function DeployCoordinator() {
  const gt = useGT();
  const navigate = useNavigate();
  const fixInSession = useFixDeployInSession();
  const pipelines = useDeploysConfigStore((state) => state.config.pipelines);
  const statuses = useDeployStatusStore((state) => state.statuses);
  const [startedAt] = useState(() => Date.now());
  const announced = useRef(new Set<number>());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polling loop for GitHub, read again after each read, on window focus and when the pipelines change
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    // Each restart takes a new turn, so a read still running can't schedule a second loop.
    let turn = 0;
    const tick = async () => {
      clearTimeout(timer);
      const mine = (turn += 1);
      await refreshDeploys();
      if (stopped || mine !== turn) return;
      const active = anyDeployActive(useDeployStatusStore.getState().statuses);
      timer = setTimeout(() => void tick(), active ? ACTIVE_INTERVAL_MS : IDLE_INTERVAL_MS);
    };
    void tick();
    const onFocus = () => {
      if (document.visibilityState === "visible") void tick();
    };
    const unsubscribe = useDeploysConfigStore.subscribe((state, previous) => {
      if (
        state.config.token !== previous.config.token ||
        state.config.pipelines !== previous.config.pipelines
      ) {
        void tick();
      }
    });
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows a toast when a polled deploy finishes
  useEffect(() => {
    const { notifyFailure, notifyLive } = useDeploysConfigStore.getState().config;
    const latest = new Map(
      pipelines
        .filter((pipeline) => pipeline.enabled)
        .map((pipeline) => [pipeline.id, statuses[pipeline.id]?.runs[0] ?? null] as const),
    );
    for (const notice of deployNotices(latest, announced.current, startedAt)) {
      announced.current.add(notice.runId);
      const pipeline = pipelines.find((candidate) => candidate.id === notice.pipelineId);
      const status = statuses[notice.pipelineId];
      const run = status?.runs[0];
      if (!pipeline || !run) continue;
      const description = `${shortSha(run.head_sha)} ${run.display_title}`;
      const openRun = () => window.open(run.html_url, "_blank", "noopener");
      if (notice.kind === "failed" && notifyFailure) {
        const failure = status.failure;
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`${{ name: pipeline.name }} deploy failed`,
            description: failure?.step ? `${failure.step} · ${description}` : description,
            timeout: 0,
            actionProps: {
              children: gt`Fix in new session`,
              onClick: () => void fixInSession(pipeline, run, failure),
            },
            data: {
              hideCopyButton: true,
              secondaryActionProps: { children: gt`Open run`, onClick: openRun },
            },
          }),
        );
      }
      if (notice.kind === "live" && notifyLive) {
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`${{ name: pipeline.name }} is live`,
            description,
            actionProps: {
              children: gt`Deploys`,
              onClick: () => void navigate({ to: "/deploys" }),
            },
            data: { hideCopyButton: true },
          }),
        );
      }
    }
  }, [statuses, pipelines, startedAt, gt, navigate, fixInSession]);

  return null;
}
