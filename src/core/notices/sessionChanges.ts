import {
  isPartKey,
  keptUnread,
  readWays,
  waysToLetGo,
  withoutWaitingText,
  type ReadWays,
  type Session,
  type SessionsSnapshot,
  type SourceId,
} from "../sessions/session.ts";
import { needsYou } from "../waits/answeredWaits.ts";

/** One wait as it is remembered from one snapshot to the next. */
export interface RememberedWait {
  /** The latest status time the wait has been seen with, or null while its source has given none. */
  since: number | null;
  /** The key of the way that last listed the session while this wait stands, as `readWays` gives it. */
  way: string;
  /** Ways that may miss waits (`missesWaits`) that have listed this session waiting during this wait. */
  seenWaiting?: readonly string[];
}

/** What is remembered of one source that has answered. */
export interface SourceWaits {
  /** Its sessions that needed the person at its last answer that could be read, by id, each with its wait. */
  waits: ReadonlyMap<string, RememberedWait>;
  /** The start of the ids of the sessions of each part that no answer has read yet (`notRead`). */
  unread: readonly string[];
}

/**
 * What is remembered from one snapshot to the next, for each source that has
 * answered. A source that has never answered so is absent, which is how its
 * first answer is told from a later one.
 */
export type WaitMemory = ReadonlyMap<SourceId, SourceWaits>;

/** The memory to start from, before any snapshot has been seen. */
export const EMPTY_WAIT_MEMORY: WaitMemory = new Map();

export interface WaitChanges {
  /** What to hand back with the next snapshot. */
  memory: WaitMemory;
  /** The sessions that began waiting for the person, in the snapshot's order. */
  started: Session[];
  /**
   * The ids of the sessions whose wait ended. A session that has begun another
   * wait since is in `started` as well: what was shown for the wait that ended
   * is taken down first, and the new wait is announced after it.
   */
  stopped: string[];
}

/** Whether a session's id begins with any of these starts. */
function startsWithAny(id: string, starts: readonly string[]): boolean {
  return starts.some((start) => id.startsWith(start));
}

/**
 * The parts not read yet, by the start of their sessions' ids, after an answer
 * that did not read those in `notRead`. The first answer names them all, and a
 * part first named by a later one has been read, and was empty. An answer can
 * name a source whole that named its parts before, or the other way round.
 */
function stillUnread(
  before: readonly string[] | undefined,
  notRead: readonly string[],
): readonly string[] {
  if (!before) return notRead;
  return before.flatMap((start) =>
    startsWithAny(start, notRead) ? [start] : notRead.filter((part) => part.startsWith(start)),
  );
}

/** The later of two status times. Null is a time nobody gave, and is never the later. */
function laterOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return b > a ? b : a;
}

/**
 * Compares a snapshot with what was remembered from the one before, and says
 * which sessions began waiting for the person and which stopped. It decides
 * which change of status deserves a notification and which notification to
 * clear, and nothing about how either is done.
 *
 * A wait is one stretch of "needs-you" that began at one time: the status time
 * its source gives it.
 *
 * - Only a source that could be read in this snapshot is compared: one that is
 *   "ok", or "not-set-up", which was read and holds no sessions. One that is
 *   searching, unavailable, in error or not listed could not be read, so what
 *   is remembered of it is kept as it is and nothing is said about its
 *   sessions. A source that fails for one poll does not end every wait and
 *   start them all again.
 * - A source's first answer that could be read is a baseline. The sessions
 *   waiting in it were already waiting; they did not begin at this moment, so
 *   none has started. A source that was not set up at first has a baseline of
 *   no sessions, so a wait in a folder of status files made later has started.
 * - So is the first answer that reads a part its source's answers have named
 *   as not read until then (`notRead`), for that part: a Hermes Agent profile,
 *   or each source on another computer whose Agent Lookout had only just begun.
 * - After that, a session that needs the person and is not remembered has
 *   started. A remembered one that is now in any other status, or gone from
 *   the list, has stopped.
 * - But a source read in parts that can each fail alone (`parts`) is compared
 *   part by part. A remembered session gone from the list, of a part not read
 *   the same way in this answer, is kept as it is, and nothing is said about
 *   it: a Hermes Agent profile that could not be read on one poll, or a source
 *   on another machine that did not answer there, ends none of its waits. Its
 *   source's own way, its `basis`, is not a part, so a session read that way
 *   that is gone has stopped, as before, unless the answer names its part as
 *   not read (`keptUnread`).
 * - A remembered session that still needs the person, with a status time later
 *   than any its wait has been seen with, has stopped and started. Sources are
 *   read every couple of seconds. A session that is answered, works for a
 *   moment and asks again inside that time is never seen in another status,
 *   and its status time is all that tells the second wait from the first.
 * - Any other session that goes on waiting is neither, whatever happens to its
 *   reason, its detail or its name. A status time that is missing, the same or
 *   earlier is not a later one. A source that cannot say when a status began
 *   gives null, which says nothing about the wait, so the last time that was
 *   given is the one kept.
 * - A session marked `answered` does not need the person, whatever its
 *   status says: Agent Lookout answered its wait's permission request, and
 *   its source has not caught up yet. Its wait has stopped, and one no
 *   snapshot showed before the answer never started (`answeredWaits.ts`).
 *
 * The fourth rule takes a source at its word that `statusSince` moves only when
 * a status begins, which is what the session model asks of it. Claude Code's
 * registry has been seen to keep one status time for as long as a status
 * stands; the field notes are in the adapter's `registry.ts`. Whether it gives
 * a new time when only the reason for waiting changes is not known. If it does,
 * that is announced as a new wait, with the new reason. A source added later
 * must not give a waiting session a time that moves while the session goes on
 * waiting, or every move would be announced.
 *
 * Neither argument is changed. Called again with the memory it returned and
 * the same snapshot, it reports nothing.
 */
