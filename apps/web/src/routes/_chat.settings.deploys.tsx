import { createFileRoute } from "@tanstack/react-router";

import { DeploysSettingsPanel } from "../components/settings/DeploysSettings";

export const Route = createFileRoute("/_chat/settings/deploys")({
  component: DeploysSettingsPanel,
});
