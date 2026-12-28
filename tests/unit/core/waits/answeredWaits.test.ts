import { describe, expect, test } from "vitest";

import type { Session, SessionsSnapshot, SourceState } from "@core/sessions/session";
import {
  ANSWER_HOLDS_MS,
  answeredNow,
  inAnsweredWait,
  needsYou,
  type AnsweredWait,
} from "@core/waits/answeredWaits";
import { makeSession } from "@tests/fixtures/session";

const T0 = 1_700_000_000_000;
const ID = "claude-code:00000000-0000-4000-8000-000000000001";
const OTHER = "claude-code:00000000-0000-4000-8000-000000000002";

const waiting = (overrides: Partial<Session> = {}) =>
  makeSession({
    id: ID,
    status: "needs-you",
    waitingReason: "permission",
    statusSince: T0,
    ...overrides,
  });

/** When the poll the tests put the answers to is made. */
const POLL = T0 + 5_000;

function snapshot(sessions: Session[], state: SourceState = "ok"): SessionsSnapshot {
  return {
    generatedAt: POLL,
    sources: [{ id: "claude-code", label: "Claude Code", state, checkedAt: POLL }],
    sessions,
  };
}

/** An answer to the wait since `since`, given a second before the poll unless `at` says when. */
const answeredAt = (since: number | null, at = POLL - 1_000): AnsweredWait => ({
  source: "claude-code",
  since,
  at,
});

describe("whether a session needs the person", () => {
  test("a session waiting needs the person, and one in a wait that was answered does not", () => {
    expect(needsYou(waiting())).toBe(true);
    expect(needsYou(waiting({ answered: true }))).toBe(false);
  });

  test("a session in any other status does not", () => {
    for (const status of ["working", "idle", "finished", "failed", "unknown"] as const) {
      expect(needsYou(makeSession({ status })), status).toBe(false);
    }
  });
});

describe("whether a session is still in the wait that was answered", () => {
  test("waiting for permission since the same time is the same wait", () => {
    expect(inAnsweredWait(waiting(), { since: T0 })).toBe(true);
  });

  test("a wait since another time is another wait", () => {
    expect(inAnsweredWait(waiting({ statusSince: T0 + 1_500 }), { since: T0 })).toBe(false);
  });

  test("a wait that began from `from` to the answer is its own wait too, and no other is", () => {
    const wait = { since: T0, from: T0 + 1_000, at: T0 + 2_000 };
    for (const [since, own] of [
      [T0, true],
      [T0 + 999, false],
      [T0 + 1_000, true],
      [T0 + 2_000, true],
      [T0 + 2_001, false],
    ] as const) {
      expect(inAnsweredWait(waiting({ statusSince: since }), wait), `${since - T0}`).toBe(own);
    }
    expect(inAnsweredWait(waiting({ status: "working" }), wait)).toBe(false);
  });

  test("past `until` a wait of another process that has the session open is not its own, whenever it began", () => {
    const wait = { since: T0, pid: 4241, from: T0 + 1_000, at: T0 + 2_000, until: T0 + 5_000 };
    const own = (pid: number, now: number, of: typeof wait = wait) =>
      inAnsweredWait(waiting({ statusSince: T0 + 1_500, pid }), of, now);
    expect([own(4241, T0 + 4_999), own(4242, T0 + 4_999)]).toEqual([true, true]);
    expect([own(4241, T0 + 5_000), own(4242, T0 + 5_000)]).toEqual([true, false]);
    // With no other prompt open, and with the process not known.
    expect(own(4242, T0 + 5_000, { ...wait, until: Infinity })).toBe(true);
    const { pid: _, ...untold } = wait;
    expect(inAnsweredWait(waiting({ statusSince: T0 + 1_500 }), untold, T0 + 5_000)).toBe(true);
  });

  test("past `until` the wait it was given in is another's, and its own wait is not", () => {
    const wait = { since: T0, from: T0 + 1_000, at: T0 + 2_000, until: T0 + 5_000 };
    for (const since of [T0, null]) {
      expect(inAnsweredWait(waiting({ statusSince: since }), wait, T0 + 4_999)).toBe(true);
      expect(inAnsweredWait(waiting({ statusSince: since }), wait, T0 + 5_000)).toBe(false);
    }
    expect(inAnsweredWait(waiting({ statusSince: T0 + 1_500 }), wait, T0 + 5_000)).toBe(true);
    const untold = { ...wait, since: null };
    expect(inAnsweredWait(waiting(), untold, T0 + 5_000)).toBe(false);
  });

  test("a time that either side does not know says nothing about the wait", () => {
    expect(inAnsweredWait(waiting({ statusSince: null }), { since: T0 })).toBe(true);
    expect(inAnsweredWait(waiting({ statusSince: T0 + 1_500 }), { since: null })).toBe(true);
  });

  test("a wait for anything but permission, or any other status, is not the prompt that was answered", () => {
    expect(inAnsweredWait(waiting({ waitingReason: "question" }), { since: T0 })).toBe(false);
    expect(inAnsweredWait(waiting({ waitingReason: undefined }), { since: T0 })).toBe(false);
    expect(inAnsweredWait(waiting({ status: "working" }), { since: T0 })).toBe(false);
  });
});

