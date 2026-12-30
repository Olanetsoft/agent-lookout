import { describe, expect, test } from "vitest";

import { createDroidHookStates, readDroidHookEvent } from "@collector/adapters/droid/hookStates";
import { CLOCK_SLACK_MS } from "@core/time";

const START = Date.UTC(2026, 10, 20, 12, 0, 0);
const SESSION = "00000000-0000-4000-8000-0000000000d1";

function clock(initial = START) {
  let current = initial;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

describe("readDroidHookEvent", () => {
  test("maps Droid lifecycle and notification events and discards sensitive fields", () => {
    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "UserPromptSubmit",
          session_id: ` ${SESSION.toUpperCase()} `,
          prompt: "secret user prompt",
          transcript_path: "/Users/example/.factory/sessions/x.jsonl",
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "working" });

    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "PreToolUse",
          session_id: SESSION,
          tool_input: { command: "echo hi" },
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "working" });

    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "PostToolUse",
          session_id: SESSION,
          tool_response: { stdout: "hi" },
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "working" });

    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          session_id: SESSION,
          notification_type: "permission_prompt",
          message: "Allow Bash?",
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "needs-you", waitingReason: "permission" });

    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          session_id: SESSION,
          notification_type: "elicitation_dialog",
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "needs-you", waitingReason: "question" });

    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          session_id: SESSION,
          notification_type: "idle_prompt",
        }),
      ),
    ).toEqual({ sessionId: SESSION, status: "idle" });

    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "Stop", session_id: SESSION })),
    ).toEqual({ sessionId: SESSION, status: "idle" });

    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "SessionStart", session_id: SESSION })),
    ).toEqual({ sessionId: SESSION, status: "idle" });

    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "SessionEnd", session_id: SESSION })),
    ).toEqual({ sessionId: SESSION, status: "finished" });
  });

  test("ignores invalid JSON, unknown events, unknown notifications, and missing or oversized session IDs", () => {
    expect(readDroidHookEvent("{bad")).toBeNull();
    expect(readDroidHookEvent("null")).toBeNull();
    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "OtherEvent", session_id: SESSION })),
    ).toBeNull();
    expect(
      readDroidHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          session_id: SESSION,
          notification_type: "auth_success",
        }),
      ),
    ).toBeNull();
    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "Stop", session_id: "   " })),
    ).toBeNull();
    expect(
      readDroidHookEvent(JSON.stringify({ hook_event_name: "Stop", session_id: "a".repeat(201) })),
    ).toBeNull();
  });
});

describe("createDroidHookStates", () => {
  test("tracks working, needs-you, idle, and finished transitions", () => {
    const time = clock();
    const states = createDroidHookStates({ now: time.now });

    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: SESSION }));
    expect(states.stateFor(SESSION, time.now(), START - 1_000)).toEqual({
      status: "working",
      at: START,
    });

    time.advance(5_000);
    states.record(
      JSON.stringify({
        hook_event_name: "Notification",
        session_id: SESSION,
        notification_type: "permission_prompt",
      }),
    );
    expect(states.stateFor(SESSION, time.now(), START)).toEqual({
      status: "needs-you",
      waitingReason: "permission",
      at: START + 5_000,
    });

    time.advance(3_000);
    states.record(JSON.stringify({ hook_event_name: "Stop", session_id: SESSION }));
    expect(states.stateFor(SESSION, time.now(), START)).toEqual({
      status: "idle",
      at: START + 8_000,
    });

    time.advance(2_000);
    states.record(JSON.stringify({ hook_event_name: "SessionEnd", session_id: SESSION }));
    expect(states.stateFor(SESSION, time.now(), START)).toEqual({
      status: "finished",
      at: START + 10_000,
    });
  });

  test("moves an active needs-you wait back to working once the session file is written after the wait began", () => {
    const time = clock();
    const states = createDroidHookStates({ now: time.now });

    states.record(
      JSON.stringify({
        hook_event_name: "Notification",
        session_id: SESSION,
        notification_type: "elicitation_dialog",
      }),
    );
    time.advance(2_000);
    // Same millisecond write does not clear the wait.
    expect(states.stateFor(SESSION, time.now(), START)).toEqual({
      status: "needs-you",
      waitingReason: "question",
      at: START,
    });
    // A newer write clears the wait into working.
    expect(states.stateFor(SESSION, time.now(), START + 1_500)).toEqual({
      status: "working",
      at: START + 1_500,
    });
  });

  test("drops states implausibly ahead of the clock and bounds memory with LRU eviction", () => {
    const time = clock();
    const states = createDroidHookStates({ now: time.now, maxEntries: 2 });

    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s1" }));
    time.advance(10);
    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s2" }));
    time.advance(10);
    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s3" }));

    expect(states.size).toBe(2);
    expect(states.stateFor("s1", time.now(), null)).toBeNull();
    expect(states.stateFor("s2", time.now(), null)).toEqual({ status: "working", at: START + 10 });
    expect(states.stateFor("s3", START - CLOCK_SLACK_MS - 1, null)).toBeNull();
    expect(states.size).toBe(1);
  });

  test("prune drops gone sessions after the startup grace and keeps listed ones", () => {
    const time = clock();
    const states = createDroidHookStates({ now: time.now });

    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "live" }));
    states.record(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "gone" }));

    states.prune(new Set(["live"]), time.now());
    expect(states.size).toBe(2);

    time.advance(10_000);
    states.prune(new Set(["live"]), time.now());
    expect(states.size).toBe(1);
    expect(states.stateFor("live", time.now(), null)?.status).toBe("working");
    expect(states.stateFor("gone", time.now(), null)).toBeNull();
  });
});
