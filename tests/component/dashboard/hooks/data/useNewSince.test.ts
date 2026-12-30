import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { LAST_LOOKED_STORAGE_KEY, useNewSince } from "@dashboard/hooks/data/useNewSince";

afterEach(() => {
  localStorage.removeItem(LAST_LOOKED_STORAGE_KEY);
});

test("reads stored last-looked time, exposes since for newer events, and persists on pagehide", async () => {
  const past = Date.now() - 10_000;
  localStorage.setItem(LAST_LOOKED_STORAGE_KEY, String(past));

  const events = [
    {
      id: "e1",
      at: Date.now(),
      sessionId: "claude-code:1",
      sessionName: "demo",
      kind: "status-changed" as const,
      severity: "warning" as const,
      from: "working" as const,
      to: "needs-you" as const,
    },
  ];

  const hook = await renderHook(() => useNewSince(events, true, true));
  expect(hook.result.current.since).toBe(past);

  window.dispatchEvent(new Event("pagehide"));
  expect(localStorage.getItem(LAST_LOOKED_STORAGE_KEY)).toBe(String(past));
  await hook.unmount();
});
