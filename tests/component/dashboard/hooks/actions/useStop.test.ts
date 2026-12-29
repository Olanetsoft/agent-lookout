import { createElement } from "react";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import { useStop } from "@dashboard/hooks/actions/useStop";
import type { StopOutcome } from "@dashboard/lib/stop/stopRequest";

function Harness({
  sessionId = "claude-code:1",
  open = true,
  stopKey = "key-1",
  request,
  onStopped,
}: {
  sessionId?: string;
  open?: boolean;
  stopKey?: string;
  request: (sessionId: string, key: string) => Promise<StopOutcome>;
  onStopped?: () => void;
}) {
  const { step, ask, cancel, confirm, ids } = useStop(sessionId, {
    open,
    stopKey,
    request,
    onStopped,
  });
  return createElement(
    "div",
    null,
    createElement("div", { "data-testid": "step" }, JSON.stringify(step)),
    createElement("button", { id: ids.stop, "data-testid": "stop", onClick: ask }, "Stop"),
    step.kind === "confirming"
      ? createElement(
          "div",
          null,
          createElement(
            "button",
            { id: ids.cancel, "data-testid": "cancel", onClick: cancel },
            "Cancel",
          ),
          createElement("button", { "data-testid": "confirm", onClick: confirm }, "Stop session"),
        )
      : null,
    step.kind === "answered"
      ? createElement(
          "p",
          { id: ids.outcome, tabIndex: -1, "data-testid": "outcome" },
          step.outcome,
        )
      : null,
  );
}

test("asks first with focus on Cancel, returns focus to Stop on Cancel, and confirms with the key from ask", async () => {
  let finish!: (outcome: StopOutcome) => void;
  const request = vi.fn(
    () =>
      new Promise<StopOutcome>((resolve) => {
        finish = resolve;
      }),
  );
  const onStopped = vi.fn();
  const screen = await render(createElement(Harness, { request, onStopped, stopKey: "key-a" }));

  // Ask moves to confirming and focuses Cancel.
  (screen.getByTestId("stop").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "confirming", busy: false });
  expect(document.activeElement).toBe(screen.getByTestId("cancel").element());

  // Cancel returns to idle and focuses Stop.
  (screen.getByTestId("cancel").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "idle" });
  expect(document.activeElement).toBe(screen.getByTestId("stop").element());

  // Ask captures key-a; even if stopKey prop changes before confirm, key-a is sent.
  (screen.getByTestId("stop").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "confirming", busy: false });
  await screen.rerender(createElement(Harness, { request, onStopped, stopKey: "key-b" }));

  (screen.getByTestId("confirm").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "confirming", busy: true });

  // Duplicate confirm or cancel while busy does nothing.
  (screen.getByTestId("confirm").element() as HTMLButtonElement).click();
  (screen.getByTestId("cancel").element() as HTMLButtonElement).click();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("claude-code:1", "key-a");

  finish("stopped");
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? "").kind)
    .toBe("answered");
  expect(JSON.parse(screen.getByTestId("step").element().textContent ?? "").outcome).toBe(
    "stopped",
  );
  expect(onStopped).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(screen.getByTestId("outcome").element());
});

test("closing details resets non-busy state and suppresses outcome if closed while busy", async () => {
  let finish!: (outcome: StopOutcome) => void;
  const request = vi.fn(
    () =>
      new Promise<StopOutcome>((resolve) => {
        finish = resolve;
      }),
  );
  const onStopped = vi.fn();
  const screen = await render(createElement(Harness, { open: true, request, onStopped }));

  // Closing while confirming (not busy) returns to idle at once.
  (screen.getByTestId("stop").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? "").kind)
    .toBe("confirming");
  await screen.rerender(createElement(Harness, { open: false, request, onStopped }));
  expect(JSON.parse(screen.getByTestId("step").element().textContent ?? "")).toEqual({
    kind: "idle",
  });

  // Closing while busy keeps busy until finished, then returns to idle rather than answered.
  await screen.rerender(createElement(Harness, { open: true, request, onStopped }));
  (screen.getByTestId("stop").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? "").kind)
    .toBe("confirming");
  (screen.getByTestId("confirm").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "confirming", busy: true });

  await screen.rerender(createElement(Harness, { open: false, request, onStopped }));
  expect(JSON.parse(screen.getByTestId("step").element().textContent ?? "")).toEqual({
    kind: "confirming",
    busy: true,
  });

  finish("stopped");
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "idle" });
  expect(onStopped).toHaveBeenCalledOnce();
});
