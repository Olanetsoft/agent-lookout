import type { WaitingReason } from "../../../core/sessions/session.ts";
import { CLOCK_SLACK_MS } from "../../../core/time.ts";

/**
 * Session statuses reported by the opt-in Droid hook over Agent Lookout's
 * local Unix socket.
 *
 * Droid does not write a live status or approval wait to its session files.
 * The opt-in plugin in `plugins/droid-agent-lookout/` forwards only
 * `hook_event_name`, `session_id` and `notification_type` on `SessionStart`,
 * `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Notification`, `Stop` and
 * `SessionEnd`, printing nothing and exiting 0 so Droid behaves as before.
 *
 * Because no hook fires when a permission prompt or question is answered, an
 * active `needs-you` wait ends as soon as `PostToolUse`, `UserPromptSubmit`,
 * `Stop`, `SessionEnd` or a newer write to the session's own `.jsonl` file
 * (`lastWriteAt > state.at`) arrives.
 */

export const DROID_HOOK_PATH = "/hooks/droid-event";
export const DROID_HOOK_HEADER_VALUE = "droid-event";

/** The most Droid session states kept in memory at once. */
export const MAX_DROID_HOOK_STATES = 500;

const MAX_SESSION_ID_LENGTH = 200;

/** How long a state for a session not yet listed by a poll is kept against a startup race. */
const UNLISTED_HOLD_MS = 10_000;

export type DroidHookStatus = "working" | "idle" | "needs-you" | "finished";

export interface DroidHookEvent {
  /** Lowercased session ID matching the Droid adapter's `file.id`. */
  sessionId: string;
  status: DroidHookStatus;
  waitingReason?: WaitingReason;
}

export interface DroidHookState {
  status: DroidHookStatus;
  waitingReason?: WaitingReason;
  /** When this state was recorded (or moved to working after a session file write). */
  at: number;
}

/**
 * Reads a Droid hook's JSON body and keeps only `hook_event_name`,
 * `session_id` and `notification_type`. Every other field (`prompt`,
 * `tool_input`, `tool_response`, `message`, `transcript_path`, `cwd`) is
 * discarded at once.
 */
export function readDroidHookEvent(text: string): DroidHookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const eventName = record.hook_event_name;
  const rawSessionId = record.session_id;
  if (typeof eventName !== "string" || typeof rawSessionId !== "string") return null;
  const sessionId = rawSessionId.trim().toLowerCase();
  if (sessionId.length === 0 || sessionId.length > MAX_SESSION_ID_LENGTH) return null;

  switch (eventName) {
    case "UserPromptSubmit":
    case "PreToolUse":
    case "PostToolUse":
      return { sessionId, status: "working" };
    case "Stop":
    case "SessionStart":
      return { sessionId, status: "idle" };
    case "SessionEnd":
      return { sessionId, status: "finished" };
    case "Notification": {
      const kind = record.notification_type;
      if (kind === "permission_prompt") {
        return { sessionId, status: "needs-you", waitingReason: "permission" };
      }
      if (kind === "elicitation_dialog") {
        return { sessionId, status: "needs-you", waitingReason: "question" };
      }
      if (kind === "idle_prompt") {
        return { sessionId, status: "idle" };
      }
      return null;
    }
    default:
      return null;
  }
}

export interface DroidHookStatesOptions {
  now?: () => number;
  maxEntries?: number;
}

export interface DroidHookStates {
  /** Records one raw JSON body from the local hook socket. */
  record(bodyText: string): void;
  /**
   * Returns the hook-reported state for this session, or null when none is
   * held. If a `needs-you` wait is open and the session file moved on since
   * (`lastWriteAt > state.at`), the state transitions to `working` at
   * `lastWriteAt`. Clears entries implausibly ahead of the clock.
   */
  stateFor(sessionId: string, now: number, lastWriteAt: number | null): DroidHookState | null;
  /** Clears any stored state for this session (e.g. when `ps` shows no `droid` running). */
  clear(sessionId: string): void;
  /** Drops states for sessions no longer listed by a poll, keeping very recent ones briefly. */
  prune(liveIds: ReadonlySet<string>, now: number): void;
  /** Number of states currently held in memory, for tests. */
  readonly size: number;
}

export function createDroidHookStates(options: DroidHookStatesOptions = {}): DroidHookStates {
  const clock = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? MAX_DROID_HOOK_STATES;
  const states = new Map<string, DroidHookState>();

  return {
    record(bodyText) {
      const event = readDroidHookEvent(bodyText);
      if (event === null) return;
      const next: DroidHookState =
        event.waitingReason !== undefined
          ? { status: event.status, waitingReason: event.waitingReason, at: clock() }
          : { status: event.status, at: clock() };
      // Refresh insertion order so the oldest entries are evicted first when full.
      states.delete(event.sessionId);
      while (states.size >= maxEntries) {
        const oldest = states.keys().next().value;
        if (oldest === undefined) break;
        states.delete(oldest);
      }
      states.set(event.sessionId, next);
    },

    stateFor(sessionId, now, lastWriteAt) {
      const key = sessionId.toLowerCase();
      const stored = states.get(key);
      if (stored === undefined) return null;
      if (stored.at > now + CLOCK_SLACK_MS) {
        states.delete(key);
        return null;
      }
      if (stored.status === "needs-you" && lastWriteAt !== null && lastWriteAt > stored.at) {
        const resumed: DroidHookState = { status: "working", at: lastWriteAt };
        states.set(key, resumed);
        return resumed;
      }
      return stored;
    },

    clear(sessionId) {
      states.delete(sessionId.toLowerCase());
    },

    prune(liveIds, now) {
      for (const [sessionId, state] of states) {
        if (liveIds.has(sessionId)) continue;
        if (now - state.at >= UNLISTED_HOLD_MS || state.at > now + CLOCK_SLACK_MS) {
          states.delete(sessionId);
        }
      }
    },

    get size() {
      return states.size;
    },
  };
}
