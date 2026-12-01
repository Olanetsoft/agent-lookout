import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { fetchRunningVersion, useRunningVersion } from "@dashboard/hooks/data/useRunningVersion";
import { setApiHost } from "@dashboard/lib/api/apiHost";

// Runs in the component project because it is a hook that asks the API.

const STARTED_AT = 1_700_000_000_000;

/** `/api/health` as Agent Lookout answers it, with this for its version. */
const health = (version: unknown) => new Response(JSON.stringify({ ok: true, version }));

afterEach(() => {
  setApiHost();
});

test("a version that starts with a digit is read, and anything else is no answer", async () => {
  for (const version of ["0.2.33", "1.0.0-beta.2", "0.2.33+build.5"]) {
    setApiHost(async () => health(version));
    expect(await fetchRunningVersion(), version).toBe(version);
  }
  // `unknown` is what Agent Lookout says when it cannot read its own version.
  for (const version of ["unknown", "v0.2.33", "", "0.2.33 ", "1".repeat(65), 233, null]) {
    setApiHost(async () => health(version));
    expect(await fetchRunningVersion(), String(version)).toBeNull();
  }
});

test("an Agent Lookout that does not know its version gives none, so the page is not taken for another's", async () => {
  let reads = 0;
  setApiHost(async () => {
    reads += 1;
    return health("unknown");
  });
  const hook = await renderHook(() => useRunningVersion(STARTED_AT));
  await expect.poll(() => reads).toBe(1);
  // The answer has been taken in by the time a timer has run.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(hook.result.current).toBeNull();
  await hook.unmount();
});
