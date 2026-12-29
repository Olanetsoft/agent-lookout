import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { readAppVersion } from "@collector/version";

describe("readAppVersion", () => {
  test("reads the version string from package.json", () => {
    const raw = readFileSync(new URL("../../../package.json", import.meta.url), "utf8");
    const expected = (JSON.parse(raw) as { version: string }).version;
    expect(readAppVersion()).toBe(expected);
  });
});
