import { describe, expect, test } from "vitest";

import {
  MAX_OUTPUT_BYTES,
  TRUSTED_SCHEMA_OFF,
} from "@collector/adapters/antigravity/app/summaries";
import {
  createDatabaseReader,
  QUESTION_OUTPUT_BYTES,
  RETRY_MS,
} from "@collector/adapters/opencode/database";
import { lastTextQuery } from "@collector/adapters/opencode/lastMessages";
import {
  BOTH_SESSIONS_QUERY,
  OPENCODE_2_SESSIONS_QUERY,
  PROBE_QUERY,
  SESSIONS_QUERY,
  sqliteArguments,
} from "@collector/adapters/opencode/sessionRows";
import { isMissing } from "@collector/files/readOnlyIo";
import {
  answerRow,
  answerV2Row,
  DATABASE,
  lastTextJson,
  NOW,
  probeJson,
  SECOND,
  sessionId,
} from "@tests/fixtures/opencode/opencode";
import {
  memoryFiles,
  standInSqlite,
  type MemoryFiles,
  type StandInSqlite,
} from "@tests/support/adapters/opencodeAdapter";

const A = sessionId("a1");
const B = sessionId("b2");
const WAL = `${DATABASE}-wal`;
const SHM = `${DATABASE}-shm`;

function readerFor(
  files: MemoryFiles,
  sqlite: StandInSqlite,
  platform: NodeJS.Platform = "darwin",
) {
  return createDatabaseReader({
    file: DATABASE,
    io: files.io,
    platform,
    run: sqlite.run,
    find: sqlite.find,
  });
}

/** A database with one session in it, and a -wal that holds something and the -shm beside it, as OpenCode leaves them. */
function openDatabase() {
  const files = memoryFiles();
  files.write(DATABASE, "database");
  files.write(WAL, "frames");
  files.write(SHM, "index");
  const sqlite = standInSqlite([answerRow({ id: A })]);
  return { files, sqlite, reader: readerFor(files, sqlite) };
}

/** The address each run of sqlite3 opened, in order. */
const addresses = (sqlite: StandInSqlite) => sqlite.runs.map((run) => run.args.at(-2));

