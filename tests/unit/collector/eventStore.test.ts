import { expect, test } from "vitest";

import { type AutoAnswer, ruleAnsweredEvent } from "@collector/answers/ruleAnswers";
import { createEventStore, EVENT_CAPACITY } from "@collector/eventStore";
import type { SessionEvent } from "@core/sessions/session";

function event(at: number, label = "a"): SessionEvent {
  return {
    id: `claude-code:${label}@${at}:status-changed`,
    at,
    sessionId: `claude-code:${label}`,
    sessionName: `demo-${label}`,
    kind: "status-changed",
    from: "working",
    to: "idle",
    severity: "advisory",
  };
}

function range(count: number, start = 1): SessionEvent[] {
  return Array.from({ length: count }, (_, index) => event(start + index));
}

test("an empty store lists nothing", () => {
  const store = createEventStore();
  expect(store.list()).toEqual([]);
  expect(store.list({ since: 0 })).toEqual([]);
  expect(store.size).toBe(0);
});

test("events are listed newest first", () => {
  const store = createEventStore();
  store.add([event(1), event(2)]);
  store.add([event(3)]);
  expect(store.list().map((item) => item.at)).toEqual([3, 2, 1]);
});

test("events from the same poll keep a steady order, last reported first", () => {
  const store = createEventStore();
  store.add([event(5, "a"), event(5, "b"), event(5, "c")]);
  expect(store.list().map((item) => item.sessionName)).toEqual(["demo-c", "demo-b", "demo-a"]);
});

test("since keeps only events after that time", () => {
  const store = createEventStore();
  store.add(range(5));
  expect(store.list({ since: 3 }).map((item) => item.at)).toEqual([5, 4]);
  expect(store.list({ since: 5 })).toEqual([]);
  expect(store.list({ since: 0 }).map((item) => item.at)).toEqual([5, 4, 3, 2, 1]);
});

test("a caller that passes the time of its newest event gets no repeats", () => {
  const store = createEventStore();
  store.add([event(10, "a"), event(10, "b")]);
  const first = store.list();
  store.add([event(12, "a")]);
  const next = store.list({ since: first[0]?.at });
  expect(next.map((item) => item.at)).toEqual([12]);
});

test("events added once the clock is set back are after the newest a caller holds, whatever their times", () => {
  const store = createEventStore();
  store.add([event(90), event(100, "a"), event(100, "b")]);
  // Set back to 40, and caught up at 110.
  store.add([event(40)]);
  expect(store.list({ since: 100 }).map((item) => item.at)).toEqual([40]);
  store.add([event(60), event(100, "c")]);
  expect(store.list({ since: 100 }).map((item) => item.sessionName)).toEqual([
    "demo-c",
    "demo-a",
    "demo-a",
  ]);
  store.add([event(110)]);
  expect(store.list({ since: 100 }).map((item) => item.at)).toEqual([110, 100, 60, 40]);
  expect(store.list({ since: 110 })).toEqual([]);
  // A time no event held has is only a time.
  expect(store.list({ since: 95 }).map((item) => item.at)).toEqual([110, 100, 100, 100]);
});

test("with the id of the event a caller holds, one added after it in the same millisecond is listed", () => {
  const store = createEventStore();
  store.add([event(9), event(10, "a")]);
  const [held] = store.list();
  store.add([event(10, "b")]);
  expect(store.list({ since: held?.at, after: held?.id }).map((item) => item.sessionName)).toEqual([
    "demo-b",
  ]);
  const [next] = store.list();
  expect(store.list({ since: next?.at, after: next?.id })).toEqual([]);
});

test("a rule's answers to two sessions in the same millisecond each reach a caller that asks between them", () => {
  const store = createEventStore();
  const verdict: AutoAnswer = {
    decision: "allow",
    rule: { id: "aaaaaaaaaaaa", decision: "allow", tool: "Read" },
  };
  store.add([ruleAnsweredEvent(null, "claude-code:a", "Read", verdict, 100)]);
  const [held] = store.list();
  store.add([ruleAnsweredEvent(null, "claude-code:b", "Read", verdict, 100)]);
  expect(store.list({ since: held?.at, after: held?.id }).map((item) => item.sessionId)).toEqual([
    "claude-code:b",
  ]);
  expect(store.list().map((item) => item.sessionId)).toEqual(["claude-code:b", "claude-code:a"]);
});

