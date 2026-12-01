import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import {
  fetchRunningVersion,
  RUNNING_VERSION_RETRY_MS,
  useRunningVersion,
} from "@dashboard/hooks/data/useRunningVersion";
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

test("after a read that gets no answer, it reads again on a timer until one answers, and a new start or leaving clears the timer", async () => {
  // Only the hook's timer is faked, so the test says when it runs.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  // The version Agent Lookout says it is, or null for no answer.
  let running: string | null = "0.2.33";
  let reads = 0;
  setApiHost(async () => {
    reads += 1;
    if (running === null) throw new TypeError("Failed to fetch");
    return health(running);
  });
  const hook = await renderHook<{ startedAt: number }, string | null>(
    (props) => useRunningVersion(props!.startedAt),
    { initialProps: { startedAt: STARTED_AT } },
  );
  await expect.poll(() => hook.result.current).toBe("0.2.33");
  // Once answered, it is not read again while the run is the same.
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS * 3);
  expect(reads).toBe(1);

  // Started again as a newer version, and the first read gets no answer.
  running = null;
  await hook.rerender({ startedAt: STARTED_AT + 60_000 });
  await expect.poll(() => vi.getTimerCount()).toBe(1);
  expect(reads).toBe(2);
  expect(hook.result.current).toBe("0.2.33");

  // Still none: it asks once more, after the wait and not before.
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS - 1);
  expect(reads).toBe(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(reads).toBe(3);
  await expect.poll(() => vi.getTimerCount()).toBe(1);

  // It answers: the version is the one running, and nothing more is read.
  running = "99.0.0";
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS);
  await expect.poll(() => hook.result.current).toBe("99.0.0");
  expect(reads).toBe(4);
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS * 3);
  expect(reads).toBe(4);
  expect(vi.getTimerCount()).toBe(0);

  // A new start while a read waits for its turn reads at once, and the wait is over.
  running = null;
  await hook.rerender({ startedAt: STARTED_AT + 120_000 });
  await expect.poll(() => vi.getTimerCount()).toBe(1);
  expect(reads).toBe(5);
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS - 2_000);
  await hook.rerender({ startedAt: STARTED_AT + 180_000 });
  await expect.poll(() => vi.getTimerCount()).toBe(1);
  expect(reads).toBe(6);
  // When the first would have come due, nothing is read.
  await vi.advanceTimersByTimeAsync(2_000);
  expect(reads).toBe(6);
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS - 2_000);
  expect(reads).toBe(7);

  // Leaving clears the timer.
  await expect.poll(() => vi.getTimerCount()).toBe(1);
  await hook.unmount();
  expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS * 3);
  expect(reads).toBe(7);
});

test("a read still under way when a new start comes, or when the page leaves, is not made again when it gets no answer", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  // Each read waits until the test gives it no answer, by calling its entry here.
  const noAnswer: (() => void)[] = [];
  setApiHost(
    () =>
      new Promise<Response>((_, reject) => {
        noAnswer.push(() => reject(new TypeError("Failed to fetch")));
      }),
  );
  const hook = await renderHook<{ startedAt: number }, string | null>(
    (props) => useRunningVersion(props!.startedAt),
    { initialProps: { startedAt: STARTED_AT } },
  );
  await expect.poll(() => noAnswer.length).toBe(1);

  // A new start while the first read is under way reads at once.
  await hook.rerender({ startedAt: STARTED_AT + 60_000 });
  await expect.poll(() => noAnswer.length).toBe(2);
  // The first read then gets no answer. It is of the run before, so it is not made again.
  noAnswer[0]!();
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS * 3);
  expect(vi.getTimerCount()).toBe(0);
  expect(noAnswer).toHaveLength(2);

  // The new start's read gets none either, and that one is made again after the wait.
  noAnswer[1]!();
  await expect.poll(() => vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS);
  expect(noAnswer).toHaveLength(3);

  // Leaving while that read is under way, and it then gets no answer: nothing is read again.
  await hook.unmount();
  noAnswer[2]!();
  await vi.advanceTimersByTimeAsync(RUNNING_VERSION_RETRY_MS * 3);
  expect(vi.getTimerCount()).toBe(0);
  expect(noAnswer).toHaveLength(3);
});