describe("which way the database is opened", () => {
  test("with no -wal beside it, as a file nothing changes", async () => {
    const files = memoryFiles();
    files.write(DATABASE, "database");
    const sqlite = standInSqlite([answerRow({ id: A })]);
    const read = await readerFor(files, sqlite).read(NOW);
    expect(read).toMatchObject({ state: "read" });
    expect(read.rows.map((row) => row.id)).toEqual([A]);
    expect(addresses(sqlite)).toEqual([
      `file:${DATABASE}?mode=ro&immutable=1`,
      `file:${DATABASE}?mode=ro&immutable=1`,
    ]);
    expect(sqlite.runs.map((run) => run.args.slice(0, 4))).toEqual([
      ["-init", "/dev/null", "-batch", "-json"],
      ["-init", "/dev/null", "-batch", "-json"],
    ]);
    expect(sqlite.runs.map((run) => run.args.at(-1))).toEqual([PROBE_QUERY, SESSIONS_QUERY]);
  });

  test("with a -wal that holds something and the -shm, with the -wal read and the -shm read-only", async () => {
    const { sqlite, reader } = openDatabase();
    expect(await reader.read(NOW)).toMatchObject({ state: "read" });
    expect(addresses(sqlite)).toEqual([
      `file:${DATABASE}?mode=ro&readonly_shm=1`,
      `file:${DATABASE}?mode=ro&readonly_shm=1`,
    ]);
  });

  test("an empty -wal, which the SQLite of macOS leaves when the last program closes it, is read as a file nothing changes", async () => {
    const { files, sqlite, reader } = openDatabase();
    files.write(WAL, "");
    expect(await reader.read(NOW)).toMatchObject({ state: "read" });
    // An empty -wal holds nothing to read, so neither it nor the -shm is opened.
    expect(addresses(sqlite)).toEqual([
      `file:${DATABASE}?mode=ro&immutable=1`,
      `file:${DATABASE}?mode=ro&immutable=1`,
    ]);
  });

  test("an empty -wal without its -shm, as a read that met a close of the database can leave, is read", async () => {
    const { files, sqlite, reader } = openDatabase();
    files.write(WAL, "");
    files.remove(SHM);
    const read = await reader.read(NOW);
    expect(read).toMatchObject({ state: "read" });
    expect(read.rows.map((row) => row.id)).toEqual([A]);
    expect(addresses(sqlite).at(-1)).toBe(`file:${DATABASE}?mode=ro&immutable=1`);
  });

  test("a -wal that holds something, without its -shm, is not read, since reading it would make one", async () => {
    const { files, sqlite, reader } = openDatabase();
    files.remove(SHM);
    expect(await reader.read(NOW)).toMatchObject({ state: "not-safe", rows: [] });
    expect(sqlite.runs).toEqual([]);
  });

  test("a -wal or -shm that is a link, a pipe or a device is not read", async () => {
    for (const odd of [WAL, SHM]) {
      const { files, sqlite, reader } = openDatabase();
      files.special(odd);
      expect((await reader.read(NOW)).state, odd).toBe("not-safe");
      expect(sqlite.runs, odd).toEqual([]);
    }
    // A -shm alone, with no -wal, is not opened at all.
    const files = memoryFiles();
    files.write(DATABASE, "database");
    files.special(SHM);
    const sqlite = standInSqlite();
    expect((await readerFor(files, sqlite).read(NOW)).state).toBe("not-safe");
  });

  test("an empty database is taken as none, since SQLite would delete the -wal beside it, and nothing is run", async () => {
    const { files, sqlite, reader } = openDatabase();
    files.write(DATABASE, "");
    expect(await reader.read(NOW)).toEqual({
      state: "missing",
      rows: [],
    });
    expect(sqlite.runs).toEqual([]);
    expect(files.calls.map((call) => call.path)).toEqual([DATABASE]);
  });

  test("a database that is not there, or is not an ordinary file, is missing, and nothing is run", async () => {
    const files = memoryFiles();
    const sqlite = standInSqlite();
    const reader = readerFor(files, sqlite);
    expect(await reader.read(NOW)).toEqual({
      state: "missing",
      rows: [],
    });
    files.special(DATABASE);
    expect((await reader.read(NOW)).state).toBe("missing");
    expect(sqlite.runs).toEqual([]);
    // Nothing beside it is looked at either.
    expect(files.calls.map((call) => call.path)).toEqual([DATABASE, DATABASE]);
  });

  test("nothing is looked at or run on Windows", async () => {
    const { files, sqlite } = openDatabase();
    files.forget();
    const read = await readerFor(files, sqlite, "win32").read(NOW);
    expect(read).toEqual({ state: "not-on-windows", rows: [] });
    expect(files.calls).toEqual([]);
    expect(sqlite.runs).toEqual([]);
  });

  test("only the database, its -wal and its -shm are looked at, before each run, and none is opened", async () => {
    const { files, reader } = openDatabase();
    await reader.read(NOW);
    expect(files.calls).toEqual([
      { method: "lstat", path: DATABASE },
      { method: "lstat", path: WAL },
      { method: "lstat", path: SHM },
      { method: "lstat", path: DATABASE },
      { method: "lstat", path: WAL },
      { method: "lstat", path: SHM },
    ]);
  });

  test("the files are looked at again between the probe and the sessions query", async () => {
    const { files, sqlite } = openDatabase();
    let probeDone = false;
    const reader = createDatabaseReader({
      file: DATABASE,
      io: files.io,
      platform: "darwin",
      find: sqlite.find,
      async run(binary, args) {
        const result = await sqlite.run(binary, args);
        if (!probeDone) {
          probeDone = true;
          files.remove(WAL);
          files.remove(SHM);
        }
        return result;
      },
    });
    const read = await reader.read(NOW);
    expect(read.state).toBe("read");
    expect(sqlite.runs).toHaveLength(2);
    expect(sqlite.runs[0]?.args.at(-2)).toMatch(/\?mode=ro&readonly_shm=1$/);
    expect(sqlite.runs[1]?.args.at(-2)).toMatch(/\?mode=ro&immutable=1$/);
  });

  test("if the -shm disappears between the probe and the sessions query while the -wal holds something, the query is not run", async () => {
    const { files, sqlite } = openDatabase();
    let probeDone = false;
    const reader = createDatabaseReader({
      file: DATABASE,
      io: files.io,
      platform: "darwin",
      find: sqlite.find,
      async run(binary, args) {
        const result = await sqlite.run(binary, args);
        if (!probeDone) {
          probeDone = true;
          files.remove(SHM);
        }
        return result;
      },
    });
    expect(await reader.read(NOW)).toEqual({ state: "not-safe", rows: [] });
    expect(sqlite.runs).toHaveLength(1);
  });
});

