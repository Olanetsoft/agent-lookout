import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup, render } from "vitest-browser-react";

import type {
  EmailStatusResponse,
  HistoryResponse,
  NtfyStatusResponse,
  PullRequestsStatusResponse,
  PushoverStatusResponse,
  SettingsResponse,
  WebhookStatusResponse,
} from "@core/api";
import { DEFAULT_TIME_RULES } from "@core/time-rules/timeRules";
import { SettingsView } from "@dashboard/components/settings/SettingsView";
import { setApiHost } from "@dashboard/lib/api/apiHost";
import {
  NOTIFICATION_ASK_STORAGE_KEY,
  resetNotificationAskForTests,
} from "@dashboard/lib/notifications/ask/notificationAskStore";
import { setNotificationHost } from "@dashboard/lib/notifications/notificationHost";
import {
  NOTIFICATION_EVENTS_STORAGE_KEY,
  NOTIFICATIONS_STORAGE_KEY,
  resetNotificationSettingForTests,
} from "@dashboard/lib/notifications/notificationSetting";
import { resetThemeForTests, THEME_STORAGE_KEY } from "@dashboard/lib/shell/theme";
import {
  forgetPresses,
  holdKey,
  middleOf,
  pointAway,
  pressAt,
  startAtTop,
} from "@tests/support/browser/browser";
import { rgbOf, warmPaint } from "@tests/support/browser/colours";
import { preferColorScheme } from "@tests/support/browser/media";
import { fakeNotificationHost, type FakeNotificationHost } from "@tests/support/notifications";

/**
 * The notification system is a stand-in in every test here, so nothing asks
 * this browser for permission. It starts as a browser that has not been asked,
 * and whose person would say yes.
 */
let host: FakeNotificationHost;

/** What the app says about email, as `/api/email` would. Off unless a test says otherwise. */
const EMAIL_OFF: EmailStatusResponse = {
  on: false,
  to: null,
  events: null,
  afterMs: null,
  asking: null,
  problem: null,
  last: null,
  limitedUntil: null,
};
let email: EmailStatusResponse | null;
/** What the app says about the webhook, as `/api/webhook` would. Off unless a test says otherwise. */
const WEBHOOK_OFF: WebhookStatusResponse = {
  on: false,
  host: null,
  events: null,
  afterMs: null,
  asking: null,
  problem: null,
  last: null,
  limitedUntil: null,
};
let webhook: WebhookStatusResponse | null;
/** What the app says about ntfy, as `/api/ntfy` would. Off unless a test says otherwise. */
const NTFY_OFF: NtfyStatusResponse = {
  on: false,
  host: null,
  tokenSet: null,
  events: null,
  afterMs: null,
  asking: null,
  problem: null,
  last: null,
  limitedUntil: null,
};
let ntfy: NtfyStatusResponse | null;
/** What the app says about Pushover, as `/api/pushover` would. Off unless a test says otherwise. */
const PUSHOVER_OFF: PushoverStatusResponse = {
  on: false,
  events: null,
  afterMs: null,
  asking: null,
  problem: null,
  last: null,
  limitedUntil: null,
};
let pushover: PushoverStatusResponse | null;
/**
 * What the app answers a press of Send a test with, as `POST /api/phone/test`
 * would, and each request it was sent. The answer can be held back until the
 * test lets it go.
 */
let testAnswer: { status: number; body: unknown; held?: Promise<void> };
let tests: { init: RequestInit | undefined }[];
/** What the app says about pull requests, as `/api/pull-requests` would. Off unless a test says otherwise. */
const PULL_REQUESTS_OFF: PullRequestsStatusResponse = {
  on: false,
  problem: null,
  gh: null,
  last: null,
};
let pullRequests: PullRequestsStatusResponse | null;
/** What the app says of the time rules and the permission rules, as `/api/settings` would: all off, and none. */
const SETTINGS: SettingsResponse = {
  timeRules: DEFAULT_TIME_RULES,
  file: "~/.agent-lookout/settings.json",
  problem: null,
  permissionRules: [],
  permissionRulesProblem: null,
  ruleAnswers: [],
  ruleAnswersSince: Date.now() - 60_000,
};
/** The version of Agent Lookout that answers `/api/health`: the page's own unless a test says otherwise, and null for none. */
let running: string | null;
/** Whether the Mac app keeps the Mac awake, as `GET /api/app/keep-awake` says on first launch. */
const KEEP_AWAKE_OFF = { on: false, holding: false, failed: false };
/** The paths the view asked the app for. */
let asked: string[];
/**
 * What the Mac app says of its own notifications: the reason macOS gave the
 * last time it refused one, as `GET /api/app/notifications` would, and what
 * macOS made of a test, as `POST /api/app/notifications/test` would, with each
 * test asked for. The answer can be held back until the test lets it go.
 */
let lastRefusal: string | null;
/** Holds back the answer to `GET /api/app/notifications` until the test lets it go. */
let refusalRead: Promise<void> | undefined;
let macTest: { status: number; body: unknown; held?: Promise<void> };
let macTests: { init: RequestInit | undefined }[];

