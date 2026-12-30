import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import { TestSend } from "@dashboard/components/settings/TestSend";
import type { TestSendOutcome } from "@dashboard/lib/phone/testSend";

const NOW = Date.UTC(2026, 9, 1, 14, 2, 0);

test("shows sending state, ignores duplicate presses while sending, and displays sent time", async () => {
  let finish!: (outcome: TestSendOutcome) => void;
  const request = vi.fn(
    () =>
      new Promise<TestSendOutcome>((resolve) => {
        finish = resolve;
      }),
  );

  const screen = await render(<TestSend channel='ntfy' now={NOW} request={request} />);
  const button = screen.getByRole("button", { name: "Send a test" });
  const status = screen.getByRole("status");

  await button.click();
  await expect.element(button).toHaveAttribute("aria-disabled", "true");
  await expect.element(status).toHaveTextContent("Sending a test…");

  (button.element() as HTMLButtonElement).click();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("ntfy");

  finish({ ok: true, at: NOW });
  await expect.element(status).toHaveTextContent("Test sent at");
});

test("shows a failure callout with reason when test send fails", async () => {
  const request = vi.fn(async (): Promise<TestSendOutcome> => ({
    ok: false,
    reason: "not-sent",
    error: "The server returned 502.",
    limitedUntil: null,
  }));

  const screen = await render(<TestSend channel='pushover' now={NOW} request={request} />);
  await screen.getByRole("button", { name: "Send a test" }).click();

  await expect
    .element(screen.getByText("The test was not sent", { exact: true }))
    .toBeInTheDocument();
  expect(screen.container).toHaveTextContent("The server returned 502.");
});
