import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { Duration, QuietFor } from "@dashboard/components/sessions/StatusTime";

const NOW = Date.UTC(2026, 9, 1, 12, 30, 0);
const MINUTE = 60_000;

test("Duration formats active durations, ended ago phrases, missing times, and omits answered sessions", async () => {
  const screen = await render(
    <Duration
      session={{ status: "working", statusSince: NOW - 12 * MINUTE }}
      now={NOW}
      quiet={false}
    />,
  );
  expect(screen.container.querySelector('[data-part="duration"]')).toHaveTextContent(
    "for 12 minutes12m",
  );

  await screen.rerender(
    <Duration session={{ status: "finished", statusSince: NOW - 120 * MINUTE }} now={NOW} quiet />,
  );
  expect(screen.container.querySelector('[data-part="duration"]')).toHaveTextContent(
    "2 hours ago2h 00m ago",
  );

  await screen.rerender(
    <Duration session={{ status: "working", statusSince: null }} now={NOW} quiet={false} />,
  );
  expect(screen.container.querySelector('[data-part="duration"]')).toHaveTextContent(
    "time not reported–",
  );

  await screen.rerender(
    <Duration
      session={{ status: "needs-you", statusSince: NOW - MINUTE, answered: true }}
      now={NOW}
      quiet={false}
    />,
  );
  expect(screen.container.querySelector('[data-part="duration"]')).toBeNull();
});

test("QuietFor shows only for working sessions quiet for 5 minutes or more", async () => {
  const screen = await render(
    <QuietFor session={{ status: "working", lastWriteAt: NOW - 2 * MINUTE }} now={NOW} />,
  );
  expect(screen.container.querySelector('[data-part="quiet"]')).toBeNull();

  await screen.rerender(
    <QuietFor session={{ status: "working", lastWriteAt: NOW - 12 * MINUTE }} now={NOW} />,
  );
  expect(screen.container.querySelector('[data-part="quiet"]')).toHaveTextContent("quiet for 12m");

  await screen.rerender(
    <QuietFor session={{ status: "idle", lastWriteAt: NOW - 12 * MINUTE }} now={NOW} />,
  );
  expect(screen.container.querySelector('[data-part="quiet"]')).toBeNull();
});
