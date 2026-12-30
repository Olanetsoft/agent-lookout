import { createElement, type MouseEvent as ReactMouseEvent } from "react";
import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { isStrayPress } from "@dashboard/lib/dom/strayPress";

test("never flags untrusted clicks or a first click on a control, and flags a quick second click onto a replacement control at the same spot", async () => {
  const strayFlags: boolean[] = [];

  const screen = await render(
    createElement(
      "div",
      { style: { position: "relative", width: "200px", height: "60px" } },
      createElement(
        "button",
        {
          "data-testid": "first",
          style: {
            position: "absolute",
            left: "10px",
            top: "10px",
            width: "100px",
            height: "36px",
          },
          onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
            strayFlags.push(isStrayPress(event.nativeEvent, event.currentTarget));
            // Remove first button so the replacement occupies the same coordinates.
            event.currentTarget.style.display = "none";
          },
        },
        "First",
      ),
      createElement(
        "button",
        {
          "data-testid": "second",
          style: {
            position: "absolute",
            left: "10px",
            top: "10px",
            width: "100px",
            height: "36px",
            zIndex: -1,
          },
          onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
            strayFlags.push(isStrayPress(event.nativeEvent, event.currentTarget));
          },
        },
        "Second",
      ),
    ),
  );

  const first = screen.getByTestId("first").element() as HTMLButtonElement;
  const second = screen.getByTestId("second").element() as HTMLButtonElement;

  // Synthetic (untrusted) click is never flagged as stray.
  expect(isStrayPress(new MouseEvent("click", { detail: 1 }), first)).toBe(false);

  // Real pointer click on first hides it; immediately clicking the same place hits second as stray.
  second.style.zIndex = "0";
  first.style.zIndex = "1";
  await userEvent.click(first);
  await userEvent.click(second);

  expect(strayFlags).toEqual([false, true]);
});
