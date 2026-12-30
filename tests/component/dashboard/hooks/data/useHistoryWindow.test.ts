import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useHistoryWindow } from "@dashboard/hooks/data/useHistoryWindow";
import { setApiHost } from "@dashboard/lib/api/apiHost";
import { HISTORY_WINDOW_MS, type CollectorHistory } from "@dashboard/lib/api/collectorStore";

const T0 = 1_700_000_000_000;

const LIVE: CollectorHistory = {
  startedAt: T0 - 60 * 60_000,
  points: [{ at: T0, needsYou: 1, working: 2, idle: 0, total: 3 }],
};

const LONGER: CollectorHistory = {
  startedAt: T0 - 60 * 60_000,
  points: [{ at: T0 - 30 * 60_000, needsYou: 0, working: 1, idle: 1, total: 2 }],
};

afterEach(() => {
  setApiHost();
});

test("uses live history directly for short windows and fetches and merges for longer windows", async () => {
  const asked: string[] = [];
  setApiHost(async (path) => {
    asked.push(path);
    return new Response(JSON.stringify(LONGER), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  const hook = await renderHook((props) => useHistoryWindow(props!.windowMs, props!.live), {
    initialProps: { windowMs: HISTORY_WINDOW_MS, live: null as CollectorHistory | null },
  });
  expect(hook.result.current).toEqual({ history: null, status: "loading" });
  expect(asked).toEqual([]);

  await hook.rerender({ windowMs: HISTORY_WINDOW_MS, live: LIVE });
  expect(hook.result.current).toEqual({ history: LIVE, status: "ready" });
  expect(asked).toEqual([]);

  const oneHour = 60 * 60_000;
  await hook.rerender({ windowMs: oneHour, live: LIVE });
  await expect.poll(() => hook.result.current.status).toBe("ready");
  expect(asked).toHaveLength(1);
  expect(hook.result.current.history?.points).toHaveLength(2);
  await hook.unmount();
});

test("reports failed when a long window fetch fails", async () => {
  setApiHost(async () => new Response("{}", { status: 500 }));
  const hook = await renderHook(() => useHistoryWindow(60 * 60_000, LIVE));
  await expect.poll(() => hook.result.current).toEqual({ history: null, status: "failed" });
  await hook.unmount();
});