describe("what cannot be looked at", () => {
  test.each([
    ["the database", DATABASE],
    ["the -wal", WAL],
    ["the -shm", SHM],
  ])("%s that cannot be looked at is not taken for gone", async (_name, target) => {
    const { files, sqlite, reader } = openDatabase();
    files.fail(target);
    expect(await reader.read(NOW)).toEqual({ state: "not-looked-at", rows: [] });
    expect(sqlite.runs).toEqual([]);
  });

  test("a failing disk is not taken for gone either, as any error but a missing path is not", async () => {
    const { files, reader } = openDatabase();
    files.fail(DATABASE, "EIO");
    expect((await reader.read(NOW)).state).toBe("not-looked-at");
  });

  test.each([
    ["the -wal", WAL],
    ["the -shm", SHM],
  ])("%s on a failing disk is not taken for gone either", async (_name, target) => {
    const { files, sqlite, reader } = openDatabase();
    files.fail(target, "EIO");
    expect(await reader.read(NOW)).toEqual({ state: "not-looked-at", rows: [] });
    expect(sqlite.runs).toEqual([]);
  });

  test("a file above the database is a database that has gone", async () => {
    const { files, reader } = openDatabase();
    files.fail(DATABASE, "ENOTDIR");
    expect((await reader.read(NOW)).state).toBe("missing");
  });

  test("a -wal with nothing there is no file, not one that cannot be looked at", async () => {
    const { files, reader } = openDatabase();
    files.fail(WAL, "ENOENT");
    expect((await reader.read(NOW)).state).toBe("read");
  });

  test.each([
    ["the database", DATABASE],
    ["the -wal", WAL],
    ["the -shm", SHM],
  ])(
    "once %s can be looked at again it is read, with what the -wal holds",
    async (_name, target) => {
      const { files, sqlite, reader } = openDatabase();
      await reader.read(NOW);
      files.fail(target);
      expect((await reader.read(NOW + SECOND)).rows).toEqual([]);
      files.heal(target);
      const read = await reader.read(NOW + 2 * SECOND);
      expect(read.rows.map((row) => row.id)).toEqual([A]);
      expect(sqlite.queries()).toHaveLength(2);
      expect(addresses(sqlite).at(-1)).toBe(`file:${DATABASE}?mode=ro&readonly_shm=1`);
    },
  );
});

