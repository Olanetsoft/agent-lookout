import { expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useCollector } from "@dashboard/hooks/data/useCollector";
import type { CollectorState, CollectorStore } from "@dashboard/lib/api/collectorStore";

test("subscribes to the store, reflects updates, and unsubscribes on unmount", async () => {
  const listeners = new Set<() => void>();
  let state: CollectorState = {
    phase: "connecting",
    snapshot: null,
    events: [],
    history: null,
    lastOkAt: null,
    problem: null,
    problemKind: null,
    seenAsks: new Map(),
  };
  const store: CollectorStore = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getState: () => state,
    refresh() {},
  };

  const hook = await renderHook(() => useCollector(store));
  expect(hook.result.current.phase).toBe("connecting");
  expect(listeners.size).toBe(1);

  await hook.act(() => {
    state = { ...state, phase: "live", lastOkAt: 1_700_000_000_000 };
    for (const listener of listeners) listener();
  });
  expect(hook.result.current.phase).toBe("live");
  expect(hook.result.current.lastOkAt).toBe(1_700_000_000_000);

  await hook.unmount();
  expect(listeners.size).toBe(0);
});
