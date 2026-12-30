import { useLocation, useMatches } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useEffectEvent } from "react";

import { discoverBots, useBotsStore } from "../../bots/botsStore";
import { useProjects } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { isAppModalPage, isSidebarUtilityPage } from "../sidebar/mainAppLocation";
import { isBotsPage, useShownBot } from "./useBots";

const CreateBotDialog = lazy(() =>
  import("./CreateBotDialog").then((module) => ({ default: module.CreateBotDialog })),
);
const NeedsYouDialog = lazy(() =>
  import("./NeedsYouDialog").then((module) => ({ default: module.NeedsYouDialog })),
);

/** Finds the bots among the projects, and remembers where the rail's Home and Bots buttons lead. */
export function BotsCoordinator() {
  const projects = useProjects();
  const createDialogOpen = useBotsStore((state) => state.createDialogOpen);
  const needsYouOpen = useBotsStore((state) => state.needsYouOpen);
  const connected = useEnvironments()
    .environments.filter(
      (environment) =>
        environment.connection.phase === "connected" && environment.serverConfig !== null,
    )
    .map((environment) => environment.environmentId);
  // The folders to look in and the machines that can be asked. A project's other fields change
  // often and do not matter here.
  const projectsKey = [
    ...connected,
    ...projects.map((project) => `${project.environmentId}:${project.id}:${project.workspaceRoot}`),
  ].join("\n");

  // The key is what starts a pass; the projects are read when it runs.
  const discover = useEffectEvent(
    (_key: string) => void discoverBots(projects, { connected: new Set(connected) }),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads bot.json from each project folder over RPC when the set of projects changes
  useEffect(() => {
    discover(projectsKey);
  }, [projectsKey]);

  const href = useLocation({ select: (location) => location.href });
  const pathname = useLocation({ select: (location) => location.pathname });
  const botSearch = useLocation({
    select: (location) => (location.search as { bot?: unknown }).bot,
  });
  const rendered = useMatches({ select: (matches) => matches.at(-1)?.pathname ?? "" });
  const shownBot = useShownBot();
  const shownBotKey = shownBot?.key ?? null;
  const settled = rendered === pathname;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the router location in the bots store so the rail can return to it
  useEffect(() => {
    if (!settled || isAppModalPage(pathname)) return;
    const { setLocation, selectedBotKey } = useBotsStore.getState();
    if (isBotsPage(pathname)) {
      const key = typeof botSearch === "string" ? botSearch : null;
      setLocation({
        lastBotsHref: href,
        ...(key !== null && key !== selectedBotKey ? { selectedBotKey: key } : {}),
      });
    } else if (shownBotKey !== null) {
      setLocation({
        lastBotsHref: href,
        ...(shownBotKey !== selectedBotKey ? { selectedBotKey: shownBotKey } : {}),
      });
    } else if (!isSidebarUtilityPage(pathname)) {
      setLocation({ lastHomeHref: href });
    }
  }, [settled, pathname, href, botSearch, shownBotKey]);

  return (
    <Suspense fallback={null}>
      {createDialogOpen ? <CreateBotDialog /> : null}
      {needsYouOpen ? <NeedsYouDialog /> : null}
    </Suspense>
  );
}