beforeEach(() => {
  host = fakeNotificationHost();
  setNotificationHost(host);
  email = EMAIL_OFF;
  webhook = WEBHOOK_OFF;
  ntfy = NTFY_OFF;
  pushover = PUSHOVER_OFF;
  pullRequests = PULL_REQUESTS_OFF;
  running = __APP_VERSION__;
  testAnswer = { status: 200, body: { ok: true, channel: "ntfy", sentAt: Date.now() } };
  tests = [];
  asked = [];
  lastRefusal = null;
  refusalRead = undefined;
  macTest = { status: 200, body: { outcome: "shown" } };
  macTests = [];
  setApiHost(async (path, init) => {
    asked.push(path);
    if (path === "/api/app/notifications/test" || path === "/api/app/notifications") {
      if (path === "/api/app/notifications") {
        await refusalRead;
        return new Response(JSON.stringify({ lastRefusal }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      macTests.push({ init });
      await macTest.held;
      return new Response(JSON.stringify(macTest.body), {
        status: macTest.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === "/api/health") {
      if (running === null) throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify({ ok: true, version: running }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === "/api/phone/test") {
      tests.push({ init });
      await testAnswer.held;
      return new Response(JSON.stringify(testAnswer.body), {
        status: testAnswer.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    const answer =
      path === "/api/webhook"
        ? webhook
        : path === "/api/ntfy"
          ? ntfy
          : path === "/api/pushover"
            ? pushover
            : path === "/api/pull-requests"
              ? pullRequests
              : path === "/api/settings"
                ? SETTINGS
                : path === "/api/app/keep-awake"
                  ? KEEP_AWAKE_OFF
                  : email;
    if (answer === null) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(answer), {
      headers: { "Content-Type": "application/json" },
    });
  });
});

afterEach(async () => {
  // Unmounted first: a view still up after the reset can draw again, read the
  // storage just cleared and keep that for the next test.
  await cleanup();
  localStorage.clear();
  resetThemeForTests();
  resetNotificationSettingForTests();
  resetNotificationAskForTests();
  setNotificationHost();
  setApiHost();
  document.documentElement.removeAttribute("data-theme");
});

test("the theme offers Night, Day and System, named for assistive technology, with Night the default", async () => {
  const screen = await render(<SettingsView />);
  const theme = screen.getByRole("radiogroup", { name: "Theme" });

  await expect.element(screen.getByRole("region", { name: "Theme" })).toBeVisible();
  expect(
    [...theme.element().querySelectorAll('[role="radio"]')].map((radio) => [
      radio.textContent,
      radio.getAttribute("aria-label"),
    ]),
  ).toEqual([
    ["Night", "Dark theme"],
    ["Day", "Light theme"],
    ["System", "Follow the computer's setting"],
  ]);
  await expect.element(screen.getByRole("radio", { name: "Dark theme" })).toBeChecked();
});

test("a theme chosen here is applied and remembered", async () => {
  const screen = await render(<SettingsView />);

  await screen.getByRole("radio", { name: "Light theme" }).click();
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  expect(getComputedStyle(document.documentElement).backgroundColor).toBe("rgb(212, 208, 202)");
  await expect.element(screen.getByRole("radio", { name: "Light theme" })).toBeChecked();

  // Remembered: the page is drawn afresh and the choice is still there.
  await screen.unmount();
  resetThemeForTests();
  const again = await render(<SettingsView />);
  await expect.element(again.getByRole("radio", { name: "Light theme" })).toBeChecked();
});

test("System follows the computer's setting, and changes when it does", async () => {
  await preferColorScheme("light");
  const screen = await render(<SettingsView />);

  await screen.getByRole("radio", { name: "Follow the computer's setting" }).click();
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");

  await preferColorScheme("dark");
  await vi.waitFor(() => expect(document.documentElement.getAttribute("data-theme")).toBe("dark"));
  expect(getComputedStyle(document.documentElement).backgroundColor).toBe("rgb(6, 6, 5)");
  // The choice is still System: only what it resolves to has changed.
  await expect
    .element(screen.getByRole("radio", { name: "Follow the computer's setting" }))
    .toBeChecked();
});

test("the facts about this copy say its version and that Agent Lookout sends its data nowhere", async () => {
  const screen = await render(<SettingsView />);
  const copy = screen.getByRole("region", { name: "This copy" });
  await yourData(screen);

  const rows = [...copy.element().querySelectorAll('[data-slot="fact-row"]')].map((row) => [
    row.querySelector("dt")?.textContent,
    row.querySelector("dd")?.textContent,
  ]);
  expect(rows).toEqual([
    ["Version", `v${__APP_VERSION__}`],
    ["Your data", "Agent Lookout sends it nowhere"],
  ]);
  expect(__APP_VERSION__).toMatch(/^\d+\.\d+\.\d+/);
  // The version running is the page's own, so nothing asks for a reload.
  expect(asked).toContain("/api/health");
  expect(copy.element().querySelector('[data-part="note"]')).toBeNull();
});

/** The version This copy gives, and the line under it, if any. */
const versionRow = (screen: Awaited<ReturnType<typeof render>>) => {
  const row = screen
    .getByRole("region", { name: "This copy" })
    .element()
    .querySelector('[data-slot="fact-row"]') as HTMLElement;
  return [
    row.querySelector("dd")?.textContent,
    row.querySelector('[data-part="note"]')?.textContent ?? null,
  ];
};

const OLDER_PAGE = `This page is from v${__APP_VERSION__}, not the version running. Reload it.`;

test.each([1280, 375])(
  "at %i pixels, when the version running is not the page's, This copy gives the one running and, under it, says to reload the page",
  async (width) => {
    await page.viewport(width, 900);
    onTestFinished(() => page.viewport(1280, 900));
    running = "99.0.0";
    const screen = await render(<SettingsView />);

    await vi.waitFor(() => expect(versionRow(screen)).toEqual(["v99.0.0", OLDER_PAGE]));
    const card = screen.getByRole("region", { name: "This copy" }).element();
    const row = card.querySelector('[data-slot="fact-row"]') as HTMLElement;
    const note = row.querySelector('[data-part="note"]') as HTMLElement;
    expect(note.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      (row.querySelector("dd") as HTMLElement).getBoundingClientRect().bottom,
    );
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    expect(note.getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right - 24 + 0.5,
    );
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

test("the version running is read again when Agent Lookout has been started again, and only then", async () => {
  const startedAt = Date.now() - 60_000;
  const screen = await render(<SettingsView history={{ ...KEPT_ELSEWHERE, startedAt }} />);
  await vi.waitFor(() => expect(asked).toContain("/api/health"));
  expect(versionRow(screen)).toEqual([`v${__APP_VERSION__}`, null]);

  // Updated and started again while the page is open.
  running = "99.0.0";
  const reads = () => asked.filter((path) => path === "/api/health").length;
  await screen.rerender(<SettingsView history={{ ...KEPT_ELSEWHERE, startedAt }} />);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(reads()).toBe(1);
  expect(versionRow(screen)).toEqual([`v${__APP_VERSION__}`, null]);

  await screen.rerender(
    <SettingsView history={{ ...KEPT_ELSEWHERE, startedAt: startedAt + 30_000 }} />,
  );
  await vi.waitFor(() => expect(versionRow(screen)).toEqual(["v99.0.0", OLDER_PAGE]));
  expect(reads()).toBe(2);

  // A read that gets no answer keeps the version last read.
  running = null;
  await screen.rerender(
    <SettingsView history={{ ...KEPT_ELSEWHERE, startedAt: startedAt + 60_000 }} />,
  );
  await vi.waitFor(() => expect(reads()).toBe(3));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(versionRow(screen)).toEqual(["v99.0.0", OLDER_PAGE]);
});

test("when Agent Lookout does not say which version runs, This copy gives the page's own, and asks for no reload", async () => {
  running = null;
  const screen = await render(<SettingsView />);
  await vi.waitFor(() => expect(asked).toContain("/api/health"));
  await yourData(screen);

  expect(versionRow(screen)).toEqual([`v${__APP_VERSION__}`, null]);
});

test("in a browser there is no Menu bar, Keep awake or Updates card, and nothing asks the app", async () => {
  // No `inApp`: the view tells a browser from the app by the page's own address.
  const screen = await render(<SettingsView />);
  await expect.element(screen.getByRole("region", { name: "This copy" })).toBeVisible();
  expect(screen.getByRole("region", { name: "Menu bar" }).elements()).toHaveLength(0);
  expect(screen.getByRole("region", { name: "Keep awake" }).elements()).toHaveLength(0);
  expect(screen.getByRole("radiogroup", { name: "Keep the Mac awake" }).elements()).toHaveLength(0);
  expect(screen.getByRole("region", { name: "Updates" }).elements()).toHaveLength(0);
  expect(asked.filter((path) => path.startsWith("/api/app/keep-awake"))).toEqual([]);
  expect(asked.some((path) => path.startsWith("/api/app/"))).toBe(false);
});

test("in the Mac app, Menu bar, Keep awake and Updates follow History, among the settings the page changes", async () => {
  const screen = await render(<SettingsView inApp />);
  await expect.element(screen.getByRole("region", { name: "Menu bar" })).toBeVisible();
  await expect.element(screen.getByRole("region", { name: "Keep awake" })).toBeVisible();
  await expect.element(screen.getByRole("region", { name: "Updates" })).toBeVisible();
  const titles = [...screen.container.querySelectorAll('[data-slot="section-card"] h2')].map(
    (title) => title.textContent,
  );
  expect(titles).toEqual([
    "Theme",
    "Notifications",
    "Time rules",
    "History",
    "Menu bar",
    "Keep awake",
    "Updates",
    "Email",
    "Webhook",
    "ntfy",
    "Pushover",
    "Pull requests",
    "Permission prompts",
    "Permission rules",
    "This copy",
  ]);
  // In the left column, with Theme, Notifications and History.
  const notifications = screen.getByRole("region", { name: "Notifications" }).element();
  const updates = screen.getByRole("region", { name: "Updates" }).element();
  const menuBar = screen.getByRole("region", { name: "Menu bar" }).element();
  const keepAwake = screen.getByRole("region", { name: "Keep awake" }).element();
  expect(updates.parentElement).toBe(notifications.parentElement);
  expect(menuBar.parentElement).toBe(notifications.parentElement);
  expect(keepAwake.parentElement).toBe(notifications.parentElement);
  // Right after Menu bar and right before Updates, in that column.
  const column = [...(notifications.parentElement?.children ?? [])];
  expect(column.indexOf(keepAwake)).toBe(column.indexOf(menuBar) + 1);
  expect(column.indexOf(updates)).toBe(column.indexOf(keepAwake) + 1);
  // Its switch reads what the app answers, and drawing the view turns nothing.
  await expect
    .element(screen.getByRole("region", { name: "Keep awake" }).getByRole("radio", { name: "Off" }))
    .toBeChecked();
  expect(asked).toContain("/api/app/update");
  expect(asked).toContain("/api/app/menu-bar");
  expect(asked).toContain("/api/app/keep-awake");
  expect(asked).not.toContain("/api/app/keep-awake/setting");
});

test.each(["dark", "light"] as const)(
  "in the %s theme the view is glass cards, with no warm colour",
  async (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    const screen = await render(<SettingsView />);

    await expect.element(screen.getByRole("radiogroup", { name: "Quiet hours" })).toBeVisible();
    const cards = screen.container.querySelectorAll('[data-slot="section-card"]');
    expect(cards).toHaveLength(12);
    for (const card of cards) {
      expect(getComputedStyle(card).backgroundColor).toBe(rgbOf("var(--glass-card)"));
      expect(getComputedStyle(card).borderRadius).toBe("24px");
      expect(getComputedStyle(card).backdropFilter).toBe("none");
    }
    // The choice of theme is the recessed well with its thumb.
    const well = screen.getByRole("radiogroup", { name: "Theme" }).element();
    expect(getComputedStyle(well).backgroundColor).toBe(rgbOf("var(--well)"));
    expect(well.querySelector('[data-part="thumb"]')).not.toBeNull();
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

/** What the facts about this copy say of the person's data, as it stands. */
const yourDataNow = (screen: Awaited<ReturnType<typeof render>>) =>
  screen
    .getByRole("region", { name: "This copy" })
    .element()
    .querySelector('[data-slot="fact-row"] + [data-slot="fact-row"] dd')?.textContent;

/** What the facts about this copy say of the person's data, once every card has its answer. */
async function yourData(screen: Awaited<ReturnType<typeof render>>) {
  await vi.waitFor(() => expect(yourDataNow(screen)).not.toBe(""));
  return yourDataNow(screen);
}

const notifications = (screen: Awaited<ReturnType<typeof render>>) =>
  screen.getByRole("region", { name: "Notifications" });

/** The line that says whether email is set up. */
const emailState = (screen: Awaited<ReturnType<typeof render>>) =>
  screen
    .getByRole("region", { name: "Email" })
    .element()
    .querySelector('[data-part="state"]') as HTMLElement;

/** The line that says whether the webhook is set up. */
const webhookState = (screen: Awaited<ReturnType<typeof render>>) =>
  screen
    .getByRole("region", { name: "Webhook" })
    .element()
    .querySelector('[data-part="state"]') as HTMLElement;

/** The words that say whether notifications are on. */
const stateOf = (screen: Awaited<ReturnType<typeof render>>) =>
  notifications(screen).element().querySelector('[data-part="state"]') as HTMLElement;

test("notifications are off by default, said in words beside one button that turns them on", async () => {
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await expect.element(card).toBeVisible();
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
  // The state is said again to a screen reader when it changes.
  expect(stateOf(screen).getAttribute("aria-live")).toBe("polite");
  const buttons = card.getByRole("button").elements();
  expect(buttons.map((button) => button.textContent)).toEqual(["Turn on notifications"]);
  // Nothing is wrong, so there is no note.
  expect(card.element().querySelector('[data-slot="callout"]')).toBeNull();
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBeNull();
});

test("drawing the view never asks the browser for permission, whatever was chosen before", async () => {
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");

  const screen = await render(<SettingsView />);
  await expect.element(notifications(screen)).toBeVisible();
  await screen.rerender(<SettingsView />);

  expect(host.asked).toBe(0);
  expect(host.shown).toEqual([]);
  // Chosen before, but the browser has not allowed it, so they are not on.
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
});

test("pressing the button asks the browser, and once allowed they are on, the button turns them off, and the choice is remembered", async () => {
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await card.getByRole("button", { name: "Turn on notifications" }).click();

  await expect.element(card.getByRole("button", { name: "Turn off notifications" })).toBeVisible();
  expect(host.asked).toBe(1);
  expect(stateOf(screen).textContent).toBe("Notifications are on.");
  expect(card.getByRole("button").elements()).toHaveLength(1);
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("on");
  // Turning them on shows nothing by itself.
  expect(host.shown).toEqual([]);

  // Remembered: the page is drawn afresh and they are still on, without asking again.
  await screen.unmount();
  resetNotificationSettingForTests();
  forgetPresses();
  const again = await render(<SettingsView />);
  expect(stateOf(again).textContent).toBe("Notifications are on.");
  expect(host.asked).toBe(1);

  await notifications(again).getByRole("button", { name: "Turn off notifications" }).click();
  await expect
    .element(notifications(again).getByRole("button", { name: "Turn on notifications" }))
    .toBeVisible();
  expect(stateOf(again).textContent).toBe("Notifications are off.");
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("off");
});

test('turning notifications off here stops the Overview\'s question for good: it stores {"stopped":true}, and turning them on stores nothing there', async () => {
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await card.getByRole("button", { name: "Turn on notifications" }).click();
  await expect.element(card.getByRole("button", { name: "Turn off notifications" })).toBeVisible();
  expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBeNull();

  forgetPresses();
  await card.getByRole("button", { name: "Turn off notifications" }).click();
  await expect.element(card.getByRole("button", { name: "Turn on notifications" })).toBeVisible();
  expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBe('{"stopped":true}');
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("off");
});

test("drawing the view writes nothing under the question's key", async () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  onTestFinished(() => setItem.mockRestore());
  const screen = await render(<SettingsView />);
  await expect.element(notifications(screen)).toBeVisible();
  await screen.rerender(<SettingsView />);

  expect(setItem.mock.calls.filter(([key]) => key === NOTIFICATION_ASK_STORAGE_KEY)).toEqual([]);
  expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBeNull();
});

test("the keyboard's focus stays on the button as it changes from on to off", async () => {
  const screen = await render(<SettingsView />);
  const button = notifications(screen).getByRole("button");
  (button.element() as HTMLButtonElement).focus();

  await userEvent.keyboard("{Enter}");
  await expect.element(button).toHaveTextContent("Turn off notifications");
  await expect.element(button).toHaveFocus();

  // With another key between, which a key held would not have.
  await userEvent.keyboard("{Shift}");
  await userEvent.keyboard(" ");
  await expect.element(button).toHaveTextContent("Turn on notifications");
  await expect.element(button).toHaveFocus();
});

test("a double click on Turn on notifications leaves them on, and so does Enter held on it", async () => {
  const screen = await render(<SettingsView />);
  const button = notifications(screen).getByRole("button");
  await pressAt(...middleOf(button.element()), 2);
  await expect.element(button).toHaveTextContent("Turn off notifications");
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("on");

  await screen.unmount();
  localStorage.clear();
  resetNotificationSettingForTests();
  forgetPresses();
  const again = await render(<SettingsView />);
  (notifications(again).getByRole("button").element() as HTMLButtonElement).focus();
  await holdKey("Enter", 10);
  await expect
    .element(notifications(again).getByRole("button"))
    .toHaveTextContent("Turn off notifications");
  expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBeNull();
});

test("when the browser refuses, they stay off and a note says they are blocked and what to do", async () => {
  host.answer = "denied";
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await card.getByRole("button", { name: "Turn on notifications" }).click();

  const note = card.getByRole("status");
  await expect.element(note).toBeVisible();
  expect(note.element().getAttribute("data-tone")).toBe("info");
  expect(note.element().textContent).toBe(
    "Notifications are blocked" +
      "Your browser is blocking notifications from this address. Allow them for this address in the browser's site settings, then turn them on here.",
  );
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
  // The button stays, for when the browser has been told to allow them.
  await expect.element(card.getByRole("button", { name: "Turn on notifications" })).toBeVisible();
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBeNull();

  // Blocked is the browser's last word: pressing again does not ask again.
  await card.getByRole("button", { name: "Turn on notifications" }).click();
  expect(host.asked).toBe(1);
});

test("once the browser allows them again, the note goes when the person comes back, and the button turns them on", async () => {
  host.state = "denied";
  const screen = await render(<SettingsView />);
  const card = notifications(screen);
  await expect.element(card.getByRole("status")).toBeVisible();

  // Allowed in the browser's own settings, then back to this page.
  host.state = "granted";
  window.dispatchEvent(new Event("focus"));

  await expect.element(card.getByRole("status")).not.toBeInTheDocument();
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
  await card.getByRole("button", { name: "Turn on notifications" }).click();
  await expect.element(card.getByRole("button", { name: "Turn off notifications" })).toBeVisible();
  expect(host.asked).toBe(0);
});

test("when the browser's permission is taken away while they are on, the card says off and blocked once the person comes back", async () => {
  host.state = "granted";
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");
  const screen = await render(<SettingsView />);
  const card = notifications(screen);
  expect(stateOf(screen).textContent).toBe("Notifications are on.");

  // Blocked in the browser's own settings, then back to this page.
  host.state = "denied";
  document.dispatchEvent(new Event("visibilitychange"));

  await expect.element(card.getByRole("status")).toBeVisible();
  expect(card.getByRole("status").element().textContent).toContain("Notifications are blocked");
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
  expect(
    card
      .getByRole("button")
      .elements()
      .map((button) => button.textContent),
  ).toEqual(["Turn on notifications"]);
  // The choice is the person's, and is kept for when the browser allows them again.
  expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("on");
  expect(host.asked).toBe(0);
});

test("a choice made in another tab at this address shows here without a reload", async () => {
  host.state = "granted";
  const screen = await render(<SettingsView />);
  const card = notifications(screen);
  expect(stateOf(screen).textContent).toBe("Notifications are off.");

  // The other tab turns them on. This one hears it as a storage event.
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");
  window.dispatchEvent(new StorageEvent("storage", { key: NOTIFICATIONS_STORAGE_KEY }));

  await expect.element(card.getByRole("button", { name: "Turn off notifications" })).toBeVisible();
  expect(stateOf(screen).textContent).toBe("Notifications are on.");
  expect(host.asked).toBe(0);
});

test("a browser that cannot show notifications says so, and offers no button", async () => {
  host.state = "unsupported";
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  const note = card.getByRole("status");
  await expect.element(note).toBeVisible();
  expect(note.element().textContent).toBe(
    "This browser cannot show notifications" +
      "Open Agent Lookout in a browser that can, then turn them on here.",
  );
  expect(stateOf(screen).textContent).toBe("Notifications are off.");
  expect(card.getByRole("button").elements()).toEqual([]);
  expect(host.asked).toBe(0);
});

test.each(["denied", "unsupported"] as const)(
  "when the browser's answer is %s, nothing under the note says the browser can show a notification",
  async (state) => {
    host.state = state;
    const screen = await render(<SettingsView />);
    const card = notifications(screen);
    await expect.element(card.getByRole("status")).toBeVisible();

    const words = card.element().textContent ?? "";
    expect(words).not.toMatch(/browser can\b/i);
    // What turning them on does is still said, as what happens once they are on.
    expect(words).toContain(
      "With Needs you on, a notification appears each time a session starts waiting for you.",
    );
  },
);

test("the card says what a notification holds, that on a Mac they arrive with no tab open while the app keeps running, and which sessions can be seen waiting", async () => {
  const screen = await render(<SettingsView />);
  const words = notifications(screen).element().textContent ?? "";

  expect(words).toContain(
    "With Needs you on, a notification appears each time a session starts waiting for you. It names the session and the reason, and is cleared when the session moves on.",
  );
  expect(words).toContain(
    "On a Mac they also arrive when no dashboard tab is open, for as long as Agent Lookout keeps running, and those stay until you clear them. What each agent can report, under Sources, says which agents can be seen waiting.",
  );
  // Sources is named as a link to it.
  expect(
    notifications(screen).getByRole("link", { name: "Sources" }).element().getAttribute("href"),
  ).toBe("#sources");
  // One switch covers the page's notifications and the app's own.
  expect(notifications(screen).getByRole("button").elements()).toHaveLength(1);
});

describe("in the Mac app", () => {
  /** As the app's window has it: the page may show notifications, whatever macOS decides. */
  beforeEach(() => {
    host.state = "granted";
  });

  /** The line beside Send a test. */
  const testLine = (screen: Awaited<ReturnType<typeof render>>) =>
    notifications(screen).element().querySelector('[data-part="test"]') as HTMLElement;

  test("the card speaks of macOS and this app, never of a browser or a tab, and says the app's setting is its own", async () => {
    const screen = await render(<SettingsView inApp />);
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are off in this app.");
    const words = notifications(screen).element().textContent ?? "";

    expect(words).toContain(
      "This setting is the app's own. Turning notifications on in a browser does not turn them on here.",
    );
    expect(words).toContain(
      "They come from Agent Lookout itself, with this window open or closed, for as long as it keeps running. While it holds a session's permission request, the notification of its wait has Deny, and Allow too for a short command it can show whole.",
    );
    expect(words).not.toContain("while this window is closed");
    expect(words).toContain(
      "macOS hides their banners while the display is shared or mirrored, unless Allow notifications when mirroring or sharing the display is on, in System Settings under Notifications.",
    );
    expect(words).not.toMatch(/browser's|your browser|dashboard tab/i);
    expect(
      notifications(screen)
        .getByRole("button")
        .elements()
        .map((button) => button.textContent),
    ).toEqual(["Turn on notifications", "Send a test"]);
    // It reads once whether macOS refused the last one, and sends nothing.
    await vi.waitFor(() => expect(asked).toContain("/api/app/notifications"));
    expect(macTests).toEqual([]);
  });

  test("in a browser the card is as it was: no Send a test, and nothing asks the app about notifications", async () => {
    const screen = await render(<SettingsView inApp={false} />);
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are off.");
    expect(notifications(screen).getByRole("button", { name: "Send a test" }).elements()).toEqual(
      [],
    );
    expect(notifications(screen).element().textContent).not.toContain("the app's own");
    expect(asked.some((path) => path.startsWith("/api/app/notifications"))).toBe(false);
  });

  test("Turn on notifications stores on, asks the browser nothing, and sends a test so macOS asks then, saying what it answered", async () => {
    const screen = await render(<SettingsView inApp />);
    await notifications(screen).getByRole("button", { name: "Turn on notifications" }).click();

    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
    expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe("on");
    expect(host.asked).toBe(0);
    await vi.waitFor(() => expect(macTests).toHaveLength(1));
    const [{ init }] = macTests as [{ init: RequestInit | undefined }];
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe("{}");
    expect(new Headers(init?.headers).get("X-Agent-Lookout-Action")).toBe("notification-test");
    await vi.waitFor(() =>
      expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
    );

    // Turning them off sends nothing.
    forgetPresses();
    await notifications(screen).getByRole("button", { name: "Turn off notifications" }).click();
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are off in this app.");
    expect(macTests).toHaveLength(1);
  });

  test('turning notifications off in the app stops the Overview\'s question there for good: it stores {"stopped":true}, and turning them on stores nothing there', async () => {
    const screen = await render(<SettingsView inApp />);
    await notifications(screen).getByRole("button", { name: "Turn on notifications" }).click();
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
    expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBeNull();

    forgetPresses();
    await notifications(screen).getByRole("button", { name: "Turn off notifications" }).click();
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are off in this app.");
    expect(localStorage.getItem(NOTIFICATION_ASK_STORAGE_KEY)).toBe('{"stopped":true}');
  });

  test("Send a test says it is sending, then what macOS made of it, and keeps its focus", async () => {
    let release = () => {};
    macTest = {
      status: 200,
      body: { outcome: "shown" },
      held: new Promise((resolve) => {
        release = resolve;
      }),
    };
    const screen = await render(<SettingsView inApp />);
    const button = notifications(screen).getByRole("button", { name: "Send a test" });
    await button.click();

    const line = testLine(screen);
    expect(line.getAttribute("role")).toBe("status");
    await vi.waitFor(() => expect(line.textContent).toBe("Sending a test…"));
    expect(button.element().getAttribute("aria-disabled")).toBe("true");
    // A second press while one is under way sends nothing.
    (button.element() as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(macTests).toHaveLength(1);

    release();
    await vi.waitFor(() =>
      expect(line.textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
    );
    expect(button.element().getAttribute("aria-disabled")).toBeNull();
    expect(document.activeElement).toBe(button.element());
    expect(notifications(screen).element().querySelector('[data-slot="callout"]')).toBeNull();
    // Testing changes nothing of the choice.
    expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBeNull();
  });

  test.each(["dark", "light"] as const)(
    "in the %s theme, when macOS refuses, a quiet note says so with what to do and macOS's words, and the state says they are not shown",
    async (theme) => {
      document.documentElement.setAttribute("data-theme", theme);
      notificationsOn();
      macTest = {
        status: 200,
        body: {
          outcome: "refused",
          reason: "Notifications are not allowed for this application",
        },
      };
      const screen = await render(<SettingsView inApp />);
      await notifications(screen).getByRole("button", { name: "Send a test" }).click();

      const note = notifications(screen)
        .getByRole("status")
        .filter({ hasText: "macOS did not allow it" })
        .last();
      await expect.element(note).toBeVisible();
      expect(note.element().getAttribute("data-slot")).toBe("callout");
      await expect
        .element(note)
        .toHaveTextContent(
          "Open System Settings, choose Notifications, then Agent Lookout, and turn on Allow notifications. Then send a test again.",
        );
      await expect
        .element(note)
        .toHaveTextContent("macOS said: Notifications are not allowed for this application");
      // What a developer's copy does is for the guide, not for everyone who uses the app.
      expect(notifications(screen).element().textContent).not.toMatch(/npm run|Electron/);
      expect(note.element().querySelector("code")).toBeNull();
      // The quiet note, not the error.
      expect(getComputedStyle(note.element()).backgroundColor).toBe(rgbOf("var(--fill-quiet)"));
      // The line, there from the start, says it and what to do for a screen reader alone.
      expect(testLine(screen).textContent).toBe(
        "macOS did not allow it. Open System Settings, choose Notifications, then Agent Lookout, and turn on Allow notifications. Then send a test again.",
      );
      // On, but not claimed to work.
      await expect
        .element(stateOf(screen))
        .toHaveTextContent("Notifications are on in this app, but macOS is not showing them.");
      await pointAway();
      expect(warmPaint(screen.container)).toEqual([]);
    },
  );

  test("when macOS has not answered yet, as while it asks, the line says what to do", async () => {
    macTest = { status: 200, body: { outcome: "no-answer" } };
    const screen = await render(<SettingsView inApp />);
    await notifications(screen).getByRole("button", { name: "Send a test" }).click();
    await vi.waitFor(() =>
      expect(testLine(screen).textContent).toBe(
        "macOS has not answered yet. If it asks whether Agent Lookout may show notifications, allow them, then send a test again.",
      ),
    );
    expect(notifications(screen).element().querySelector('[data-slot="callout"]')).toBeNull();
  });

  test.each<[string, { status: number; body: unknown }, string, string, string]>([
    [
      "the app could not show one",
      { status: 200, body: { outcome: "unsupported" } },
      "Agent Lookout could not show a notification",
      "Quit Agent Lookout, open it again, and send another test.",
      "Agent Lookout could not show a notification. Quit Agent Lookout, open it again, and send another test.",
    ],
    [
      "the app does not answer",
      { status: 500, body: { error: "The app ran into an unexpected problem." } },
      "The test was not sent",
      "Agent Lookout did not answer. Try again in a moment.",
      "The test was not sent. Agent Lookout did not answer. Try again in a moment.",
    ],
  ])(
    "when %s, a note says so and what to do, and the line says both for a screen reader",
    async (_what, answer, title, body, line) => {
      macTest = answer;
      const screen = await render(<SettingsView inApp />);
      await notifications(screen).getByRole("button", { name: "Send a test" }).click();
      const note = notifications(screen).getByRole("status").filter({ hasText: title }).last();
      await expect.element(note).toBeVisible();
      expect(note.element().getAttribute("data-slot")).toBe("callout");
      // A title says what happened, and the words under it what to do.
      const words = [...note.element().querySelectorAll("p")].map((p) => p.textContent);
      expect(words).toEqual([title, body]);
      expect(testLine(screen).textContent).toBe(line);
      // Not this Mac's fault when Electron could not make it: no word blames it.
      expect(notifications(screen).element().textContent).not.toContain("This Mac cannot");
    },
  );

  test("a refusal macOS gave before is said when the card is drawn, and goes once a test is shown", async () => {
    notificationsOn();
    lastRefusal = "Notifications are not allowed for this application";
    const screen = await render(<SettingsView inApp />);
    const note = notifications(screen)
      .getByRole("status")
      .filter({ hasText: "macOS did not show the last notification" })
      .last();
    await expect.element(note).toBeVisible();
    await expect
      .element(note)
      .toHaveTextContent("macOS said: Notifications are not allowed for this application");
    await expect
      .element(stateOf(screen))
      .toHaveTextContent("Notifications are on in this app, but macOS is not showing them.");

    await notifications(screen).getByRole("button", { name: "Send a test" }).click();
    await vi.waitFor(() =>
      expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
    );
    expect(notifications(screen).element().querySelector('[data-slot="callout"]')).toBeNull();
    await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
  });

  test("a refusal macOS gave before is still said while a test is under way, and after one the app did not answer", async () => {
    notificationsOn();
    lastRefusal = "Notifications are not allowed for this application";
    let release = () => {};
    macTest = {
      status: 500,
      body: { error: "The app ran into an unexpected problem." },
      held: new Promise((resolve) => {
        release = resolve;
      }),
    };
    const screen = await render(<SettingsView inApp />);
    const earlier = notifications(screen)
      .getByRole("status")
      .filter({ hasText: "macOS did not show the last notification" })
      .last();
    await expect.element(earlier).toBeVisible();
    const refusedState = "Notifications are on in this app, but macOS is not showing them.";

    await notifications(screen).getByRole("button", { name: "Send a test" }).click();
    await vi.waitFor(() => expect(testLine(screen).textContent).toBe("Sending a test…"));
    await expect.element(stateOf(screen)).toHaveTextContent(refusedState);
    await expect.element(earlier).toBeVisible();

    release();
    await expect
      .element(
        notifications(screen)
          .getByRole("status")
          .filter({ hasText: "The test was not sent" })
          .last(),
      )
      .toBeVisible();
    await expect.element(stateOf(screen)).toHaveTextContent(refusedState);
    await expect.element(earlier).toBeVisible();
  });

  describe("a second press", () => {
    const REASON = "Notifications are not allowed for this application";
    const REFUSED_STATE = "Notifications are on in this app, but macOS is not showing them.";
    const LAST = "macOS did not show the last notification";
    /** The note on the last refusal, or null while it is not drawn. */
    const lastNote = (screen: Awaited<ReturnType<typeof render>>) =>
      [...notifications(screen).element().querySelectorAll('[data-slot="callout"]')].find((note) =>
        note.textContent?.includes(LAST),
      ) ?? null;
    /** A test answer held back until the returned function lets it go. */
    const held = (status: number, body: unknown) => {
      let release = () => {};
      macTest = {
        status,
        body,
        held: new Promise((resolve) => {
          release = resolve;
        }),
      };
      return () => release();
    };

    test("after a test macOS refused, the next says that refusal while it is under way, and goes once one is shown", async () => {
      notificationsOn();
      // Nothing was refused when the card was drawn.
      macTest = { status: 200, body: { outcome: "refused", reason: REASON } };
      const screen = await render(<SettingsView inApp />);
      await vi.waitFor(() => expect(asked).toContain("/api/app/notifications"));
      const button = notifications(screen).getByRole("button", { name: "Send a test" });
      await button.click();
      await vi.waitFor(() =>
        expect(testLine(screen).textContent).toMatch(
          /^macOS did not allow it\. Open System Settings/,
        ),
      );

      const release = held(200, { outcome: "shown" });
      await button.click();
      await vi.waitFor(() => expect(testLine(screen).textContent).toBe("Sending a test…"));
      await vi.waitFor(() =>
        expect(lastNote(screen)?.textContent).toContain(`macOS said: ${REASON}`),
      );
      await expect.element(stateOf(screen)).toHaveTextContent(REFUSED_STATE);

      release();
      await vi.waitFor(() =>
        expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
      );
      expect(notifications(screen).element().querySelector('[data-slot="callout"]')).toBeNull();
      await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
    });

    test("after a test macOS showed, a refusal said when the card was drawn does not come back, while the next is under way or after the app did not answer", async () => {
      notificationsOn();
      lastRefusal = REASON;
      const screen = await render(<SettingsView inApp />);
      await vi.waitFor(() => expect(lastNote(screen)).not.toBeNull());
      const button = notifications(screen).getByRole("button", { name: "Send a test" });
      await button.click();
      await vi.waitFor(() =>
        expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
      );
      expect(lastNote(screen)).toBeNull();

      const release = held(500, { error: "The app ran into an unexpected problem." });
      await button.click();
      await vi.waitFor(() => expect(testLine(screen).textContent).toBe("Sending a test…"));
      expect(lastNote(screen)).toBeNull();
      await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");

      release();
      await expect
        .element(
          notifications(screen)
            .getByRole("status")
            .filter({ hasText: "The test was not sent" })
            .last(),
        )
        .toBeVisible();
      expect(lastNote(screen)).toBeNull();
      await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
    });

    test("a read of the last refusal that answers after a test has said is older than the test, and is left out", async () => {
      notificationsOn();
      lastRefusal = REASON;
      let releaseRead = () => {};
      refusalRead = new Promise((resolve) => {
        releaseRead = resolve;
      });
      const screen = await render(<SettingsView inApp />);
      const button = notifications(screen).getByRole("button", { name: "Send a test" });
      await button.click();
      await vi.waitFor(() =>
        expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
      );
      releaseRead();
      // Give the late read time to land.
      await new Promise((resolve) => setTimeout(resolve, 50));

      const release = held(200, { outcome: "shown" });
      await button.click();
      await vi.waitFor(() => expect(testLine(screen).textContent).toBe("Sending a test…"));
      expect(lastNote(screen)).toBeNull();
      await expect.element(stateOf(screen)).toHaveTextContent("Notifications are on in this app.");
      release();
      await vi.waitFor(() =>
        expect(testLine(screen).textContent).toMatch(/^macOS took the test at \d{2}:\d{2}\.$/),
      );
    });
  });

  test.each<["denied" | "unsupported", string]>([
    ["denied", "This window is not allowed to show notifications"],
    ["unsupported", "This window cannot show notifications"],
  ])(
    "when the window's permission is %s, the note speaks of this window, never of a browser, and says what to do",
    async (state, title) => {
      host.state = state;
      const screen = await render(<SettingsView inApp />);
      await expect.element(stateOf(screen)).toHaveTextContent("Notifications are off in this app.");
      const note = notifications(screen).getByRole("status").filter({ hasText: title }).last();
      await expect.element(note).toBeVisible();
      expect(note.element().getAttribute("data-slot")).toBe("callout");
      // A title says what happened, and the words under it what to do, not the title again.
      const words = [...note.element().querySelectorAll("p")].map((p) => p.textContent);
      expect(words).toEqual([title, "Quit Agent Lookout, open it again, and turn them on here."]);
      expect(notifications(screen).element().textContent).not.toMatch(
        /your browser|this browser|browser's|in a browser that can/i,
      );
    },
  );
});

/**
 * Notifications on, as when the person turned them on here before and the
 * browser allows them. Read afresh, as a page that has just loaded reads it: a
 * view from the test before can draw once more after the store was reset.
 */
function notificationsOn() {
  host.state = "granted";
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");
  resetNotificationSettingForTests();
}

/** The list of events, or null while it is not shown. */
const eventList = (screen: Awaited<ReturnType<typeof render>>) =>
  notifications(screen).element().querySelector('[data-part="events"]');

/** Each event's name and whether its switch is on, as the person reads them. */
const switches = (screen: Awaited<ReturnType<typeof render>>) =>
  [...(eventList(screen)?.querySelectorAll('[role="radiogroup"]') ?? [])].map((group) => [
    group.getAttribute("aria-label"),
    group.querySelector('[role="radio"][aria-checked="true"]')?.textContent,
  ]);

test("while notifications are off the events are not listed, and nothing says they can be switched yet", async () => {
  const screen = await render(<SettingsView />);
  await expect.element(notifications(screen)).toBeVisible();

  expect(eventList(screen)).toBeNull();
  expect(notifications(screen).getByRole("radiogroup").elements()).toEqual([]);
  expect(notifications(screen).element().textContent).toContain(
    "Once they are on, you can also be told when a session finishes or fails, or ends without saying whether it finished, as when its process stops. Those name the session and what happened, and stay until you clear them.",
  );
});

test.each(["denied", "unsupported"] as const)(
  "when the browser's answer is %s the events are not listed",
  async (state) => {
    host.state = state;
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "on");
    const screen = await render(<SettingsView />);
    await expect.element(notifications(screen).getByRole("status")).toBeVisible();
    expect(eventList(screen)).toBeNull();
  },
);

test("once notifications are on, the four events are listed under the button, a wait alone switched on", async () => {
  const screen = await render(<SettingsView />);
  await notifications(screen).getByRole("button", { name: "Turn on notifications" }).click();
  await expect
    .element(notifications(screen).getByRole("radiogroup", { name: "Ended" }))
    .toBeVisible();

  const list = eventList(screen) as HTMLElement;
  expect(list.getAttribute("aria-label")).toBe("What sends a notification");
  expect([...list.querySelectorAll("li")].map((row) => row.textContent)).toEqual([
    "Needs youOffOn",
    "FinishedOffOn",
    "FailedOffOn",
    "EndedOffOn",
  ]);
  expect(switches(screen)).toEqual([
    ["Needs you", "On"],
    ["Finished", "Off"],
    ["Failed", "Off"],
    ["Ended", "Off"],
  ]);
  // Showing them stores nothing.
  expect(localStorage.getItem(NOTIFICATION_EVENTS_STORAGE_KEY)).toBeNull();
  // The switches say what the sentence about them said while they were off, so it has gone.
  expect(notifications(screen).element().textContent).not.toContain("Once they are on");

  // Turning notifications off takes the list away again.
  forgetPresses();
  await notifications(screen).getByRole("button", { name: "Turn off notifications" }).click();
  await expect.element(notifications(screen).getByRole("radiogroup")).not.toBeInTheDocument();
});

test("an event switched here is kept, and is there when the page is drawn again", async () => {
  notificationsOn();
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await card
    .getByRole("radiogroup", { name: "Finished" })
    .getByRole("radio", { name: "On" })
    .click();
  await card
    .getByRole("radiogroup", { name: "Needs you" })
    .getByRole("radio", { name: "Off" })
    .click();

  expect(switches(screen)).toEqual([
    ["Needs you", "Off"],
    ["Finished", "On"],
    ["Failed", "Off"],
    ["Ended", "Off"],
  ]);
  expect(localStorage.getItem(NOTIFICATION_EVENTS_STORAGE_KEY)).toBe("finished");
  expect(host.asked).toBe(0);

  await screen.unmount();
  resetNotificationSettingForTests();
  const again = await render(<SettingsView />);
  await expect
    .element(notifications(again).getByRole("radiogroup", { name: "Ended" }))
    .toBeVisible();
  expect(switches(again)).toEqual([
    ["Needs you", "Off"],
    ["Finished", "On"],
    ["Failed", "Off"],
    ["Ended", "Off"],
  ]);
});

test("with every event switched off, the card says that none is sent, and says nothing of it otherwise", async () => {
  notificationsOn();
  const screen = await render(<SettingsView />);
  const card = notifications(screen);
  const none = "No event is switched on, so none is sent.";
  await expect.element(card.getByRole("radiogroup", { name: "Ended" })).toBeVisible();
  expect(card.element().textContent).not.toContain(none);

  await card
    .getByRole("radiogroup", { name: "Needs you" })
    .getByRole("radio", { name: "Off" })
    .click();
  await expect.element(card.getByText(none)).toBeVisible();
  expect(localStorage.getItem(NOTIFICATION_EVENTS_STORAGE_KEY)).toBe("");

  await card.getByRole("radiogroup", { name: "Failed" }).getByRole("radio", { name: "On" }).click();
  await expect.element(card.getByText(none)).not.toBeInTheDocument();

  // Nor while notifications are off, when the events are not listed.
  localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, "off");
  localStorage.setItem(NOTIFICATION_EVENTS_STORAGE_KEY, "");
  await screen.unmount();
  resetNotificationSettingForTests();
  const off = await render(<SettingsView />);
  await expect.element(notifications(off).getByRole("button")).toBeVisible();
  expect(notifications(off).element().textContent).not.toContain(none);
});

test("the events are kept while notifications are off, and come back as they were", async () => {
  notificationsOn();
  localStorage.setItem(NOTIFICATION_EVENTS_STORAGE_KEY, "failed,ended");
  const screen = await render(<SettingsView />);
  const card = notifications(screen);

  await card.getByRole("button", { name: "Turn off notifications" }).click();
  await expect.element(card.getByRole("radiogroup")).not.toBeInTheDocument();
  forgetPresses();
  await card.getByRole("button", { name: "Turn on notifications" }).click();
  await expect.element(card.getByRole("radiogroup", { name: "Ended" })).toBeVisible();

  expect(switches(screen)).toEqual([
    ["Needs you", "Off"],
    ["Finished", "Off"],
    ["Failed", "On"],
    ["Ended", "On"],
  ]);
});

test("events switched in another tab at this address show here without a reload", async () => {
  notificationsOn();
  const screen = await render(<SettingsView />);
  await expect
    .element(notifications(screen).getByRole("radiogroup", { name: "Ended" }))
    .toBeVisible();

  localStorage.setItem(NOTIFICATION_EVENTS_STORAGE_KEY, "needs-you,ended");
  window.dispatchEvent(new StorageEvent("storage", { key: NOTIFICATION_EVENTS_STORAGE_KEY }));

  await vi.waitFor(() =>
    expect(switches(screen)).toEqual([
      ["Needs you", "On"],
      ["Finished", "Off"],
      ["Failed", "Off"],
      ["Ended", "On"],
    ]),
  );
});

test("each switch is one Tab stop after the button, and the arrow keys switch it", async () => {
  notificationsOn();
  const screen = await render(<SettingsView />);
  const button = notifications(screen).getByRole("button").element();
  await expect
    .element(notifications(screen).getByRole("radiogroup", { name: "Ended" }))
    .toBeVisible();

  startAtTop();
  const stops: Element[] = [];
  for (let presses = 0; presses < 6; presses += 1) {
    await userEvent.tab();
    if (document.activeElement) stops.push(document.activeElement);
  }
  // The theme, the button, then the switch of each event in turn, on its chosen option.
  expect(stops[1]).toBe(button);
  expect(
    stops.slice(2).map((stop) => stop.closest('[role="radiogroup"]')?.getAttribute("aria-label")),
  ).toEqual(["Needs you", "Finished", "Failed", "Ended"]);
  expect(stops[3]?.textContent).toBe("Off");

  // Focus is on Finished's Off. The right arrow switches it on.
  (stops[3] as HTMLElement).focus();
  await userEvent.keyboard("{ArrowRight}");
  await vi.waitFor(() =>
    expect(localStorage.getItem(NOTIFICATION_EVENTS_STORAGE_KEY)).toBe("needs-you,finished"),
  );
});

test.each(["dark", "light"] as const)(
  "in the %s theme the events are rows of body words in ink, each with the theme's switch, a hairline between them, and nothing warm",
  async (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    notificationsOn();
    const screen = await render(<SettingsView />);
    await expect
      .element(notifications(screen).getByRole("radiogroup", { name: "Ended" }))
      .toBeVisible();
    await pointAway();

    const rows = [...(eventList(screen)?.querySelectorAll("li") ?? [])];
    expect(rows).toHaveLength(4);
    for (const [index, row] of rows.entries()) {
      const name = row.querySelector("span") as HTMLElement;
      expect(getComputedStyle(name).fontSize).toBe("13px");
      expect(getComputedStyle(name).color).toBe(rgbOf("var(--ink)"));
      const well = row.querySelector('[data-slot="segmented-control"]') as HTMLElement;
      expect(getComputedStyle(well).backgroundColor).toBe(rgbOf("var(--well)"));
      expect(well.querySelector('[data-part="thumb"]')).not.toBeNull();
      // Name and switch on one line, the switch at the right.
      expect(name.getBoundingClientRect().left).toBe(row.getBoundingClientRect().left);
      expect(Math.round(well.getBoundingClientRect().right)).toBe(
        Math.round(row.getBoundingClientRect().right),
      );
      const rule = getComputedStyle(row).borderBottomWidth;
      expect(rule).toBe(index === rows.length - 1 ? "0px" : "1px");
      if (index < rows.length - 1) {
        expect(getComputedStyle(row).borderBottomColor).toBe(rgbOf("var(--hairline)"));
      }
    }
    // The list sits 12px under the button's row, and the words 12px under the list.
    const list = eventList(screen) as HTMLElement;
    const row = stateOf(screen).parentElement as HTMLElement;
    expect(list.getBoundingClientRect().top - row.getBoundingClientRect().bottom).toBe(12);
    const words = list.nextElementSibling as HTMLElement;
    expect(words.tagName).toBe("P");
    expect(words.getBoundingClientRect().top - list.getBoundingClientRect().bottom).toBe(12);
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

test("the notifications button is reached by Tab after the theme, and shows the focus ring", async () => {
  const screen = await render(<SettingsView />);
  const button = notifications(screen).getByRole("button").element();
  await pointAway();

  startAtTop();
  const stops: Element[] = [];
  for (let presses = 0; presses < 10 && document.activeElement !== button; presses += 1) {
    await userEvent.tab();
    if (document.activeElement) stops.push(document.activeElement);
  }

  expect(document.activeElement).toBe(button);
  // The theme's choice is one stop, and the button is the next.
  expect(stops.map((stop) => stop.getAttribute("role") ?? stop.tagName)).toEqual([
    "radio",
    "BUTTON",
  ]);
  const style = getComputedStyle(button);
  expect(style.outlineStyle).toBe("solid");
  expect(style.outlineWidth).toBe("2px");
  expect(style.outlineColor).toBe(rgbOf("var(--focus)"));
});

test("the notifications card is built from the same parts as the rest: a quiet button, body words and an info note", async () => {
  host.state = "denied";
  const screen = await render(<SettingsView />);
  const card = notifications(screen);
  await pointAway();

  const button = card.getByRole("button").element();
  expect(button.getAttribute("data-variant")).toBe("quiet");
  expect(getComputedStyle(button).height).toBe("28px");
  expect(getComputedStyle(button).backgroundColor).toBe(rgbOf("var(--fill-quiet)"));
  expect(getComputedStyle(button).color).toBe(rgbOf("var(--ink-secondary)"));

  const state = stateOf(screen);
  expect(getComputedStyle(state).fontSize).toBe("13px");
  expect(getComputedStyle(state).fontWeight).toBe("500");
  expect(getComputedStyle(state).color).toBe(rgbOf("var(--ink)"));

  for (const sentence of card.element().querySelectorAll(":scope > div > p")) {
    expect(getComputedStyle(sentence).fontSize).toBe("13px");
    expect(getComputedStyle(sentence).color).toBe(rgbOf("var(--ink-secondary)"));
    expect(getComputedStyle(sentence).fontFamily).toMatch(/^"?Atkinson Hyperlegible Next/);
  }
  expect(card.element().querySelectorAll(":scope > div > p")).toHaveLength(3);

  // The note is the quiet one, not the error.
  const note = card.getByRole("status").element();
  expect(getComputedStyle(note).backgroundColor).toBe(rgbOf("var(--fill-quiet)"));
  expect(getComputedStyle(note).borderRadius).toBe("14px");
});

test("the theme, notifications, the time rules and the history share the wide column, with email, the webhook, ntfy, Pushover, pull requests, permission prompts, the permission rules and the facts beside them, and the gaps are the one gap", async () => {
  await page.viewport(1440, 900);
  onTestFinished(() => page.viewport(1280, 900));
  const screen = await render(<SettingsView />);
  await expect.element(emailState(screen)).toHaveTextContent("Email is off.");
  const box = (name: string) =>
    screen.getByRole("region", { name }).element().getBoundingClientRect();
  await expect.element(webhookState(screen)).toHaveTextContent("The webhook is off.");
  await expect.element(screen.getByRole("radiogroup", { name: "Quiet hours" })).toBeVisible();
  const [
    theme,
    notes,
    rules,
    kept,
    mail,
    hook,
    ntfyBox,
    pushoverBox,
    pulls,
    prompts,
    permissions,
    copy,
  ] = [
    box("Theme"),
    box("Notifications"),
    box("Time rules"),
    box("History"),
    box("Email"),
    box("Webhook"),
    box("ntfy"),
    box("Pushover"),
    box("Pull requests"),
    box("Permission prompts"),
    box("Permission rules"),
    box("This copy"),
  ];

  expect(notes.left).toBe(theme.left);
  expect(notes.width).toBe(theme.width);
  expect(notes.top - theme.bottom).toBe(16);
  expect(rules.left).toBe(theme.left);
  expect(rules.width).toBe(theme.width);
  expect(rules.top - notes.bottom).toBe(16);
  expect(kept.left).toBe(theme.left);
  expect(kept.width).toBe(theme.width);
  expect(kept.top - rules.bottom).toBe(16);
  expect(mail.top).toBe(theme.top);
  expect(mail.left - theme.right).toBe(16);
  expect(hook.left).toBe(mail.left);
  expect(hook.width).toBe(mail.width);
  expect(hook.top - mail.bottom).toBe(16);
  expect(ntfyBox.left).toBe(mail.left);
  expect(ntfyBox.width).toBe(mail.width);
  expect(ntfyBox.top - hook.bottom).toBe(16);
  expect(pushoverBox.left).toBe(mail.left);
  expect(pushoverBox.width).toBe(mail.width);
  expect(pushoverBox.top - ntfyBox.bottom).toBe(16);
  expect(pulls.left).toBe(mail.left);
  expect(pulls.width).toBe(mail.width);
  expect(pulls.top - pushoverBox.bottom).toBe(16);
  expect(prompts.left).toBe(mail.left);
  expect(prompts.width).toBe(mail.width);
  expect(prompts.top - pulls.bottom).toBe(16);
  // The permission rules sit next to the permission prompts they answer.
  expect(permissions.left).toBe(mail.left);
  expect(permissions.width).toBe(mail.width);
  expect(permissions.top - prompts.bottom).toBe(16);
  expect(copy.left).toBe(mail.left);
  expect(copy.width).toBe(mail.width);
  expect(copy.top - permissions.bottom).toBe(16);
});

/** The history as `/api/history` gives it while another copy writes the files. */
const KEPT_ELSEWHERE: Pick<HistoryResponse, "startedAt" | "since" | "kept"> = {
  startedAt: Date.now() - 60_000,
  since: { at: Date.now() - 3 * 24 * 60 * 60 * 1000, by: "started" },
  kept: {
    where: "disk",
    folder: "~/.agent-lookout/history",
    bytes: 3 * 1024 * 1024,
    maxBytes: 20 * 1024 * 1024,
    maxAgeMs: 8 * 24 * 60 * 60 * 1000,
    canClear: false,
    problem:
      "Another copy of Agent Lookout on this computer is writing the history. This one keeps what it sees in memory, and takes over when that one stops.",
  },
};

test.each([1000, 375])(
  "at %i pixels the cards stack as Theme, Notifications, Time rules, History, Email, Webhook, ntfy, Pushover, Pull requests, Permission prompts, Permission rules, This copy, and nothing runs off the side",
  async (width) => {
    await page.viewport(width, 900);
    onTestFinished(() => page.viewport(1280, 900));
    // The fullest the cards get: notifications blocked, with its note, and
    // the history kept on disk by another copy, with its facts and its note.
    host.state = "denied";
    const screen = await render(
      <SettingsView
        history={KEPT_ELSEWHERE}
        now={Date.now()}
        answering={{ state: "on", plugin: "missed", holdMs: 300_000 }}
      />,
    );
    await expect.element(notifications(screen).getByRole("status")).toBeVisible();
    await expect.element(screen.getByRole("radiogroup", { name: "Quiet hours" })).toBeVisible();

    const cards = [...screen.container.querySelectorAll<HTMLElement>('[data-slot="section-card"]')];
    expect(cards.map((card) => card.querySelector("h2")?.textContent)).toEqual([
      "Theme",
      "Notifications",
      "Time rules",
      "History",
      "Email",
      "Webhook",
      "ntfy",
      "Pushover",
      "Pull requests",
      "Permission prompts",
      "Permission rules",
      "This copy",
    ]);
    const boxes = cards.map((card) => card.getBoundingClientRect());
    for (const [index, box] of boxes.entries()) {
      expect(box.left).toBe(boxes[0]?.left);
      expect(box.width).toBe(boxes[0]?.width);
      if (index > 0) expect(box.top - (boxes[index - 1] as DOMRect).bottom).toBe(16);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    for (const card of cards) {
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
      for (const part of card.querySelectorAll<HTMLElement>("p, button, [data-slot='callout']")) {
        expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(
          card.getBoundingClientRect().right - 24 + 0.5,
        );
      }
    }
  },
);

/**
 * Not possible comes just before on. Its case ends before the view's reads are
 * answered, so a view left up past `afterEach` would draw again, keep the
 * storage just cleared, and on would fail every time, not once in a while.
 */
const NOTIFICATION_STATES = [
  ["off", "default", null],
  ["not possible", "unsupported", null],
  ["on", "granted", "on"],
  ["blocked", "denied", null],
] as const;

test.each(
  (["dark", "light"] as const).flatMap((theme) =>
    NOTIFICATION_STATES.map((state) => [theme, ...state] as const),
  ),
)(
  "in the %s theme, with notifications %s, nothing in the view is warm",
  async (theme, _state, permission, stored) => {
    document.documentElement.setAttribute("data-theme", theme);
    host.state = permission;
    if (stored) localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, stored);

    const screen = await render(<SettingsView />);
    await expect.element(notifications(screen)).toBeVisible();
    // The stored choice and the permission are read as the view is first drawn.
    expect(stateOf(screen).textContent).toBe(
      stored ? "Notifications are on." : "Notifications are off.",
    );

    expect(warmPaint(screen.container)).toEqual([]);
    // Nor when the button is under the keyboard or the pointer.
    const button = notifications(screen).getByRole("button").elements()[0];
    if (button) {
      (button as HTMLElement).focus();
      expect(warmPaint(screen.container)).toEqual([]);
      await userEvent.hover(button);
      expect(warmPaint(screen.container)).toEqual([]);
      await pointAway();
    }
  },
);

/**
 * The lines of a card that says how sending goes, once the app has answered:
 * the state, while it is on whether what a waiting session is asking goes too,
 * and the line under those, or the title and the words of the note that says
 * what is wrong.
 */
const SENDING_LINES = ":scope > div > p, :scope > div > [data-slot='callout'] p";

/** The lines of the Email card, once the app has answered. */
async function emailLines(screen: Awaited<ReturnType<typeof render>>) {
  const card = screen.getByRole("region", { name: "Email" });
  await vi.waitFor(() => expect(emailState(screen).textContent).not.toBe(""));
  return [...card.element().querySelectorAll(SENDING_LINES)].map((line) => line.textContent);
}

/**
 * This time on the clock on Jan 5, 2026, the day `onTheDay` stands the clock
 * on, so it is today in a test that calls `onTheDay`, whenever the tests run.
 */
const today = (hours: number, minutes: number) => new Date(2026, 0, 5, hours, minutes).getTime();

/**
 * Stands the clock at 14:30 on the day of `today` until the test ends, so a
 * card says those times as today's, with no day, on whichever side of midnight
 * the tests run. Every test that gives a card one of them calls this first.
 * Only the time is faked, so timers run as ever.
 */
function onTheDay() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(today(14, 30));
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

const EMAIL_ON: EmailStatusResponse = {
  on: true,
  to: "n…@example.com",
  events: ["needs-you"],
  afterMs: 60_000,
  asking: false,
  problem: null,
  last: null,
  limitedUntil: null,
};

test("with nothing set, the Email card says email is off and which two settings turn it on, and only reads", async () => {
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Email is off.",
    "Set AGENT_LOOKOUT_EMAIL_TO and AGENT_LOOKOUT_SMTP_URL to turn it on.",
  ]);
  const card = screen.getByRole("region", { name: "Email" }).element();
  // The settings are named in the face for literal text, as on the Sources view.
  expect([...card.querySelectorAll('[data-slot="fact"]')].map((fact) => fact.textContent)).toEqual([
    "AGENT_LOOKOUT_EMAIL_TO",
    "AGENT_LOOKOUT_SMTP_URL",
  ]);
  // Nothing on the page turns it on or off.
  expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
  expect([...new Set(asked)].sort()).toEqual([
    "/api/email",
    "/api/health",
    "/api/ntfy",
    "/api/pull-requests",
    "/api/pushover",
    "/api/settings",
    "/api/webhook",
  ]);
  expect(emailState(screen).getAttribute("aria-live")).toBe("polite");
});

test("a setting that is wrong is named, with what to do", async () => {
  email = { ...EMAIL_OFF, problem: "AGENT_LOOKOUT_SMTP_URL must begin with smtps:// or smtp://." };
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Email is off.",
    "Email is not set up correctly",
    "AGENT_LOOKOUT_SMTP_URL must begin with smtps:// or smtp://. Correct it and start Agent Lookout again.",
  ]);
});

test("with email on, it says where emails go and after how long, and the facts say emails leave this computer", async () => {
  email = EMAIL_ON;
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Emails go to n…@example.com after a wait of 1 minute.",
    "Emails leave out what a waiting session is asking.",
  ]);
  expect(await yourData(screen)).toBe("Sent only in the emails you set up");
});

test.each<[string, Partial<EmailStatusResponse>, string[]]>([
  ["sent", { last: { at: today(14, 2), sent: true } }, ["Last sent at 14:02."]],
  [
    "not sent",
    {
      last: { at: today(14, 2), sent: false, reason: "the mail server did not answer in time" },
    },
    ["The last email could not be sent", "The mail server did not answer in time."],
  ],
  [
    "held by the hourly limit",
    { last: { at: today(14, 2), sent: true }, limitedUntil: today(15, 2) },
    [
      "Emails are held back",
      "20 emails were tried in the last hour, the most it tries. The next can go at 15:02.",
    ],
  ],
  [
    "not sent, and the hourly limit is full",
    {
      last: {
        at: today(14, 2),
        sent: false,
        reason: "the mail server did not accept the user name and password",
      },
      limitedUntil: today(15, 2),
    },
    [
      "The last email could not be sent",
      "The mail server did not accept the user name and password. No more will be tried until 15:02, as 20 were tried in the last hour.",
    ],
  ],
])("when the last email was %s, the card says so", async (_, status, lines) => {
  onTheDay();
  email = { ...EMAIL_ON, ...status };
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Emails go to n…@example.com after a wait of 1 minute.",
    "Emails leave out what a waiting session is asking.",
    ...lines,
  ]);
  // What is wrong is the info note that says notifications are blocked; all being well is a plain line.
  const note = screen
    .getByRole("region", { name: "Email" })
    .element()
    .querySelector<HTMLElement>('[data-slot="callout"]');
  expect(note?.dataset.tone ?? null).toBe(lines.length === 2 ? "info" : null);
});

test("the Email card names every event it sends an email for", async () => {
  email = { ...EMAIL_ON, events: ["needs-you", "finished", "failed"] };
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Emails go to n…@example.com when a session has waited 1 minute, finishes or fails.",
    "Emails leave out what a waiting session is asking.",
  ]);
});

test("when the app does not answer, the card says it could not be read, and the facts claim nothing", async () => {
  email = null;
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual(["Whether email is set up could not be read."]);
  expect(await yourData(screen)).toBe("Where Agent Lookout sends it could not be read");
});

test("until every card has its answer, the facts say nothing of where the data goes", async () => {
  email = EMAIL_ON;
  webhook = WEBHOOK_ON;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Email and the webhook are on, and pull requests answer late.
  setApiHost(async (path) => {
    if (path === "/api/pull-requests") await held;
    const answer =
      path === "/api/email"
        ? email
        : path === "/api/webhook"
          ? webhook
          : path === "/api/ntfy"
            ? ntfy
            : path === "/api/pushover"
              ? pushover
              : path === "/api/pull-requests"
                ? pullRequests
                : SETTINGS;
    return new Response(JSON.stringify(answer), {
      headers: { "Content-Type": "application/json" },
    });
  });
  const screen = await render(<SettingsView />);

  await emailLines(screen);
  await webhookLines(screen);
  expect(yourDataNow(screen)).toBe("");
  release();
  expect(await yourData(screen)).toBe("Sent only in the emails and posts you set up");
});

test.each(["dark", "light"] as const)(
  "in the %s theme the Email card is built like the notifications card: the state in ink at 500, the line under it quieter, and nothing warm",
  async (theme) => {
    onTheDay();
    document.documentElement.setAttribute("data-theme", theme);
    email = { ...EMAIL_ON, last: { at: today(14, 2), sent: true } };
    const screen = await render(<SettingsView />);
    await emailLines(screen);

    const state = emailState(screen);
    expect(getComputedStyle(state).fontSize).toBe("13px");
    expect(getComputedStyle(state).fontWeight).toBe("500");
    expect(getComputedStyle(state).color).toBe(rgbOf("var(--ink)"));
    // Under the state, whether what a waiting session is asking goes, then when the last one did.
    const under = state.nextElementSibling as HTMLElement;
    expect(under.dataset.part).toBe("asking");
    const last = under.nextElementSibling as HTMLElement;
    for (const line of [under, last]) {
      expect(getComputedStyle(line).fontSize).toBe("13px");
      expect(getComputedStyle(line).fontWeight).toBe("400");
      expect(getComputedStyle(line).color).toBe(rgbOf("var(--ink-secondary)"));
    }
    expect(under.getBoundingClientRect().top - state.getBoundingClientRect().bottom).toBe(12);
    expect(last.getBoundingClientRect().top - under.getBoundingClientRect().bottom).toBe(12);
    expect(last.textContent).toBe("Last sent at 14:02.");
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

test("with AGENT_LOOKOUT_EMAIL_ASKING on, the card says a wait's email says what the session is asking, and still only reads", async () => {
  onTheDay();
  email = { ...EMAIL_ON, asking: true, last: { at: today(14, 2), sent: true } };
  const screen = await render(<SettingsView />);

  expect(await emailLines(screen)).toEqual([
    "Emails go to n…@example.com after a wait of 1 minute.",
    "Emails for a wait say what the session is asking.",
    "Last sent at 14:02.",
  ]);
  const card = screen.getByRole("region", { name: "Email" }).element();
  expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
  // It is set when Agent Lookout starts, so it is not news while the page is open.
  expect(card.querySelector("[data-part='asking']")?.hasAttribute("aria-live")).toBe(false);
});

test("while email is off, or its answer cannot be read, the card says nothing of what a waiting session is asking", async () => {
  email = { ...EMAIL_OFF, asking: true };
  const off = await render(<SettingsView />);
  expect(await emailLines(off)).toEqual([
    "Email is off.",
    "Set AGENT_LOOKOUT_EMAIL_TO and AGENT_LOOKOUT_SMTP_URL to turn it on.",
  ]);
  await off.unmount();

  email = null;
  const unread = await render(<SettingsView />);
  expect(await emailLines(unread)).toEqual(["Whether email is set up could not be read."]);
  expect(unread.container.querySelector("[data-part='asking']")).toBeNull();
});

/** The two lines of the Webhook card, once the app has answered. */
async function webhookLines(screen: Awaited<ReturnType<typeof render>>) {
  const card = screen.getByRole("region", { name: "Webhook" });
  await vi.waitFor(() => expect(webhookState(screen).textContent).not.toBe(""));
  return [...card.element().querySelectorAll(SENDING_LINES)].map((line) => line.textContent);
}

const WEBHOOK_ON: WebhookStatusResponse = {
  on: true,
  host: "hooks.slack.com",
  events: ["needs-you"],
  afterMs: 60_000,
  asking: false,
  problem: null,
  last: null,
  limitedUntil: null,
};

test("with nothing set, the Webhook card says it is off and which setting turns it on, and only reads", async () => {
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "The webhook is off.",
    "Set AGENT_LOOKOUT_WEBHOOK_URL to turn it on.",
  ]);
  const card = screen.getByRole("region", { name: "Webhook" }).element();
  expect([...card.querySelectorAll('[data-slot="fact"]')].map((fact) => fact.textContent)).toEqual([
    "AGENT_LOOKOUT_WEBHOOK_URL",
  ]);
  expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
  expect(webhookState(screen).getAttribute("aria-live")).toBe("polite");
  expect(await yourData(screen)).toBe("Agent Lookout sends it nowhere");
});

test("a webhook setting that is wrong is named, with what to do", async () => {
  webhook = {
    ...WEBHOOK_OFF,
    problem: "AGENT_LOOKOUT_WEBHOOK_URL must not hold a user name or a password.",
  };
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "The webhook is off.",
    "The webhook is not set up correctly",
    "AGENT_LOOKOUT_WEBHOOK_URL must not hold a user name or a password. Correct it and start Agent Lookout again.",
  ]);
});

test("with the webhook on, it names the host and when, and the facts say posts leave this computer", async () => {
  webhook = WEBHOOK_ON;
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "Posts go to hooks.slack.com after a wait of 1 minute.",
    "Posts leave out what a waiting session is asking.",
  ]);
  expect(await yourData(screen)).toBe("Sent only in the webhook posts you set up");
});

test("with email and the webhook both on, the facts name both", async () => {
  email = EMAIL_ON;
  webhook = { ...WEBHOOK_ON, events: ["needs-you", "finished"], afterMs: 0 };
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "Posts go to hooks.slack.com when a session starts waiting or finishes.",
    "Posts leave out what a waiting session is asking.",
  ]);
  await emailLines(screen);
  expect(await yourData(screen)).toBe("Sent only in the emails and posts you set up");
});