export function waitChanges(memory: WaitMemory, snapshot: SessionsSnapshot): WaitChanges {
  /** Each source that could be read, with the ways it was read, its parts not read yet and its sessions that wait now. */
  const answers = new Map<
    SourceId,
    { ways: ReadWays; unread: readonly string[]; waiting: Map<string, RememberedWait> }
  >();
  for (const source of snapshot.sources) {
    if (source.state === "ok" || source.state === "not-set-up") {
      const unread = stillUnread(memory.get(source.id)?.unread, source.notRead ?? []);
      answers.set(source.id, { ways: readWays(source), unread, waiting: new Map() });
    }
  }
  /** Every session listed, by id, whatever its status. */
  const listed = new Set(snapshot.sessions.map((session) => session.id));

  const started: Session[] = [];
  const stopped: string[] = [];
  for (const session of snapshot.sessions) {
    const answer = answers.get(session.source);
    // No answer means the source did not answer. An id already in it was counted.
    if (!answer || answer.waiting.has(session.id)) continue;
    const way = answer.ways.keyOf(session.id);
    const remembered = memory.get(session.source);
    const before = remembered?.waits.get(session.id);

    // A wait Agent Lookout answered is over, whatever its source still says.
    if (!needsYou(session)) {
      // A way that can miss waits (`missesWaits`) and has not seen this wait
      // waiting cannot end it by listing the session as working, idle or unknown.
      if (
        before !== undefined &&
        session.answered !== true &&
        !isOverStatus(session.status) &&
        answer.ways.missesWaits(way) &&
        !before.seenWaiting?.includes(way)
      ) {
        answer.waiting.set(session.id, { ...before, way });
      }
      continue;
    }

    const withSeen = (prior?: readonly string[]): Pick<RememberedWait, "seenWaiting"> => {
      if (!answer.ways.missesWaits(way)) return prior ? { seenWaiting: prior } : {};
      if (prior?.includes(way)) return { seenWaiting: prior };
      return { seenWaiting: prior ? [...prior, way] : [way] };
    };

    if (before === undefined) {
      // Not remembered. In the first answer of a source, or of its part, that
      // is the baseline, and after it the session has started.
      if (
        remembered &&
        (!startsWithAny(session.id, remembered.unread) || startsWithAny(session.id, answer.unread))
      ) {
        started.push(session);
      }
      answer.waiting.set(session.id, { since: session.statusSince, way, ...withSeen() });
      continue;
    }

    const seen = before.since;
    const since = session.statusSince;
    const restarted = seen !== null && since !== null && since > seen;
    if (restarted) {
      // The wait that was remembered ended and this one began, unseen.
      stopped.push(session.id);
      started.push(session);
    }
    answer.waiting.set(session.id, {
      since: laterOf(seen, since),
      way,
      ...withSeen(restarted ? undefined : before.seenWaiting),
    });
  }

  for (const source of snapshot.sources) {
    const waiting = answers.get(source.id)?.waiting;
    for (const [id, wait] of keptUnread(source, memory.get(source.id)?.waits ?? [], listed)) {
      waiting?.set(id, wait);
    }
  }

  const next = new Map(memory);
  for (const [source, { ways, unread, waiting }] of answers) {
    for (const [id, wait] of memory.get(source)?.waits ?? []) {
      if (waiting.has(id)) continue;
      if (!listed.has(id) && isPartKey(wait.way) && !ways.keys.includes(wait.way)) {
        // Its part was not read this way in this answer, so nothing is known of it.
        waiting.set(id, wait);
        continue;
      }
      stopped.push(id);
    }
    next.set(source, { waits: waiting, unread });
  }

  return { memory: next, started, stopped };
}

