import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import type { WaitsResponse } from "@core/api";
import { useWaitTotals } from "@dashboard/hooks/data/useWaitTotals";
import { setApiHost } from "@dashboard/lib/api/apiHost";

const T0 = 1_700_000_000_000;

const PERIOD = {
  from: T0 - 3_600_000,
  to: T0,
  waitedMs: 120_000,
  openMs: 0,
  waits: 2,
  measuredMs: 3_600_000,
  days: [],
  sessions: [],
  sessionCount: 1,
};

const WAITS: WaitsResponse = {
  at: T0,
  today: PERIOD,
  sevenDays: PERIOD,
  since: { at: T0 - 3_600_000, by: "started" },
  where: "disk",
};

afterEach(() => {
  setApiHost();
});

test("loads wait totals, re-fetches when waiting sessions change, and keeps prior reading on later failures", async () => {
  let count = 0;
  let ok = true;
  setApiHost(async () => {
    count += 1;
    return ok
      ? new Response(JSON.stringify(WAITS), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      : new Response("{}", { status: 500 });
  });

  const hook = await renderHook((props) => useWaitTotals(null, props!.waiting), {
    initialProps: { waiting: [] as string[] },
  });
  await expect.poll(() => hook.result.current).toEqual({ waits: WAITS, status: "ready" });
  expect(count).toBe(1);

  ok = false;
  await hook.rerender({ waiting: ["claude-code:1"] });
  await expect.poll(() => count).toBe(2);
  expect(hook.result.current).toEqual({ waits: WAITS, status: "ready" });
  await hook.unmount();
});

test("reports failed when no prior answer exists and initial fetch fails", async () => {
  setApiHost(async () => new Response("{}", { status: 500 }));
  const hook = await renderHook(() => useWaitTotals(null, []));
  await expect.poll(() => hook.result.current).toEqual({ waits: null, status: "failed" });
  await hook.unmount();
});
