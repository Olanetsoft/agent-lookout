import path from "node:path";
import { describe, expect, test, vi } from "vitest";

import {
  CODEX_SQLITE_HOME_ENV,
  createStateNamesReader,
  parseStateNames,
  STATE_DB_FILE,
  STATE_NAMES_QUERY,
  STATE_NAMES_RETRY_MS,
  stateDatabaseFor,
  stateDatabaseUri,
  stateNamesArguments,
} from "@collector/adapters/codex/names/stateNames";
import { TRUSTED_SCHEMA_OFF, type RunSqlite } from "@collector/adapters/antigravity/app/summaries";
import { HOME, NOW } from "@tests/fixtures/codex";
import { handClock, memoryFiles } from "@tests/support/adapters/codexAdapter";

const CODEX_HOME = path.resolve(HOME, ".codex");
const DB_FILE = `${HOME}/.codex/${STATE_DB_FILE}`;

describe("stateDatabaseFor", () => {
  test("uses state_5.sqlite inside codexHome by default, or CODEX_SQLITE_HOME unless AGENT_LOOKOUT_CODEX_HOME won", () => {
    expect(stateDatabaseFor(CODEX_HOME, {}, "default")).toBe(path.join(CODEX_HOME, STATE_DB_FILE));
    const customSqlite = path.resolve("/var/tmp/codex-sqlite");
    expect(
      stateDatabaseFor(CODEX_HOME, { [CODEX_SQLITE_HOME_ENV]: `  ${customSqlite}  ` }, "default"),
    ).toBe(path.join(customSqlite, STATE_DB_FILE));
    expect(stateDatabaseFor(CODEX_HOME, { [CODEX_SQLITE_HOME_ENV]: customSqlite }, "codex")).toBe(
      path.join(customSqlite, STATE_DB_FILE),
    );
    // AGENT_LOOKOUT_CODEX_HOME isolates the adapter from CODEX_SQLITE_HOME.
    expect(
      stateDatabaseFor(CODEX_HOME, { [CODEX_SQLITE_HOME_ENV]: customSqlite }, "agent-lookout"),
    ).toBe(path.join(CODEX_HOME, STATE_DB_FILE));
  });
});

describe("stateNamesArguments and parseStateNames", () => {
  test("builds read-only sqlite3 arguments with TRUSTED_SCHEMA_OFF and immutable vs readonly_shm", () => {
    expect(stateDatabaseUri("/tmp/a b/state_5.sqlite", false)).toBe(
      "file:/tmp/a%20b/state_5.sqlite?mode=ro&immutable=1",
    );
    expect(stateDatabaseUri("/tmp/a b/state_5.sqlite", true)).toBe(
      "file:/tmp/a%20b/state_5.sqlite?mode=ro&readonly_shm=1",
    );
    const args = stateNamesArguments("/tmp/state_5.sqlite", false);
    expect(args).toContain(TRUSTED_SCHEMA_OFF);
    expect(args).toContain(STATE_NAMES_QUERY);
    expect(args).toContain("-json");
  });

  test("parses JSON rows, lowercases ids, trims names, ignores blanks, and rejects invalid JSON", () => {
    expect(parseStateNames("")).toEqual(new Map());
    expect(parseStateNames("  \n")).toEqual(new Map());
    expect(
      parseStateNames(
        JSON.stringify([
          { id: "ABCDEF-1", name: "  Desktop session title  " },
          { id: "blank-name", name: "   " },
          { id: "", name: "No id" },
          { id: "bad-type", name: 42 },
          "not-an-object",
        ]),
      ),
    ).toEqual(new Map([["abcdef-1", "Desktop session title"]]));
    expect(parseStateNames("{not json")).toBeNull();
    expect(parseStateNames("{}")).toBeNull();
  });
});

describe("createStateNamesReader", () => {
  test("reads immutable when there is no wal, readonly_shm when wal and shm are present, and caches until changed", async () => {
    const clock = handClock(NOW);
    const files = memoryFiles(clock.now);
    const run = vi.fn<RunSqlite>(async () => ({
      ok: true,
      stdout: JSON.stringify([{ id: "THREAD-1", name: "Fix login layout" }]),
    }));
    const reader = createStateNamesReader({
      file: DB_FILE,
      io: files.io,
      platform: "darwin",
      find: async () => "/usr/bin/sqlite3",
      run,
    });

    // Missing file returns empty map without running sqlite3.
    expect(await reader.names(clock.now())).toEqual(new Map());
    expect(run).not.toHaveBeenCalled();

    // Regular database with no wal uses immutable=1 and caches.
    files.write(DB_FILE, "sqlite-bytes");
    expect(await reader.names(clock.now())).toEqual(new Map([["thread-1", "Fix login layout"]]));
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[1]).toContain(stateDatabaseUri(DB_FILE, false));

    // Unchanged file does not re-run sqlite3.
    clock.advance(2_000);
    expect(await reader.names(clock.now())).toEqual(new Map([["thread-1", "Fix login layout"]]));
    expect(run).toHaveBeenCalledTimes(1);

    // Non-empty wal without shm is not safe and does not run sqlite3.
    files.write(`${DB_FILE}-wal`, "wal-data");
    expect(await reader.names(clock.now())).toEqual(new Map([["thread-1", "Fix login layout"]]));
    expect(run).toHaveBeenCalledTimes(1);

    // Adding shm makes wal safe and reads with readonly_shm=1.
    files.write(`${DB_FILE}-shm`, "shm-data");
    run.mockResolvedValueOnce({
      ok: true,
      stdout: JSON.stringify([{ id: "THREAD-1", name: "Renamed title" }]),
    });
    expect(await reader.names(clock.now())).toEqual(new Map([["thread-1", "Renamed title"]]));
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[1]?.[1]).toContain(stateDatabaseUri(DB_FILE, true));
  });

  test("never runs on Windows, skips symlinks or empty files, and backs off after failures", async () => {
    const clock = handClock(NOW);
    const files = memoryFiles(clock.now);
    files.write(DB_FILE, "sqlite-bytes");
    const run = vi.fn(async () => ({ ok: false as const, stdout: "" }));

    const winReader = createStateNamesReader({
      file: DB_FILE,
      io: files.io,
      platform: "win32",
      find: async () => "/usr/bin/sqlite3",
      run,
    });
    expect(await winReader.names(clock.now())).toEqual(new Map());
    expect(run).not.toHaveBeenCalled();

    const macReader = createStateNamesReader({
      file: DB_FILE,
      io: files.io,
      platform: "darwin",
      find: async () => "/usr/bin/sqlite3",
      run,
    });
    expect(await macReader.names(clock.now())).toEqual(new Map());
    expect(run).toHaveBeenCalledTimes(1);

    // Within retryMs, even a changed file does not hammer sqlite3.
    clock.advance(10_000);
    files.write(DB_FILE, "sqlite-bytes-2");
    expect(await macReader.names(clock.now())).toEqual(new Map());
    expect(run).toHaveBeenCalledTimes(1);

    // After retryMs, it retries.
    clock.advance(STATE_NAMES_RETRY_MS);
    expect(await macReader.names(clock.now())).toEqual(new Map());
    expect(run).toHaveBeenCalledTimes(2);

    // Symlink or empty file resets cleanly without calling sqlite3.
    files.special(DB_FILE);
    expect(await macReader.names(clock.now())).toEqual(new Map());
    expect(run).toHaveBeenCalledTimes(2);
  });
});