test.each<[string, Partial<WebhookStatusResponse>, string[]]>([
  ["posted", { last: { at: today(14, 2), sent: true } }, ["Last posted at 14:02."]],
  [
    "not posted",
    {
      last: { at: today(14, 2), sent: false, reason: "the address refused the post (status 403)" },
    },
    ["The last post failed", "The address refused the post (status 403)."],
  ],
  [
    "held by the hourly limit",
    { last: { at: today(14, 2), sent: true }, limitedUntil: today(15, 2) },
    [
      "Posts are held back",
      "20 posts were tried in the last hour, the most it tries. The next can go at 15:02.",
    ],
  ],
  [
    "not posted, and the hourly limit is full",
    {
      last: { at: today(14, 2), sent: false, reason: "the address did not answer in time" },
      limitedUntil: today(15, 2),
    },
    [
      "The last post failed",
      "The address did not answer in time. No more will be tried until 15:02, as 20 were tried in the last hour.",
    ],
  ],
])("when the last post was %s, the card says so", async (_, status, lines) => {
  onTheDay();
  webhook = { ...WEBHOOK_ON, ...status };
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "Posts go to hooks.slack.com after a wait of 1 minute.",
    "Posts leave out what a waiting session is asking.",
    ...lines,
  ]);
});

test("when the app does not answer about the webhook, the card says it could not be read, and the facts claim nothing", async () => {
  webhook = null;
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual(["Whether the webhook is set up could not be read."]);
  expect(await yourData(screen)).toBe("Where Agent Lookout sends it could not be read");
});

