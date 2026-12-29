import path from "node:path";

import { isMissing, type FileInfo, type ReadOnlyIo } from "../../../files/readOnlyIo.ts";
import {
  findSqlite,
  readArguments,
  runSqlite,
  type RunSqlite,
} from "../../antigravity/app/summaries.ts";

/**
 * The names of Codex desktop app sessions, from `state_5.sqlite`'s `threads`
 * table (`id` and `name` columns only).
 *
 * The Codex desktop app (checked at 0.160.0) writes no `session_index.jsonl`,
 * so without reading `state_5.sqlite`, desktop app sessions are named after
 * their folder. In `state_5.sqlite`, `threads.name` holds only generated or
 * user-set titles (while `title`, `preview` and `first_user_message` fall back
 * to the raw first prompt and are never read). Every name returned here still
 * passes through `firstPrompt.ts` before it is shown.
 *
 * Read with the system's `sqlite3`, found at fixed places only, never on
 * `PATH`, directly with no shell, stdin closed, a timeout, a cap on what it
 * prints, `PRAGMA trusted_schema=OFF`, and never on Windows. Opens in WAL-safe
 * read-only mode just as OpenCode's database reader does:
 *
 * - no `-wal`, or an empty one: `mode=ro&immutable=1` (takes no lock, writes nothing)
 * - a non-empty `-wal` and its `-shm`, both regular files: `mode=ro&readonly_shm=1`
 * - a non-empty `-wal` without `-shm`, or either not a regular file: not read
 */

/** Codex's state database file name. */
export const STATE_DB_FILE = "state_5.sqlite";

/** Codex's own variable for the folder holding its SQLite databases. */
export const CODEX_SQLITE_HOME_ENV = "CODEX_SQLITE_HOME";

/** The two columns read from `threads`, and nothing else. */
export const STATE_NAMES_QUERY =
  "SELECT id, name FROM threads WHERE name IS NOT NULL AND trim(name) != ''";

/** How long after a read that did not work the file is tried again, changed or not. */
export const STATE_NAMES_RETRY_MS = 60_000;

/** Where `state_5.sqlite` sits for this Codex home and environment. */
export function stateDatabaseFor(
  codexHome: string,
  env: NodeJS.ProcessEnv,
  homeFrom: "agent-lookout" | "codex" | "default",
): string {
  if (homeFrom !== "agent-lookout") {
    const sqliteHome = env[CODEX_SQLITE_HOME_ENV]?.trim() || undefined;
    if (sqliteHome !== undefined) return path.join(path.resolve(sqliteHome), STATE_DB_FILE);
  }
  return path.join(codexHome, STATE_DB_FILE);
}

/** Whether two looks at a file see the same file, unchanged. */
function same(a: FileInfo | null, b: FileInfo | null): boolean {
  if (a === null || b === null) return a === b;
  return a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs;
}

/** The SQLite URI for the file, read-only, choosing immutable vs readonly_shm from `-wal`. */
export function stateDatabaseUri(file: string, withWal: boolean): string {
  const encoded = file.split("/").map(encodeURIComponent).join("/");
  return withWal ? `file:${encoded}?mode=ro&readonly_shm=1` : `file:${encoded}?mode=ro&immutable=1`;
}

/** The `sqlite3` arguments for reading thread names from `state_5.sqlite`. */
export function stateNamesArguments(file: string, withWal: boolean): string[] {
  return readArguments(stateDatabaseUri(file, withWal), STATE_NAMES_QUERY);
}

/**
 * Parses `sqlite3 -json` output for `SELECT id, name FROM threads ...`.
 * Returns an empty map for empty output (zero rows), or null when the output
 * is not a JSON array.
 */
export function parseStateNames(stdout: string): Map<string, string> | null {
  const trimmed = stdout.trim();
  if (trimmed === "") return new Map();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const names = new Map<string, string>();
  for (const row of parsed) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) continue;
    const { id, name } = row as Record<string, unknown>;
    if (typeof id !== "string" || id === "" || typeof name !== "string") continue;
    const clean = name.trim();
    if (clean === "") continue;
    names.set(id.toLowerCase(), clean);
  }
  return names;
}

export interface StateNamesReader {
  /** Thread names by lowercase id, read only when `state_5.sqlite` or its `-wal` changes. Never throws. */
  names(at: number): Promise<Map<string, string>>;
}

export function createStateNamesReader(options: {
  file: string;
  io: ReadOnlyIo;
  platform: NodeJS.Platform;
  run?: RunSqlite;
  find?: () => Promise<string | null>;
  retryMs?: number;
}): StateNamesReader {
  const { file, io, platform } = options;
  const run = options.run ?? runSqlite;
  const find = options.find ?? (() => findSqlite());
  const retryMs = options.retryMs ?? STATE_NAMES_RETRY_MS;

  let seen: { database: FileInfo; wal: FileInfo | null } | null = null;
  let names = new Map<string, string>();
  let failedAt: number | null = null;

  async function beside(target: string): Promise<FileInfo | null> {
    try {
      return await io.lstat(target);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  return {
    async names(at) {
      if (platform === "win32") return new Map();
      let database: FileInfo;
      try {
        database = await io.lstat(file);
      } catch (error) {
        if (isMissing(error)) {
          seen = null;
          failedAt = null;
          names = new Map();
        }
        return names;
      }
      if (database.kind !== "file" || database.size === 0) {
        seen = null;
        failedAt = null;
        names = new Map();
        return names;
      }

      let wal: FileInfo | null;
      let shm: FileInfo | null;
      try {
        wal = await beside(`${file}-wal`);
        shm = await beside(`${file}-shm`);
      } catch {
        return names;
      }
      const walHolds = wal !== null && wal.kind === "file" && wal.size > 0;
      if (
        (wal !== null && (wal.kind !== "file" || (walHolds && shm === null))) ||
        (shm !== null && shm.kind !== "file")
      ) {
        return names;
      }

      const unchanged = seen !== null && same(seen.database, database) && same(seen.wal, wal);
      if (unchanged) {
        if (failedAt === null) return names;
        const since = at - failedAt;
        if (since >= 0 && since < retryMs) return names;
      } else if (failedAt !== null) {
        // After a failed read (for instance no sqlite3 or an older schema),
        // wait out retryMs even if the file keeps changing, as Antigravity's
        // summaries reader does.
        const since = at - failedAt;
        if (since >= 0 && since < retryMs) return names;
      }

      const binary = await find();
      if (binary === null) {
        seen = { database, wal };
        failedAt = at;
        return names;
      }

      const answer = await run(binary, stateNamesArguments(file, walHolds));
      const parsed = answer.ok ? parseStateNames(answer.stdout) : null;
      seen = { database, wal };
      if (parsed === null) {
        failedAt = at;
        return names;
      }
      failedAt = null;
      names = parsed;
      return names;
    },
  };
}