/**
 * What can send a notification or an email.
 *
 * - `needs-you`: a session starts waiting for the person, by `waitChanges`.
 * - `finished`: a session's status becomes finished.
 * - `failed`: a session's status becomes failed.
 * - `ended`: a session that had not finished or failed is gone from the list,
 *   as when its process ends.
 */
export type NoticeEvent = "needs-you" | "finished" | "failed" | "ended";

/** Every event, in the order they are listed and written. */
export const NOTICE_EVENTS: readonly NoticeEvent[] = ["needs-you", "finished", "failed", "ended"];

/** The events announced until the person chooses others: a wait, as before there was a choice. */
export const DEFAULT_NOTICE_EVENTS: readonly NoticeEvent[] = ["needs-you"];

export function isNoticeEvent(value: string): value is NoticeEvent {
  return (NOTICE_EVENTS as readonly string[]).includes(value);
}

/**
 * A list of events as it is written in a header, in storage and in the
 * environment: names separated by commas, such as `needs-you,finished`. Spaces
 * and case do not matter, nor does the order or a name given twice. Nothing at
 * all is the empty list. Null when any name is not one of the four.
 */
export function readNoticeEvents(text: string): NoticeEvent[] | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === "") return [];
  const names = trimmed.split(",").map((name) => name.trim());
  if (!names.every(isNoticeEvent)) return null;
  return NOTICE_EVENTS.filter((event) => names.includes(event));
}

/** A list of events as `readNoticeEvents` reads one, in the order of `NOTICE_EVENTS`. */
export function writeNoticeEvents(events: readonly NoticeEvent[]): string {
  return NOTICE_EVENTS.filter((event) => events.includes(event)).join(",");
}

/** What a session that is over was said, or seen, to have done. */
type OverEvent = Exclude<NoticeEvent, "needs-you">;

/** What `sessionChanges` remembers from one snapshot to the next. */
export interface ChangeMemory {
  /** The waits, as `waitChanges` keeps them. */
  waits: WaitMemory;
  /**
   * For each source that has answered, and each way it has been read (its
   * `basis`, or for another machine's, the way that machine read each of its
   * sources, as `readWays` keys them), every session at the last answer read
   * that way, by id. A source, or a way of reading, that has never answered
   * so is absent. Each is kept without what it was asking, which belongs to
   * its wait alone. The ways are in the order they were last read, and those
   * not read lately are kept only up to `MAX_KEPT_ASIDE` sessions
   * (`waysToLetGo`).
   */
  seen: ReadonlyMap<SourceId, ReadonlyMap<string, ReadonlyMap<string, Session>>>;
  /**
   * For each source, the sessions known to be over, and how: listed as
   * finished or failed, or said to have ended. One listed in any other status
   * since is not over, and one that none of the source's lists holds any more
   * is forgotten. Each way of reading is compared with its own last answer,
   * which can be older than another's, so this is what keeps one end from
   * being told twice.
   */
  over: ReadonlyMap<SourceId, ReadonlyMap<string, OverEvent>>;
  /**
   * For each source, the sessions that left its list in a wait, each with the
   * key of the way that last listed it, which alone can tell that it has gone.
   * One listed again, or that no way's last answer holds any more, is forgotten.
   */
  lost: ReadonlyMap<SourceId, ReadonlyMap<string, string>>;
}

/** The memory to start from, before any snapshot has been seen. */
export const EMPTY_CHANGE_MEMORY: ChangeMemory = {
  waits: EMPTY_WAIT_MEMORY,
  seen: new Map(),
  over: new Map(),
  lost: new Map(),
};

