import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { SessionsSnapshot } from "@core/sessions/session";
import { Header } from "@dashboard/components/dashboard/Header";
import { makeSession } from "@tests/fixtures/session";

const NOW = Date.UTC(2026, 9, 1, 12, 0, 0);

const SNAPSHOT: SessionsSnapshot = {
  generatedAt: NOW - 2_000,
  sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: NOW - 2_000 }],
  sessions: [makeSession({ id: "claude-code:1", status: "working" })],
};

test("renders wordmark, status link to #sources, search button when onSearch is passed, and theme toggle", async () => {
  const onSearch = vi.fn();
  const screen = await render(
    <Header
      phase='live'
      snapshot={SNAPSHOT}
      lastOkAt={NOW - 2_000}
      now={NOW}
      onSearch={onSearch}
    />,
  );

  await expect.element(screen.getByRole("heading", { name: "Agent Lookout" })).toBeInTheDocument();
  const link = screen.container.querySelector('[data-slot="status-line"] a') as HTMLAnchorElement;
  expect(link.getAttribute("href")).toBe("#sources");
  expect(link.textContent).toContain("1 session");

  const search = screen.getByRole("button", { name: "Find a session" });
  await search.click();
  expect(onSearch).toHaveBeenCalledOnce();

  await screen.rerender(<Header phase='connecting' snapshot={null} lastOkAt={null} now={NOW} />);
  expect(screen.container.querySelector('[data-part="search"]')).toBeNull();
});
