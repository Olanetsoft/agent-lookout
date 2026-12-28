// A wait Agent Lookout answered. When the person presses Allow or Deny, or a
// permission rule answers, Claude Code takes the answer at once and rewrites
// its registry file a second or two later. A poll in that time still reads
// the session as waiting for permission, in the same wait. That wait is over
// from the moment of the answer, whatever such a poll says, and a wait a rule
// answered before any poll saw it is never told of at all.
//
// The collector remembers each answer, and marks the session `answered` in
// every snapshot that still finds it in that wait, for `ANSWER_HOLDS_MS` at
// most. Every place that announces or counts a wait goes by `needsYou`, which
// leaves such a session out: the page's notifications and the collector's
// own, email, the webhook, ntfy, Pushover, the long wait reminder and quiet
// hours, which all
// read the same snapshot, the history's points, and the Events log and the
// waits, which the poller works out at the same poll. So does every place
// that says whether a session needs the person now: the page's lamp, its
// Needs you panel and count, the tab's title, the lists, the board, the
// timeline, Last hour and the log's lit rows, and the Mac app's Dock badge
// and menu bar. The page lists and counts such a session with the working
// ones, as "Answered". So the page and the collector decide alike at the same
// poll. Nothing of it is written anywhere, and it holds nothing of what was
// asked.

import type { Session, SessionsSnapshot, SourceId } from "../sessions/session.ts";

/**
 * How long an answer stands for its wait while the session still reads as
 * in it. Claude Code rewrites its file within about 2 seconds of an answer.
 * A session that still reads as in the wait past this may be at a prompt the
 * answer was not for, such as one shown again with the same status time and
 * no request of its own, or one the answer never reached. So it needs the
 * person again, and is told of late rather than never.
 */
export const ANSWER_HOLDS_MS = 10_000;

/** An answer the collector remembers: the session's source, when the wait it answered began, and when it was given. */
export interface AnsweredWait {
  source: SourceId;
  /** The wait's status time, as the session's registry file gave it, or null when it gave none. */
  since: number | null;
  /** The process that waited, when it is known. */
  pid?: number;
  /** When the answer was given, on the collector's clock. */
  at: number;
  /**
   * For a request answered while the file still said the wait before its own,
   * the earliest its own can have begun: a wait since then, and not since the
   * answer, is the one that was answered.
   */
  from?: number;
  /**
   * While another prompt of the session may be open, the moment past which
   * the wait since `since` is taken as that one's.
   */
  until?: number;
}

/** Whether a session needs the person now: it waits, in a wait Agent Lookout has not answered. */
export function needsYou(session: Pick<Session, "status" | "answered">): boolean {
  return session.status === "needs-you" && session.answered !== true;
}

/**
 * Whether a session, as a poll found it, is still in the wait an answer was
 * for: waiting for permission, since the same status time, before `until`. A
 * wait since another time is another wait, unless it began from `from` to the
 * answer, and past `until` in that same process. A wait for anything else is
 * not the prompt that was answered. A time that either side does not know says
 * nothing about the wait, as in `waitChanges`.
 */
export function inAnsweredWait(
  session: Pick<Session, "status" | "waitingReason" | "statusSince" | "pid">,
  wait: Pick<AnsweredWait, "since"> & Partial<AnsweredWait>,
  now = 0,
): boolean {
  if (session.status !== "needs-you" || session.waitingReason !== "permission") return false;
  const { since, at = 0, from = Infinity, until = Infinity } = wait;
  const { statusSince } = session;
  if (since === null || statusSince === null || statusSince === since) return now < until;
  // Of two processes that have the session open, the one it was not given to may be the other prompt's.
  if (wait.pid !== undefined && wait.pid !== session.pid && now >= until) return false;
  return statusSince >= from && statusSince <= at;
}

export interface AnsweredNow {
  /** The ids of the poll's sessions still in a wait that was answered. */
  ids: Set<string>;
  /** The answers to remember for the next poll, one per process of each session. */
  kept: Map<string, AnsweredWait[]>;
}

/**
 * Puts the answers remembered, by session id, to one poll's sessions, made at
 * `now`: which of them are still in the wait an answer was for, and which
 * answers to keep. A session open in two processes may have one answer per
 * process. An answer is let go once a poll that read its session's source finds
 * that process in any other status or wait, or does not find the session, and
 * in any case `ANSWER_HOLDS_MS` after it was given, or once the clock is set
 * that far back. An answer for another process than the one the poll listed is
 * kept until that process is listed and has moved on, or until `ANSWER_HOLDS_MS`.
 * One whose source could not be read this time is kept as it is until then,
 * and so is one with `from`, whose own wait may be yet to show.
 */
export function answeredNow(
  answers: ReadonlyMap<string, AnsweredWait | readonly AnsweredWait[]>,
  snapshot: Pick<SessionsSnapshot, "sources" | "sessions">,
  now: number,
): AnsweredNow {
  const read = new Set(
    snapshot.sources
      .filter((source) => source.state === "ok" || source.state === "not-set-up")
      .map((source) => source.id),
  );
  const listed = new Map(snapshot.sessions.map((session) => [session.id, session]));
  const ids = new Set<string>();
  const kept = new Map<string, AnsweredWait[]>();
  for (const [id, entry] of answers) {
    const waits = Array.isArray(entry) ? entry : [entry];
    const keptForId: AnsweredWait[] = [];
    for (const wait of waits) {
      if (Math.abs(now - wait.at) >= ANSWER_HOLDS_MS) continue;
      if (!read.has(wait.source)) {
        keptForId.push(wait);
        continue;
      }
      const session = listed.get(id);
      const inIt = session !== undefined && inAnsweredWait(session, wait, now);
      if (inIt) ids.add(id);
      const otherProcess =
        session !== undefined &&
        wait.pid !== undefined &&
        session.pid !== undefined &&
        wait.pid !== session.pid;
      const pastUntil = wait.until !== undefined && now >= wait.until && wait.from === undefined;
      if (
        !pastUntil &&
        (inIt || (session !== undefined && (wait.from !== undefined || otherProcess)))
      ) {
        keptForId.push(wait);
      }
    }
    if (keptForId.length > 0) kept.set(id, keptForId);
  }
  return { ids, kept };
}
