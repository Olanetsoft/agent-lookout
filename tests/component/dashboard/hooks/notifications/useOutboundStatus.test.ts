import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import {
  OUTBOUND_STATUS_REFRESH_MS,
  useOutboundStatus,
} from "@dashboard/hooks/notifications/useOutboundStatus";

afterEach(() => {
  vi.useRealTimers();
});

test("fetches status on mount, refreshes on interval, and maps null to unknown", async () => {
  vi.useFakeTimers();
  let resolveFirst!: (value: { on: boolean } | null) => void;
  const fetchStatus = vi
    .fn<() => Promise<{ on: boolean } | null>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(null);

  const hook = await renderHook(() => useOutboundStatus(fetchStatus));
  expect(hook.result.current).toBeNull();

  await hook.act(async () => {
    resolveFirst({ on: true });
    await Promise.resolve();
  });
  expect(hook.result.current?.status).toEqual({ on: true });
  expect(fetchStatus).toHaveBeenCalledTimes(1);

  await hook.act(async () => {
    vi.advanceTimersByTime(OUTBOUND_STATUS_REFRESH_MS);
    await Promise.resolve();
  });
  expect(hook.result.current?.status).toBe("unknown");
  expect(fetchStatus).toHaveBeenCalledTimes(2);
  await hook.unmount();
});