test.each(["dark", "light"] as const)(
  "in the %s theme the Webhook card is built like the Email card, and nothing is warm",
  async (theme) => {
    onTheDay();
    document.documentElement.setAttribute("data-theme", theme);
    webhook = { ...WEBHOOK_ON, last: { at: today(14, 2), sent: true } };
    const screen = await render(<SettingsView />);
    await webhookLines(screen);

    const state = webhookState(screen);
    expect(getComputedStyle(state).fontSize).toBe("13px");
    expect(getComputedStyle(state).fontWeight).toBe("500");
    expect(getComputedStyle(state).color).toBe(rgbOf("var(--ink)"));
    const under = state.nextElementSibling as HTMLElement;
    expect(under.dataset.part).toBe("asking");
    const last = under.nextElementSibling as HTMLElement;
    for (const line of [under, last]) {
      expect(getComputedStyle(line).color).toBe(rgbOf("var(--ink-secondary)"));
    }
    expect(under.getBoundingClientRect().top - state.getBoundingClientRect().bottom).toBe(12);
    expect(last.getBoundingClientRect().top - under.getBoundingClientRect().bottom).toBe(12);
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

test("with AGENT_LOOKOUT_WEBHOOK_ASKING on, the card says a wait's post says what the session is asking, and still only reads", async () => {
  webhook = { ...WEBHOOK_ON, asking: true };
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "Posts go to hooks.slack.com after a wait of 1 minute.",
    "Posts for a wait say what the session is asking.",
  ]);
  const card = screen.getByRole("region", { name: "Webhook" }).element();
  expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
});