test("with the id of the event a caller holds, events added once the clock is set back come once each", () => {
  const store = createEventStore();
  store.add([event(90), event(100, "a")]);
  // Set back to 40, and caught up at 100 again.
  store.add([event(40)]);
  expect(store.list({ since: 100, after: event(100, "a").id }).map((item) => item.at)).toEqual([
    40,
  ]);
  store.add([event(60), event(100, "b")]);
  expect(store.list({ since: 40, after: event(40).id }).map((item) => item.sessionName)).toEqual([
    "demo-b",
    "demo-a",
  ]);
  expect(store.list({ since: 100, after: event(100, "b").id })).toEqual([]);
});

test("an id no event held has leaves since to decide, as without one", () => {
  const store = createEventStore();
  store.add([event(90), event(100, "a"), event(100, "b"), event(40)]);
  for (const since of [100, 95, 0]) {
    expect(store.list({ since, after: "claude-code:gone@100:status-changed" })).toEqual(
      store.list({ since }),
    );
  }
  expect(store.list({ after: "claude-code:gone@100:status-changed" })).toEqual(store.list());
});

test("with two events of one id, those added after the first are listed, each time until one of its own id follows", () => {
  const store = createEventStore();
  store.add([event(10, "a"), event(10, "b"), event(10, "a")]);
  for (let ask = 0; ask < 2; ask += 1) {
    expect(
      store.list({ since: 10, after: event(10, "a").id }).map((item) => item.sessionName),
    ).toEqual(["demo-a", "demo-b"]);
  }
  store.add([event(11)]);
  expect(store.list({ since: 10, after: event(10, "a").id }).map((item) => item.at)).toEqual([
    11, 10, 10,
  ]);
  expect(store.list({ since: 11, after: event(11).id })).toEqual([]);
});

test("a response never carries more than 200 events, and they are the newest", () => {
  const store = createEventStore();
  store.add(range(350));
  const listed = store.list();
  expect(listed).toHaveLength(200);
  expect(listed[0]?.at).toBe(350);
  expect(listed[199]?.at).toBe(151);
  expect(store.list({ limit: 5_000 })).toHaveLength(200);
  expect(store.list({ since: 0 })).toHaveLength(200);
});

test("a smaller limit is honoured", () => {
  const store = createEventStore();
  store.add(range(10));
  expect(store.list({ limit: 3 }).map((item) => item.at)).toEqual([10, 9, 8]);
  expect(store.list({ limit: 0 })).toEqual([]);
});

test("the buffer is bounded: the oldest events are dropped", () => {
  const store = createEventStore(5);
  store.add(range(3));
  store.add(range(4, 4));
  expect(store.size).toBe(5);
  expect(store.list().map((item) => item.at)).toEqual([7, 6, 5, 4, 3]);

  store.add(range(20, 100));
  expect(store.size).toBe(5);
  expect(store.list().map((item) => item.at)).toEqual([119, 118, 117, 116, 115]);
});

test("the default buffer holds a thousand events however many arrive", () => {
  const store = createEventStore();
  for (let batch = 0; batch < 30; batch += 1) store.add(range(100, batch * 100 + 1));
  expect(EVENT_CAPACITY).toBe(1_000);
  expect(store.size).toBe(1_000);
  expect(store.list({ limit: 1 })[0]?.at).toBe(3_000);
});

test("the list is a copy: changing it does not change the store", () => {
  const store = createEventStore();
  store.add(range(3));
  store.list().pop();
  expect(store.list()).toHaveLength(3);
});

test("clearing lets every event go, and the store takes new ones after", () => {
  const store = createEventStore();
  store.add(range(3));
  store.clear();
  expect(store.size).toBe(0);
  expect(store.list()).toEqual([]);
  store.add([event(10)]);
  expect(store.list().map((item) => item.at)).toEqual([10]);
});
