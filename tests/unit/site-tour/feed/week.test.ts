import { describe, expect, test } from "vitest";

import { WATCHING_SINCE } from "@site-tour/feed/hour";
import { isPastSession, PAST_DAYS, weekBefore } from "@site-tour/feed/week";

const T0 = Date.UTC(2026, 9, 10, 15, 0, 0);

describe("weekBefore and isPastSession", () => {
  test("produces five prior runs, ordered restarts, newest-first events, and clears the six-hour window", () => {
    const week = weekBefore(T0);
    const activeDays = PAST_DAYS.filter((day) => day.run !== null);
    expect(week.runs).toHaveLength(activeDays.length);
    expect(week.firstStart).toBe(week.runs[0]?.from);

    // Every prior run ends at least 6 hours before the current hour begins.
    const hourStart = T0 + WATCHING_SINCE;
    for (const run of week.runs) {
      expect(run.to).toBeGreaterThan(run.from);
      expect(run.to).toBeLessThan(hourStart - 6 * 60 * 60_000);
    }

    // Restarts cover every gap between runs plus the start of the current hour.
    expect(week.restarts).toHaveLength(week.runs.length);
    expect(week.restarts.at(-1)?.at).toBe(hourStart);

    // Events are newest-first and every session id is recognised by isPastSession.
    expect(week.events.length).toBeGreaterThan(0);
    for (let i = 1; i < week.events.length; i += 1) {
      expect(week.events[i - 1]!.at).toBeGreaterThanOrEqual(week.events[i]!.at);
    }
    for (const event of week.events) {
      expect(isPastSession(event.sessionId)).toBe(true);
    }
    expect(isPastSession("claude-code:unknown")).toBe(false);
  });
});
