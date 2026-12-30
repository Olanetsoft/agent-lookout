import { describe, expect, test } from "vitest";

import type { ChatFileState } from "@collector/adapters/gemini-cli/chatFile";
import {
  BATCH_GRACE_MS,
  geminiCliSession,
  geminiCliSessionId,
  lastActivity,
  QUIET_MS,
} from "@collector/adapters/gemini-cli/toSession";
import { DAY, HOUR, ids, MINUTE, NOW, PROJECT, SLUG } from "@tests/fixtures/gemini-cli/geminiCli";

function stateWith(fields: Partial<ChatFileState> = {}): ChatFileState {
  return {
    header: { sessionId: ids.working, kind: "main", startedAt: NOW - HOUR, updatedAt: NOW - HOUR },
    status: { status: "working", since: NOW - MINUTE },
    updatedAt: NOW - MINUTE,
    messageAt: NOW - MINUTE,
    toolAt: null,
    skipped: 0,
    ...fields,
  };
}

/** The session a file with a header makes. */
function sessionOf(
  state: ChatFileState,
  extra: {
    cwd?: string | null;
    writtenAt?: number;
    subagentWrittenAt?: number;
    waitingSince?: number | null;
    now?: number;
  } = {},
) {
  const session = geminiCliSession({ state, slug: SLUG, cwd: PROJECT, now: NOW, ...extra });
  if (session === null) throw new Error("No session was made.");
  return session;
}