test("each card says it of its own channel: email can say it while posts leave it out", async () => {
  email = { ...EMAIL_ON, asking: true };
  webhook = WEBHOOK_ON;
  const screen = await render(<SettingsView />);

  expect((await emailLines(screen))[1]).toBe("Emails for a wait say what the session is asking.");
  expect((await webhookLines(screen))[1]).toBe("Posts leave out what a waiting session is asking.");
});

test("while the webhook is off, the card says nothing of what a waiting session is asking", async () => {
  webhook = { ...WEBHOOK_OFF, asking: true };
  const screen = await render(<SettingsView />);

  expect(await webhookLines(screen)).toEqual([
    "The webhook is off.",
    "Set AGENT_LOOKOUT_WEBHOOK_URL to turn it on.",
  ]);
});

/** The line that says whether pull requests are shown. */
const pullRequestsState = (screen: Awaited<ReturnType<typeof render>>) =>
  screen
    .getByRole("region", { name: "Pull requests" })
    .element()
    .querySelector('[data-part="state"]') as HTMLElement;

/** The lines of the Pull requests card, once the app has answered. */
async function pullRequestsLines(screen: Awaited<ReturnType<typeof render>>) {
  const card = screen.getByRole("region", { name: "Pull requests" });
  await vi.waitFor(() => expect(pullRequestsState(screen).textContent).not.toBe(""));
  return [...card.element().querySelectorAll(SENDING_LINES)].map((line) => line.textContent);
}

