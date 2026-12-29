import { describe, expect, test } from "vitest";

import { kiroCliSession, SOURCE_ID } from "@collector/adapters/kiro-cli/toSession";
import type { KiroHeader } from "@collector/adapters/kiro-cli/headers";
import {
  CREATED_AT,
  HOUR,
  MINUTE,
  NOW,
  PID,
  PROJECT,
  SECOND,
  uuidOf,
  v3IdOf,
} from "@tests/fixtures/kiro-cli/kiroCli";

const header = (overrides: Partial<KiroHeader> = {}): KiroHeader => ({
  title: "Tidy the demo tests",
  folder: PROJECT,
  createdAt: CREATED_AT,
  subagent: false,
  ...overrides,
});

describe("kiroCliSession", () => {
  test("maps an open V3 session waiting on tool approval with pid, waitingReason, and waitingSince", () => {
    const waitAt = NOW - 5 * MINUTE;
    const logAt = NOW - MINUTE;
    const session = kiroCliSession({
      sessionId: v3IdOf(1),
      header: header(),
      live: "open",
      pid: PID,
      v3: {
        lastTurn: "start",
        turnAt: NOW - 10 * MINUTE,
        waits: [{ toolCallId: "call-1", reason: "permission" }],
        waitingSince: waitAt,
        unreadable: false,
      },
      headerWrittenAt: CREATED_AT,
      logWrittenAt: logAt,
      now: NOW,
    });

    expect(session).toMatchObject({
      id: `${SOURCE_ID}:${v3IdOf(1)}`,
      source: SOURCE_ID,
      surface: "unknown",
      name: "Tidy the demo tests",
      cwd: PROJECT,
      project: "demo-project",
      status: "needs-you",
      waitingReason: "permission",
      startedAt: CREATED_AT,
      statusSince: waitAt,
      pid: PID,
      alive: true,
      lastWriteAt: logAt,
    });
    expect(session.waitingText).toBeUndefined();
  });

  test("falls back to project name then session id when title is empty or whitespace", () => {
    const withProject = kiroCliSession({
      sessionId: uuidOf(1),
      header: header({ title: "   " }),
      live: "closed",
      v2: { last: "reply", promptAt: null },
      headerWrittenAt: CREATED_AT,
      now: NOW,
    });
    expect(withProject.name).toBe("demo-project");

    const id = `${SOURCE_ID}:${uuidOf(2)}`;
    const withoutFolder = kiroCliSession({
      sessionId: uuidOf(2),
      header: header({ title: null, folder: null }),
      live: "closed",
      v2: { last: "reply", promptAt: null },
      headerWrittenAt: CREATED_AT,
      now: NOW,
    });
    expect(withoutFolder.name).toBe(id);
  });

  test("sets working statusSince from turnAt (V3) or promptAt (V2) and rejects timestamps before start", () => {
    const promptAt = NOW - 2 * MINUTE;
    const v2Working = kiroCliSession({
      sessionId: uuidOf(3),
      header: header({ title: null }),
      live: "open",
      pid: PID,
      v2: { last: "prompt", promptAt },
      headerWrittenAt: CREATED_AT,
      logWrittenAt: NOW - MINUTE,
      now: NOW,
    });
    expect(v2Working.status).toBe("working");
    expect(v2Working.statusSince).toBe(promptAt);
    expect(v2Working.pid).toBe(PID);
    expect(v2Working.alive).toBe(true);

    // Timestamp well before createdAt is dropped as contradictory.
    const impossible = kiroCliSession({
      sessionId: v3IdOf(2),
      header: header(),
      live: "open",
      v3: {
        lastTurn: "start",
        turnAt: CREATED_AT - 10 * SECOND,
        waits: [],
        waitingSince: null,
        unreadable: false,
      },
      headerWrittenAt: CREATED_AT,
      now: NOW,
    });
    expect(impossible.status).toBe("working");
    expect(impossible.statusSince).toBeNull();
  });

  test("sets idle statusSince from turn end or falls back to last written time", () => {
    const turnEndAt = NOW - 4 * MINUTE;
    const fromTurnEnd = kiroCliSession({
      sessionId: v3IdOf(3),
      header: header(),
      live: "open",
      v3: {
        lastTurn: "end",
        turnAt: turnEndAt,
        waits: [],
        waitingSince: null,
        unreadable: false,
      },
      headerWrittenAt: CREATED_AT,
      logWrittenAt: NOW - MINUTE,
      now: NOW,
    });
    expect(fromTurnEnd.status).toBe("idle");
    expect(fromTurnEnd.statusSince).toBe(turnEndAt);

    // Without a log, idle falls back to headerWrittenAt.
    const fromHeader = kiroCliSession({
      sessionId: v3IdOf(4),
      header: header(),
      live: "open",
      v3: null,
      headerWrittenAt: CREATED_AT + 5 * SECOND,
      now: NOW,
    });
    expect(fromHeader.status).toBe("idle");
    expect(fromHeader.statusSince).toBe(CREATED_AT + 5 * SECOND);
    expect(fromHeader.lastWriteAt).toBeUndefined();
  });

  test("sets finished statusSince to the later of openSeenAt and last written time, and omits pid when closed", () => {
    const logAt = NOW - 20 * MINUTE;
    const seenAt = NOW - 5 * MINUTE;
    const closedLater = kiroCliSession({
      sessionId: v3IdOf(5),
      header: header(),
      live: "closed",
      pid: PID,
      v3: { lastTurn: "end", turnAt: logAt, waits: [], waitingSince: null, unreadable: false },
      headerWrittenAt: CREATED_AT,
      logWrittenAt: logAt,
      openSeenAt: seenAt,
      now: NOW,
    });
    expect(closedLater.status).toBe("finished");
    expect(closedLater.statusSince).toBe(seenAt);
    expect(closedLater.pid).toBeUndefined();
    expect(closedLater.alive).toBeUndefined();

    // When log was written after openSeenAt, logWrittenAt wins.
    const writtenLater = kiroCliSession({
      sessionId: v3IdOf(6),
      header: header(),
      live: "closed",
      v3: {
        lastTurn: "end",
        turnAt: NOW - 2 * MINUTE,
        waits: [],
        waitingSince: null,
        unreadable: false,
      },
      headerWrittenAt: CREATED_AT,
      logWrittenAt: NOW - MINUTE,
      openSeenAt: NOW - 10 * MINUTE,
      now: NOW,
    });
    expect(writtenLater.statusSince).toBe(NOW - MINUTE);
  });

  test("allows up to 1 second of write-order slack before createdAt", () => {
    const session = kiroCliSession({
      sessionId: v3IdOf(7),
      header: header({ createdAt: NOW - HOUR }),
      live: "open",
      v3: null,
      headerWrittenAt: NOW - HOUR - 500,
      now: NOW,
    });
    expect(session.statusSince).toBe(NOW - HOUR - 500);
  });
});
