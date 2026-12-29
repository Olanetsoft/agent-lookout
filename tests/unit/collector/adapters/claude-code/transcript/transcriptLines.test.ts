import { describe, expect, test } from "vitest";

import {
  blocksOf,
  isRecord,
  linesOf,
  nonEmpty,
} from "@collector/adapters/claude-code/transcript/transcriptLines";

describe("transcriptLines", () => {
  test("isRecord accepts plain objects and rejects null, arrays, and primitives", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
    for (const value of [null, undefined, [], [1], "text", 42, true]) {
      expect(isRecord(value), String(value)).toBe(false);
    }
  });

  test("nonEmpty returns non-blank strings as-is and null for blank or non-string values", () => {
    expect(nonEmpty("hello")).toBe("hello");
    expect(nonEmpty("  padded  ")).toBe("  padded  ");
    for (const value of ["", "   ", "\n\t", null, undefined, 0, {}]) {
      expect(nonEmpty(value), String(value)).toBeNull();
    }
  });

  test("blocksOf returns only object entries from message.content", () => {
    expect(blocksOf({})).toEqual([]);
    expect(blocksOf({ message: null })).toEqual([]);
    expect(blocksOf({ message: { content: "plain text" } })).toEqual([]);
    expect(
      blocksOf({
        message: {
          content: [
            { type: "text", text: "hi" },
            "skip-string",
            null,
            ["skip-array"],
            { type: "tool_use", name: "Bash" },
          ],
        },
      }),
    ).toEqual([
      { type: "text", text: "hi" },
      { type: "tool_use", name: "Bash" },
    ]);
  });

  test("linesOf parses JSON object lines and drops a partial leading line when not fromStart", () => {
    const tail = [
      '{"type":"first"}',
      "",
      "   ",
      "not json at all",
      "[1, 2, 3]",
      '"just a string"',
      "null",
      '{"type":"second","ok":true}',
    ].join("\n");

    expect(linesOf(tail, true)).toEqual([{ type: "first" }, { type: "second", ok: true }]);
    expect(linesOf(tail, false)).toEqual([{ type: "second", ok: true }]);
    expect(linesOf('{"truncated":', false)).toEqual([]);
  });
});
