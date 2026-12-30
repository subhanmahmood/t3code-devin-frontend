import { useSearch } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { botModelSelection, startChatForBot } from "../../bots/botActions";
import type { BotView } from "../../bots/bots.logic";
import { useBotsStore } from "../../bots/botsStore";
import { isElectron } from "../../env";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useProjects } from "../../state/entities";
import { useEnvironmentConnectedWithConfig } from "../../state/environments";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AllBotsView } from "./AllBotsView";
import { BotAutomationsTab } from "./BotAutomationsTab";
import { BotHeaderStrip } from "./BotHeaderStrip";
import { BotMemoryTab } from "./BotMemoryTab";
import { BotSessionsTab } from "./BotSessionsTab";
import { BotSettingsTab } from "./BotSettingsTab";
import { useBotNavigation, type BotTab } from "./botPresentation";
import { useAllBotViews } from "./useBots";

/** Shown on a bot that has no chat: what that means and a button that starts one. */
function ChatNotice({ view }: { readonly view: BotView }) {
  const gt = useGT();
  const { bot } = view;
  const navigation = useBotNavigation();
  const connected = useEnvironmentConnectedWithConfig(bot.environmentId);
  const [starting, setStarting] = useState(false);
  if (view.chat !== null || bot.archived) return null;
  if (bot.chatThreadId !== null) {
    return (
      <p className="rounded-xl border px-3 py-2.5 text-muted-foreground text-sm">
        <T>
          The bot's chat is not in the session list. It may be archived, or its machine may be
          offline.
        </T>
      </p>
    );
  }
  const start = async () => {
    const modelSelection = botModelSelection(bot);
    if (modelSelection === null) {
      toastManager.add({
        type: "error",
        title: gt`Choose the bot's model first`,
        description: gt`Set it on the Settings tab, then start the chat.`,
      });
      return;
    }
    setStarting(true);
    try {
      const threadId = await startChatForBot(bot, modelSelection);
      await navigation.openSession({
        thread: { environmentId: bot.environmentId, id: threadId },
      });
    } catch (cause) {
      toastManager.add({
        type: "error",
        title: gt`Could not start the chat`,
        description: cause instanceof Error ? cause.message : String(cause),
      });
      setStarting(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5">
      <p className="min-w-0 flex-1 text-sm">
        <T>
          This bot has no chat yet. The chat is where you talk to it and where its automations
          report.
        </T>
      </p>
      <Button
        type="button"
        size="sm"
        disabled={!connected || starting}
        onClick={() => void start()}
      >
        {starting ? <Spinner className="size-3.5" /> : null}
        <T>Start chat</T>
      </Button>
    </div>
  );
}

function BotTabContent({ view, tab }: { readonly view: BotView; readonly tab: BotTab }) {
  return tab === "automations" ? (
    <BotAutomationsTab key={view.bot.key} view={view} />
  ) : tab === "memory" ? (
    <BotMemoryTab key={view.bot.key} view={view} />
  ) : tab === "settings" ? (
    <BotSettingsTab view={view} />
  ) : (
    <BotSessionsTab key={view.bot.key} view={view} />
  );
}

function NoBots() {
  const openCreate = useBotsStore((state) => state.setCreateDialogOpen);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <h2 className="font-semibold text-base">
        <T>No bots yet</T>
      </h2>
      <p className="text-muted-foreground text-sm">
        <T>
          A bot is a folder with its own instructions and memory, a chat, and automations that run
          on a schedule. Its sessions stay in this section instead of the main session list.
        </T>
      </p>
      <Button type="button" onClick={() => openCreate(true)}>
        <PlusIcon />
        <T>Create bot</T>
      </Button>
    </div>
  );
}

/** The Bots section's page: every bot, or one bot's sessions, automations, memory and settings. */
export function BotsPage() {
  const gt = useGT();
  const search = useSearch({ from: "/_chat/bots" });
  const views = useAllBotViews();
  const projectCount = useProjects().length;
  // Without projects there is nothing to look through, so nothing is pending.
  const searching = useBotsStore((state) => !state.discovered) && projectCount > 0;
  const navigation = useBotNavigation();
  const view =
    search.bot === undefined ? null : (views.find((item) => item.bot.key === search.bot) ?? null);
  const tab = search.tab ?? "sessions";
  const missing = search.bot !== undefined && view === null;

  return (
    <SidebarInset
      {...workspaceAreaProps("bots", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <WorkspaceBreadcrumb ariaLabel={gt`Bots breadcrumb`} className="flex-1">
            <WorkspaceBreadcrumbItem current={search.bot === undefined}>
              {search.bot === undefined ? (
                <h1 className="truncate">
                  <T>All bots</T>
                </h1>
              ) : (
                <button
                  type="button"
                  onClick={() => void navigation.openAllBots()}
                  className="inline-flex min-w-0 max-w-full cursor-pointer items-center rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <WorkspaceBreadcrumbText>
                    <T>All bots</T>
                  </WorkspaceBreadcrumbText>
                </button>
              )}
            </WorkspaceBreadcrumbItem>
            {view ? (
              <>
                <WorkspaceBreadcrumbSeparator>
                  <WorkspaceBreadcrumbText>/</WorkspaceBreadcrumbText>
                </WorkspaceBreadcrumbSeparator>
                <WorkspaceBreadcrumbItem current className="min-w-10 flex-1">
                  <h1 className="min-w-0">
                    <WorkspaceBreadcrumbText>{view.bot.name}</WorkspaceBreadcrumbText>
                  </h1>
                </WorkspaceBreadcrumbItem>
              </>
            ) : null}
          </WorkspaceBreadcrumb>
        </WorkspacePageHeader>
        {view ? <BotHeaderStrip view={view} active={tab} /> : null}
        <div className="topbar-scroll-fade scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto">
          <WorkspacePageContainer width={view ? "wide" : "expanded"}>
            {missing ? (
              !searching ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center">
                  <p className="text-muted-foreground text-sm">
                    <T>This bot was not found. Its project may have been removed.</T>
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void navigation.openAllBots()}
                  >
                    <T>All bots</T>
                  </Button>
                </div>
              ) : (
                <div className="flex justify-center py-16">
                  <Spinner className="size-4" />
                </div>
              )
            ) : view ? (
              <>
                <ChatNotice view={view} />
                <BotTabContent view={view} tab={tab} />
              </>
            ) : views.length === 0 ? (
              !searching ? (
                <NoBots />
              ) : (
                <div className="flex justify-center py-16">
                  <Spinner className="size-4" />
                </div>
              )
            ) : (
              <AllBotsView views={views} />
            )}
          </WorkspacePageContainer>
        </div>
      </div>
    </SidebarInset>
  );
}
