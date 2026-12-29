import { describe, expect, test } from "vitest";

import {
  DEFAULT_AFTER_SECONDS,
  LOCAL_HOSTS,
  SettingProblem,
  readAfter,
  readAsking,
  readEvents,
  valueOf,
} from "@collector/outbound/outboundSettings";

describe("outboundSettings", () => {
  test("LOCAL_HOSTS contains loopback hosts only", () => {
    expect(LOCAL_HOSTS.has("127.0.0.1")).toBe(true);
    expect(LOCAL_HOSTS.has("localhost")).toBe(true);
    expect(LOCAL_HOSTS.has("0.0.0.0")).toBe(false);
  });

  test("valueOf trims values and treats empty or missing entries as undefined", () => {
    expect(valueOf({ FOO: "  bar  " }, "FOO")).toBe("bar");
    expect(valueOf({ FOO: "   " }, "FOO")).toBeUndefined();
    expect(valueOf({ FOO: "" }, "FOO")).toBeUndefined();
    expect(valueOf({}, "FOO")).toBeUndefined();
  });

  test("readAfter parses whole seconds up to one day and rejects invalid values", () => {
    expect(readAfter("WAIT_AFTER", undefined)).toBe(DEFAULT_AFTER_SECONDS * 1_000);
    expect(readAfter("WAIT_AFTER", "0")).toBe(0);
    expect(readAfter("WAIT_AFTER", "45")).toBe(45_000);
    expect(readAfter("WAIT_AFTER", "86400")).toBe(86_400_000);

    for (const bad of ["", "-1", "1.5", "86401", "1000000", "abc", "60s"]) {
      expect(() => readAfter("WAIT_AFTER", bad), bad).toThrow(SettingProblem);
      expect(() => readAfter("WAIT_AFTER", bad), bad).toThrow(/WAIT_AFTER/);
      if (bad !== "") {
        expect(() => readAfter("WAIT_AFTER", bad), bad).not.toThrow(bad);
      }
    }
  });

  test("readEvents defaults to needs-you, parses lists, and rejects unknown or empty lists", () => {
    expect(readEvents("EVENTS", undefined)).toEqual(["needs-you"]);
    expect(readEvents("EVENTS", "needs-you,finished")).toEqual(["needs-you", "finished"]);
    expect(readEvents("EVENTS", " failed , ended ")).toEqual(["failed", "ended"]);

    for (const bad of ["", " , ", "bogus", "needs-you,bogus"]) {
      expect(() => readEvents("EVENTS", bad), bad).toThrow(SettingProblem);
      expect(() => readEvents("EVENTS", bad), bad).toThrow(/EVENTS/);
    }
  });

  test("readAsking defaults off, accepts on/off case-insensitively, and rejects anything else", () => {
    expect(readAsking("ASKING", undefined)).toBe(false);
    expect(readAsking("ASKING", "on")).toBe(true);
    expect(readAsking("ASKING", "ON")).toBe(true);
    expect(readAsking("ASKING", "off")).toBe(false);
    expect(readAsking("ASKING", "Off")).toBe(false);

    for (const bad of ["", "true", "false", "1", "yes", "on "]) {
      expect(() => readAsking("ASKING", bad), bad).toThrow(SettingProblem);
      expect(() => readAsking("ASKING", bad), bad).toThrow("ASKING must be on or off.");
    }
  });
});
