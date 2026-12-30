import { describe, expect, test } from "vitest";

import { installMemoryStorage, MemoryStorage } from "@site-tour/host/memoryStorage";

describe("MemoryStorage", () => {
  test("supports Storage get, set, key, remove, clear, and fill operations", () => {
    const storage = new MemoryStorage();
    expect(storage.length).toBe(0);
    expect(storage.getItem("missing")).toBeNull();
    expect(storage.key(0)).toBeNull();

    storage.setItem("theme", "dark");
    storage.setItem("layout", "board");
    expect(storage.length).toBe(2);
    expect(storage.getItem("theme")).toBe("dark");
    expect(storage.key(0)).toBe("theme");
    expect(storage.key(1)).toBe("layout");
    expect(storage.key(2)).toBeNull();

    storage.removeItem("theme");
    expect(storage.length).toBe(1);
    expect(storage.getItem("theme")).toBeNull();

    storage.fill({ only: "one" });
    expect(storage.length).toBe(1);
    expect(storage.getItem("layout")).toBeNull();
    expect(storage.getItem("only")).toBe("one");

    storage.clear();
    expect(storage.length).toBe(0);
  });

  test("installMemoryStorage replaces localStorage on the target object with initial items", () => {
    const target = {} as Window;
    const installed = installMemoryStorage(target, { theme: "light" });
    expect(target.localStorage).toBe(installed);
    expect(target.localStorage.getItem("theme")).toBe("light");
  });
});
