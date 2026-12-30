import { afterEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { BoardCard } from "@dashboard/components/sessions/BoardCard";
import { makeSession } from "@tests/fixtures/session";

const NOW = Date.UTC(2026, 9, 1, 12, 30, 0);
const MINUTE = 60_000;

afterEach(() => {
  window.location.hash = "";
});

test("renders session name, remote badge, repository, project, branch, app, agent, status, and opens details on click", async () => {
  const session = makeSession({
    id: "codex:board-1",
    source: "codex",
    name: "checkout-flow",
    project: "storefront-checkout",
    cwd: "/Users/example/code/storefront-checkout",
    machine: "devbox",
    surface: "terminal",
    status: "working",
    statusSince: NOW - 8 * MINUTE,
    lastWriteAt: NOW - 6 * MINUTE,
    git: {
      branch: "fix/checkout",
      repository: { id: "repo-storefront", name: "storefront" },
    },
  });

  const screen = await render(
    <ul>
      <BoardCard session={session} now={NOW} agent='Codex' />
    </ul>,
  );

  const card = screen.container.querySelector('[data-slot="board-card"]') as HTMLElement;
  expect(card.getAttribute("data-session")).toBe("codex:board-1");
  expect(card.getAttribute("draggable")).toBe("false");
  expect(card.querySelector('[data-part="name"]')).toHaveTextContent("checkout-flow");
  expect(card.querySelector('[data-part="machine"]')).toHaveTextContent("devbox");
  expect(card.querySelector('[data-part="repository"]')).toHaveTextContent("storefront");
  expect(card.querySelector('[data-part="project"]')).toHaveTextContent("storefront-checkout");
  expect(card.querySelector('[data-part="branch"]')).toHaveTextContent("fix/checkout");
  expect(card.querySelector('[data-part="app"]')).toHaveTextContent("Terminal");
  expect(card.querySelector('[data-part="agent"]')).toHaveTextContent("Codex");
  expect(card.querySelector('[data-part="status"]')).toHaveTextContent("Working");
  expect(card.querySelector('[data-part="quiet"]')).toHaveTextContent("quiet for 6m");

  const link = card.querySelector('a[data-part="name"]') as HTMLAnchorElement;
  expect(link.getAttribute("href")).toBe("#overview/session/codex:board-1");
});

test("shows Process ended badge for orphaned sessions", async () => {
  const orphaned = makeSession({
    id: "claude-code:orphan-1",
    status: "working",
    alive: false,
    statusSince: NOW - MINUTE,
  });

  const screen = await render(
    <ul>
      <BoardCard session={orphaned} now={NOW} />
    </ul>,
  );
  expect(screen.container).toHaveTextContent("Process ended");
});