/**
 * Whether a wait whose session is not listed may still be open, by what is
 * remembered: nothing that would list it has been read without it. Its source
 * has not answered, or its part was not read, so the wait is remembered still.
 * Or it stopped only because another way of reading, which can leave out a
 * session that waits, was in use: the last answer read the way that listed it
 * holds it. `stoppedSince` is when a wait that stopped began, or null for one
 * that has not: one seen again since, with that status time, is the same wait.
 */
export function mayStillWait(
  { waits, seen, lost }: ChangeMemory,
  { id, source }: Pick<Session, "id" | "source">,
  stoppedSince: number | null,
): boolean {
  const known = waits.get(source);
  const wait = known?.waits.get(id);
  const unread = !known || startsWithAny(id, known.unread);
  if (stoppedSince === null ? unread || wait : wait?.since === stoppedSince) return true;
  const way = lost.get(source)?.get(id);
  return way !== undefined && (seen.get(source)?.get(way)?.has(id) ?? false);
}

/** One thing that happened to one session. */
export interface SessionChange {
  event: NoticeEvent;
  /** The session as it is now, or, when it has ended, as it was last seen. */
  session: Session;
}

export interface SessionChanges {
  /** What to hand back with the next snapshot. */
  memory: ChangeMemory;
  /**
   * What happened, one for each change: first the sessions in the snapshot,
   * in its order, then those that ended.
   */
  changes: SessionChange[];
  /** The ids of the sessions whose wait ended, as `waitChanges` gives them. */
  stopped: string[];
}

/** The statuses a session is over in. */
function isOverStatus(status: Session["status"]): status is "finished" | "failed" {
  return status === "finished" || status === "failed";
}

/**
 * Whether a session already known to be over in one way has nothing new to
 * tell by this event: an end after any end, or a finish or failure after an
 * end or after the same again.
 */
function toldAlready(event: OverEvent, known: OverEvent | undefined): boolean {
  if (known === undefined) return false;
  return event === "ended" || known === "ended" || known === event;
}

/**
 * Compares a snapshot with what was remembered from the one before, and says
 * what happened to each session that deserves a notification: it started
 * waiting, finished, failed or ended. It decides nothing about who is told or
 * how.
 *
 * A wait is decided by `waitChanges`. The rest follow the same rules, with
 * one more, which the poller follows for the event log: a source read in more
 * than one way is compared only with its last answer read the same way.
 *
 * - Only a source that could be read in this snapshot is compared. What is
 *   remembered of any other is kept, and nothing is said about its sessions,
 *   so a source that stops answering ends nothing.
 * - A source's first answer read one way is a baseline for that way. Whatever
 *   is true in it was already true, so nothing in it has happened. Claude
 *   Code's adapter reads its registry alone while the claude command fails,
 *   and the background jobs only the command knows are missing from that
 *   answer without having ended. Its first answer read so is a baseline, and
 *   when the command answers again it is compared with its own last answer.
 * - Another machine's source is compared in parts, one for each of that
 *   machine's sources it says the way of (`readWays`). So when one source
 *   there switches, as OpenCode's does when OpenCode quits there, only its
 *   own sessions start a baseline, and a finish of another's in that answer
 *   is told.
 * - After that, a session remembered in another status that is now finished
 *   has finished, and one that is now failed has failed. A session first seen
 *   already over says nothing: nobody saw it change, and a source that lists
 *   the jobs of the last day all at once, as Claude Code's command does when
 *   it starts answering late, would otherwise announce every one.
 * - A remembered session that is gone from the list has ended, unless it was
 *   finished or failed, or the answer names its part as not read
 *   (`keptUnread`). A session that is over and later leaves the list has said
 *   what happened already.
 * - But a session in a wait has ended only when the way that last listed it no
 *   longer lists it, as in the poller's event log (`endsWaitUnseen`). Another
 *   way's answer can be older than the wait, and can leave out a session that
 *   still waits. Its wait has stopped all the same (`waitChanges`), so a session
 *   seen waiting again has started.
 * - A session known to be over is not told of again: an end seen in one way
 *   of reading shows up again when the other is next compared with its own,
 *   older, answer.
 *
 * One change is one event. A session can wait and then finish between two
 * snapshots, and only the finish is seen.
 *
 * Neither argument is changed. Called again with the memory it returned and
 * the same snapshot, it reports nothing.
 */
