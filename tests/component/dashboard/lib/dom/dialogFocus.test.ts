import { createElement, type KeyboardEvent } from "react";
import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { wrapTab } from "@dashboard/lib/dom/dialogFocus";

function tabEvent(
  dialog: HTMLElement,
  overrides: Partial<KeyboardEvent<HTMLElement>> = {},
): { event: KeyboardEvent<HTMLElement>; prevented: () => boolean } {
  let defaultPrevented = overrides.defaultPrevented ?? false;
  const event = {
    key: "Tab",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    get defaultPrevented() {
      return defaultPrevented;
    },
    currentTarget: dialog,
    preventDefault() {
      defaultPrevented = true;
    },
    ...overrides,
  } as unknown as KeyboardEvent<HTMLElement>;
  return { event, prevented: () => defaultPrevented };
}

test("Tab wraps from last visible control to first, and Shift+Tab wraps from first, title, or dialog to last", async () => {
  const screen = await render(
    createElement(
      "div",
      { "data-testid": "dialog", tabIndex: -1 },
      createElement("h2", { "data-testid": "title", tabIndex: -1 }, "Settings"),
      createElement("button", { disabled: true }, "Disabled"),
      createElement("input", { type: "hidden", value: "skip" }),
      createElement("input", { "data-testid": "first", defaultValue: "hello" }),
      createElement("button", { "data-testid": "middle" }, "Middle"),
      createElement(
        "div",
        { style: { display: "none" } },
        createElement("button", null, "Hidden subtree"),
      ),
      createElement("button", { style: { visibility: "hidden" } }, "Invisible"),
      createElement("button", { "data-testid": "last" }, "Last"),
      createElement("button", { hidden: true }, "Hidden attr"),
    ),
  );

  const dialog = screen.getByTestId("dialog").element() as HTMLElement;
  const title = screen.getByTestId("title").element() as HTMLElement;
  const first = screen.getByTestId("first").element() as HTMLInputElement;
  const middle = screen.getByTestId("middle").element() as HTMLElement;
  const last = screen.getByTestId("last").element() as HTMLElement;

  // Tab on last wraps to first input and selects its text.
  last.focus();
  const forward = tabEvent(dialog);
  wrapTab(forward.event);
  expect(forward.prevented()).toBe(true);
  expect(document.activeElement).toBe(first);
  expect(first.selectionStart).toBe(0);
  expect(first.selectionEnd).toBe(5);

  // Shift+Tab on first wraps to last.
  const backFromFirst = tabEvent(dialog, { shiftKey: true });
  wrapTab(backFromFirst.event);
  expect(backFromFirst.prevented()).toBe(true);
  expect(document.activeElement).toBe(last);

  // Shift+Tab on title (tabIndex -1 before first control) wraps to last.
  title.focus();
  const backFromTitle = tabEvent(dialog, { shiftKey: true });
  wrapTab(backFromTitle.event);
  expect(backFromTitle.prevented()).toBe(true);
  expect(document.activeElement).toBe(last);

  // Shift+Tab on the dialog container itself wraps to last.
  dialog.focus();
  const backFromDialog = tabEvent(dialog, { shiftKey: true });
  wrapTab(backFromDialog.event);
  expect(backFromDialog.prevented()).toBe(true);
  expect(document.activeElement).toBe(last);

  // Tab or Shift+Tab on middle control is left to the browser.
  middle.focus();
  const midTab = tabEvent(dialog);
  wrapTab(midTab.event);
  expect(midTab.prevented()).toBe(false);
  expect(document.activeElement).toBe(middle);

  const midShiftTab = tabEvent(dialog, { shiftKey: true });
  wrapTab(midShiftTab.event);
  expect(midShiftTab.prevented()).toBe(false);
  expect(document.activeElement).toBe(middle);
});

test("ignores non-Tab keys, modified Tab, defaultPrevented events, and focus outside the dialog", async () => {
  const screen = await render(
    createElement(
      "div",
      null,
      createElement("button", { "data-testid": "outside" }, "Outside"),
      createElement(
        "div",
        { "data-testid": "dialog", tabIndex: -1 },
        createElement("button", { "data-testid": "only" }, "Only"),
      ),
    ),
  );
  const dialog = screen.getByTestId("dialog").element() as HTMLElement;
  const outside = screen.getByTestId("outside").element() as HTMLElement;
  const only = screen.getByTestId("only").element() as HTMLElement;

  only.focus();
  for (const overrides of [
    { key: "Enter" },
    { altKey: true },
    { ctrlKey: true },
    { metaKey: true },
    { defaultPrevented: true },
  ]) {
    const { event, prevented } = tabEvent(dialog, overrides);
    wrapTab(event);
    expect(prevented()).toBe(Boolean(overrides.defaultPrevented));
  }

  // With only one focusable control, Tab prevents default and keeps focus on it.
  const single = tabEvent(dialog);
  wrapTab(single.event);
  expect(single.prevented()).toBe(true);
  expect(document.activeElement).toBe(only);

  // Focus outside the dialog is untouched.
  outside.focus();
  const out = tabEvent(dialog);
  wrapTab(out.event);
  expect(out.prevented()).toBe(false);
  expect(document.activeElement).toBe(outside);
});
