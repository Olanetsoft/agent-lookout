import path from "node:path";

import { CLOCK_SLACK_MS } from "../../../../core/time.ts";

/**
 * Tool approval waits reported by the opt-in Gemini CLI hook over Agent
 * Lookout's local Unix socket.
 *
 * Gemini CLI keeps tool approval waits in memory alone and writes nothing to
 * its session file while waiting. Its documented `Notification` hook fires
 * with `notification_type: "ToolPermission"` right before it asks and carries
 * `transcript_path` (the chat file Agent Lookout already reads) and
 * `session_id`.
 *
 * Only `hook_event_name`, `notification_type`, `transcript_path` and
 * `session_id` are kept from each event; all other fields are discarded.
 * A wait ends when `AfterTool`, `AfterAgent`, `BeforeAgent` or `SessionEnd`
 * arrives, or when the session's own chat file moves on (`lastWriteAt > waitAt`).
 */

export const GEMINI_HOOK_PATH = "/hooks/gemini-event";
export const GEMINI_HOOK_HEADER_VALUE = "gemini-event";

/** The most active Gemini CLI waits kept in memory at once. */
export const MAX_GEMINI_WAITS = 500;

const MAX_SESSION_ID_LENGTH = 200;
const MAX_PATH_LENGTH = 4_096;
const UNLISTED_HOLD_MS = 10_000;

const CLEAR_EVENTS = new Set(["AfterTool", "AfterAgent", "BeforeAgent", "SessionEnd"]);

export interface GeminiHookEvent {
  transcriptPath: string | null;
  sessionId: string | null;
  kind: "wait" | "clear";
}

function normalizePath(value: string): string {
  return path.resolve(value);
}

/**
 * Reads a Gemini CLI hook's JSON body and keeps only `hook_event_name`,
 * `notification_type`, `transcript_path` and `session_id`. Everything else is
 * dropped.
 */
export function readGeminiHookEvent(text: string): GeminiHookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const eventName = record.hook_event_name;
  if (typeof eventName !== "string") return null;

  const rawPath = typeof record.transcript_path === "string" ? record.transcript_path.trim() : "";
  const transcriptPath =
    rawPath.length > 0 && rawPath.length <= MAX_PATH_LENGTH ? normalizePath(rawPath) : null;
  const rawSessionId = typeof record.session_id === "string" ? record.session_id.trim() : "";
  const sessionId =
    rawSessionId.length > 0 && rawSessionId.length <= MAX_SESSION_ID_LENGTH
      ? rawSessionId.toLowerCase()
      : null;

  if (transcriptPath === null && sessionId === null) return null;

  if (eventName === "Notification" && record.notification_type === "ToolPermission") {
    return { transcriptPath, sessionId, kind: "wait" };
  }
  if (CLEAR_EVENTS.has(eventName)) {
    return { transcriptPath, sessionId, kind: "clear" };
  }
  return null;
}

export interface GeminiHookWaitsOptions {
  now?: () => number;
  maxEntries?: number;
}

export interface GeminiHookWaits {
  /** Records one raw JSON body from the local hook socket. */
  record(bodyText: string): void;
  /**
   * Returns when the session's approval wait began, or null when none is open
   * or the session's own chat file has moved on since (`lastWriteAt > waitAt`).
   */
  activeWait(
    chatFilePath: string,
    sessionId: string,
    now: number,
    lastWriteAt: number | null,
  ): number | null;
  /** Clears any active wait for this session. */
  clear(chatFilePath: string, sessionId: string): void;
  /** Drops waits for sessions no longer listed by a poll, keeping very recent ones briefly. */
  prune(liveFiles: ReadonlySet<string>, liveSessionIds: ReadonlySet<string>, now: number): void;
  /** Number of waits currently held in memory, for tests. */
  readonly size: number;
}

const pathKey = (filePath: string) => `path:${normalizePath(filePath)}`;
const idKey = (sessionId: string) => `id:${sessionId.toLowerCase()}`;

export function createGeminiHookWaits(options: GeminiHookWaitsOptions = {}): GeminiHookWaits {
  const clock = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? MAX_GEMINI_WAITS;
  const waits = new Map<string, number>();

  function checkEntry(key: string, now: number, lastWriteAt: number | null): number | null {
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
    return waitAt;
  }

  return {
    record(bodyText) {
      const event = readGeminiHookEvent(bodyText);
      if (event === null) return;
      if (event.kind === "clear") {
        if (event.transcriptPath !== null) waits.delete(pathKey(event.transcriptPath));
        if (event.sessionId !== null) waits.delete(idKey(event.sessionId));
        return;
      }
      const key =
        event.transcriptPath !== null ? pathKey(event.transcriptPath) : idKey(event.sessionId!);
      waits.delete(key);
      while (waits.size >= maxEntries) {
        const oldest = waits.keys().next().value;
        if (oldest === undefined) break;
        waits.delete(oldest);
      }
      waits.set(key, clock());
    },

    activeWait(chatFilePath, sessionId, now, lastWriteAt) {
      const byPath = checkEntry(pathKey(chatFilePath), now, lastWriteAt);
      if (byPath !== null) return byPath;
      return checkEntry(idKey(sessionId), now, lastWriteAt);
    },

    clear(chatFilePath, sessionId) {
      waits.delete(pathKey(chatFilePath));
      waits.delete(idKey(sessionId));
    },

    prune(liveFiles, liveSessionIds, now) {
      const liveKeys = new Set<string>();
      for (const file of liveFiles) liveKeys.add(pathKey(file));
      for (const id of liveSessionIds) liveKeys.add(idKey(id));
      for (const [key, waitAt] of waits) {
        if (liveKeys.has(key)) continue;
        if (now - waitAt >= UNLISTED_HOLD_MS || waitAt > now + CLOCK_SLACK_MS) {
          waits.delete(key);
        }
      }
    },

    get size() {
      return waits.size;
    },
  };
}
