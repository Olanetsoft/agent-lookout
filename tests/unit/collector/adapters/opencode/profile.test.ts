import path from "node:path";
import { describe, expect, test } from "vitest";

import {
  databaseFor,
  dataFolderFor,
  DEFAULT_DATA_HOME,
  type ProfilePaths,
} from "@collector/adapters/opencode/profile";

const HOME = path.resolve("/Users/example");

const BASE_PROFILE: ProfilePaths = {
  homeEnv: "AGENT_LOOKOUT_DEMO_HOME",
  dbEnv: "DEMO_DB",
  folder: "demo-agent",
  databaseFile: "demo.db",
};

const WITH_OWN_HOME: ProfilePaths = {
  ...BASE_PROFILE,
  ownHome: { env: "DEMO_HOME", folder: "data" },
};

describe("opencode profile path resolution", () => {
  test("dataFolderFor falls back to ~/.local/share/<folder> when no env overrides are set", () => {
    expect(dataFolderFor(BASE_PROFILE, {}, HOME)).toBe(
      path.resolve(HOME, ...DEFAULT_DATA_HOME, "demo-agent"),
    );
  });

  test("dataFolderFor uses absolute XDG_DATA_HOME and ignores relative XDG_DATA_HOME", () => {
    const xdg = path.resolve("/custom/xdg");
    expect(dataFolderFor(BASE_PROFILE, { XDG_DATA_HOME: xdg }, HOME)).toBe(
      path.resolve(xdg, "demo-agent"),
    );
    expect(dataFolderFor(BASE_PROFILE, { XDG_DATA_HOME: "relative/xdg" }, HOME)).toBe(
      path.resolve(HOME, ...DEFAULT_DATA_HOME, "demo-agent"),
    );
  });

  test("dataFolderFor prefers homeEnv over ownHome and XDG_DATA_HOME, and requires ownHome to be absolute", () => {
    const override = path.resolve("/override/home");
    const own = path.resolve("/own/home");
    const xdg = path.resolve("/custom/xdg");

    expect(
      dataFolderFor(
        WITH_OWN_HOME,
        { AGENT_LOOKOUT_DEMO_HOME: `  ${override}  `, DEMO_HOME: own, XDG_DATA_HOME: xdg },
        HOME,
      ),
    ).toBe(override);

    expect(dataFolderFor(WITH_OWN_HOME, { DEMO_HOME: own, XDG_DATA_HOME: xdg }, HOME)).toBe(
      path.resolve(own, "data"),
    );

    // Relative ownHome is ignored and falls through to XDG_DATA_HOME.
    expect(
      dataFolderFor(WITH_OWN_HOME, { DEMO_HOME: "relative/home", XDG_DATA_HOME: xdg }, HOME),
    ).toBe(path.resolve(xdg, "demo-agent"));

    // Blank homeEnv falls through.
    expect(
      dataFolderFor(WITH_OWN_HOME, { AGENT_LOOKOUT_DEMO_HOME: "   ", DEMO_HOME: own }, HOME),
    ).toBe(path.resolve(own, "data"));
  });

  test("databaseFor resolves default, relative, absolute, in-memory, and homeEnv-overridden databases", () => {
    const defaultFolder = path.resolve(HOME, ...DEFAULT_DATA_HOME, "demo-agent");

    expect(databaseFor(BASE_PROFILE, {}, HOME)).toBe(path.join(defaultFolder, "demo.db"));
    expect(databaseFor(BASE_PROFILE, { DEMO_DB: ":memory:" }, HOME)).toBeNull();
    expect(databaseFor(BASE_PROFILE, { DEMO_DB: "sub/custom.db" }, HOME)).toBe(
      path.join(defaultFolder, "sub/custom.db"),
    );

    const absDb = path.resolve("/var/tmp/other.db");
    expect(databaseFor(BASE_PROFILE, { DEMO_DB: absDb }, HOME)).toBe(absDb);

    // homeEnv always takes precedence over dbEnv (even :memory:).
    const override = path.resolve("/override/home");
    expect(
      databaseFor(BASE_PROFILE, { AGENT_LOOKOUT_DEMO_HOME: override, DEMO_DB: ":memory:" }, HOME),
    ).toBe(path.join(override, "demo.db"));
  });
});
