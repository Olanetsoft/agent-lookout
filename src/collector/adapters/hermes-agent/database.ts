import { runSqlite, SQLITE_TIMEOUT_MS, type RunSqlite } from "../antigravity/app/summaries.ts";
import { isMissing, type FileInfo, type ReadOnlyIo } from "../../files/readOnlyIo.ts";
import {
  PROBE_QUERY,
  readSchema,
  readSessionRows,
  SESSIONS_QUERY,
  sqliteArguments,
  type DatabaseMode,
  type HermesRow,
} from "./sessionRows.ts";
import {
  createSqliteFinder,
  isOutOfTime,
  runWithin,
  unlimitedTime,
  type ReadTime,
  type SqliteFinder,
  type SqliteVersion,
} from "./sqlite.ts";

/**
 * One Hermes Agent profile's database, `state.db`, read with the system's
 * `sqlite3` (`sqlite.ts`), never on Windows.
 *
 * Hermes Agent keeps a database in WAL mode, or in rollback-journal mode when
 * its own SQLite has the WAL-reset bug, when it is set to, on a disk that
 * cannot hold WAL mode, or when it is new on a network filesystem
 * (`sqlite_support.py`), so which one cannot be known in advance. So on each
 * poll the database and the two files SQLite keeps beside it are looked at
 * with `lstat`, and when `state.db` changed, its first 20
 * bytes are read, in Agent Lookout's own process, to tell the mode as Hermes
 * Agent's own `hermes sessions` command tells it: bytes 18 and 19 are 1 and 1
 * in rollback-journal mode, 2 and 2 in WAL mode
 * (`persistence/sqlite/admin/_doctor.py`). Agent Lookout holds no SQLite
 * connection of its own, so that open and close cannot let go of a lock
 * Hermes Agent holds. Then:
 *
 * - rollback-journal mode, with no `-wal` beside it: read with a shared lock,
 *   waiting up to a second for a commit to end, with a `sqlite3` that passes
 *   Hermes Agent's test for the WAL-reset bug when one is found, else the
 *   first found.
 * - WAL mode with no `-wal`, or an empty one: read as a file nothing changes,
 *   with the same `sqlite3`.
 * - WAL mode with a `-wal` that holds something and its `-shm`: read with the
 *   `-wal`, the `-shm` opened read-only, only with a `sqlite3` that passes
 *   Hermes Agent's test for the WAL-reset bug.
 * - such a `-wal` without its `-shm`, or either not an ordinary file: not read.
 * - a `-wal` beside a rollback-journal database, or a header that is neither:
 *   not read.
 *
 * A database that has gone is nothing to read, and a file beside it that has
 * gone is no file. One of the three that cannot be looked at may still be there,
 * so it is not taken for gone.
 *
 * A read made with a `sqlite3` that fails the test, as none that passes was
 * found, during which the database went to WAL mode or its `-wal` came to
 * hold something, is dropped (`switched`), and the last read stands.
 *
 * An empty `state.db` is taken as none: SQLite would delete a `-wal` beside it.
 *
 * If a program closes the database between an `lstat` and that run of
 * `sqlite3` opening it, and SQLite removes the `-wal` and `-shm` as it does
 * then, a `sqlite3` built from SQLite's own source, as on Linux, makes an
 * empty `-wal` as it opens the database, and that read does not work. SQLite
 * has no setting that stops it. The three files are looked at with `lstat`
 * again before the sessions query too, so a close between the probe and the
 * query opens the query with `immutable=1` and leaves no file.
 *
 * The sessions are asked for again only when `state.db` or its `-wal` changed
 * since the last read, by identity, size or modified time, or when the `-wal`
 * came or went. After a read that did not work, they are asked for again on
 * the next change, or 10 seconds later. The probe of the tables is asked each
 * time before them, in the same mode.
 *
 * A read can be given the poll's time for reading. Each run of `sqlite3` then
 * runs within it (`runWithin` in `sqlite.ts`): the first of the poll with its
 * whole 5 seconds, each later one with at most what is left, and none once it
 * is gone. A read cut short that way leaves the last read where it was, so
 * the database is asked again on the next read, whatever the 10 seconds say.
 * The probe and the query are asked on the same poll, so when the probe had
 * its whole 5 seconds and the query still does not fit, every poll would cut
 * the read short the same way: it is taken as a read that did not work.
 *
 * Built from Hermes Agent's source at v0.23.3, and not yet checked on a
 * computer running Hermes Agent.
 */

/** How long after a read that did not work the database is read again, changed or not. */
export const RETRY_MS = 10_000;