const PULL_REQUESTS_ON: PullRequestsStatusResponse = {
  on: true,
  problem: null,
  gh: "ready",
  last: { at: today(14, 2), ok: true },
};

const SENT_TO_GITHUB =
  "Your own gh sends GitHub the name of each repository and branch it is asked about, or the pull request's number instead of the branch, with its own login.";

test("with nothing set, the Pull requests card says they are off and which setting turns them on, and only reads", async () => {
  const screen = await render(<SettingsView />);

  expect(await pullRequestsLines(screen)).toEqual([
    "Pull requests are off.",
    "Set AGENT_LOOKOUT_PULL_REQUESTS=on to show each session's pull request and its checks, through your own gh.",
  ]);
  const card = screen.getByRole("region", { name: "Pull requests" }).element();
  expect([...card.querySelectorAll('[data-slot="fact"]')].map((fact) => fact.textContent)).toEqual([
    "AGENT_LOOKOUT_PULL_REQUESTS",
    "gh",
  ]);
  expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
  expect(pullRequestsState(screen).getAttribute("aria-live")).toBe("polite");
  expect(asked).toContain("/api/pull-requests");
  expect(await yourData(screen)).toBe("Agent Lookout sends it nowhere");
});

test("with them on, it says where they show, what goes to GitHub and when gh was last asked, and the facts say names go to GitHub", async () => {
  onTheDay();
  pullRequests = PULL_REQUESTS_ON;
  const screen = await render(<SettingsView />);

  expect(await pullRequestsLines(screen)).toEqual([
    "Pull requests are shown for branches of repositories on github.com.",
    SENT_TO_GITHUB,
    "Last checked at 14:02.",
  ]);
  expect(await yourData(screen)).toBe(
    "Sent only as repository and branch names and pull request numbers, to GitHub through gh",
  );
  // gh is in the mono wherever the card and the facts name it.
  const card = screen.getByRole("region", { name: "Pull requests" }).element();
  const asking = card.querySelector('[data-part="asking"]') as HTMLElement;
  expect(
    [...asking.querySelectorAll('[data-slot="fact"]')].map((fact) => fact.textContent),
  ).toEqual(["gh"]);
  const facts = screen.getByRole("region", { name: "This copy" }).element();
  expect(
    [
      ...facts.querySelectorAll(
        '[data-slot="fact-row"] + [data-slot="fact-row"] [data-slot="fact"]',
      ),
    ].map((fact) => fact.textContent),
  ).toEqual(["gh"]);
});