describe("geminiCliSession", () => {
  test("a working session, in the shared model", () => {
    expect(sessionOf(stateWith(), { writtenAt: NOW - 30_000.6 })).toEqual({
      id: geminiCliSessionId(SLUG, ids.working),
      source: "gemini-cli",
      surface: "terminal",
      name: "demo-project",
      cwd: PROJECT,
      project: "demo-project",
      status: "working",
      startedAt: NOW - HOUR,
      statusSince: NOW - MINUTE,
      lastWriteAt: NOW - 30_001,
      links: {},
      stale: false,
    });
  });

  test("is named by its title, then its folder, then its id, and never by a prompt", () => {
    expect(sessionOf(stateWith({ summary: "Tidy the demo readme" })).name).toBe(
      "Tidy the demo readme",
    );
    expect(sessionOf(stateWith({ summary: "   " })).name).toBe("demo-project");
    expect(sessionOf(stateWith(), { cwd: null })).toMatchObject({
      name: geminiCliSessionId(SLUG, ids.working),
      cwd: null,
      project: null,
    });
    const long = "A title ".repeat(40);
    expect(sessionOf(stateWith({ summary: long })).name.length).toBeLessThanOrEqual(200);
  });

  test("is no session when its file has no header", () => {
    expect(
      geminiCliSession({ state: stateWith({ header: null }), slug: SLUG, cwd: PROJECT, now: NOW }),
    ).toBeNull();
  });

  test("keeps its status's time, unless that is before the session began", () => {
    const idle = { status: "idle" as const, since: NOW - 2 * MINUTE };
    expect(sessionOf(stateWith({ status: idle })).statusSince).toBe(NOW - 2 * MINUTE);
    // A moment before the start is the same moment.
    const justBefore = { status: "idle" as const, since: NOW - HOUR - 500 };
    expect(sessionOf(stateWith({ status: justBefore })).statusSince).toBe(NOW - HOUR - 500);
    const before = { status: "idle" as const, since: NOW - HOUR - 2_000 };
    expect(sessionOf(stateWith({ status: before })).statusSince).toBeNull();
    // A time that could not be right is not known.
    const future = { status: "working" as const, since: NOW + HOUR };
    expect(sessionOf(stateWith({ status: future })).statusSince).toBeNull();
    // An unknown status has no time.
    const unknown = { status: "unknown" as const, since: NOW - MINUTE };
    expect(sessionOf(stateWith({ status: unknown })).statusSince).toBeNull();
  });

  test("a batch of tool calls that ended a moment ago is working since the prompt, and unknown later", () => {
    // Gemini CLI writes the batch, then does other work before it writes the tools' results.
    const batchAt = (endedAt: number | null) => ({
      status: "unknown" as const,
      since: null,
      batch: { endedAt, workingSince: NOW - MINUTE },
    });
    expect(sessionOf(stateWith({ status: batchAt(NOW - 5_000) }))).toMatchObject({
      status: "working",
      statusSince: NOW - MINUTE,
    });
    expect(sessionOf(stateWith({ status: batchAt(NOW - BATCH_GRACE_MS + 1) })).status).toBe(
      "working",
    );
    // A tool that stops the agent leaves the batch last for good.
    expect(sessionOf(stateWith({ status: batchAt(NOW - BATCH_GRACE_MS) }))).toMatchObject({
      status: "unknown",
      statusSince: null,
    });
    // With no time it ended, or one that could not be right, it stays unknown.
    expect(sessionOf(stateWith({ status: batchAt(null) })).status).toBe("unknown");
    expect(sessionOf(stateWith({ status: batchAt(NOW + HOUR) })).status).toBe("unknown");
  });

  describe("a reply with a tool call that has not ended", () => {
    const pending = {
      status: "unknown" as const,
      since: null,
      pending: { workingSince: NOW - HOUR },
    };
    /** The session whose lines were last written `ago` before the clock, with no other time. */
    const writtenAgo = (ago: number, extra: Parameters<typeof sessionOf>[1] = {}) =>
      sessionOf(
        stateWith({
          status: pending,
          updatedAt: NOW - ago,
          messageAt: NOW - ago,
          toolAt: NOW - ago,
        }),
        extra,
      );

    test("is working since the prompt with no 30-second window, while the session wrote in the last QUIET_MS", () => {
      // A tool waits for approval or runs: Gemini CLI writes nothing until the batch ends.
      for (const ago of [0, BATCH_GRACE_MS + 1_000, QUIET_MS - 1]) {
        expect(writtenAgo(ago), String(ago)).toMatchObject({
          status: "working",
          statusSince: NOW - HOUR,
          stale: false,
        });
      }
    });

    test("is unknown once the session has written nothing for QUIET_MS, as a session killed mid-tool leaves it", () => {
      expect(writtenAgo(QUIET_MS)).toMatchObject({ status: "unknown", statusSince: null });
      expect(writtenAgo(DAY - MINUTE).status).toBe("unknown");
      expect(QUIET_MS).toBe(30 * MINUTE);
    });

    test("goes by the newest of the times its lines give", () => {
      const at = (fields: Partial<ChatFileState>) =>
        sessionOf(
          stateWith({
            status: pending,
            updatedAt: NOW - HOUR,
            messageAt: NOW - HOUR,
            toolAt: NOW - HOUR,
            ...fields,
          }),
        ).status;
      expect(at({})).toBe("unknown");
      expect(at({ updatedAt: NOW - MINUTE })).toBe("working");
      expect(at({ messageAt: NOW - MINUTE })).toBe("working");
      expect(at({ toolAt: NOW - MINUTE })).toBe("working");
    });

    test("a subagent's write keeps it working, as a subagent adds to its file while it works", () => {
      expect(writtenAgo(HOUR, { subagentWrittenAt: NOW - MINUTE }).status).toBe("working");
      expect(writtenAgo(HOUR, { subagentWrittenAt: NOW - QUIET_MS }).status).toBe("unknown");
      // One that could not be right is not believed.
      expect(writtenAgo(HOUR, { subagentWrittenAt: NOW + HOUR }).status).toBe("unknown");
    });

    test("the file's own time does not keep it working: a title a later start adds moves it", () => {
      expect(writtenAgo(HOUR, { writtenAt: NOW - MINUTE })).toMatchObject({
        status: "unknown",
        lastWriteAt: NOW - MINUTE,
      });
    });

    test("is unknown when no time could be right, as with lines written ahead of the clock", () => {
      expect(writtenAgo(-HOUR).status).toBe("unknown");
      expect(
        sessionOf(stateWith({ status: pending, updatedAt: null, messageAt: null, toolAt: null }))
          .status,
      ).toBe("unknown");
      // A moment ahead, within the clock's slack, is a write now.
      expect(writtenAgo(-30_000).status).toBe("working");
    });
  });

  test("its last write is the file's time, unless that is before the session began", () => {
    expect(sessionOf(stateWith(), { writtenAt: NOW - HOUR - 500 })?.lastWriteAt).toBe(
      NOW - HOUR - 500,
    );
    expect(sessionOf(stateWith(), { writtenAt: NOW - HOUR - 2_000 })).not.toHaveProperty(
      "lastWriteAt",
    );
    expect(sessionOf(stateWith(), { writtenAt: NOW + HOUR })).not.toHaveProperty("lastWriteAt");
    expect(sessionOf(stateWith())).not.toHaveProperty("lastWriteAt");
  });

  test("its last write is the newer of the file's time and its subagents'", () => {
    const writes = (writtenAt: number, subagentWrittenAt: number) =>
      sessionOf(stateWith(), { writtenAt, subagentWrittenAt }).lastWriteAt;
    expect(writes(NOW - MINUTE, NOW - 5_000)).toBe(NOW - 5_000);
    expect(writes(NOW - 5_000, NOW - MINUTE)).toBe(NOW - 5_000);
  });

  test("a subagent's write stands when the file's time could not be right, or there is none", () => {
    const subagentWrittenAt = NOW - 5_000;
    expect(sessionOf(stateWith(), { writtenAt: NOW + HOUR, subagentWrittenAt }).lastWriteAt).toBe(
      subagentWrittenAt,
    );
    expect(
      sessionOf(stateWith(), { writtenAt: NOW - 2 * HOUR, subagentWrittenAt }).lastWriteAt,
    ).toBe(subagentWrittenAt);
    expect(sessionOf(stateWith(), { subagentWrittenAt }).lastWriteAt).toBe(subagentWrittenAt);
  });

  test("a subagent's write before the session began, or that could not be right, is not known", () => {
    const writtenAt = NOW - MINUTE;
    expect(sessionOf(stateWith(), { writtenAt, subagentWrittenAt: NOW + HOUR }).lastWriteAt).toBe(
      writtenAt,
    );
    expect(sessionOf(stateWith(), { subagentWrittenAt: NOW - HOUR - 2_000 })).not.toHaveProperty(
      "lastWriteAt",
    );
  });

  test("a subagent's write moves nothing else: the status, its time and the start stay as the lines say", () => {
    const quiet = sessionOf(stateWith(), { writtenAt: NOW - MINUTE });
    const busy = sessionOf(stateWith(), {
      writtenAt: NOW - MINUTE,
      subagentWrittenAt: NOW - 5_000,
    });
    expect(busy).toEqual({ ...quiet, lastWriteAt: NOW - 5_000 });

    // A session the lines leave idle stays idle, and stale, while one works.
    const idle = { status: "idle" as const, since: NOW - DAY };
    const header = { sessionId: ids.idle, startedAt: NOW - 2 * DAY, updatedAt: null };
    expect(
      sessionOf(stateWith({ header, status: idle }), { subagentWrittenAt: NOW - 5_000 }),
    ).toMatchObject({ status: "idle", statusSince: NOW - DAY, stale: true });
  });

  test("is stale after a day idle, and never while working", () => {
    const idle = { status: "idle" as const, since: NOW - DAY };
    const header = { sessionId: ids.idle, startedAt: NOW - 2 * DAY, updatedAt: null };
    expect(sessionOf(stateWith({ header, status: idle })).stale).toBe(true);
    const working = { status: "working" as const, since: NOW - DAY };
    expect(sessionOf(stateWith({ header, status: working })).stale).toBe(false);
  });

  test("has no pid, no process and no way to jump to it", () => {
    const session = sessionOf(stateWith());
    expect(session).not.toHaveProperty("pid");
    expect(session).not.toHaveProperty("alive");
    expect(session).not.toHaveProperty("jump");
  });

  test("carries the token counts of its newest reply, a copy of them, and none when there are none", () => {
    const tokens = { input: 1_200, cached: 600, output: 120 };
    const state = stateWith({ tokens });
    const session = sessionOf(state);
    expect(session.tokens).toEqual(tokens);
    expect(session.tokens).not.toBe(state.tokens);
    expect(sessionOf(stateWith())).not.toHaveProperty("tokens");
  });

  test("marks a session as needing you when the opt-in hook reports a tool approval wait", () => {
    const waitAt = NOW - 4_000;
    const waiting = sessionOf(stateWith(), { waitingSince: waitAt });
    expect(waiting.status).toBe("needs-you");
    expect(waiting.waitingReason).toBe("permission");
    expect(waiting.statusSince).toBe(waitAt);

    // Failed sessions ignore a hook wait.
    const failed = sessionOf(stateWith({ status: { status: "failed", since: NOW - 10_000 } }), {
      waitingSince: waitAt,
    });
    expect(failed.status).toBe("failed");
    expect(failed).not.toHaveProperty("waitingReason");
  });
});