/** The first bytes of every SQLite database, and how many bytes of it are read. */
export const SQLITE_MAGIC = "SQLite format 3\u0000";
export const HEADER_LENGTH = 20;

/** The journal mode a database's header says: rollback journal, WAL, or neither. */
export type HeaderMode = "rollback" | "wal" | "unknown";

/** The mode bytes 18 and 19 of a database's first 20 say, as Hermes Agent reads them. */
export function headerMode(bytes: Uint8Array): HeaderMode {
  if (bytes.byteLength < HEADER_LENGTH) return "unknown";
  for (let index = 0; index < SQLITE_MAGIC.length; index += 1) {
    if (bytes[index] !== SQLITE_MAGIC.charCodeAt(index)) return "unknown";
  }
  const [write, read] = [bytes[18], bytes[19]];
  if (write === 1 && read === 1) return "rollback";
  if (write === 2 && read === 2) return "wal";
  return "unknown";
}

/**
 * How the last read went:
 *
 * read               the sessions were read
 * missing            there is no database, it is empty, or it is not an ordinary file
 * not-safe           its `-wal` holds something but has no `-shm`, or one of them is not an ordinary file
 * not-looked-at      `lstat` failed at one of the three files for any reason but that nothing is there
 * failed             its header is not one Agent Lookout reads, a `-wal` is beside a rollback-journal
 *                    database, `sqlite3` did not answer, its answer could not be read, or the probe
 *                    had its whole 5 seconds and the query did not fit in the poll's time after it
 * no-sqlite          no `sqlite3` was found to read it
 * vulnerable-sqlite  its `-wal` holds something, and every `sqlite3` found fails Hermes Agent's WAL-reset test
 * unsupported        its tables are not laid out as Hermes Agent v0.21.6 and later lay them out
 * out-of-time        the time for reading ran out, or cut a run of `sqlite3` short, before it
 *                    answered: nothing is known of it, and the last read stands until the next
 * switched           read with a `sqlite3` that fails the WAL-reset test, as none that passes was
 *                    found, and Hermes Agent switched it to WAL mode, or wrote to its `-wal`, while
 *                    it was read: what was read is dropped, and the last read stands until the next
 * not-on-windows     nothing is read on Windows
 */
export type DatabaseState =
  | "read"
  | "missing"
  | "not-safe"
  | "not-looked-at"
  | "failed"
  | "no-sqlite"
  | "vulnerable-sqlite"
  | "unsupported"
  | "out-of-time"
  | "switched"
  | "not-on-windows";

export interface DatabaseRead {
  state: DatabaseState;
  /** The rows read. Empty unless `state` is `read`. */
  rows: readonly HermesRow[];
  /** For `vulnerable-sqlite`: the first `sqlite3` found, and its version, or null when it printed none. */
  vulnerable?: { path: string; version: SqliteVersion | null };
}

export interface DatabaseReader {
  /**
   * The rows, asked for again only when the database changed, a failed read
   * is due again, or the last was cut short or dropped. Each run of `sqlite3`
   * runs within the `time` given, unlimited when none is. Never throws.
   */
  read(at: number, time?: ReadTime): Promise<DatabaseRead>;
}

/** The three files, as `lstat` saw them this poll. */
interface Files {
  database: FileInfo;
  wal: FileInfo | null;
  shm: FileInfo | null;
}

const NONE: readonly HermesRow[] = [];

const CUT_SHORT: DatabaseRead = { state: "out-of-time", rows: NONE };

const SWITCHED: DatabaseRead = { state: "switched", rows: NONE };

/** Whether a read learned nothing, so the last read stands and the next poll reads again. */
export function standsOver(state: DatabaseState): boolean {
  return state === "out-of-time" || state === "switched";
}

/** Whether the `-wal` is an ordinary file that holds something, so the database is read with it. */
function walHolds(files: Files): boolean {
  return files.wal !== null && files.wal.kind === "file" && files.wal.size > 0;
}

/** Whether two looks at a file see the same file, unchanged. */
function same(a: FileInfo | null, b: FileInfo | null): boolean {
  if (a === null || b === null) return a === b;
  return a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs;
}