test("with them and email on, the facts name both", async () => {
  onTheDay();
  pullRequests = PULL_REQUESTS_ON;
  email = EMAIL_ON;
  const screen = await render(<SettingsView />);
  await pullRequestsLines(screen);
  await emailLines(screen);
  expect(await yourData(screen)).toBe(
    "Sent only in the emails you set up, and repository and branch names and pull request numbers to GitHub",
  );
});

test.each<[string, Partial<PullRequestsStatusResponse>]>([
  ["with no gh", { gh: "not-found", last: null }],
  ["with gh not signed in", { gh: "signed-out" }],
])(
  "%s, the card says no pull request is shown, why in a note with gh auth login in the mono, and the facts say nothing goes to GitHub",
  async (_, change) => {
    onTheDay();
    pullRequests = { ...PULL_REQUESTS_ON, ...change };
    const screen = await render(<SettingsView />);

    expect(await pullRequestsLines(screen)).toEqual([
      "No pull request is shown.",
      ...(change.gh === "not-found"
        ? ["The GitHub CLI was not found", "Install gh, then sign in with gh auth login."]
        : [
            "The GitHub CLI is not signed in",
            "Run gh auth login in a terminal to sign in to github.com.",
          ]),
    ]);
    const card = screen.getByRole("region", { name: "Pull requests" }).element();
    expect(card.querySelector('[data-slot="callout"]')).not.toBeNull();
    expect(card.querySelector('[data-part="asking"]')).toBeNull();
    expect(
      [...card.querySelectorAll('[data-slot="fact"]')].map((fact) => fact.textContent),
    ).toContain("gh auth login");
    expect(await yourData(screen)).toBe("Agent Lookout sends it nowhere");
    expect(warmPaint(screen.container)).toEqual([]);
  },
);

test("when the last check did not work, the card says so in a note, and still says what goes to GitHub", async () => {
  onTheDay();
  pullRequests = {
    ...PULL_REQUESTS_ON,
    last: { at: today(14, 2), ok: false, reason: "gh did not answer within 15 seconds" },
  };
  const screen = await render(<SettingsView />);

  expect(await pullRequestsLines(screen)).toEqual([
    "Pull requests are shown for branches of repositories on github.com.",
    SENT_TO_GITHUB,
    "The last check did not work",
    "gh did not answer within 15 seconds. It is tried again within 2 minutes.",
  ]);
  const card = screen.getByRole("region", { name: "Pull requests" }).element();
  expect(card.querySelector('[data-slot="callout"]')).not.toBeNull();
  expect(await yourData(screen)).toBe(
    "Sent only as repository and branch names and pull request numbers, to GitHub through gh",
  );
  expect(warmPaint(screen.container)).toEqual([]);
});

test("a setting that is wrong is named on the Pull requests card, with what to do", async () => {
  pullRequests = {
    ...PULL_REQUESTS_OFF,
    problem: "AGENT_LOOKOUT_PULL_REQUESTS must be on or off.",
  };
  const screen = await render(<SettingsView />);

  expect(await pullRequestsLines(screen)).toEqual([
    "Pull requests are off.",
    "Pull requests are not set up correctly",
    "AGENT_LOOKOUT_PULL_REQUESTS must be on or off. Correct it and start Agent Lookout again.",
  ]);
});

