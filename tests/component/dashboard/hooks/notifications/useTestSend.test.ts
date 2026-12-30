import { expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useTestSend } from "@dashboard/hooks/notifications/useTestSend";
import type { TestSendOutcome } from "@dashboard/lib/phone/testSend";

test("tracks idle -> sending -> sent and failed states while guarding concurrent sends", async () => {
  let resolveSend!: (outcome: TestSendOutcome) => void;
  const request = vi.fn(
    () =>
      new Promise<TestSendOutcome>((resolve) => {
        resolveSend = resolve;
      }),
  );

  const hook = await renderHook(() => useTestSend("ntfy", request));
  expect(hook.result.current.step).toEqual({ kind: "idle" });

  await hook.act(() => {
    hook.result.current.send();
    hook.result.current.send();
  });
  expect(hook.result.current.step).toEqual({ kind: "sending" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("ntfy");

  await hook.act(async () => {
    resolveSend({ ok: true, at: 1_700_000_000_000 });
    await Promise.resolve();
  });
  expect(hook.result.current.step).toEqual({ kind: "sent", at: 1_700_000_000_000 });

  request.mockResolvedValueOnce({
    ok: false,
    reason: "not-sent",
    error: "Upstream timed out.",
    limitedUntil: null,
  });
  await hook.act(async () => {
    hook.result.current.send();
    await Promise.resolve();
  });
  await expect
    .poll(() => hook.result.current.step)
    .toEqual({
      kind: "failed",
      words: "Upstream timed out.",
    });
  await hook.unmount();
});
