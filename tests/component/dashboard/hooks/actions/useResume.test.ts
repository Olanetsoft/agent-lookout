import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useResume } from "@dashboard/hooks/actions/useResume";
import { COPIED_MS } from "@dashboard/lib/shell/clipboard";
import { makeSession } from "@tests/fixtures/session";

afterEach(() => {
  vi.useRealTimers();
});

const FINISHED = makeSession({
  id: "claude-code:00000000-0000-4000-8000-000000000001",
  source: "claude-code",
  status: "finished",
  alive: false,
  cwd: "/Users/example/demo",
});

const WORKING = makeSession({
  id: "claude-code:00000000-0000-4000-8000-000000000001",
  source: "claude-code",
  status: "working",
  alive: true,
  cwd: "/Users/example/demo",
});

test("tracks copied and refused states and clears copied after COPIED_MS", async () => {
  vi.useFakeTimers();
  const hook = await renderHook(() => useResume(FINISHED));

  expect(hook.result.current.command).toContain("claude --resume");
  expect(hook.result.current.copied).toBe(false);
  expect(hook.result.current.refused).toBe(false);

  // Refused stays set until a copy succeeds.
  await hook.act(() => {
    hook.result.current.onCopied("refused");
  });
  expect(hook.result.current.refused).toBe(true);
  expect(hook.result.current.copied).toBe(false);

  await hook.act(() => {
    vi.advanceTimersByTime(COPIED_MS * 2);
  });
  expect(hook.result.current.refused).toBe(true);

  // Copying clears refused and resets copied after COPIED_MS.
  await hook.act(() => {
    hook.result.current.onCopied("copied");
  });
  expect(hook.result.current.copied).toBe(true);
  expect(hook.result.current.refused).toBe(false);

  await hook.act(() => {
    vi.advanceTimersByTime(COPIED_MS);
  });
  expect(hook.result.current.copied).toBe(false);
  await hook.unmount();
});

test("hides copied and refused when the session has no resume command", async () => {
  const hook = await renderHook((props) => useResume(props!.session, props!.ended), {
    initialProps: { session: WORKING, ended: false },
  });
  expect(hook.result.current.command).toBeNull();

  await hook.act(() => {
    hook.result.current.onCopied("refused");
  });
  expect(hook.result.current.refused).toBe(false);

  // Once marked ended, the command appears.
  await hook.rerender({ session: WORKING, ended: true });
  expect(hook.result.current.command).toContain("claude --resume");
  expect(hook.result.current.refused).toBe(true);
  await hook.unmount();
});
