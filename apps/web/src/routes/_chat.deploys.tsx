import { createFileRoute } from "@tanstack/react-router";

import { DeploysPage } from "../components/deploys/DeploysPage";

export const Route = createFileRoute("/_chat/deploys")({
  component: DeploysPage,
});
