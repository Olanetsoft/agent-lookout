import { CLOCK_SLACK_MS } from "../../../../core/time.ts";

/**
 * Approval waits reported by the opt-in Codex hook over Agent Lookout's local
 * Unix socket.
 *
 * Codex does not write approval requests to its rollout files. Its documented
 * `PermissionRequest` hook fires right before Codex shows its prompt and
 * carries `session_id` (the root thread ID Agent Lookout already lists). It
 * also fires when a command or patch was already approved for the session, so
 * a wait is shown only after a short grace period (`CODEX_WAIT_GRACE_MS`) with
 * no end signal. A wait ends as soon as `PostToolUse`, `Stop`,
 * `PreModelRequest`, `UserPromptSubmit` or `SessionEnd` arrives, the session's
 * own rollout file moves on (`lastWriteAt > wait.at`), or the file no longer
 * says the session is working.
 *
 * Only `hook_event_name` and `session_id` are kept from a hook request; tool
 * names, commands, arguments, paths and turn IDs are discarded at once.
 */

export const CODEX_HOOK_PATH = "/hooks/codex-event";
export const CODEX_HOOK_HEADER_VALUE = "codex-event";

/** How long a reported wait must hold with no end signal before showing as Needs you. */
export const CODEX_WAIT_GRACE_MS = 2_000;

/** The most active Codex waits kept in memory at once. */
export const MAX_CODEX_WAITS = 500;

const MAX_SESSION_ID_LENGTH = 128;

/** How long a wait for a session not yet listed by a poll is kept against a race with startup. */
const UNLISTED_HOLD_MS = 10_000;

const CLEAR_EVENTS = new Set([
  "PostToolUse",
  "Stop",
  "PreModelRequest",
  "UserPromptSubmit",
  "SessionEnd",
]);

export type CodexHookEvent = {
  /** Lowercased thread ID matching the Codex adapter's `threadId`. */
  sessionId: string;
  kind: "wait" | "clear";
};

/**
 * Reads a Codex hook's JSON body and keeps only `session_id` and whether the
 * event opens or closes an approval wait. Everything else is dropped.
 */
export function readCodexHookEvent(text: string): CodexHookEvent | null {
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
  if (eventName === "PermissionRequest") return { sessionId, kind: "wait" };
  if (CLEAR_EVENTS.has(eventName)) return { sessionId, kind: "clear" };
  return null;
}

export interface CodexHookWaitsOptions {
  now?: () => number;
  graceMs?: number;
  maxEntries?: number;
}

export interface CodexHookWaits {
  /** Records one raw JSON body from the local hook socket. */
  record(bodyText: string): void;
  /**
   * Returns when the session's active approval wait began once it has outlasted
   * the grace period and the session's own rollout file has not moved on since,
   * or null otherwise. Clears the wait when the rollout file moved on or the
   * stored wait is implausibly ahead of the clock.
   */
  activeWait(threadId: string, now: number, lastWriteAt: number | null): number | null;
  /** Clears any active wait for this thread (e.g. when the file is idle or finished). */
  clear(threadId: string): void;
  /** Drops waits for threads no longer listed by a poll, keeping very recent ones briefly. */
  prune(liveThreadIds: ReadonlySet<string>, now: number): void;
  /** Number of waits currently held in memory, for tests. */
  readonly size: number;
}

export function createCodexHookWaits(options: CodexHookWaitsOptions = {}): CodexHookWaits {
  const clock = options.now ?? Date.now;
  const graceMs = options.graceMs ?? CODEX_WAIT_GRACE_MS;
  const maxEntries = options.maxEntries ?? MAX_CODEX_WAITS;
  const waits = new Map<string, number>();

  return {
    record(bodyText) {
      const event = readCodexHookEvent(bodyText);
      if (event === null) return;
      if (event.kind === "clear") {
        waits.delete(event.sessionId);
        return;
      }
      // Refresh insertion order so the oldest waits are evicted first when full.
      waits.delete(event.sessionId);
      while (waits.size >= maxEntries) {
        const oldest = waits.keys().next().value;
        if (oldest === undefined) break;
        waits.delete(oldest);
      }
      waits.set(event.sessionId, clock());
    },

    activeWait(threadId, now, lastWriteAt) {
      const key = threadId.toLowerCase();
      const waitAt = waits.get(key);
      if (waitAt === undefined) return null;
      if (waitAt > now + CLOCK_SLACK_MS) {
        waits.delete(key);
        return null;
      }
      if (lastWriteAt !== null && lastWriteAt > waitAt) {
        waits.delete(key);
        return null;
      }
      if (now - waitAt < graceMs) return null;
      return waitAt;
    },

    clear(threadId) {
      waits.delete(threadId.toLowerCase());
    },

    prune(liveThreadIds, now) {
      for (const [threadId, waitAt] of waits) {
        if (liveThreadIds.has(threadId)) continue;
        if (now - waitAt >= UNLISTED_HOLD_MS || waitAt > now + CLOCK_SLACK_MS) {
          waits.delete(threadId);
        }
      }
    },

    get size() {
      return waits.size;
    },
  };
}