describe("lastActivity", () => {
  test("is the newest time that could be right of the last update, message and tool call", () => {
    expect(lastActivity(stateWith({ toolAt: NOW - 10_000 }), NOW)).toBe(NOW - 10_000);
    expect(lastActivity(stateWith({ updatedAt: NOW - 5_000 }), NOW)).toBe(NOW - 5_000);
    // A time in the future is passed over, not believed.
    expect(lastActivity(stateWith({ updatedAt: NOW + DAY }), NOW)).toBe(NOW - MINUTE);
    expect(
      lastActivity(stateWith({ updatedAt: null, messageAt: null, toolAt: null }), NOW),
    ).toBeNull();
  });
});

test("a session's id is Gemini CLI's own id and a short hash of its project folder, never the folder's name", () => {
  const id = geminiCliSessionId("demo-project", "review");
  expect(id).toMatch(/^gemini-cli:review\.[0-9a-f]{8}$/);
  expect(id).not.toContain("demo-project");
  // The same project gives the same id on every poll, and another project another id.
  expect(geminiCliSessionId("demo-project", "review")).toBe(id);
  expect(geminiCliSessionId("other-project", "review")).not.toBe(id);
});

test("a session in the folder Gemini CLI keeps under macOS Seatbelt has .seatbelt after that, so it never has the id of one in ~/.gemini", () => {
  const home = geminiCliSessionId("demo-project", "review");
  const seatbelt = geminiCliSessionId("demo-project", "review", true);
  expect(seatbelt).toBe(`${home}.seatbelt`);
  expect(seatbelt).toMatch(/^gemini-cli:review\.[0-9a-f]{8}\.seatbelt$/);
  // One dot after the source for ~/.gemini, two for ~/.cache/.gemini.
  expect(home.split(".")).toHaveLength(2);
  expect(seatbelt.split(".")).toHaveLength(3);

  const state = stateWith();
  expect(geminiCliSession({ state, slug: SLUG, cwd: PROJECT, now: NOW })?.id).toBe(
    geminiCliSessionId(SLUG, ids.working),
  );
  expect(geminiCliSession({ state, slug: SLUG, seatbelt: true, cwd: PROJECT, now: NOW })?.id).toBe(
    geminiCliSessionId(SLUG, ids.working, true),
  );
});
