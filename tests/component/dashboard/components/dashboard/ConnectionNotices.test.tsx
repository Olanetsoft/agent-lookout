import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import {
  ProblemAdvice,
  StaleNotice,
  Unreachable,
  VersionNotice,
} from "@dashboard/components/dashboard/ConnectionNotices";

const NOW = Date.UTC(2026, 9, 1, 12, 5, 0);

test("StaleNotice displays last seen time and calls onRetry when Try now is pressed", async () => {
  const onRetry = vi.fn();
  const screen = await render(<StaleNotice lastOkAt={NOW - 30_000} now={NOW} onRetry={onRetry} />);
  expect(screen.container).toHaveTextContent("Agent Lookout has stopped updating");
  await screen.getByRole("button", { name: "Try now" }).click();
  expect(onRetry).toHaveBeenCalledOnce();
});

test("VersionNotice reports the page version and the running server version", async () => {
  const screen = await render(<VersionNotice running='9.9.9' />);
  const notice = screen.container.querySelector('[data-slot="version-notice"]') as HTMLElement;
  expect(notice).toHaveTextContent("Reload this page");
  expect(notice).toHaveTextContent("v9.9.9");
});

test("ProblemAdvice and Unreachable tailor guidance to the failure kind and offer retry", async () => {
  const onRetry = vi.fn();
  const screen = await render(
    <Unreachable problem='Server returned 500.' kind='error-status' onRetry={onRetry} />,
  );
  const card = screen.container.querySelector('[data-slot="unreachable"]') as HTMLElement;
  expect(card.getAttribute("data-kind")).toBe("error-status");
  expect(card).toHaveTextContent("Server returned 500.");
  expect(card).toHaveTextContent("Restart Agent Lookout in your terminal");
  await screen.getByRole("button", { name: "Try now" }).click();
  expect(onRetry).toHaveBeenCalledOnce();

  await screen.rerender(<ProblemAdvice kind='not-data' />);
  expect(screen.container).toHaveTextContent("npm start");

  await screen.rerender(<ProblemAdvice kind={null} />);
  expect(screen.container).toHaveTextContent("still running in your terminal");
});
