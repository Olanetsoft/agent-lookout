import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import type { PluginInstallStatus } from "@core/answers/pluginInstall";
import {
  resetPluginInstallForTests,
  usePluginInstall,
} from "@dashboard/hooks/app/usePluginInstall";

afterEach(() => {
  resetPluginInstallForTests();
  vi.useRealTimers();
});

test("skips fetching outside the app, polls while running inside it, and hides on dismiss", async () => {
  vi.useFakeTimers();
  const fetchStatus = vi.fn<() => Promise<PluginInstallStatus | null>>();
  const markTold = vi.fn<() => Promise<PluginInstallStatus | null>>(async () => ({
    state: "idle",
  }));

  const outside = await renderHook(() =>
    usePluginInstall({ inApp: false, fetchStatus, markTold, pollMs: 100 }),
  );
  expect(fetchStatus).not.toHaveBeenCalled();
  expect(outside.result.current.status).toBeNull();
  await outside.unmount();

  fetchStatus
    .mockResolvedValueOnce({ state: "running" })
    .mockResolvedValueOnce({ state: "installed" });

  const inside = await renderHook(() =>
    usePluginInstall({ inApp: true, fetchStatus, markTold, pollMs: 100 }),
  );
  await inside.act(async () => {
    await Promise.resolve();
  });
  expect(inside.result.current.status).toEqual({ state: "running" });

  await inside.act(async () => {
    vi.advanceTimersByTime(100);
    await Promise.resolve();
  });
  expect(inside.result.current.status).toEqual({ state: "installed" });
  expect(fetchStatus).toHaveBeenCalledTimes(2);

  await inside.act(() => {
    inside.result.current.dismiss();
  });
  expect(inside.result.current.status).toBeNull();
  expect(markTold).toHaveBeenCalledOnce();
  await inside.unmount();
});
