import { afterEach, expect, test, vi } from "vitest";

import {
  AUTOMATION_NOTE_STORAGE_KEY,
  automationNoteDue,
  automationNoteSaid,
} from "@dashboard/lib/api/automationNote";

afterEach(() => {
  localStorage.removeItem(AUTOMATION_NOTE_STORAGE_KEY);
  vi.restoreAllMocks();
});

test("automationNoteDue is true until automationNoteSaid records that terminal app", () => {
  expect(automationNoteDue("Terminal")).toBe(true);
  expect(automationNoteDue("iTerm2")).toBe(true);

  automationNoteSaid("Terminal");
  expect(automationNoteDue("Terminal")).toBe(false);
  expect(automationNoteDue("iTerm2")).toBe(true);
  expect(localStorage.getItem(AUTOMATION_NOTE_STORAGE_KEY)).toBe("Terminal");

  automationNoteSaid("iTerm2");
  expect(automationNoteDue("iTerm2")).toBe(false);
  expect(localStorage.getItem(AUTOMATION_NOTE_STORAGE_KEY)).toBe("Terminal,iTerm2");
});

test("ignores unknown entries in storage and handles blocked storage reads", () => {
  localStorage.setItem(AUTOMATION_NOTE_STORAGE_KEY, "UnknownApp,Terminal");
  expect(automationNoteDue("Terminal")).toBe(false);
  expect(automationNoteDue("iTerm2")).toBe(true);

  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Blocked", "SecurityError");
  });
  expect(automationNoteDue("Terminal")).toBe(true);
});

test("falls back to in-memory tracking for the current page when storage writes fail", async () => {
  vi.resetModules();
  const fresh = await import("@dashboard/lib/api/automationNote");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Blocked", "SecurityError");
  });

  expect(fresh.automationNoteDue("iTerm2")).toBe(true);
  fresh.automationNoteSaid("iTerm2");
  expect(fresh.automationNoteDue("iTerm2")).toBe(false);
  expect(fresh.automationNoteDue("Terminal")).toBe(true);
});
