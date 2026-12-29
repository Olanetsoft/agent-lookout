import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { JUMP_INTERVAL_MS } from "@core/api";
import {
  ASK_AFTER_MS,
  JUMP_NOTE_MS,
  JUMP_REFUSED_NOTE_MS,
  useJump,
} from "@dashboard/hooks/actions/useJump";
import { setApiHost } from "@dashboard/lib/api/apiHost";
import { AUTOMATION_NOTE_STORAGE_KEY } from "@dashboard/lib/api/automationNote";
import { makeSession } from "@tests/fixtures/session";

afterEach(() => {
  vi.useRealTimers();
  setApiHost();
  localStorage.removeItem(AUTOMATION_NOTE_STORAGE_KEY);
});

test("sends jump, throttles immediate repeats, and clears the outcome after the note window", async () => {
  vi.useFakeTimers();
  const asked: string[] = [];
  let resolveJump!: (response: Response) => void;
  setApiHost((path) => {
    asked.push(path);
    return new Promise((resolve) => {
      resolveJump = resolve;
    });
  });

  const session = makeSession({
    id: "claude-code:jump-1",
    jump: { kind: "tmux", place: "main:0.0" },
  });
  const hook = await renderHook(() => useJump(session));
  expect(hook.result.current.outcome).toBeNull();
  expect(hook.result.current.asking).toBeNull();

  // First press sends one request; second press while in flight is ignored.
  await hook.act(() => {
    hook.result.current.press();
    hook.result.current.press();
  });
  expect(asked).toEqual(["/api/jump"]);

  await hook.act(async () => {
    resolveJump(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await Promise.resolve();
  });
  expect(hook.result.current.outcome).toBe("selected");

  // Pressing again within JUMP_INTERVAL_MS does not send another request.
  await hook.act(() => {
    hook.result.current.press();
  });
  expect(asked).toHaveLength(1);

  // Outcome clears after JUMP_NOTE_MS.
  await hook.act(() => {
    vi.advanceTimersByTime(JUMP_NOTE_MS);
  });
  expect(hook.result.current.outcome).toBeNull();

  // After the interval has passed, another jump can be sent and a refused outcome stays longer.
  await hook.act(() => {
    vi.advanceTimersByTime(JUMP_INTERVAL_MS);
    hook.result.current.press();
  });
  expect(asked).toHaveLength(2);
  await hook.act(async () => {
    resolveJump(
      new Response(JSON.stringify({ reason: "not-allowed" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await Promise.resolve();
  });
  expect(hook.result.current.outcome).toBe("not-allowed");

  await hook.act(() => {
    vi.advanceTimersByTime(JUMP_NOTE_MS);
  });
  expect(hook.result.current.outcome).toBe("not-allowed");

  await hook.act(() => {
    vi.advanceTimersByTime(JUMP_REFUSED_NOTE_MS - JUMP_NOTE_MS);
  });
  expect(hook.result.current.outcome).toBeNull();
  await hook.unmount();
});

test("shows the macOS asking note after ASK_AFTER_MS once for a terminal tab jump", async () => {
  vi.useFakeTimers();
  let resolveJump!: (response: Response) => void;
  setApiHost(
    () =>
      new Promise((resolve) => {
        resolveJump = resolve;
      }),
  );

  const session = makeSession({
    id: "claude-code:jump-2",
    jump: { kind: "terminal", app: "Terminal", place: "tab-1" },
  });
  const hook = await renderHook(() => useJump(session));

  await hook.act(() => {
    hook.result.current.press();
  });
  expect(hook.result.current.asking).toBeNull();

  await hook.act(() => {
    vi.advanceTimersByTime(ASK_AFTER_MS);
  });
  expect(hook.result.current.asking).toBe("Terminal");
  expect(localStorage.getItem(AUTOMATION_NOTE_STORAGE_KEY)).toBe("Terminal");

  await hook.act(async () => {
    resolveJump(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await Promise.resolve();
  });
  expect(hook.result.current.asking).toBeNull();
  expect(hook.result.current.outcome).toBe("selected");

  // Second terminal jump does not show the asking note again.
  await hook.act(() => {
    vi.advanceTimersByTime(JUMP_INTERVAL_MS);
    hook.result.current.press();
  });
  await hook.act(() => {
    vi.advanceTimersByTime(ASK_AFTER_MS);
  });
  expect(hook.result.current.asking).toBeNull();
  await hook.unmount();
});
