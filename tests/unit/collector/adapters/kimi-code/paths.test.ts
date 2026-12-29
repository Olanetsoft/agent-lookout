import path from "node:path";
import { describe, expect, test } from "vitest";

import {
  isFolderName,
  isReachedByRealFolders,
  SESSIONS_DIR,
  STATE_FILE,
  stateFilePath,
  stateFolderIsReal,
  WIRE_FILE,
  WIRE_FOLDERS,
  wireFilePath,
  wireFolderIsReal,
} from "@collector/adapters/kimi-code/paths";
import { memoryFiles } from "@tests/support/adapters/codexAdapter";

const HOME = "/Users/example/.kimi-code";
const PLACE = { bucket: "bucket-01", id: "session_abc.1" };

describe("kimi-code paths", () => {
  test("isFolderName allows safe single folder names and rejects traversal or invalid values", () => {
    for (const good of ["a", "bucket-01", "session_1.2", "A".repeat(200)]) {
      expect(isFolderName(good), good).toBe(true);
    }
    for (const bad of [
      "",
      ".",
      "..",
      ".hidden",
      "-dash",
      "_under",
      "a/b",
      "a\\b",
      "space name",
      "A".repeat(201),
      null,
      42,
    ]) {
      expect(isFolderName(bad), String(bad)).toBe(false);
    }
  });

  test("stateFilePath and wireFilePath build expected nested paths", () => {
    expect(stateFilePath(HOME, PLACE)).toBe(
      path.join(HOME, SESSIONS_DIR, PLACE.bucket, PLACE.id, STATE_FILE),
    );
    expect(wireFilePath(HOME, PLACE)).toBe(
      path.join(HOME, SESSIONS_DIR, PLACE.bucket, PLACE.id, ...WIRE_FOLDERS, WIRE_FILE),
    );
  });

  test("isReachedByRealFolders checks every folder along the path and rejects links or files", async () => {
    const files = memoryFiles(() => 1_700_000_000_000);
    files.write(wireFilePath(HOME, PLACE), "{}\n");
    files.write(stateFilePath(HOME, PLACE), "{}");

    expect(await stateFolderIsReal(HOME, PLACE, files.io)).toBe(true);
    expect(await wireFolderIsReal(HOME, PLACE, files.io)).toBe(true);
    expect(await isReachedByRealFolders(HOME, [], files.io)).toBe(true);

    // Turning an intermediate folder into a symlink stops traversal.
    const agentsDir = path.join(HOME, SESSIONS_DIR, PLACE.bucket, PLACE.id, "agents");
    files.special(agentsDir);
    expect(await wireFolderIsReal(HOME, PLACE, files.io)).toBe(false);
    expect(await stateFolderIsReal(HOME, PLACE, files.io)).toBe(true);

    // Turning the bucket into a symlink stops stateFolderIsReal too.
    files.special(path.join(HOME, SESSIONS_DIR, PLACE.bucket));
    expect(await stateFolderIsReal(HOME, PLACE, files.io)).toBe(false);

    // A missing folder rejects rather than returning false.
    await expect(
      stateFolderIsReal(HOME, { bucket: "missing-bucket", id: "sess" }, files.io),
    ).rejects.toThrow();
  });
});
