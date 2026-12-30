import path from "node:path";

import { describe, expect, test } from "vitest";

import {
  createGeminiHookWaits,
  readGeminiHookEvent,
} from "@collector/adapters/gemini-cli/waits/hookWaits";
import { CLOCK_SLACK_MS } from "@core/time";

const START = Date.UTC(2026, 10, 20, 12, 0, 0);
const SESSION = "gem-session-1";
const CHAT_FILE = path.resolve(
  "/Users/example/.gemini/tmp/demo/chats/session-2026-11-20T12-00-gemsessi.jsonl",
);

function clock(initial = START) {
  let current = initial;
  return {
    now: () => current,
    advance(ms: number) {
      current += ms;
    },
  };
}

describe("readGeminiHookEvent", () => {
  test("reads ToolPermission notification as a wait and drops other fields", () => {
    expect(
      readGeminiHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          notification_type: "ToolPermission",
          session_id: `  ${SESSION.toUpperCase()}  `,
          transcript_path: CHAT_FILE,
          message: "Allow run_shell_command?",
          tool_input: { command: "rm -rf /tmp/x" },
        }),
      ),
    ).toEqual({
      transcriptPath: CHAT_FILE,
      sessionId: SESSION,
      kind: "wait",
    });
  });

  test.each(["AfterTool", "AfterAgent", "BeforeAgent", "SessionEnd"])(
    "reads %s as clearing an active wait",
    (eventName) => {
      expect(
        readGeminiHookEvent(
          JSON.stringify({
            hook_event_name: eventName,
            session_id: SESSION,
            transcript_path: CHAT_FILE,
          }),
        ),
      ).toEqual({
        transcriptPath: CHAT_FILE,
        sessionId: SESSION,
        kind: "clear",
      });
    },
  );

  test("ignores invalid JSON, non-ToolPermission notifications, and missing identifiers", () => {
    expect(readGeminiHookEvent("not json")).toBeNull();
    expect(readGeminiHookEvent("[]")).toBeNull();
    expect(
      readGeminiHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          notification_type: "Other",
          session_id: SESSION,
        }),
      ),
    ).toBeNull();
    expect(
      readGeminiHookEvent(
        JSON.stringify({
          hook_event_name: "Notification",
          notification_type: "ToolPermission",
          session_id: "   ",
          transcript_path: "",
        }),
      ),
    ).toBeNull();
  });
});

describe("createGeminiHookWaits", () => {
  test("matches by transcript_path first so two projects sharing one session_id do not collide", () => {
    const time = clock();
    const waits = createGeminiHookWaits({ now: time.now });
    const otherFile = path.resolve(
      "/Users/example/.gemini/tmp/other/chats/session-2026-11-20T12-00-gemsessi.jsonl",
    );

    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: SESSION,
        transcript_path: CHAT_FILE,
      }),
    );

    expect(waits.activeWait(CHAT_FILE, SESSION, time.now(), START - 1_000)).toBe(START);
    expect(waits.activeWait(otherFile, SESSION, time.now(), START - 1_000)).toBeNull();

    waits.record(
      JSON.stringify({
        hook_event_name: "AfterTool",
        session_id: SESSION,
        transcript_path: CHAT_FILE,
      }),
    );
    expect(waits.activeWait(CHAT_FILE, SESSION, time.now(), START - 1_000)).toBeNull();
  });

  test("falls back to session_id when transcript_path is omitted and clears on chat file write", () => {
    const time = clock();
    const waits = createGeminiHookWaits({ now: time.now });

    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: SESSION,
      }),
    );
    expect(waits.activeWait(CHAT_FILE, SESSION, time.now(), START)).toBe(START);
    // A write after waitAt clears the wait.
    expect(waits.activeWait(CHAT_FILE, SESSION, time.now(), START + 1)).toBeNull();
    expect(waits.size).toBe(0);
  });

  test("clears implausibly future waits and bounds memory with LRU eviction", () => {
    const time = clock();
    const waits = createGeminiHookWaits({ now: time.now, maxEntries: 2 });

    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: "s1",
      }),
    );
    time.advance(10);
    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: "s2",
      }),
    );
    time.advance(10);
    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: "s3",
      }),
    );

    expect(waits.size).toBe(2);
    expect(waits.activeWait("/tmp/a", "s1", time.now(), null)).toBeNull();
    expect(waits.activeWait("/tmp/b", "s2", time.now(), null)).toBe(START + 10);
    expect(waits.activeWait("/tmp/c", "s3", START - CLOCK_SLACK_MS - 1, null)).toBeNull();
    expect(waits.size).toBe(1);
  });

  test("prune drops gone sessions after the startup grace and keeps live ones", () => {
    const time = clock();
    const waits = createGeminiHookWaits({ now: time.now });

    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        transcript_path: CHAT_FILE,
      }),
    );
    waits.record(
      JSON.stringify({
        hook_event_name: "Notification",
        notification_type: "ToolPermission",
        session_id: "gone",
      }),
    );

    waits.prune(new Set([CHAT_FILE]), new Set([SESSION]), time.now());
    expect(waits.size).toBe(2);

    time.advance(10_000);
    waits.prune(new Set([CHAT_FILE]), new Set([SESSION]), time.now());
    expect(waits.size).toBe(1);
    expect(waits.activeWait(CHAT_FILE, SESSION, time.now(), null)).toBe(START);
  });
});