describe("when the sessions are asked for again", () => {
  test("not while nothing changed, however long", async () => {
    const { sqlite, reader } = openDatabase();
    await reader.read(NOW);
    for (const later of [2 * SECOND, RETRY_MS, 10 * RETRY_MS]) {
      expect((await reader.read(NOW + later)).rows.map((row) => row.id)).toEqual([A]);
    }
    expect(sqlite.queries()).toHaveLength(1);
  });

  test("once the database or its -wal changes in size, modified time or identity", async () => {
    const changes: [string, (files: MemoryFiles) => void][] = [
      ["the -wal grew", (files) => files.append(WAL, "more")],
      ["the -wal was written again", (files) => files.rewrite(WAL, "frames", { mtimeMs: NOW + 1 })],
      [
        "the database was written",
        (files) => files.rewrite(DATABASE, "database", { mtimeMs: NOW + 1 }),
      ],
      ["the database grew", (files) => files.append(DATABASE, "more")],
      ["the database is a new file", (files) => files.write(DATABASE, "database")],
      ["the -wal went", (files) => (files.remove(WAL), files.remove(SHM))],
      ["the -shm went", (files) => files.remove(SHM)],
    ];
    for (const [what, change] of changes) {
      const { files, sqlite, reader } = openDatabase();
      await reader.read(NOW);
      change(files);
      await reader.read(NOW + 2 * SECOND);
      const wanted = what === "the -shm went" ? 1 : 2;
      expect(sqlite.queries(), what).toHaveLength(wanted);
    }
  });

  test("not when only a -shm comes or goes beside a database with no -wal, which is read without it", async () => {
    const files = memoryFiles();
    files.write(DATABASE, "database");
    const sqlite = standInSqlite([answerRow({ id: A })]);
    const reader = readerFor(files, sqlite);
    await reader.read(NOW);
    files.write(SHM, "index");
    await reader.read(NOW + 2 * SECOND);
    files.remove(SHM);
    await reader.read(NOW + 4 * SECOND);
    expect(sqlite.queries()).toHaveLength(1);
  });

  test("once the -wal comes, and the newest rows are read with it", async () => {
    const files = memoryFiles();
    files.write(DATABASE, "database");
    const sqlite = standInSqlite([answerRow({ id: A })]);
    const reader = readerFor(files, sqlite);
    expect((await reader.read(NOW)).state).toBe("read");
    files.write(WAL, "frames");
    files.write(SHM, "index");
    sqlite.set([answerRow({ id: A, m_completed: null })]);
    const read = await reader.read(NOW + 2 * SECOND);
    expect(read.rows[0]?.message?.completedAt).toBeNull();
    expect(sqlite.queries().map((run) => run.args.at(-2))).toEqual([
      `file:${DATABASE}?mode=ro&immutable=1`,
      `file:${DATABASE}?mode=ro&readonly_shm=1`,
    ]);
  });

  test("after a read that failed, on the next change, or 10 seconds later", async () => {
    const { files, sqlite, reader } = openDatabase();
    sqlite.fail();
    expect(await reader.read(NOW)).toMatchObject({ state: "failed", rows: [] });
    expect(sqlite.runs).toHaveLength(1);
    sqlite.fail(false);
    expect((await reader.read(NOW + RETRY_MS - 1)).state).toBe("failed");
    expect(sqlite.runs).toHaveLength(1);
    expect((await reader.read(NOW + RETRY_MS)).state).toBe("read");
    // The probe is asked again first.
    expect(sqlite.runs.map((run) => run.args.at(-1))).toEqual([
      PROBE_QUERY,
      PROBE_QUERY,
      SESSIONS_QUERY,
    ]);

    sqlite.fail();
    files.append(WAL, "more");
    expect((await reader.read(NOW + RETRY_MS + 1)).state).toBe("failed");
    sqlite.fail(false);
    files.append(WAL, "more");
    expect((await reader.read(NOW + RETRY_MS + 2)).state).toBe("read");
  });

  test("after a read that failed, a clock set back counts as time enough", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.fail();
    await reader.read(NOW);
    sqlite.fail(false);
    expect((await reader.read(NOW - 5 * SECOND)).state).toBe("read");
  });

  test("an answer that is not rows is a failed read", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.set("not json");
    expect((await reader.read(NOW)).state).toBe("failed");
  });

  test("with no sqlite3 to be found, nothing is run, and it is looked for again 10 seconds on", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.there(false);
    expect(await reader.read(NOW)).toMatchObject({ state: "no-sqlite", rows: [] });
    sqlite.there(true);
    expect((await reader.read(NOW + 2 * SECOND)).state).toBe("no-sqlite");
    expect((await reader.read(NOW + RETRY_MS)).state).toBe("read");
    expect(sqlite.runs).toHaveLength(2);
  });
});