test("when the app does not answer about pull requests, the card says it could not be read, and the facts claim nothing", async () => {
  pullRequests = null;
  const screen = await render(<SettingsView />);

  expect(await pullRequestsLines(screen)).toEqual([
    "Whether pull requests are shown could not be read.",
  ]);
  expect(await yourData(screen)).toBe("Where Agent Lookout sends it could not be read");
});

/** The line that says whether a push channel is set up. */
const stateIn = (screen: Awaited<ReturnType<typeof render>>, name: string) =>
  screen
    .getByRole("region", { name })
    .element()
    .querySelector('[data-part="state"]') as HTMLElement;

/** The lines of the ntfy or Pushover card, once the app has answered. */
async function pushLines(screen: Awaited<ReturnType<typeof render>>, name: "ntfy" | "Pushover") {
  const card = screen.getByRole("region", { name });
  await vi.waitFor(() => expect(stateIn(screen, name).textContent).not.toBe(""));
  return [...card.element().querySelectorAll(SENDING_LINES)].map((line) => line.textContent);
}

const NTFY_ON: NtfyStatusResponse = {
  on: true,
  host: "ntfy.sh",
  tokenSet: false,
  events: ["needs-you"],
  afterMs: 60_000,
  asking: false,
  problem: null,
  last: null,
  limitedUntil: null,
};

const PUSHOVER_ON: PushoverStatusResponse = {
  on: true,
  events: ["needs-you"],
  afterMs: 60_000,
  asking: false,
  problem: null,
  last: null,
  limitedUntil: null,
};

test("with nothing set, the ntfy and Pushover cards say each is off and what turns it on, with no button", async () => {
  const screen = await render(<SettingsView />);

  expect(await pushLines(screen, "ntfy")).toEqual([
    "ntfy is off.",
    "Set AGENT_LOOKOUT_NTFY_URL to turn it on.",
  ]);
  expect(await pushLines(screen, "Pushover")).toEqual([
    "Pushover is off.",
    "Set AGENT_LOOKOUT_PUSHOVER_TOKEN and AGENT_LOOKOUT_PUSHOVER_USER to turn it on.",
  ]);
  for (const name of ["ntfy", "Pushover"]) {
    const card = screen.getByRole("region", { name }).element();
    expect(card.querySelectorAll("button, a, input")).toHaveLength(0);
    expect(stateIn(screen, name).getAttribute("aria-live")).toBe("polite");
  }
  expect(
    [
      ...screen
        .getByRole("region", { name: "Pushover" })
        .element()
        .querySelectorAll('[data-slot="fact"]'),
    ].map((fact) => fact.textContent),
  ).toEqual(["AGENT_LOOKOUT_PUSHOVER_TOKEN", "AGENT_LOOKOUT_PUSHOVER_USER"]);
  expect(await yourData(screen)).toBe("Agent Lookout sends it nowhere");
});

test("a push setting that is wrong is named, with what to do, and there is no button", async () => {
  ntfy = { ...NTFY_OFF, problem: "AGENT_LOOKOUT_NTFY_ASKING must be on or off." };
  pushover = { ...PUSHOVER_OFF, problem: "AGENT_LOOKOUT_PUSHOVER_USER is not set." };
  const screen = await render(<SettingsView />);

  expect(await pushLines(screen, "ntfy")).toEqual([
    "ntfy is off.",
    "ntfy is not set up correctly",
    "AGENT_LOOKOUT_NTFY_ASKING must be on or off. Correct it and start Agent Lookout again.",
  ]);
  expect(await pushLines(screen, "Pushover")).toEqual([
    "Pushover is off.",
    "Pushover is not set up correctly",
    "AGENT_LOOKOUT_PUSHOVER_USER is not set. Correct it and start Agent Lookout again.",
  ]);
  expect(screen.container.querySelectorAll('[data-part="test"]')).toHaveLength(0);
});

test("with ntfy on, the card names the host, says whether a token guards the topic and how the last push went, and offers Send a test", async () => {
  onTheDay();
  ntfy = { ...NTFY_ON, last: { at: today(14, 2), sent: true } };
  const screen = await render(<SettingsView />);

  expect(await pushLines(screen, "ntfy")).toEqual([
    "Pushes go to ntfy.sh after a wait of 1 minute.",
    "Pushes leave out what a waiting session is asking.",
    "No access token is set, so the topic alone guards the pushes: keep it secret.",
    "Last sent at 14:02.",
  ]);
  const card = screen.getByRole("region", { name: "ntfy" });
  await expect.element(card.getByRole("button", { name: "Send a test" })).toBeVisible();
  expect(await yourData(screen)).toBe("Sent only in the pushes you set up");
});

test("with Pushover on, and email and the webhook too, the card offers Send a test and the facts name all three", async () => {
  email = EMAIL_ON;
  webhook = WEBHOOK_ON;
  pushover = { ...PUSHOVER_ON, asking: true };
  const screen = await render(<SettingsView />);

  expect(await pushLines(screen, "Pushover")).toEqual([
    "Pushes go to Pushover after a wait of 1 minute.",
    "Pushes for a wait say what the session is asking.",
  ]);
  await emailLines(screen);
  await webhookLines(screen);
  await expect
    .element(
      screen.getByRole("region", { name: "Pushover" }).getByRole("button", { name: "Send a test" }),
    )
    .toBeVisible();
  // ntfy is off, so its card has no button.
  expect(
    screen.getByRole("region", { name: "ntfy" }).element().querySelectorAll("button"),
  ).toHaveLength(0);
  expect(await yourData(screen)).toBe("Sent only in the emails, posts and pushes you set up");
});

test("Send a test asks the app once for that channel, says it is sending, then when the test went, and keeps its focus", async () => {
  onTheDay();
  ntfy = NTFY_ON;
  let release = () => {};
  testAnswer = {
    status: 200,
    body: { ok: true, channel: "ntfy", sentAt: today(14, 5) },
    held: new Promise((resolve) => {
      release = resolve;
    }),
  };
  const screen = await render(<SettingsView />);
  const card = screen.getByRole("region", { name: "ntfy" });
  const button = card.getByRole("button", { name: "Send a test" });
  await expect.element(button).toBeVisible();

  await button.click();
  const outcome = card.element().querySelector('[data-part="test"]') as HTMLElement;
  expect(outcome.getAttribute("role")).toBe("status");
  await vi.waitFor(() => expect(outcome.textContent).toBe("Sending a test…"));
  expect(button.element().getAttribute("aria-disabled")).toBe("true");
  // A second press while one is under way sends nothing. The browser's own
  // driver will not press a button marked disabled, so the page is pressed.
  (button.element() as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(tests).toHaveLength(1);
  const [{ init }] = tests as [{ init: RequestInit | undefined }];
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe('{"channel":"ntfy"}');
  expect(new Headers(init?.headers).get("X-Agent-Lookout-Action")).toBe("phone-test");

  release();
  await vi.waitFor(() => expect(outcome.textContent).toBe("Test sent at 14:05."));
  expect(button.element().getAttribute("aria-disabled")).toBeNull();
  expect(document.activeElement).toBe(button.element());
  expect(card.element().querySelector('[data-slot="callout"]')).toBeNull();
});

test.each<[string, { status: number; body: unknown }, string]>([
  [
    "the service refused it",
    {
      status: 502,
      body: {
        error: "The ntfy server refused the access token or the topic (status 403).",
        reason: "not-sent",
      },
    },
    "The ntfy server refused the access token or the topic (status 403).",
  ],
  [
    "the hourly limit is full",
    {
      status: 429,
      body: {
        error: "20 ntfy pushes were tried in the last hour, the most it tries.",
        reason: "limited",
        limitedUntil: today(15, 2),
      },
    },
    "20 pushes were tried in the last hour, the most it tries. The next can go at 15:02.",
  ],
])("when %s, the note says the test was not sent, and why", async (_, answer, words) => {
  onTheDay();
  ntfy = NTFY_ON;
  testAnswer = answer;
  const screen = await render(<SettingsView />);
  const card = screen.getByRole("region", { name: "ntfy" });
  await card.getByRole("button", { name: "Send a test" }).click();

  const note = card.getByRole("status").filter({ hasText: "The test was not sent" }).last();
  await expect.element(note).toBeVisible();
  await expect.element(note).toHaveTextContent(words);
  expect(note.element().getAttribute("data-slot")).toBe("callout");
  // The quiet note, not the error.
  expect(getComputedStyle(note.element()).backgroundColor).toBe(rgbOf("var(--fill-quiet)"));
  // The line beside the button, there before the press, says it too, for a
  // screen reader alone, since a note put in already filled is not always read.
  const line = card.element().querySelector('[data-part="test"]') as HTMLElement;
  expect(line.getAttribute("role")).toBe("status");
  expect(line.textContent).toBe(`The test was not sent. ${words}`);
  const said = line.firstElementChild as HTMLElement;
  expect(said.getBoundingClientRect().width).toBeLessThanOrEqual(1);
});

test.each(["dark", "light"] as const)(
  "in the %s theme the ntfy card is built like the Webhook card, its button is the quiet one, and nothing is warm",
  async (theme) => {
    onTheDay();
    document.documentElement.setAttribute("data-theme", theme);
    ntfy = { ...NTFY_ON, tokenSet: true, last: { at: today(14, 2), sent: true } };
    const screen = await render(<SettingsView />);
    await pushLines(screen, "ntfy");

    const state = stateIn(screen, "ntfy");
    const asking = state.nextElementSibling as HTMLElement;
    const note = asking.nextElementSibling as HTMLElement;
    const last = note.nextElementSibling as HTMLElement;
    const row = last.nextElementSibling as HTMLElement;
    expect([asking.dataset.part, note.dataset.part]).toEqual(["asking", "note"]);
    expect(note.textContent).toBe("An access token is set.");
    for (const line of [asking, note, last]) {
      expect(getComputedStyle(line).color).toBe(rgbOf("var(--ink-secondary)"));
    }
    for (const [above, below] of [
      [state, asking],
      [asking, note],
      [note, last],
      [last, row],
    ] as const) {
      expect(below.getBoundingClientRect().top - above.getBoundingClientRect().bottom).toBe(12);
    }
    const button = row.querySelector("button") as HTMLElement;
    expect(button.dataset.variant).toBe("quiet");
    expect(button.getBoundingClientRect().height).toBe(28);
    expect(warmPaint(screen.container)).toEqual([]);
    button.focus();
    expect(warmPaint(screen.container)).toEqual([]);
    await userEvent.hover(button);
    expect(warmPaint(screen.container)).toEqual([]);
    await pointAway();
  },
);

test.each([1280, 375])(
  "at %i pixels the push cards, with a failed test's note, keep inside the card",
  async (width) => {
    onTheDay();
    await page.viewport(width, 900);
    onTestFinished(() => page.viewport(1280, 900));
    ntfy = {
      ...NTFY_ON,
      host: "push.internal-notifications.example.com",
      events: ["needs-you", "finished", "failed", "ended"],
      last: {
        at: today(14, 2),
        sent: false,
        reason: "the ntfy server refused the access token or the topic (status 403)",
      },
    };
    pushover = PUSHOVER_ON;
    testAnswer = {
      status: 502,
      body: {
        error: "The ntfy server refused the access token or the topic (status 403).",
        reason: "not-sent",
      },
    };
    const screen = await render(<SettingsView />);
    const card = screen.getByRole("region", { name: "ntfy" });
    await card.getByRole("button", { name: "Send a test" }).click();
    await expect
      .element(card.getByRole("status").filter({ hasText: "The test was not sent" }).last())
      .toBeVisible();

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    for (const name of ["ntfy", "Pushover"]) {
      const element = screen.getByRole("region", { name }).element() as HTMLElement;
      expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      for (const part of element.querySelectorAll<HTMLElement>(
        "p, button, [data-slot='callout']",
      )) {
        expect(part.getBoundingClientRect().right).toBeLessThanOrEqual(
          element.getBoundingClientRect().right - 24 + 0.5,
        );
      }
    }
  },
);
