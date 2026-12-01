import { MAX_EVENTS_PER_RESPONSE } from "../core/api.ts";
import type { SessionEvent } from "../core/sessions/session.ts";

/** How many events are kept. Older ones are dropped. */
export const EVENT_CAPACITY = 1_000;

export interface EventStore {
  /** Appends events in the order they happened. */
  add(events: readonly SessionEvent[]): void;
  /**
   * Newest first. `after` keeps only the events added after the one with that
   * id, whatever their times are, so a caller that passes the id of the first
   * event it was last given is given each once, also when two are added in the
   * same millisecond or the clock is set back. Of two events with one id, the
   * one added earlier counts, so those added after it are given again on each
   * ask, until one with an id of its own is added.
   *
   * Without `after`, or when no event held has that id, `since` keeps only the
   * events added after the first at that time and those at it added right after
   * that one, whatever their times are. So one added in that millisecond after
   * the caller asked is passed over too. With none at that time it keeps those
   * later than it.
   */
  list(options?: { since?: number; after?: string; limit?: number }): SessionEvent[];
  /** Lets every event go, as clearing the history does. */
  clear(): void;
  readonly size: number;
}

/** Events in memory, in a buffer that cannot grow past `capacity`. */
export function createEventStore(capacity: number = EVENT_CAPACITY): EventStore {
  const max = Math.max(1, Math.floor(capacity));
  // Oldest first.
  let events: SessionEvent[] = [];

  return {
    add(added) {
      if (added.length === 0) return;
      events = events.concat(added);
      if (events.length > max) events = events.slice(events.length - max);
    },
    list({ since, after, limit = MAX_EVENTS_PER_RESPONSE } = {}) {
      const cap = Math.max(0, Math.min(Math.floor(limit), MAX_EVENTS_PER_RESPONSE));
      const added = addedAfter(events, since, after);
      return added.slice(Math.max(0, added.length - cap)).reverse();
    },
    clear() {
      events = [];
    },
    get size() {
      return events.length;
    },
  };
}

/** The events added after the one a caller holds, oldest first, as `list` describes. */
function addedAfter(
  events: readonly SessionEvent[],
  since: number | undefined,
  after: string | undefined,
): readonly SessionEvent[] {
  if (after !== undefined) {
    const named = events.findIndex((event) => event.id === after);
    if (named >= 0) return events.slice(named + 1);
  }
  if (since === undefined) return events;
  let held = events.findIndex((event) => event.at === since);
  if (held < 0) return events.filter((event) => event.at > since);
  while (events[held]?.at === since) held += 1;
  return events.slice(held);
}
