import path from "node:path";
import { describe, expect, test } from "vitest";

import {
  createStoreReader,
  folderInfo,
  sameFolder,
  V2_BUCKET,
  V3_HEADER,
  V3_LOCK,
  V3_LOG,
} from "@collector/adapters/kiro-cli/stores";
import {
  BUCKET,
  KIRO_HOME,
  NOW,
  sessionsDir,
  uuidOf,
  v2Header,
  v2Paths,
  v3Header,
  v3IdOf,
  v3Paths,
} from "@tests/fixtures/kiro-cli/kiroCli";
import { memoryFiles } from "@tests/support/adapters/kiro-cli/kiroCliAdapter";

describe("kiro-cli stores", () => {
  test("folderInfo returns FileInfo for real directories and null for symlinks, files, or missing paths", async () => {
    const files = memoryFiles(() => NOW);
    const paths = v3Paths(v3IdOf(1));
    files.write(paths.header, v3Header(v3IdOf(1)));

    const info = await folderInfo(paths.folder, files.io);
    expect(info?.kind).toBe("directory");
    expect(sameFolder(info!, { ...info! })).toBe(true);
    expect(sameFolder(info!, { ...info!, mtimeMs: info!.mtimeMs + 1 })).toBe(false);
    expect(sameFolder(info!, { ...info!, ino: info!.ino + 1 })).toBe(false);

    expect(await folderInfo(paths.header, files.io)).toBeNull();
    expect(await folderInfo(`${KIRO_HOME}/missing`, files.io)).toBeNull();
    files.special(`${KIRO_HOME}/linked`);
    expect(await folderInfo(`${KIRO_HOME}/linked`, files.io)).toBeNull();
  });

  test("createStoreReader reports missing or unreadable sessions root", async () => {
    const files = memoryFiles(() => NOW);
    const dir = sessionsDir();
    const reader = createStoreReader(dir, files.io);

    expect(await reader.read(false)).toEqual({ state: "missing" });

    // A symlink at sessions/ is unreadable.
    files.special(dir);
    expect(await reader.read(false)).toEqual({ state: "unreadable" });

    // A plain file at sessions/ is unreadable.
    files.write(dir, "not a folder");
    expect(await reader.read(false)).toEqual({ state: "unreadable" });
  });

  test("createStoreReader finds V3 and V2 sessions, ignores non-matching entries, and deduplicates by id", async () => {
    const files = memoryFiles(() => NOW);
    const id1 = v3IdOf(1);
    const id2 = v3IdOf(2);
    const v2Id1 = uuidOf(10);
    const v2Id2 = uuidOf(11);

    const p1 = v3Paths(id1, KIRO_HOME, BUCKET);
    const p2 = v3Paths(id2, KIRO_HOME, BUCKET);
    files.write(p1.header, v3Header(id1));
    files.write(p2.header, v3Header(id2));
    // Non-session folder inside a V3 bucket is ignored.
    files.write(`${sessionsDir()}/${BUCKET}/not-a-session/session.json`, "{}");
    // Same V3 id in another bucket is deduplicated against the earlier sorted bucket.
    files.write(v3Paths(id1, KIRO_HOME, "zzzz-other-bucket").header, v3Header(id1));

    // V2 sessions: one with a lock, one without, plus ignored .history and folder entries.
    const v2p1 = v2Paths(v2Id1);
    const v2p2 = v2Paths(v2Id2);
    files.write(v2p1.header, v2Header(v2Id1));
    files.write(v2p1.lock, "{}");
    files.write(v2p2.header, v2Header(v2Id2));
    files.write(`${sessionsDir()}/${V2_BUCKET}/${v2Id1}.history`, "ignored");
    files.write(`${sessionsDir()}/${V2_BUCKET}/notes.json`, "ignored");

    const reader = createStoreReader(sessionsDir(), files.io);
    const first = await reader.read(false);
    expect(first).toEqual({
      state: "ok",
      partial: false,
      places: [
        {
          store: "v3",
          id: id1,
          folder: path.normalize(p1.folder),
          header: path.join(p1.folder, V3_HEADER),
          log: path.join(p1.folder, V3_LOG),
          lock: path.join(p1.folder, V3_LOCK),
        },
        {
          store: "v3",
          id: id2,
          folder: path.normalize(p2.folder),
          header: path.join(p2.folder, V3_HEADER),
          log: path.join(p2.folder, V3_LOG),
          lock: path.join(p2.folder, V3_LOCK),
        },
        {
          store: "v2",
          id: v2Id1,
          header: path.normalize(v2p1.header),
          log: path.normalize(v2p1.log),
          lock: path.normalize(v2p1.lock),
          lockListed: true,
        },
        {
          store: "v2",
          id: v2Id2,
          header: path.normalize(v2p2.header),
          log: path.normalize(v2p2.log),
          lock: path.normalize(v2p2.lock),
          lockListed: false,
        },
      ],
    });
  });

  test("createStoreReader caches listings until mtime changes, fresh is true, or forget is called", async () => {
    const files = memoryFiles(() => NOW);
    const id1 = v3IdOf(1);
    files.write(v3Paths(id1).header, v3Header(id1));

    let readdirCalls = 0;
    const countedIo = {
      ...files.io,
      readdir: async (target: string) => {
        readdirCalls += 1;
        return files.io.readdir(target);
      },
    };
    const reader = createStoreReader(sessionsDir(), countedIo);

    expect((await reader.read(false)).state).toBe("ok");
    expect(readdirCalls).toBe(2); // sessions/ + bucket

    // Unchanged mtime/ino does not re-read directories.
    expect((await reader.read(false)).state).toBe("ok");
    expect(readdirCalls).toBe(2);

    // fresh=true forces re-listing.
    expect((await reader.read(true)).state).toBe("ok");
    expect(readdirCalls).toBe(4);

    // forget() clears cached listings.
    reader.forget();
    expect((await reader.read(false)).state).toBe("ok");
    expect(readdirCalls).toBe(6);
  });

  test("createStoreReader marks partial when a bucket cannot be listed", async () => {
    const files = memoryFiles(() => NOW);
    const id1 = v3IdOf(1);
    files.write(v3Paths(id1, KIRO_HOME, BUCKET).header, v3Header(id1));
    files.write(v3Paths(v3IdOf(2), KIRO_HOME, "broken-bucket").header, v3Header(v3IdOf(2)));

    const brokenDir = path.join(sessionsDir(), "broken-bucket");
    const partialIo = {
      ...files.io,
      readdir: async (target: string) => {
        if (target === brokenDir) throw Object.assign(new Error("EACCES"), { code: "EACCES" });
        return files.io.readdir(target);
      },
    };
    const reader = createStoreReader(sessionsDir(), partialIo);
    const result = await reader.read(false);
    expect(result.state).toBe("ok");
    if (result.state === "ok") {
      expect(result.partial).toBe(true);
      expect(result.places.map((p) => p.id)).toEqual([id1]);
    }
  });
});