describe("the probe", () => {
  test("is asked before each query of the sessions, so a table OpenCode adds to the same file is seen", async () => {
    const { files, sqlite, reader } = openDatabase();
    expect((await reader.read(NOW)).state).toBe("read");
    // OpenCode 2 adds its table to the database, which stays the same file.
    sqlite.probe(probeJson("v1+v2"));
    files.append(WAL, "more");
    expect((await reader.read(NOW + 2 * SECOND)).state).toBe("read");
    // Nothing changed, so nothing is asked.
    await reader.read(NOW + 4 * SECOND);
    expect(sqlite.runs.map((run) => run.args.at(-1))).toEqual([
      PROBE_QUERY,
      SESSIONS_QUERY,
      PROBE_QUERY,
      BOTH_SESSIONS_QUERY,
    ]);
  });

  test("OpenCode 1.x's tables alone are asked what they were always asked, with no word of OpenCode 2's", async () => {
    const { sqlite, reader } = openDatabase();
    await reader.read(NOW);
    expect(sqlite.queries().map((run) => run.args.at(-1))).toEqual([SESSIONS_QUERY]);
    expect(SESSIONS_QUERY).not.toContain("session_v2");
  });

  test("finding OpenCode 2's table beside 1.x's reads both in one run of sqlite3", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.probe(probeJson("v1+v2"));
    sqlite.set([answerRow({ id: A }), answerV2Row({ id: B })]);
    const read = await reader.read(NOW);
    expect(read.state).toBe("read");
    expect(read.rows.map((row) => [row.id, row.turn === null])).toEqual([
      [A, true],
      [B, false],
    ]);
    expect(sqlite.queries().map((run) => run.args.at(-1))).toEqual([BOTH_SESSIONS_QUERY]);
  });

  test("finding only OpenCode 2's table reads it, and names no table of 1.x's", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.probe(probeJson("v2-only"));
    sqlite.set([answerV2Row({ id: B })]);
    const read = await reader.read(NOW);
    expect(read.state).toBe("read");
    expect(read.rows.map((row) => row.id)).toEqual([B]);
    expect(sqlite.queries().map((run) => run.args.at(-1))).toEqual([OPENCODE_2_SESSIONS_QUERY]);
  });

  test("tables laid out another way are not asked about, until the database changes", async () => {
    const { files, sqlite, reader } = openDatabase();
    sqlite.probe(probeJson("none"));
    expect(await reader.read(NOW)).toMatchObject({ state: "unsupported", rows: [] });
    expect((await reader.read(NOW + 10 * RETRY_MS)).state).toBe("unsupported");
    expect(sqlite.runs).toHaveLength(1);
    sqlite.probe(probeJson("v1"));
    files.append(WAL, "migrated");
    expect((await reader.read(NOW + 11 * RETRY_MS)).state).toBe("read");
    expect(sqlite.queries()).toHaveLength(1);
  });

  test("an answer that is not the probe's is a failed read, and the sessions are not asked for", async () => {
    const { sqlite, reader } = openDatabase();
    sqlite.probe("[not json");
    expect((await reader.read(NOW)).state).toBe("failed");
    expect(sqlite.queries()).toEqual([]);
  });
});

test("a reader that throws inside answers a failed read, and reads afresh after", async () => {
  const { files, sqlite, reader } = openDatabase();
  sqlite.throw();
  expect(await reader.read(NOW)).toEqual({
    state: "failed",
    rows: [],
  });
  sqlite.throw(false);
  files.append(WAL, "more");
  expect((await reader.read(NOW + SECOND)).state).toBe("read");
});

