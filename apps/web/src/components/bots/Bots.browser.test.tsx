import { createMemoryHistory } from "@tanstack/react-router";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import "~/devin.css";

import { AppRoot } from "~/AppRoot";
import { __resetBotsForTests } from "~/bots/botsStore";
import * as primaryAuth from "~/environments/primary/auth";
import { __setClientSettingsForTests } from "~/hooks/useSettings";
import { getRouter } from "~/router";
import {
  answerRpc,
  ENVIRONMENT_ID,
  installFakeEnvironment,
  PROJECT_ID,
  threadWithHistory,
  type FakeDriver,
} from "../../../test/fakeEnvironment";
import { render } from "../../../test/render";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the app-render tests in this repo mount AppRoot this way: signed in, on the in-process fake environment
vi.mock("~/environments/primary/auth", { spy: true });

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; everything above it is the app
vi.mock(
  "../../../../../packages/client-runtime/src/connection/driver.ts",
  async (importOriginal) => {
    const [actual, { fakeDriver }, Layer] = await Promise.all([
      importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
      import("../../../test/fakeEnvironment"),
      import("effect/Layer"),
    ]);
    return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
  },
);

const BOT_ROOT = "/workspace/render";
const BOT_KEY = `${ENVIRONMENT_ID}:${PROJECT_ID}`;
const BOT_FILES: Record<string, string> = {
  "bot.json": JSON.stringify({
    version: 1,
    id: "chief-of-staff",
    name: "Chief of Staff",
    role: "Morning brief and follow-ups",
    icon: { kind: "lucide", name: "briefcase", color: "amber" },
    groupId: "bot-chief-of-staff",
    chatThreadId: null,
    host: ENVIRONMENT_ID,
  }),
  "CLAUDE.md": "# Chief of Staff\n\nYou own the morning brief.\n",
  "memory/MEMORY.md": "- [Deploy quirks](deploy-quirks.md) — what breaks\n",
  "memory/deploy-quirks.md": "---\ndescription: The web deploy fails when tests are skipped\n---\n",
};

const first = threadWithHistory("bot-first", 1);
const second = threadWithHistory("bot-second", 1);

/** Mounts the whole app at `path`. With `bot`, the fixture project's folder holds a bot. */
async function openApp(path: string, options: { readonly bot: boolean }) {
  await using stack = new AsyncDisposableStack();
  __resetBotsForTests();
  stack.use(installFakeEnvironment([first, second]));
  stack.use(
    answerRpc(
      WS_METHODS.projectsReadFile,
      (input: { readonly cwd: string; readonly relativePath: string }) => {
        const contents =
          options.bot && input.cwd === BOT_ROOT ? BOT_FILES[input.relativePath] : undefined;
        return Effect.succeed({
          relativePath: input.relativePath,
          contents: contents ?? "",
          byteLength: contents?.length ?? 0,
          truncated: false,
          exists: contents !== undefined,
        });
      },
    ),
  );
  stack.use(
    answerRpc(WS_METHODS.projectsListEntries, () =>
      Effect.succeed({
        entries: [
          { path: "memory/MEMORY.md", kind: "file" },
          { path: "memory/deploy-quirks.md", kind: "file" },
        ],
        truncated: false,
      }),
    ),
  );
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
  });
  stack.use(
    vi
      .spyOn(primaryAuth, "resolveInitialServerAuthGateState")
      .mockResolvedValue({ status: "authenticated" }),
  );
  await page.viewport(1400, 900);
  const router = getRouter(createMemoryHistory({ initialEntries: [path] }));
  await router.load();
  // AppRoot owns the application router.
  stack.use(await render(<AppRoot router={router} />, { router: false }));
  return { app: stack.move(), router };
}

it("lists a bot with its sessions and opens its pages", async () => {
  const { app, router } = await openApp("/bots", { bot: true });
  await using _app = app;

  await expect.element(page.getByRole("heading", { name: "All bots" })).toBeVisible();
  const card = page.getByRole("article");
  await expect.element(card.getByText("Chief of Staff")).toBeVisible();
  await expect.element(card.getByText("Thread bot-first")).toBeVisible();
  await expect.element(card.getByText("Thread bot-second")).toBeVisible();

  // The bot has no chat, so opening it lands on its Sessions tab.
  await userEvent.click(card.getByRole("button", { name: /Chief of Staff/ }));
  await vi.waitFor(() => {
    expect(router.state.location.search).toMatchObject({ bot: BOT_KEY, tab: "sessions" });
  });
  const tabs = page.getByRole("tablist", { name: "Chief of Staff pages" });
  await expect
    .element(tabs.getByRole("tab", { name: /Sessions/ }))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(page.getByRole("button", { name: "Start chat" })).toBeVisible();
  await expect.element(page.getByText("In the bot's own folder")).toBeVisible();

  await userEvent.click(tabs.getByRole("tab", { name: "Memory" }));
  await expect.element(page.getByText("CLAUDE.md", { exact: true })).toBeVisible();
  await expect.element(page.getByText("memory/deploy-quirks.md")).toBeVisible();
  await expect.element(page.getByText("The web deploy fails when tests are skipped")).toBeVisible();

  await userEvent.click(tabs.getByRole("tab", { name: "Settings" }));
  await expect.element(page.getByLabelText("Name and icon")).toHaveValue("Chief of Staff");
  await expect.element(page.getByRole("button", { name: "Archive bot" })).toBeVisible();

  await userEvent.click(tabs.getByRole("tab", { name: /Automations/ }));
  await expect.element(page.getByRole("button", { name: "Add automation" })).toBeVisible();
});

it("keeps a bot's sessions out of the main session list", async () => {
  const { app } = await openApp(`/${ENVIRONMENT_ID}/${first.id}`, { bot: true });
  await using _app = app;

  // A bot session opens in the Bots section, with the bot's header above the conversation.
  await expect.element(page.getByRole("tablist", { name: "Chief of Staff pages" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "All bots" })).toBeVisible();
  await expect.element(page.getByText(/2 bot sessions hidden/)).toBeInTheDocument();
  // The rail marks Bots, not Home, as the section that is open.
  const rail = page.getByRole("navigation", { name: "Main" });
  await expect
    .element(rail.getByRole("button", { name: "Bots", exact: true }))
    .toHaveAttribute("aria-current", "page");
});

it("shows every session in the main list when no project is a bot", async () => {
  const { app } = await openApp(`/${ENVIRONMENT_ID}/${first.id}`, { bot: false });
  await using _app = app;

  await expect.element(page.getByText("Thread bot-second").first()).toBeVisible();
  expect(page.getByRole("tablist", { name: "Chief of Staff pages" }).query()).toBeNull();
  expect(page.getByText(/bot sessions hidden/).query()).toBeNull();
});

it("opens the Create bot dialog from an empty Bots page", async () => {
  const { app } = await openApp("/bots", { bot: false });
  await using _app = app;

  await expect.element(page.getByRole("heading", { name: "No bots yet" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Create bot" }).first());
  const dialog = page.getByRole("dialog");
  await expect.element(dialog.getByRole("radio", { name: /Release Captain/ })).toBeVisible();
  // The template fills in the name and the folder follows it.
  await expect.element(dialog.getByLabelText("Name and icon")).toHaveValue("Chief of Staff");
  await expect.element(dialog.getByLabelText("Home folder")).toHaveValue("~/bots/chief-of-staff");
  await userEvent.click(dialog.getByRole("radio", { name: /Researcher/ }));
  await expect.element(dialog.getByLabelText("Home folder")).toHaveValue("~/bots/researcher");
});
