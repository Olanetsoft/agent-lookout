import { describe, expect, test } from "vitest";

import {
  createOutboundChannel,
  MAX_HELD_KEPT,
  type HeldFacts,
  type OverFacts,
  type ReminderFacts,
  type SendOutcome,
  type WaitFacts,
} from "@collector/outbound/outboundChannel";
import { HOUR_MS } from "@collector/outbound/outboundTiming";
import { SENDS_PER_HOUR } from "@core/api";
import type { NoticeEvent } from "@core/notices/sessionChanges";
import type { Session, SessionsSnapshot, SourceHealth } from "@core/sessions/session";
import { waitingText } from "@core/text";
import { DEFAULT_TIME_RULES, type TimeRules } from "@core/time-rules/timeRules";
import { makeSession } from "@tests/fixtures/session";

// The rules themselves are tested through email, in
// tests/unit/collector/email/emailNotifications.test.ts, whose tests were
// written before they were shared. These check what sharing adds.

const T0 = 1_700_000_000_000;

const id = (n: number) => `claude-code:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const working = (n: number): Session =>
  makeSession({ id: id(n), name: `session-${n}`, status: "working", statusSince: null });
const waiting = (n: number): Session =>
  makeSession({
    id: id(n),
    name: `session-${n}`,
    status: "needs-you",
    waitingReason: "permission",
    statusSince: null,
  });
const snapshot = (sessions: Session[], source: Partial<SourceHealth> = {}): SessionsSnapshot => ({
  generatedAt: T0,
  sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: T0, ...source }],
  sessions,
});

/** A channel that writes down what it would send, as the words it would send. */
function channel(events: readonly NoticeEvent[], clock: { now: number }) {
  const sent: string[] = [];
  const made = createOutboundChannel({
    events,
    afterMs: 0,
    asking: false,
    waitMessage: (facts) => `wait ${facts.session.name}`,
    overMessage: (facts) => `${facts.event} ${facts.session.name}`,
    reminderMessage: (facts) => `reminder ${facts.session.name}`,
    summaryMessage: (facts) => `summary ${facts.items.length}`,
    heldMessage: (facts) =>
      `held ${facts.items.map((item) => `${item.event} ${item.session.name}`).join(", ")}${facts.more > 0 ? ` and ${facts.more} more` : ""}`,
    send: (words) => {
      sent.push(words);
      return Promise.resolve<SendOutcome>({ sent: true });
    },
    failure: "it could not be sent",
    now: () => clock.now,
  });
  return { made, sent };
}

describe("createOutboundChannel", () => {
  test("two channels over the same snapshots send by the same rules, each with its own hourly count", async () => {
    const clock = { now: T0 };
    const first = channel(["needs-you"], clock);
    const second = channel(["needs-you", "ended"], clock);
    /** Hands both the same snapshot, and waits until what they handed over has been tried. */
    const both = async (sessions: Session[]) => {
      first.made.handle(snapshot(sessions));
      second.made.handle(snapshot(sessions));
      await Promise.all([first.made.settled(), second.made.settled()]);
    };
    const many = (make: (n: number) => Session) =>
      Array.from({ length: SENDS_PER_HOUR + 2 }, (_, index) => make(index + 1));

    await both(many(working));
    clock.now = T0 + 2_000;
    await both(many(waiting));
    expect(first.sent).toHaveLength(SENDS_PER_HOUR);
    expect(second.sent).toEqual(first.sent);

    // One full hour does not hold the other back: each counts only its own.
    clock.now = T0 + 4_000;
    await both([]);
    expect(first.sent).toHaveLength(SENDS_PER_HOUR);
    expect(second.sent).toHaveLength(SENDS_PER_HOUR);
    expect(second.made.limitedUntil()).toBe(T0 + 2_000 + HOUR_MS);

    clock.now = T0 + 2_000 + HOUR_MS;
    await both([]);
    // The ends the hour held back go as one.
    expect(second.sent.slice(SENDS_PER_HOUR)).toEqual([
      `held ${many(waiting)
        .map((session) => `ended ${session.name}`)
        .join(", ")}`,
    ]);
    expect(first.sent).toHaveLength(SENDS_PER_HOUR);
  });

  test("at 25 finishes an hour a wait still goes within the hour, and the finishes held back go as one", async () => {
    const clock = { now: T0 };
    const { made, sent } = channel(["needs-you", "finished"], clock);
    const every = HOUR_MS / 25;
    const finishes = 125;
    const waiter = finishes + 1;
    // The wait begins three hours in, once the hour has long been full.
    const begins = 75;
    const sessions = (done: number) => [
      ...Array.from({ length: finishes }, (_, index) =>
        index < done ? { ...working(index + 1), status: "finished" as const } : working(index + 1),
      ),
      done >= begins ? waiting(waiter) : working(waiter),
    ];
    made.handle(snapshot(sessions(0)));
    let waitWent: number | null = null;
    for (let done = 1; done <= finishes; done += 1) {
      clock.now = T0 + done * every;
      made.handle(snapshot(sessions(done)));
      await made.settled();
      if (waitWent === null && sent.includes(`wait session-${waiter}`)) waitWent = clock.now;
    }

    expect(waitWent).not.toBeNull();
    expect((waitWent ?? Infinity) - (T0 + begins * every)).toBeLessThanOrEqual(HOUR_MS);
    // Every finish is told once, alone or in one that names the held.
    const told = sent.flatMap((words) =>
      words.startsWith("held ") ? words.slice(5).split(", ") : [words],
    );
    expect(told.filter((words) => words.startsWith("finished "))).toHaveLength(
      new Set(told.filter((words) => words.startsWith("finished "))).size,
    );
    expect(sent.some((words) => words.startsWith("held "))).toBe(true);
  });

  test("finishes held back past what is kept are counted, not named", async () => {
    const clock = { now: T0 };
    const { made, sent } = channel(["finished"], clock);
    const all = SENDS_PER_HOUR + MAX_HELD_KEPT + 5;
    const ids = Array.from({ length: all }, (_, index) => index + 1);
    const finishedFrom = (last: number) =>
      ids.map((n) => (n <= last ? { ...working(n), status: "finished" as const } : working(n)));
    made.handle(snapshot(ids.map(working)));
    // The first fill the hour, and the rest are held back.
    clock.now = T0 + 2_000;
    made.handle(snapshot(finishedFrom(SENDS_PER_HOUR)));
    clock.now = T0 + 4_000;
    made.handle(snapshot(finishedFrom(all)));
    clock.now = T0 + 2_000 + HOUR_MS;
    made.handle(snapshot(finishedFrom(all)));
    await made.settled();

    expect(sent).toHaveLength(SENDS_PER_HOUR + 1);
    const held = ids.slice(SENDS_PER_HOUR, SENDS_PER_HOUR + MAX_HELD_KEPT);
    expect(sent.at(-1)).toBe(
      `held ${held.map((n) => `finished session-${n}`).join(", ")} and 5 more`,
    );
  });

  test("once some held back are counted, so is each later one, and those named stay the first", async () => {
    const clock = { now: T0 };
    const { made, sent } = channel(["finished"], clock);
    const first = MAX_HELD_KEPT + 10;
    const ids = Array.from({ length: first + 5 }, (_, index) => index + 1);
    const finishedFrom = (last: number) =>
      ids.map((n) => (n <= last ? { ...working(n), status: "finished" as const } : working(n)));
    made.handle(snapshot(ids.map(working)));
    clock.now = T0 + 2_000;
    made.handle(snapshot(finishedFrom(first)));
    // Five more finish while the hour is full.
    clock.now = T0 + 600_000;
    made.handle(snapshot(finishedFrom(ids.length)));
    clock.now = T0 + 2_000 + HOUR_MS;
    made.handle(snapshot(finishedFrom(ids.length)));
    await made.settled();

    expect(sent).toHaveLength(SENDS_PER_HOUR + 1);
    const named = ids.slice(SENDS_PER_HOUR, MAX_HELD_KEPT);
    expect(sent.at(-1)).toBe(
      `held ${named.map((n) => `finished session-${n}`).join(", ")} and 15 more`,
    );
  });

  test("a message that cannot be written stops nothing, and the next is still sent", async () => {
    const clock = { now: T0 };
    let calls = 0;
    const sent: string[] = [];
    const made = createOutboundChannel({
      events: ["needs-you"],
      afterMs: 0,
      asking: false,
      waitMessage: (facts) => {
        calls += 1;
        if (calls === 1) throw new Error("broken");
        return facts.session.name;
      },
      overMessage: () => "",
      reminderMessage: () => "",
      summaryMessage: () => "",
      heldMessage: () => "",
      send: (words) => {
        sent.push(words);
        return Promise.resolve<SendOutcome>({ sent: true });
      },
      failure: "it could not be sent",
      now: () => clock.now,
    });
    made.handle(snapshot([working(1), working(2)]));
    clock.now = T0 + 2_000;
    expect(() => made.handle(snapshot([waiting(1), working(2)]))).not.toThrow();
    clock.now = T0 + 4_000;
    made.handle(snapshot([waiting(1), waiting(2)]));
    await made.settled();
    expect(sent).toEqual(["session-2"]);
  });
});

describe("what a waiting session is asking", () => {
  /** A channel that writes down the facts each message is written from. */
  function recording(asking: boolean, clock: { now: number }, afterMs = 0) {
    const waits: WaitFacts[] = [];
    const overs: OverFacts[] = [];
    const helds: HeldFacts[] = [];
    const made = createOutboundChannel({
      events: ["needs-you", "finished", "ended"],
      afterMs,
      asking,
      waitMessage: (facts) => {
        waits.push(facts);
        return "wait";
      },
      overMessage: (facts) => {
        overs.push(facts);
        return "over";
      },
      reminderMessage: () => "reminder",
      summaryMessage: () => "summary",
      heldMessage: (facts) => {
        helds.push(facts);
        return "held";
      },
      send: () => Promise.resolve<SendOutcome>({ sent: true }),
      failure: "it could not be sent",
      now: () => clock.now,
    });
    return { made, waits, overs, helds };
  }
  const askingFor = (n: number, text: string): Session => ({
    ...waiting(n),
    statusSince: T0 + 2_000,
    waitingText: text,
  });

  test("with the setting off, no message is handed it, and the session is handed over without it", async () => {
    const clock = { now: T0 };
    const { made, waits } = recording(false, clock);
    made.handle(snapshot([working(1)]));
    clock.now = T0 + 2_000;
    made.handle(snapshot([askingFor(1, "Run: npm test")]));
    await made.settled();

    expect(waits).toHaveLength(1);
    expect(waits[0]?.asking).toBeNull();
    expect(waits[0]?.session).not.toHaveProperty("waitingText");
    expect(JSON.stringify(waits)).not.toContain("npm test");
  });

  test("with it on, the wait's message is handed it as the dashboard shows it, and the session still without it", async () => {
    const clock = { now: T0 };
    const { made, waits } = recording(true, clock);
    const raw = `Run: npm test\u0000\u202e\n${"--watch ".repeat(40)}`;
    made.handle(snapshot([working(1), working(2)]));
    clock.now = T0 + 2_000;
    made.handle(snapshot([askingFor(1, raw), { ...waiting(2), statusSince: T0 + 2_000 }]));
    await made.settled();

    expect(waits.map((facts) => facts.asking)).toEqual([waitingText(raw), null]);
    expect(waits[0]?.asking?.startsWith("Run: npm test --watch")).toBe(true);
    expect(Array.from(waits[0]?.asking ?? "")).toHaveLength(200);
    expect(waits[0]?.session).not.toHaveProperty("waitingText");
  });

  test("it is read at the poll the wait is sent at, not when the wait began, so nothing of it is held meanwhile", async () => {
    const clock = { now: T0 };
    const { made, waits } = recording(true, clock, 60_000);
    made.handle(snapshot([working(1)]));
    clock.now = T0 + 2_000;
    made.handle(snapshot([askingFor(1, "Run: npm test")]));
    clock.now = T0 + 30_000;
    // The same wait, now asking about the next tool.
    made.handle(snapshot([askingFor(1, "Edit: src/app.ts")]));
    // A poll that read no text for it.
    clock.now = T0 + 50_000;
    made.handle(snapshot([{ ...waiting(1), statusSince: T0 + 2_000 }]));
    clock.now = T0 + 62_000;
    made.handle(snapshot([askingFor(1, "Run: npm run build")]));
    await made.settled();

    expect(waits.map((facts) => facts.asking)).toEqual(["Run: npm run build"]);
  });

  test("a wait the hourly limit held back says what the session asks when it goes", async () => {
    const clock = { now: T0 };
    const { made, waits } = recording(true, clock);
    const many = Array.from({ length: SENDS_PER_HOUR }, (_, index) => index + 1);
    const held = SENDS_PER_HOUR + 1;
    made.handle(snapshot([...many.map(working), working(held)]));
    clock.now = T0 + 2_000;
    made.handle(
      snapshot([...many.map((n) => askingFor(n, `Run: step ${n}`)), askingFor(held, "Run: first")]),
    );
    await made.settled();
    expect(waits).toHaveLength(SENDS_PER_HOUR);

    // The others still wait, already sent, so only the one held back is due.
    clock.now = T0 + 2_000 + HOUR_MS;
    made.handle(
      snapshot([
        ...many.map((n) => askingFor(n, `Run: step ${n}`)),
        askingFor(held, "Run: second"),
      ]),
    );
    await made.settled();
    expect(waits.at(-1)?.asking).toBe("Run: second");
    expect(JSON.stringify(waits)).not.toContain("Run: first");
  });

  test("a session that finished or ended is never handed it, even with the setting on", async () => {
    const clock = { now: T0 };
    const { made, overs } = recording(true, clock);
    made.handle(snapshot([working(1), askingFor(2, "Run: npm test")]));
    clock.now = T0 + 2_000;
    // No adapter gives a finished session the text. Were one to, it would still not go.
    made.handle(snapshot([{ ...working(1), status: "finished", waitingText: "Run: npm publish" }]));
    await made.settled();

    expect(overs.map((facts) => facts.event)).toEqual(["finished", "ended"]);
    for (const facts of overs) {
      expect(facts).not.toHaveProperty("asking");
      expect(facts.session).not.toHaveProperty("waitingText");
    }
    expect(JSON.stringify(overs)).not.toMatch(/npm (test|publish)/);
  });

  test("sessions the hourly limit held back as they finished or ended are handed over without it", async () => {
    const clock = { now: T0 };
    const { made, helds } = recording(true, clock);
    const many = Array.from({ length: SENDS_PER_HOUR + 2 }, (_, index) => index + 1);
    made.handle(snapshot(many.map((n) => askingFor(n, `Run: npm test ${n}`))));
    clock.now = T0 + 4_000;
    made.handle(snapshot([]));
    clock.now = T0 + 4_000 + HOUR_MS;
    made.handle(snapshot([]));
    await made.settled();

    expect(helds).toHaveLength(1);
    expect(helds[0]?.items.map((facts) => facts.event)).toEqual(["ended", "ended"]);
    for (const facts of helds[0]?.items ?? []) {
      expect(facts).not.toHaveProperty("asking");
      expect(facts.session).not.toHaveProperty("waitingText");
    }
    expect(JSON.stringify(helds)).not.toContain("npm test");
  });

  test("neither the last result nor the hourly limit says anything of it", async () => {
    const clock = { now: T0 };
    const { made } = recording(true, clock);
    made.handle(snapshot([working(1)]));
    clock.now = T0 + 2_000;
    made.handle(snapshot([askingFor(1, "Run: npm test")]));
    await made.settled();
    expect(JSON.stringify([made.last(), made.limitedUntil()])).not.toContain("npm test");
  });
});

describe("the time rules", () => {
  /** Monday 5 October 2026 at 21:55, on the local clock. */
  const EVENING = new Date(2026, 9, 5, 21, 55).getTime();
  const MORNING = new Date(2026, 9, 6, 8, 0).getTime();
  const MINUTE = 60_000;

  const QUIET: TimeRules = {
    ...DEFAULT_TIME_RULES,
    quietHours: { ...DEFAULT_TIME_RULES.quietHours, on: true, from: "22:00", to: "08:00" },
  };
  const REMINDING: TimeRules = { ...DEFAULT_TIME_RULES, longWait: { on: true, minutes: 10 } };

  /** A channel that writes down what it sends, with a delay of a minute before a wait goes. */
  function ruled(events: readonly NoticeEvent[], afterMs = MINUTE) {
    const clock = { now: EVENING };
    const sent: string[] = [];
    const made = createOutboundChannel({
      events,
      afterMs,
      asking: true,
      waitMessage: (facts) =>
        `wait ${facts.session.name} ${Math.round((facts.now - facts.begunAt) / MINUTE)}m`,
      overMessage: (facts) => `${facts.event} ${facts.session.name}`,
      reminderMessage: (facts) =>
        `reminder ${facts.session.name} ${Math.round((facts.now - facts.begunAt) / MINUTE)}m of ${facts.thresholdMs / MINUTE}m${facts.asking ? `: ${facts.asking}` : ""}`,
      summaryMessage: (facts) =>
        `summary ${facts.items
          .map((item) =>
            item.event === "needs-you"
              ? `${item.session.name} waited ${item.waitedMs / MINUTE}m`
              : `${item.session.name} ${item.event}`,
          )
          .join(", ")}`,
      heldMessage: (facts) =>
        `held ${facts.items.map((item) => `${item.session.name} ${item.event}`).join(", ")}`,
      send: (words) => {
        sent.push(words);
        return Promise.resolve<SendOutcome>({ sent: true });
      },
      failure: "it could not be sent",
      now: () => clock.now,
    });
    return {
      sent,
      made,
      async poll(
        at: number,
        rules: TimeRules,
        sessions: Session[],
        source?: Partial<SourceHealth>,
      ) {
        clock.now = at;
        made.handle({ ...snapshot(sessions, source), generatedAt: at, timeRules: rules });
        await made.settled();
      },
    };
  }

  const waitingSince = (n: number, at: number, overrides: Partial<Session> = {}) => ({
    ...waiting(n),
    statusSince: at,
    ...overrides,
  });
  const finished = (n: number): Session => ({ ...working(n), status: "finished" });

  test("nothing goes in quiet hours; when they end one summary goes first, then each wait still open as usual", async () => {
    const { poll, sent } = ruled(["needs-you", "finished"]);
    await poll(EVENING, QUIET, [working(1), working(2), working(3)]);
    // 22:05: two waits begin and one session finishes.
    const later = EVENING + 10 * MINUTE;
    await poll(later, QUIET, [waitingSince(1, later), waitingSince(2, later), finished(3)]);
    // A minute later both are due, and held.
    await poll(later + MINUTE, QUIET, [
      waitingSince(1, later),
      waitingSince(2, later),
      finished(3),
    ]);
    // session-1 is answered at 22:30.
    await poll(later + 25 * MINUTE, QUIET, [working(1), waitingSince(2, later), finished(3)]);
    expect(sent).toEqual([]);

    await poll(MORNING, QUIET, [working(1), waitingSince(2, later), finished(3)]);
    expect(sent).toEqual([
      "summary session-1 waited 25m, session-3 finished",
      "wait session-2 595m",
    ]);
  });

  test.each([
    ["reads as another status for one poll", [working(1)]],
    ["is missing from its source's answer for one poll", []],
  ])(
    "a wait held through quiet hours whose session %s is still open when they end: sent as usual, and in no summary",
    async (_, between) => {
      const { poll, sent } = ruled(["needs-you"]);
      await poll(EVENING, QUIET, [working(1)]);
      const later = EVENING + 10 * MINUTE;
      await poll(later, QUIET, [waitingSince(1, later)]);
      // Due, and held.
      await poll(later + MINUTE, QUIET, [waitingSince(1, later)]);
      await poll(later + 2 * MINUTE, QUIET, between);
      // Back, with the time its wait began.
      await poll(later + 3 * MINUTE, QUIET, [waitingSince(1, later)]);
      expect(sent).toEqual([]);

      await poll(MORNING, QUIET, [waitingSince(1, later)]);
      expect(sent).toEqual(["wait session-1 595m"]);
      await poll(MORNING + MINUTE, QUIET, [waitingSince(1, later)]);
      expect(sent).toEqual(["wait session-1 595m"]);
    },
  );

  test("a wait answered before its delay, in quiet hours, was never due, and is not in the summary", async () => {
    const { poll, sent } = ruled(["needs-you"], 5 * MINUTE);
    await poll(EVENING, QUIET, [working(1)]);
    const later = EVENING + 10 * MINUTE;
    await poll(later, QUIET, [waitingSince(1, later)]);
    await poll(later + 2 * MINUTE, QUIET, [working(1)]);
    await poll(MORNING, QUIET, [working(1)]);
    expect(sent).toEqual([]);
  });

  describe("a held wait whose source is away as quiet hours end", () => {
    const since = EVENING + 10 * MINUTE;
    const wait = waitingSince(1, since);
    const LEFT_OUT: TimeRules = {
      ...QUIET,
      quietHours: { ...QUIET.quietHours, leaveOutAnswered: true },
    };

    /** The wait begins, is held, and its source cannot be read at the poll that ends the quiet hours. */
    async function away(rules: TimeRules, source: Partial<SourceHealth>) {
      const made = ruled(["needs-you", "ended"]);
      await made.poll(EVENING, rules, [working(1)], { basis: "feed" });
      await made.poll(since, rules, [wait], { basis: "feed" });
      await made.poll(since + MINUTE, rules, [wait], { basis: "feed" });
      await made.poll(MORNING, rules, [], source);
      await made.poll(MORNING + MINUTE, rules, [], source);
      expect(made.sent).toEqual([]);
      return made;
    }

    test.each<[string, TimeRules, Partial<SourceHealth>]>([
      ["in error", QUIET, { state: "error" }],
      ["unavailable, as a computer that sleeps", QUIET, { state: "unavailable" }],
      ["away, with answered waits left out", LEFT_OUT, { state: "unavailable" }],
      ["read another way, which leaves it out", QUIET, { basis: "registry" }],
    ])("%s: is sent once when it is back, and in no summary", async (_why, rules, source) => {
      const { poll, sent } = await away(rules, source);
      await poll(MORNING + 60 * MINUTE, rules, [wait], { basis: "feed" });
      expect(sent).toEqual(["wait session-1 655m"]);
      // Nor again, at a later poll or after one that missed it.
      await poll(MORNING + 61 * MINUTE, rules, [wait], { basis: "feed" });
      await poll(MORNING + 62 * MINUTE, rules, [], { state: "error" });
      await poll(MORNING + 63 * MINUTE, rules, [], source);
      await poll(MORNING + 64 * MINUTE, rules, [wait], { basis: "feed" });
      expect(sent).toHaveLength(1);
    });

    test("with the wait over when it is back, sends nothing of it", async () => {
      const { poll, sent } = await away(QUIET, { state: "unavailable" });
      await poll(MORNING + 60 * MINUTE, QUIET, [working(1)], { basis: "feed" });
      await poll(MORNING + 61 * MINUTE, QUIET, [working(1)], { basis: "feed" });
      expect(sent).toEqual([]);
    });

    test("with another wait open when it is back, sends that one alone", async () => {
      const { poll, sent } = await away(QUIET, { state: "unavailable" });
      const later = waitingSince(1, MORNING + 50 * MINUTE);
      await poll(MORNING + 60 * MINUTE, QUIET, [later], { basis: "feed" });
      await poll(MORNING + 61 * MINUTE, QUIET, [later], { basis: "feed" });
      expect(sent).toEqual(["wait session-1 10m"]);
    });
  });

  test.each<[string, boolean]>([
    ["found over in the next quiet hours is in no summary", false],
    [
      "found still waiting in the next quiet hours, and over later in them, is in their summary",
      true,
    ],
  ])("a wait held past quiet hours and %s", async (_what, found) => {
    const DAY = 24 * 60 * MINUTE;
    const { poll, sent } = ruled(["needs-you"]);
    const began = EVENING + 10 * MINUTE;
    await poll(EVENING, QUIET, [working(1)]);
    await poll(began, QUIET, [waitingSince(1, began)]);
    await poll(began + MINUTE, QUIET, [waitingSince(1, began)]);
    await poll(MORNING, QUIET, [], { state: "unavailable" });
    await poll(began + DAY, QUIET, [], { state: "unavailable" });
    if (found) await poll(began + DAY + 10 * MINUTE, QUIET, [waitingSince(1, began)]);
    await poll(began + DAY + 20 * MINUTE, QUIET, [working(1)]);
    expect(sent).toEqual([]);
    await poll(MORNING + DAY, QUIET, [working(1)]);
    expect(sent).toEqual(found ? ["summary session-1 waited 1460m"] : []);
  });

  describe("a wait sent before quiet hours, held for a reminder that came due in them", () => {
    const REMINDED: TimeRules = { ...QUIET, longWait: { on: true, minutes: 15 } };
    const began = EVENING - 8 * MINUTE;
    const wait = waitingSince(1, began);

    /** Sent at 21:49, and its reminder comes due at 22:02. */
    async function reminded() {
      const made = ruled(["needs-you"]);
      await made.poll(began - MINUTE, REMINDED, [working(1)], { basis: "feed" });
      await made.poll(began, REMINDED, [wait], { basis: "feed" });
      await made.poll(began + 2 * MINUTE, REMINDED, [wait], { basis: "feed" });
      expect(made.sent.splice(0)).toEqual(["wait session-1 2m"]);
      await made.poll(EVENING + 7 * MINUTE, REMINDED, [wait], { basis: "feed" });
      return made;
    }

    test("is reminded of once its source is back, when that was away as they ended", async () => {
      const { poll, sent } = await reminded();
      await poll(MORNING, REMINDED, [], { state: "error" });
      await poll(MORNING + MINUTE, REMINDED, [wait], { basis: "feed" });
      await poll(MORNING + 2 * MINUTE, REMINDED, [wait], { basis: "feed" });
      expect(sent).toEqual(["reminder session-1 614m of 15m"]);
    });

    test.each<[string, number]>([
      ["as they ended", MORNING],
      ["in them", EVENING + 30 * MINUTE],
    ])("is sent once more when another way of reading left it out %s", async (_when, at) => {
      const { poll, sent } = await reminded();
      await poll(at, REMINDED, [], { basis: "registry" });
      await poll(at + MINUTE, REMINDED, [wait], { basis: "feed" });
      await poll(MORNING + MINUTE, REMINDED, [wait], { basis: "feed" });
      await poll(MORNING + 60 * MINUTE, REMINDED, [wait], { basis: "feed" });
      expect(sent).toEqual(["wait session-1 614m"]);
    });
  });

  test("a held wait the poll that ends quiet hours missed is sent when it is listed again", async () => {
    const { poll, sent } = ruled(["needs-you"]);
    const since = EVENING + 10 * MINUTE;
    await poll(EVENING, QUIET, [working(1)]);
    await poll(since + MINUTE, QUIET, [waitingSince(1, since)]);
    // Its source was read, and did not list it, so it is taken to be over.
    await poll(MORNING, QUIET, []);
    expect(sent).toEqual(["summary session-1 waited 595m"]);
    await poll(MORNING + 2_000, QUIET, [waitingSince(1, since)]);
    await poll(MORNING + 4_000, QUIET, [waitingSince(1, since)]);
    expect(sent.slice(1)).toEqual(["wait session-1 595m"]);
  });

  test("leaving answered waits out, the summary has the rest", async () => {
    const rules: TimeRules = {
      ...QUIET,
      quietHours: { ...QUIET.quietHours, leaveOutAnswered: true },
    };
    const { poll, sent } = ruled(["needs-you", "ended"]);
    await poll(EVENING, rules, [working(1), working(2)]);
    const later = EVENING + 10 * MINUTE;
    await poll(later, rules, [waitingSince(1, later), working(2)]);
    await poll(later + 2 * MINUTE, rules, [waitingSince(1, later), working(2)]);
    await poll(later + 3 * MINUTE, rules, [working(1)]);
    await poll(MORNING, rules, [working(1)]);
    expect(sent).toEqual(["summary session-2 ended"]);
  });

  test("what the hourly limit held when quiet hours began waits for them to end, after the summary", async () => {
    const { poll, sent } = ruled(["ended"]);
    const many = Array.from({ length: SENDS_PER_HOUR + 1 }, (_, index) => working(index + 1));
    const day = new Date(2026, 9, 5, 21, 40).getTime();
    await poll(day, QUIET, many);
    await poll(day + 2_000, QUIET, []);
    expect(sent).toHaveLength(SENDS_PER_HOUR);
    // An hour on, in quiet hours, the limit lets the last one go, and it is held.
    await poll(day + 61 * MINUTE, QUIET, []);
    expect(sent).toHaveLength(SENDS_PER_HOUR);
    await poll(MORNING, QUIET, []);
    expect(sent.slice(SENDS_PER_HOUR)).toEqual([`ended session-${SENDS_PER_HOUR + 1}`]);
  });

  test("a wait's delay is counted from now at the latest when the clock is set back while it is open", async () => {
    const { poll, sent } = ruled(["needs-you"]);
    const NOON = EVENING - 600 * MINUTE;
    const wait = waitingSince(1, NOON);
    await poll(NOON - MINUTE, DEFAULT_TIME_RULES, [working(1)]);
    await poll(NOON, DEFAULT_TIME_RULES, [wait]);
    const back = NOON - 60 * MINUTE;
    // Not listed at the first poll after it.
    await poll(back, DEFAULT_TIME_RULES, [], { state: "error" });
    await poll(back + MINUTE - 1, DEFAULT_TIME_RULES, [wait]);
    expect(sent).toEqual([]);
    await poll(back + MINUTE, DEFAULT_TIME_RULES, [wait]);
    expect(sent).toEqual(["wait session-1 1m"]);
    await poll(NOON + MINUTE, DEFAULT_TIME_RULES, [wait]);
    expect(sent).toHaveLength(1);
  });

  test("a wait that has been sent is reminded of once it has lasted the rule's minutes, with what it is asking, once", async () => {
    const { poll, sent } = ruled(["needs-you"]);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    await poll(noon, REMINDING, [working(1)]);
    const asking = { waitingText: "Run: npm test" };
    await poll(noon + 2_000, REMINDING, [waitingSince(1, noon + 2_000, asking)]);
    await poll(noon + 2_000 + MINUTE, REMINDING, [waitingSince(1, noon + 2_000, asking)]);
    await poll(noon + 2_000 + 10 * MINUTE, REMINDING, [waitingSince(1, noon + 2_000, asking)]);
    await poll(noon + 2_000 + 20 * MINUTE, REMINDING, [waitingSince(1, noon + 2_000, asking)]);
    expect(sent).toEqual(["wait session-1 1m", "reminder session-1 10m of 10m: Run: npm test"]);
  });

  test("a wait whose own email went only once it had lasted the minutes is not reminded of as well", async () => {
    const { poll, sent } = ruled(["needs-you"], 15 * MINUTE);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    await poll(noon, REMINDING, [working(1)]);
    await poll(noon + 2_000, REMINDING, [waitingSince(1, noon + 2_000)]);
    await poll(noon + 2_000 + 10 * MINUTE, REMINDING, [waitingSince(1, noon + 2_000)]);
    await poll(noon + 2_000 + 15 * MINUTE, REMINDING, [waitingSince(1, noon + 2_000)]);
    await poll(noon + 2_000 + 30 * MINUTE, REMINDING, [waitingSince(1, noon + 2_000)]);
    expect(sent).toEqual(["wait session-1 15m"]);
  });

  test("a wait open when the collector started is reminded of, if it was seen before it had lasted the minutes", async () => {
    const { poll, sent } = ruled(["needs-you"]);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    await poll(noon, REMINDING, [
      waitingSince(1, noon - 3 * MINUTE),
      waitingSince(2, noon - 30 * MINUTE),
    ]);
    await poll(noon + 7 * MINUTE, REMINDING, [
      waitingSince(1, noon - 3 * MINUTE),
      waitingSince(2, noon - 30 * MINUTE),
    ]);
    await poll(noon + 30 * MINUTE, REMINDING, [
      waitingSince(1, noon - 3 * MINUTE),
      waitingSince(2, noon - 30 * MINUTE),
    ]);
    expect(sent).toEqual(["reminder session-1 10m of 10m"]);
  });

  test("a wait Agent Lookout answered is over at once: no reminder, and one a rule answered before any poll saw it is never sent", async () => {
    const { poll, sent } = ruled(["needs-you"], 0);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    await poll(noon, REMINDING, [working(1), working(2)]);
    await poll(noon + 2_000, REMINDING, [
      waitingSince(1, noon + 2_000),
      waitingSince(2, noon + 1_000, { answered: true }),
    ]);
    // Answered just before its minutes were up, and still read as waiting after them.
    await poll(noon + 2_000 + 10 * MINUTE, REMINDING, [
      waitingSince(1, noon + 2_000, { answered: true }),
      waitingSince(2, noon + 1_000, { answered: true }),
    ]);
    await poll(noon + 4_000 + 10 * MINUTE, REMINDING, [working(1), working(2)]);
    expect(sent).toEqual(["wait session-1 0m"]);
  });

  test("a reminder due takes the one send the hourly limit lets go before a finish it held back", async () => {
    const { poll, sent } = ruled(["needs-you", "finished"], 0);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    const others = Array.from({ length: SENDS_PER_HOUR }, (_, index) => index + 2);
    await poll(noon, REMINDING, [working(1), ...others.map(working)]);
    await poll(noon + 2_000, REMINDING, [waitingSince(1, noon + 2_000), ...others.map(working)]);
    // The finishes fill the hour, and the last is held back.
    await poll(noon + 4_000, REMINDING, [waitingSince(1, noon + 2_000), ...others.map(finished)]);
    await poll(noon + 2_000 + 10 * MINUTE, REMINDING, [
      waitingSince(1, noon + 2_000),
      ...others.map(finished),
    ]);
    expect(sent).toHaveLength(SENDS_PER_HOUR);
    const last = `finished session-${others.at(-1)}`;
    expect(sent).not.toContain(last);

    // The wait's send leaves the hour, which lets one go: the reminder.
    await poll(noon + 2_000 + HOUR_MS, REMINDING, [
      waitingSince(1, noon + 2_000),
      ...others.map(finished),
    ]);
    expect(sent.slice(SENDS_PER_HOUR)).toEqual(["reminder session-1 60m of 10m"]);
    await poll(noon + 4_000 + HOUR_MS, REMINDING, [
      waitingSince(1, noon + 2_000),
      ...others.map(finished),
    ]);
    expect(sent.slice(SENDS_PER_HOUR)).toEqual(["reminder session-1 60m of 10m", last]);
  });

  test("with waits not among the events sent, there is no reminder", async () => {
    const { poll, sent } = ruled(["finished"]);
    const noon = new Date(2026, 9, 5, 12, 0).getTime();
    await poll(noon, REMINDING, [waitingSince(1, noon)]);
    await poll(noon + 30 * MINUTE, REMINDING, [waitingSince(1, noon)]);
    expect(sent).toEqual([]);
  });

  describe("with the reminder's repeat on", () => {
    const REPEATING: TimeRules = {
      ...QUIET,
      longWait: { on: true, minutes: 10, repeat: { on: true, minutes: 30 } },
    };
    const noon = new Date(2026, 9, 5, 12, 0).getTime();

    /** A channel that keeps the facts of each reminder it is handed. */
    function remembering() {
      const clock = { now: noon };
      const reminders: ReminderFacts[] = [];
      const made = createOutboundChannel({
        events: ["needs-you"],
        afterMs: MINUTE,
        asking: false,
        waitMessage: () => "wait",
        overMessage: () => "over",
        reminderMessage: (facts) => {
          reminders.push(facts);
          return "reminder";
        },
        summaryMessage: () => "summary",
        heldMessage: () => "held",
        send: () => Promise.resolve<SendOutcome>({ sent: true }),
        failure: "it could not be sent",
        now: () => clock.now,
      });
      return {
        reminders,
        async poll(at: number, sessions: Session[]) {
          clock.now = at;
          made.handle({ ...snapshot(sessions), generatedAt: at, timeRules: REPEATING });
          await made.settled();
        },
      };
    }

    test("a wait sent is reminded of again each time the minutes pass, each saying which it is and how often they come", async () => {
      const { poll, reminders } = remembering();
      await poll(noon, [working(1)]);
      for (const minutes of [1, 2, 11, 12, 41, 42, 71]) {
        await poll(noon + minutes * MINUTE, [waitingSince(1, noon + MINUTE)]);
      }
      await poll(noon + 72 * MINUTE, [working(1)]);
      await poll(noon + 101 * MINUTE, [working(1)]);
      expect(
        reminders.map((facts) => [
          (facts.now - facts.begunAt) / MINUTE,
          facts.repeat,
          facts.thresholdMs / MINUTE,
          facts.everyMs === null ? null : facts.everyMs / MINUTE,
        ]),
      ).toEqual([
        [10, 0, 10, 30],
        [40, 1, 10, 30],
        [70, 2, 10, 30],
      ]);
    });

    test("a wait open when the collector started, already past the minutes, is reminded of at the next moment, not at once", async () => {
      const { poll, reminders } = remembering();
      await poll(noon, [waitingSince(1, noon - 25 * MINUTE)]);
      await poll(noon + 14 * MINUTE, [waitingSince(1, noon - 25 * MINUTE)]);
      expect(reminders).toEqual([]);
      await poll(noon + 15 * MINUTE, [waitingSince(1, noon - 25 * MINUTE)]);
      expect(reminders.map((facts) => facts.repeat)).toEqual([1]);
    });

    test("in quiet hours each is held as its wait: answered in them it is one item of the summary, and still open it has one reminder when they end", async () => {
      const { poll, sent } = ruled(["needs-you"]);
      const begun = EVENING - 30 * MINUTE;
      await poll(begun - MINUTE, REPEATING, [working(1), working(2)]);
      const both = [waitingSince(1, begun), waitingSince(2, begun)];
      for (const minutes of [0, 1, 10]) await poll(begun + minutes * MINUTE, REPEATING, both);
      expect(sent).toEqual([
        "wait session-1 1m",
        "wait session-2 1m",
        "reminder session-1 10m of 10m",
        "reminder session-2 10m of 10m",
      ]);
      // In quiet hours from 22:00. The repeats come due at 22:05, 22:35 and 23:05.
      for (const minutes of [40, 70, 100]) await poll(begun + minutes * MINUTE, REPEATING, both);
      // session-1 is answered at 23:25.
      const after = [working(1), waitingSince(2, begun)];
      await poll(begun + 120 * MINUTE, REPEATING, after);
      expect(sent).toHaveLength(4);

      await poll(MORNING, REPEATING, after);
      // 08:05 is a moment, but too soon after the reminder that went at 08:00.
      await poll(MORNING + 5 * MINUTE, REPEATING, after);
      await poll(MORNING + 35 * MINUTE, REPEATING, after);
      expect(sent.slice(4)).toEqual([
        "summary session-1 waited 120m",
        "reminder session-2 635m of 10m",
        "reminder session-2 670m of 10m",
      ]);
    });
  });
});

describe("a test the person asked for", () => {
  test("goes at once, in quiet hours too, counts against the hourly limit, and is not the last notice", async () => {
    const clock = { now: T0 };
    const { made, sent } = channel(["needs-you"], clock);
    made.handle({ ...snapshot([working(1)]), quiet: true });
    const result = await made.test("test");
    expect(result).toEqual({ tried: true, at: T0, outcome: { sent: true } });
    expect(sent).toEqual(["test"]);
    // A test is not a notice, so the card's line on the last one is not about it.
    expect(made.last()).toBeNull();

    for (let n = 1; n < SENDS_PER_HOUR; n += 1) await made.test("test");
    expect(sent).toHaveLength(SENDS_PER_HOUR);
    expect(made.limitedUntil()).toBe(T0 + HOUR_MS);
    clock.now = T0 + 1_000;
    expect(await made.test("test")).toEqual({ tried: false, limitedUntil: T0 + HOUR_MS });
    expect(sent).toHaveLength(SENDS_PER_HOUR);

    // And the tests hold back a wait, as any other send would.
    made.handle(snapshot([working(1)]));
    made.handle(snapshot([waiting(1)]));
    await made.settled();
    expect(sent).toHaveLength(SENDS_PER_HOUR);
  });

  test("goes in turn with the notices, one at a time, and a sender that rejects is a failure", async () => {
    const clock = { now: T0 };
    const order: string[] = [];
    let release = () => {};
    const made = createOutboundChannel<string>({
      events: ["needs-you"],
      afterMs: 0,
      asking: false,
      waitMessage: (facts) => `wait ${facts.session.name}`,
      overMessage: () => "over",
      reminderMessage: () => "reminder",
      summaryMessage: () => "summary",
      heldMessage: () => "held",
      send: (words) => {
        order.push(`start ${words}`);
        if (words === "test") return Promise.reject(new Error("s3cret in a message"));
        return new Promise<SendOutcome>((resolve) => {
          release = () => {
            order.push(`end ${words}`);
            resolve({ sent: true });
          };
        });
      },
      failure: "it could not be sent",
      now: () => clock.now,
    });
    made.handle(snapshot([working(1)]));
    made.handle(snapshot([waiting(1)]));
    const testing = made.test("test");
    await new Promise((resolve) => setTimeout(resolve, 0));
    // The wait's send has begun, and the test waits for it.
    expect(order).toEqual(["start wait session-1"]);
    release();
    expect(await testing).toEqual({
      tried: true,
      at: T0,
      outcome: { sent: false, reason: "it could not be sent" },
    });
    expect(order).toEqual(["start wait session-1", "end wait session-1", "start test"]);
    expect(made.last()).toEqual({ at: T0, sent: true });
  });
});
