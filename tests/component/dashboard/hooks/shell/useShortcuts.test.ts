import { expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useShortcuts } from "@dashboard/hooks/shell/useShortcuts";
import type { Shortcut } from "@dashboard/lib/shell/shortcuts";

test("dispatches recognised shortcuts and prevents default only when onShortcut takes them", async () => {
  const taken: Shortcut[] = [];
  const handler = vi.fn((shortcut: Shortcut) => {
    taken.push(shortcut);
    return shortcut === "search";
  });
  const hook = await renderHook(() => useShortcuts(handler));

  // "/" triggers search and is taken -> preventDefault called.
  const search = new KeyboardEvent("keydown", { key: "/", cancelable: true });
  document.dispatchEvent(search);
  expect(search.defaultPrevented).toBe(true);
  expect(taken).toEqual(["search"]);

  // "?" triggers shortcuts but handler returns false -> not prevented.
  const shortcuts = new KeyboardEvent("keydown", { key: "?", cancelable: true });
  document.dispatchEvent(shortcuts);
  expect(shortcuts.defaultPrevented).toBe(false);
  expect(taken).toEqual(["search", "shortcuts"]);

  // Repeated, composing, and already-prevented events are ignored.
  const repeat = new KeyboardEvent("keydown", { key: "/", repeat: true, cancelable: true });
  document.dispatchEvent(repeat);
  expect(repeat.defaultPrevented).toBe(false);

  const prevented = new KeyboardEvent("keydown", { key: "/", cancelable: true });
  prevented.preventDefault();
  document.dispatchEvent(prevented);
  expect(handler).toHaveBeenCalledTimes(2);

  // Typing inside a text field suppresses bare-key shortcuts.
  const input = document.createElement("input");
  document.body.append(input);
  try {
    const insideInput = new KeyboardEvent("keydown", {
      key: "/",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(insideInput);
    expect(insideInput.defaultPrevented).toBe(false);
    expect(handler).toHaveBeenCalledTimes(2);
  } finally {
    input.remove();
  }

  await hook.unmount();
  // Unmounting removes the listener.
  const afterUnmount = new KeyboardEvent("keydown", { key: "/", cancelable: true });
  document.dispatchEvent(afterUnmount);
  expect(afterUnmount.defaultPrevented).toBe(false);
  expect(handler).toHaveBeenCalledTimes(2);
});