describe("one more question, asked with askOnce", () => {
  const QUESTION = lastTextQuery(A) ?? "";

  /** The open database, with sqlite3 answering the question of A's last text. */
  function asking() {
    const opened = openDatabase();
    opened.sqlite.said(A, lastTextJson(["The reply."]));
    return opened;
  }

  test("opens the database just as the poll's read does, and reads at most 256 KB of what sqlite3 prints", async () => {
    const { files, sqlite, reader } = asking();
    const read = await reader.askOnce(QUESTION, null);
    expect(read).toMatchObject({ unchanged: false, stdout: lastTextJson(["The reply."]) });
    expect(files.calls).toEqual([
      { method: "lstat", path: DATABASE },
      { method: "lstat", path: WAL },
      { method: "lstat", path: SHM },
    ]);
    expect(sqlite.runs).toEqual([
      {
        binary: "/usr/bin/sqlite3",
        args: sqliteArguments(DATABASE, "with-wal", QUESTION),
        timeoutMs: undefined,
        maxOutputBytes: QUESTION_OUTPUT_BYTES,
      },
    ]);
    expect(QUESTION_OUTPUT_BYTES).toBeLessThan(MAX_OUTPUT_BYTES);

    // The poll's read opens it the same way.
    await reader.read(NOW);
    expect(new Set(sqlite.runs.map((run) => run.args.slice(0, -1).join(" ")))).toEqual(
      new Set([sqliteArguments(DATABASE, "with-wal", "").slice(0, -1).join(" ")]),
    );
    for (const run of sqlite.runs) {
      expect(run.args.slice(-4, -2)).toEqual(["-cmd", TRUSTED_SCHEMA_OFF]);
    }
  });

  test("with an empty -wal, or none, opens it as a file nothing changes, as the poll's read does", async () => {
    const { files, sqlite, reader } = asking();
    files.write(WAL, "");
    await reader.askOnce(QUESTION, null);
    files.remove(WAL);
    files.remove(SHM);
    await reader.askOnce(QUESTION, null);
    expect(sqlite.runs.map((run) => run.args.at(-2))).toEqual([
      `file:${DATABASE}?mode=ro&immutable=1`,
      `file:${DATABASE}?mode=ro&immutable=1`,
    ]);
  });

  test("asks nothing while the database and its -wal are as they were, and asks again once either changed", async () => {
    const { files, sqlite, reader } = asking();
    const first = await reader.askOnce(QUESTION, null);
    const again = await reader.askOnce(QUESTION, first.stamp);
    expect(again).toEqual({ unchanged: true, stamp: first.stamp });
    expect(sqlite.runs).toHaveLength(1);

    // A -shm that changes alone is no change.
    files.append(SHM, "more");
    expect((await reader.askOnce(QUESTION, first.stamp)).unchanged).toBe(true);
    files.append(WAL, "more");
    expect((await reader.askOnce(QUESTION, first.stamp)).unchanged).toBe(false);
    const later = await reader.askOnce(QUESTION, null);
    files.write(DATABASE, "another database");
    expect((await reader.askOnce(QUESTION, later.stamp)).unchanged).toBe(false);
    expect(sqlite.runs).toHaveLength(4);
  });

  test("changes nothing the poll's read keeps, so the poll still asks only when the database changes", async () => {
    const { sqlite, reader } = asking();
    await reader.read(NOW);
    await reader.askOnce(QUESTION, null);
    await reader.read(NOW + SECOND);
    expect(sqlite.queries()).toHaveLength(1);
    expect(sqlite.probes()).toHaveLength(1);
  });

  test("rejects with the error lstat gave when there is no database, and runs nothing", async () => {
    const files = memoryFiles();
    const sqlite = standInSqlite();
    const error: unknown = await readerFor(files, sqlite)
      .askOnce(QUESTION, null)
      .catch((caught: unknown) => caught);
    expect(isMissing(error)).toBe(true);
    expect(sqlite.runs).toEqual([]);
  });

  test.each([
    ["the database", DATABASE],
    ["the -wal", WAL],
    ["the -shm", SHM],
  ])(
    "rejects with lstat's error, not a missing file's, when %s cannot be looked at",
    async (_name, target) => {
      const { files, sqlite, reader } = asking();
      files.fail(target);
      const error: unknown = await reader
        .askOnce(QUESTION, null)
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({ code: "EACCES" });
      expect(isMissing(error)).toBe(false);
      expect(sqlite.runs).toEqual([]);
    },
  );

  test("rejects, with nothing run, for an empty database, one that is not an ordinary file, files beside it that are not safe, or no sqlite3", async () => {
    const empty = asking();
    empty.files.write(DATABASE, "");
    const link = asking();
    link.files.special(DATABASE);
    const noShm = asking();
    noShm.files.remove(SHM);
    const oddWal = asking();
    oddWal.files.special(WAL);
    const noSqlite = asking();
    noSqlite.sqlite.there(false);
    for (const [name, { reader, sqlite }] of Object.entries({
      empty,
      link,
      noShm,
      oddWal,
      noSqlite,
    })) {
      const error: unknown = await reader
        .askOnce(QUESTION, null)
        .catch((caught: unknown) => caught);
      expect(error, name).toBeInstanceOf(Error);
      expect(isMissing(error), name).toBe(false);
      expect(sqlite.runs, name).toEqual([]);
    }
  });

  test("rejects when sqlite3 does not answer, as when it times out or prints more than its cap", async () => {
    const { sqlite, reader } = asking();
    sqlite.fail();
    await expect(reader.askOnce(QUESTION, null)).rejects.toThrow(
      "sqlite3 could not read OpenCode's database.",
    );
    expect(sqlite.runs).toHaveLength(1);
  });

  test("looks at nothing and runs nothing on Windows", async () => {
    const { files, sqlite } = asking();
    files.forget();
    await expect(readerFor(files, sqlite, "win32").askOnce(QUESTION, null)).rejects.toThrow(
      "OpenCode's database is not read on Windows.",
    );
    expect(files.calls).toEqual([]);
    expect(sqlite.runs).toEqual([]);
  });
});