export function sessionChanges(memory: ChangeMemory, snapshot: SessionsSnapshot): SessionChanges {
  const waits = waitChanges(memory.waits, snapshot);
  const startedWaiting = new Set(waits.started);

  /**
   * Each source that could be read, with the ways it was read and, for each
   * way, the sessions read so, by id.
   */
  const answers = new Map<SourceId, { ways: ReadWays; read: Map<string, Map<string, Session>> }>();
  for (const source of snapshot.sources) {
    if (source.state === "ok" || source.state === "not-set-up") {
      const ways = readWays(source);
      answers.set(source.id, { ways, read: new Map(ways.keys.map((key) => [key, new Map()])) });
    }
  }

  const found: SessionChange[] = [];
  for (const session of snapshot.sessions) {
    const answer = answers.get(session.source);
    // No answer means the source did not answer.
    if (!answer) continue;
    const way = answer.ways.keyOf(session.id);
    const sessions = answer.read.get(way) as Map<string, Session>;
    // An id already in it was counted.
    if (sessions.has(session.id)) continue;
    // What a waiting session is asking belongs to its wait, and is not remembered.
    sessions.set(session.id, withoutWaitingText(session));

    if (startedWaiting.has(session)) {
      found.push({ event: "needs-you", session });
      continue;
    }
    const before = memory.seen.get(session.source)?.get(way)?.get(session.id);
    if (before && before.status !== session.status && isOverStatus(session.status)) {
      found.push({ event: session.status, session });
    }
  }

  const listed = new Set(snapshot.sessions.map((session) => session.id));
  for (const source of snapshot.sources) {
    for (const [way, sessions] of answers.get(source.id)?.read ?? []) {
      const seen = memory.seen.get(source.id)?.get(way) ?? [];
      for (const [id, before] of keptUnread(source, seen, listed)) sessions.set(id, before);
    }
  }

  for (const [source, { read }] of answers) {
    for (const [way, sessions] of read) {
      for (const [id, before] of memory.seen.get(source)?.get(way) ?? []) {
        if (sessions.has(id) || isOverStatus(before.status)) continue;
        const waitWay =
          memory.waits.get(source)?.waits.get(id)?.way ?? memory.lost.get(source)?.get(id);
        if (waitWay === undefined || waitWay === way) {
          found.push({ event: "ended", session: before });
        }
      }
    }
  }

  // What is known to be over, less the sessions listed running again.
  const overNow = new Map<SourceId, Map<string, OverEvent>>();
  for (const [source, { read }] of answers) {
    const over = new Map(memory.over.get(source));
    for (const sessions of read.values()) {
      for (const [id, session] of sessions) {
        if (!isOverStatus(session.status)) over.delete(id);
      }
    }
    overNow.set(source, over);
  }

  const changes = found.filter(({ event, session }) => {
    const over = overNow.get(session.source);
    if (event === "needs-you" || !over) return true;
    if (toldAlready(event, over.get(session.id))) return false;
    over.set(session.id, event);
    return true;
  });

  const seen = new Map(memory.seen);
  const over = new Map(memory.over);
  const lost = new Map(memory.lost);
  for (const [source, { read }] of answers) {
    const ways = new Map(memory.seen.get(source));
    for (const [way, sessions] of read) {
      // Last, as the one read most lately.
      ways.delete(way);
      ways.set(way, sessions);
    }
    const counts = [...ways].map(([way, sessions]) => [way, sessions.size] as const);
    for (const way of waysToLetGo(counts, read.keys())) ways.delete(way);
    seen.set(source, ways);

    const known = overNow.get(source) as Map<string, OverEvent>;
    for (const sessions of read.values()) {
      for (const [id, session] of sessions) {
        if (isOverStatus(session.status) && !known.has(id)) known.set(id, session.status);
      }
    }
    // Only a session some way of reading still lists can be told of again.
    for (const id of known.keys()) {
      if (![...ways.values()].some((listed) => listed.has(id))) known.delete(id);
    }
    over.set(source, known);

    const left = new Map(memory.lost.get(source));
    for (const [id, wait] of memory.waits.get(source)?.waits ?? []) {
      if (!waits.memory.get(source)?.waits.has(id)) left.set(id, wait.way);
    }
    for (const sessions of read.values()) {
      for (const id of sessions.keys()) left.delete(id);
    }
    for (const id of left.keys()) {
      if (![...ways.values()].some((listed) => listed.has(id))) left.delete(id);
    }
    lost.set(source, left);
  }

  return { memory: { waits: waits.memory, seen, over, lost }, changes, stopped: waits.stopped };
}
