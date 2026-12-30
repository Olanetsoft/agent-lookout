import { afterEach, expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { SessionRow } from "@dashboard/components/sessions/SessionRow";
import { makeSession } from "@tests/fixtures/session";

const NOW = Date.UTC(2026, 9, 1, 12, 30, 0);
const MINUTE = 60_000;

afterEach(() => {
  window.location.hash = "";
});

test("renders full table columns in wide layout and stacks metadata in narrow layout", async () => {
  const session = makeSession({
    id: "claude-code:row-1",
    source: "claude-code",
    name: "billing-webhooks",
    project: "platform-api",
    cwd: "/Users/example/code/platform-api",
    surface: "terminal",
    status: "working",
    statusSince: NOW - 15 * MINUTE,
    lastWriteAt: NOW - 10 * MINUTE,
    git: { branch: "feat/webhooks" },
    jump: { kind: "tmux", place: "main:0.1" },
  });

  const screen = await render(
    <table>
      <tbody>
        <SessionRow session={session} now={NOW} actionColumn agent='Claude Code' />
      </tbody>
    </table>,
  );

  const row = screen.container.querySelector('[data-slot="session-row"]') as HTMLElement;
  expect(row.getAttribute("data-session")).toBe("claude-code:row-1");
  expect(row.querySelector('[data-part="name"]')).toHaveTextContent("billing-webhooks");
  expect(row.querySelector('[data-part="agent"]')).toHaveTextContent("Claude Code");
  expect(row.querySelector('[data-part="project"]')).toHaveTextContent("platform-api");
  expect(row.querySelector('[data-part="branch"]')).toHaveTextContent("feat/webhooks");
  expect(row.querySelector('[data-part="app"]')).toHaveTextContent("Terminal");
  expect(row.querySelector('[data-part="status"]')).toHaveTextContent("Working");
  expect(row.querySelector('[data-part="quiet"]')).toHaveTextContent("quiet for 10m");
  expect(screen.getByRole("button", { name: /Jump/i }).element()).toBeInTheDocument();

  // Switching to narrow moves status and action into the name cell; dropping optional columns leaves one cell.
  await screen.rerender(
    <table>
      <tbody>
        <SessionRow
          session={session}
          now={NOW}
          actionColumn={false}
          narrow
          folderColumn={false}
          appColumn={false}
          agent='Claude Code'
        />
      </tbody>
    </table>,
  );
  expect(row.querySelectorAll("td")).toHaveLength(1);
  expect(row).toHaveTextContent("billing-webhooks");
  expect(row).toHaveTextContent("Claude Code");
  expect(row).toHaveTextContent("Working");
  expect(screen.getByRole("button", { name: /Jump/i }).element()).toBeInTheDocument();
});

test("shows Resume button for a finished Claude Code session", async () => {
  const finished = makeSession({
    id: "claude-code:00000000-0000-4000-8000-000000000001",
    source: "claude-code",
    status: "finished",
    alive: false,
    cwd: "/Users/example/code/demo",
    statusSince: NOW - 5 * MINUTE,
  });

  const screen = await render(
    <table>
      <tbody>
        <SessionRow session={finished} now={NOW} actionColumn />
      </tbody>
    </table>,
  );
  expect(screen.getByRole("button", { name: /Resume/i }).element()).toBeInTheDocument();
});