describe("the answers put to a poll", () => {
  test("a session in a wait that another prompt may be open in is marked until `until`, and no longer", () => {
    const answers = new Map([[ID, { ...answeredAt(T0), until: POLL + 1 }]]);
    expect([...answeredNow(answers, snapshot([waiting()]), POLL).ids]).toEqual([ID]);
    const { ids, kept } = answeredNow(answers, snapshot([waiting()]), POLL + 1);
    expect([ids.size, kept.size]).toEqual([0, 0]);
  });

  test("a session still in the wait that was answered is marked, and the answer kept", () => {
    const wait = answeredAt(T0);
    const answers = new Map([[ID, [wait]]]);
    const { ids, kept } = answeredNow(answers, snapshot([waiting()]), POLL);
    expect([...ids]).toEqual([ID]);
    expect(kept).toEqual(answers);
  });

  test("an answer is let go once a poll finds its session moved on, in a later wait, or gone", () => {
    for (const sessions of [
      [waiting({ status: "working", waitingReason: undefined })],
      [waiting({ statusSince: T0 + 1_500 })],
      [waiting({ id: OTHER })],
      [],
    ]) {
      const { ids, kept } = answeredNow(new Map([[ID, answeredAt(T0)]]), snapshot(sessions), POLL);
      expect(ids.size, JSON.stringify(sessions)).toBe(0);
      expect(kept.size, JSON.stringify(sessions)).toBe(0);
    }
  });

  test("an answer with `from` is kept past a poll that finds its session working, and let go with the session", () => {
    const answers = new Map([[ID, [{ ...answeredAt(T0), from: T0 + 1_000 }]]]);
    const working = waiting({ status: "working", waitingReason: undefined });
    const { ids, kept } = answeredNow(answers, snapshot([working]), POLL);
    expect([ids.size, kept]).toEqual([0, answers]);
    expect(answeredNow(answers, snapshot([]), POLL).kept.size).toBe(0);
  });

  test("an answer whose source could not be read this time is kept, and marks nothing", () => {
    for (const state of ["error", "searching", "unavailable"] as const) {
      const answers = new Map([[ID, [answeredAt(T0)]]]);
      const { ids, kept } = answeredNow(answers, snapshot([], state), POLL);
      expect(ids.size, state).toBe(0);
      expect(kept, state).toEqual(answers);
    }
  });

  test("a source that is not set up was read, so an answer for it is let go", () => {
    const { kept } = answeredNow(new Map([[ID, answeredAt(T0)]]), snapshot([], "not-set-up"), POLL);
    expect(kept.size).toBe(0);
  });

  test("a session nothing was answered for is never marked", () => {
    const { ids } = answeredNow(new Map(), snapshot([waiting()]), POLL);
    expect(ids.size).toBe(0);
  });

  test("an answer stands for its wait until it is ANSWER_HOLDS_MS old, and is let go then, though the session still reads as in that wait", () => {
    const answers = new Map([[ID, answeredAt(T0, POLL - ANSWER_HOLDS_MS + 1)]]);
    expect([...answeredNow(answers, snapshot([waiting()]), POLL).ids]).toEqual([ID]);

    const old = new Map([[ID, answeredAt(T0, POLL - ANSWER_HOLDS_MS)]]);
    const { ids, kept } = answeredNow(old, snapshot([waiting()]), POLL);
    expect(ids.size).toBe(0);
    expect(kept.size).toBe(0);
  });

  test("an answer that old is let go when its source could not be read, and when the clock was set back as far", () => {
    const old = new Map([[ID, answeredAt(T0, POLL - ANSWER_HOLDS_MS)]]);
    expect(answeredNow(old, snapshot([], "error"), POLL).kept.size).toBe(0);

    const ahead = new Map([[ID, answeredAt(T0, POLL + ANSWER_HOLDS_MS)]]);
    expect(answeredNow(ahead, snapshot([waiting()]), POLL).ids.size).toBe(0);
    // A clock set back a moment, as it can be when it is corrected, lets nothing go.
    const moment = new Map([[ID, answeredAt(T0, POLL + 200)]]);
    expect([...answeredNow(moment, snapshot([waiting()]), POLL).ids]).toEqual([ID]);
  });

  test("answers for two processes of one session are kept until each process's own file moves on", () => {
    const waitA: AnsweredWait = { source: "claude-code", pid: 4241, since: T0, at: POLL - 2_000 };
    const waitB: AnsweredWait = {
      source: "claude-code",
      pid: 4242,
      since: T0 + 500,
      at: POLL - 1_000,
    };
    const both = new Map([[ID, [waitA, waitB]]]);

    // Poll lists process B in its wait: B is marked answered and A's answer is kept too.
    const poll1 = answeredNow(
      both,
      snapshot([waiting({ pid: 4242, statusSince: T0 + 500 })]),
      POLL,
    );
    expect([...poll1.ids]).toEqual([ID]);
    expect(poll1.kept.get(ID)).toEqual([waitA, waitB]);

    // B moves on and the collector lists process A still in its answered wait: A is marked answered.
    const poll2 = answeredNow(
      poll1.kept,
      snapshot([waiting({ pid: 4241, statusSince: T0 })]),
      POLL + 500,
    );
    expect([...poll2.ids]).toEqual([ID]);
    expect(poll2.kept.get(ID)).toEqual([waitA, waitB]);

    // A moves on to working: A's answer is let go, and B's expires once ANSWER_HOLDS_MS passes.
    const poll3 = answeredNow(
      poll2.kept,
      snapshot([waiting({ pid: 4241, status: "working", waitingReason: undefined })]),
      POLL + 1_000,
    );
    expect([...poll3.ids]).toEqual([]);
    expect(poll3.kept.get(ID)).toEqual([waitB]);

    const poll4 = answeredNow(
      poll3.kept,
      snapshot([waiting({ pid: 4241, status: "working", waitingReason: undefined })]),
      POLL - 1_000 + ANSWER_HOLDS_MS,
    );
    expect(poll4.kept.size).toBe(0);
  });
});
