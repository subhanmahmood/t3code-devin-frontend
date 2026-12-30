import { createFileRoute } from "@tanstack/react-router";

import { BOT_TABS, type BotsSearch } from "../components/bots/botPresentation";
import { BotsPage } from "../components/bots/BotsPage";

export const Route = createFileRoute("/_chat/bots")({
  validateSearch: (raw: Record<string, unknown>): BotsSearch => ({
    // Always set, so a number or blank in the URL cannot fall through from the unvalidated search.
    bot: typeof raw.bot === "string" && raw.bot.trim() ? raw.bot : undefined,
    tab: BOT_TABS.find((tab) => tab === raw.tab),
  }),
  component: BotsPage,
});
