import { describe, expect, test } from "vitest";

import {
  CODEX_WAIT_GRACE_MS,
  createCodexHookWaits,
  readCodexHookEvent,
} from "@collector/adapters/codex/waits/hookWaits";
import { CLOCK_SLACK_MS } from "@core/time";

const START = Date.UTC(2026, 10, 20, 12, 0, 0);
const THREAD = "0199f2c0-7f6b-7000-8000-000000000001";

function clock(initial = START) {
  let current = initial;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
    set(ms: number) {
      current = ms;
    },
  };
}

describe("readCodexHookEvent", () => {
  test("reads PermissionRequest as a wait and drops every other field", () => {
    const event = readCodexHookEvent(
      JSON.stringify({
        hook_event_name: "PermissionRequest",
        session_id: `  ${THREAD.toUpperCase()}  `,
        turn_id: "turn-1",
        cwd: "/Users/example/code/demo",
        tool_name: "shell",
        tool_input: { command: "rm -rf /tmp/x" },
      }),
    );
    expect(event).toEqual({ sessionId: THREAD, kind: "wait" });
  });

  test.each(["PostToolUse", "Stop", "PreModelRequest", "UserPromptSubmit", "SessionEnd"])(
    "reads %s as clearing an active wait",
    (eventName) => {
      const event = readCodexHookEvent(
        JSON.stringify({ hook_event_name: eventName, session_id: THREAD }),
      );
      expect(event).toEqual({ sessionId: THREAD, kind: "clear" });
    },
  );

  test("ignores invalid JSON, unknown events, and missing or oversized session IDs", () => {
    expect(readCodexHookEvent("not json")).toBeNull();
    expect(readCodexHookEvent("[]")).toBeNull();
    expect(
      readCodexHookEvent(JSON.stringify({ hook_event_name: "PreToolUse", session_id: THREAD })),
    ).toBeNull();
    expect(
      readCodexHookEvent(
        JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "  " }),
      ),
    ).toBeNull();
    expect(
      readCodexHookEvent(
        JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "a".repeat(129) }),
      ),
    ).toBeNull();
  });
});

describe("createCodexHookWaits", () => {
  test("hides a wait during the grace period and returns its start time once grace passes", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now });

    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: THREAD }));
    expect(waits.activeWait(THREAD, time.now(), START - 1_000)).toBeNull();

    time.advance(CODEX_WAIT_GRACE_MS - 1);
    expect(waits.activeWait(THREAD, time.now(), START - 1_000)).toBeNull();

    time.advance(1);
    expect(waits.activeWait(THREAD, time.now(), START - 1_000)).toBe(START);
  });

  test("clears an active wait on PostToolUse, Stop, or PreModelRequest", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now });

    for (const clearEvent of ["PostToolUse", "Stop", "PreModelRequest"]) {
      waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: THREAD }));
      time.advance(CODEX_WAIT_GRACE_MS);
      expect(waits.activeWait(THREAD, time.now(), null)).not.toBeNull();

      waits.record(JSON.stringify({ hook_event_name: clearEvent, session_id: THREAD }));
      expect(waits.activeWait(THREAD, time.now(), null)).toBeNull();
    }
  });

  test("clears an active wait once the session's own rollout file writes after the wait began", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now });

    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: THREAD }));
    time.advance(CODEX_WAIT_GRACE_MS);
    // A write at the exact same millisecond as the wait does not clear it.
    expect(waits.activeWait(THREAD, time.now(), START)).toBe(START);
    // A later write clears the wait and removes it from memory.
    expect(waits.activeWait(THREAD, time.now(), START + 1)).toBeNull();
    expect(waits.size).toBe(0);
  });

  test("clears a wait whose recorded time is implausibly ahead of the clock", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now });

    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: THREAD }));
    expect(waits.activeWait(THREAD, START - CLOCK_SLACK_MS - 1, null)).toBeNull();
    expect(waits.size).toBe(0);
  });

  test("bounds stored entries by evicting the oldest wait first", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now, maxEntries: 2 });

    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "t1" }));
    time.advance(10);
    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "t2" }));
    time.advance(10);
    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "t3" }));

    expect(waits.size).toBe(2);
    time.advance(CODEX_WAIT_GRACE_MS);
    expect(waits.activeWait("t1", time.now(), null)).toBeNull();
    expect(waits.activeWait("t2", time.now(), null)).toBe(START + 10);
    expect(waits.activeWait("t3", time.now(), null)).toBe(START + 20);
  });

  test("prune drops gone sessions after the startup grace and keeps live ones", () => {
    const time = clock();
    const waits = createCodexHookWaits({ now: time.now });

    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "live" }));
    waits.record(JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "gone" }));

    // Right after arrival, a session not yet listed by a poll is kept briefly.
    waits.prune(new Set(["live"]), time.now());
    expect(waits.size).toBe(2);

    time.advance(10_000);
    waits.prune(new Set(["live"]), time.now());
    expect(waits.size).toBe(1);
    expect(waits.activeWait("live", time.now(), null)).toBe(START);
    expect(waits.activeWait("gone", time.now(), null)).toBeNull();
  });
});