export function createDatabaseReader(options: {
  /** The database's path. */
  file: string;
  io: ReadOnlyIo;
  platform: NodeJS.Platform;
  /** Which `sqlite3` to run. One finder can serve every profile. */
  finder?: SqliteFinder;
  run?: RunSqlite;
  retryMs?: number;
}): DatabaseReader {
  const { file, io, platform } = options;
  const run = options.run ?? runSqlite;
  const finder = options.finder ?? createSqliteFinder();
  const retryMs = options.retryMs ?? RETRY_MS;
  /** The last read, with the files as they were then and when it was made. */
  let last: (DatabaseRead & { files: Files; at: number }) | null = null;
  /** The mode the header last said, and `state.db` as it was when it was read. */
  let header: { info: FileInfo; mode: HeaderMode } | null = null;

  /** What is at a path beside the database: null when nothing is there. Throws when it cannot be looked at. */
  async function beside(target: string): Promise<FileInfo | null> {
    try {
      return await io.lstat(target);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  /**
   * The mode the database's header says, read again only when `state.db`
   * changed. The first 20 bytes are read from the file `lstat` saw, and
   * nothing more. Null when the file was replaced between the two.
   */
  async function modeOf(database: FileInfo): Promise<HeaderMode | null> {
    if (header !== null && same(header.info, database)) return header.mode;
    header = null;
    const opened = await io.openRegular(file);
    let bytes: Uint8Array;
    try {
      if (opened.info.ino !== database.ino) return null;
      bytes = await opened.read(0, HEADER_LENGTH);
    } finally {
      await opened.close();
    }
    const mode = headerMode(bytes);
    header = { info: database, mode };
    return mode;
  }

  /** Looks at the database and the two files beside it with `lstat`. */
  async function lookUp(): Promise<
    { files: Files } | { state: "missing" | "not-safe" | "not-looked-at"; resetHeader: boolean }
  > {
    let database: FileInfo;
    try {
      database = await io.lstat(file);
    } catch (error) {
      return {
        state: isMissing(error) ? "missing" : "not-looked-at",
        resetHeader: true,
      };
    }
    // SQLite deletes the -wal beside an empty database as it opens it, so an
    // empty one is not read.
    if (database.kind !== "file" || database.size === 0) {
      return { state: "missing", resetHeader: true };
    }
    let files: Files;
    try {
      files = {
        database,
        wal: await beside(`${file}-wal`),
        shm: await beside(`${file}-shm`),
      };
    } catch {
      return { state: "not-looked-at", resetHeader: false };
    }
    if (
      (files.wal !== null && files.wal.kind !== "file") ||
      (files.shm !== null && files.shm.kind !== "file")
    ) {
      return { state: "not-safe", resetHeader: false };
    }
    return { files };
  }

  /** Chooses how to open the database from its header and the files beside it. */
  async function wayFor(
    files: Files,
  ): Promise<{ way: DatabaseMode } | { state: "failed" | "not-safe" }> {
    let mode: HeaderMode | null;
    try {
      mode = await modeOf(files.database);
    } catch {
      mode = null;
    }
    if (mode === null || mode === "unknown") return { state: "failed" };
    if (mode === "rollback") {
      // SQLite opens a database in WAL mode whenever a -wal is beside it,
      // whatever its header says, so such a database is not read.
      if (files.wal !== null) return { state: "failed" };
      return { way: "rollback" };
    }
    if (!walHolds(files)) return { way: "whole" };
    if (files.shm === null) {
      // Reading it would make a -shm.
      return { state: "not-safe" };
    }
    return { way: "with-wal" };
  }

  async function read(at: number, time: ReadTime): Promise<DatabaseRead> {
    if (platform === "win32") return { state: "not-on-windows", rows: NONE };
    const looked = await lookUp();
    if ("state" in looked) {
      last = null;
      if (looked.resetHeader) header = null;
      return { state: looked.state, rows: NONE };
    }
    const { files } = looked;

    const unchanged =
      last !== null && same(last.files.database, files.database) && same(last.files.wal, files.wal);
    // A read that worked, or found tables it does not read, stands until the
    // files change. One that did not work is tried again 10 seconds on. A
    // clock set back counts as time enough.
    const settled = last?.state === "read" || last?.state === "unsupported";
    const due = last === null || at - last.at < 0 || at - last.at >= retryMs;
    if (last !== null && unchanged && (settled || !due)) {
      const { state, rows, vulnerable } = last;
      return vulnerable === undefined ? { state, rows } : { state, rows, vulnerable };
    }

    const { result, files: latest } = await ask(files, time);
    // Nothing was learned, so the last read stands, and the next read asks again.
    if (standsOver(result.state)) return result;
    if (latest === null) {
      last = null;
      return result;
    }
    last = { ...result, files: latest, at };
    return result;
  }

  /** Chooses how to open the database, then runs the probe, then looks at the files again before the query of the sessions. */
  async function ask(
    files: Files,
    time: ReadTime,
  ): Promise<{ result: DatabaseRead; files: Files | null }> {
    const decided = await wayFor(files);
    if ("state" in decided) return { result: { state: decided.state, rows: NONE }, files };
    const { way } = decided;

    // Every read is made with a sqlite3 that passes the WAL-reset test when one
    // is found, so a database Hermes Agent switches to WAL mode between the
    // look at its header and the open is still read safely. Only a live -wal
    // must have one: anything else falls back to the first found.
    const picked = await finder.pick("wal-safe", time);
    if (picked.kind === "out-of-time") return { result: CUT_SHORT, files };
    if (picked.kind === "none") return { result: { state: "no-sqlite", rows: NONE }, files };
    if (picked.kind === "vulnerable" && way === "with-wal") {
      return {
        result: {
          state: "vulnerable-sqlite",
          rows: NONE,
          vulnerable: { path: picked.path, version: picked.version },
        },
        files,
      };
    }
    const binary = picked.path;
    const outcome = await askWith(binary, way, picked.kind === "vulnerable", files, time);
    // With one that fails the test, a database that went to WAL mode, or whose
    // -wal took a commit, while it was read is one that sqlite3 should not have
    // read: what it read is dropped, and the next poll reads it again.
    if (
      picked.kind === "vulnerable" &&
      !standsOver(outcome.result.state) &&
      (await walCame(outcome.way))
    ) {
      return { result: SWITCHED, files: null };
    }
    return { result: outcome.result, files: outcome.files };
  }

  /**
   * Whether, since the look before a read, the database has gone to WAL mode
   * or its -wal has come to hold something: looked at again with `lstat`, and
   * the header read again only when `state.db` changed. Anything that cannot
   * be looked at counts as having changed.
   */
  async function walCame(way: DatabaseMode): Promise<boolean> {
    try {
      const wal = await beside(`${file}-wal`);
      if (wal !== null && (way === "rollback" || wal.kind !== "file" || wal.size > 0)) return true;
      if (way !== "rollback") return false;
      const database = await io.lstat(file);
      return database.kind !== "file" || (await modeOf(database)) !== "rollback";
    } catch {
      return true;
    }
  }

  /** Runs the probe, then looks at the files again before the query of the sessions. */
  async function askWith(
    binary: string,
    way: DatabaseMode,
    vulnerable: boolean,
    files: Files,
    time: ReadTime,
  ): Promise<{ result: DatabaseRead; way: DatabaseMode; files: Files | null }> {
    /** Whether the probe had its whole 5 seconds, as the first run of a poll has. */
    let probeWhole = false;
    const probe = await runWithin(time, (timeoutMs) => {
      probeWhole = timeoutMs >= SQLITE_TIMEOUT_MS;
      return run(binary, sqliteArguments(file, way, PROBE_QUERY), timeoutMs);
    });
    if (isOutOfTime(probe)) return { result: CUT_SHORT, way, files };
    const schema = probe.ok ? readSchema(probe.stdout) : null;
    if (schema === null) return { result: { state: "failed", rows: NONE }, way, files };
    if (schema === "unsupported") {
      return { result: { state: "unsupported", rows: NONE }, way, files };
    }
    const again = await lookUp();
    if ("state" in again) {
      if (again.resetHeader) header = null;
      return { result: { state: again.state, rows: NONE }, way, files: null };
    }
    const nextDecided = await wayFor(again.files);
    if ("state" in nextDecided) {
      return { result: { state: nextDecided.state, rows: NONE }, way, files: again.files };
    }
    const nextWay = nextDecided.way;
    if (vulnerable && (nextWay === "with-wal" || (way === "rollback" && nextWay !== "rollback"))) {
      return { result: SWITCHED, way: nextWay, files: null };
    }
    const answer = await runWithin(time, (timeoutMs) =>
      run(binary, sqliteArguments(file, nextWay, SESSIONS_QUERY), timeoutMs),
    );
    // The two questions had as much of a poll as any read gets, so every poll
    // would cut this one short: it did not work, and waits 10 seconds.
    if (isOutOfTime(answer)) {
      return {
        result: probeWhole ? { state: "failed", rows: NONE } : CUT_SHORT,
        way: nextWay,
        files,
      };
    }
    const rows = answer.ok ? readSessionRows(answer.stdout) : null;
    if (rows === null) {
      return { result: { state: "failed", rows: NONE }, way: nextWay, files };
    }
    return { result: { state: "read", rows }, way: nextWay, files: again.files };
  }

  return {
    async read(at, time = unlimitedTime()) {
      try {
        return await read(at, time);
      } catch {
        last = null;
        header = null;
        return { state: "failed", rows: NONE };
      }
    },
  };
}
