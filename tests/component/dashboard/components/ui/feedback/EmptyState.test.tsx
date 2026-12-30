import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { EmptyState } from "@dashboard/components/ui/feedback/EmptyState";

test("renders title, optional body, optional visual, and compact padding", async () => {
  const screen = await render(
    <EmptyState title='No sessions yet' visual={<span data-testid='art'>mark</span>}>
      <p>Start a session in Claude Code or Codex.</p>
    </EmptyState>,
  );

  const root = screen.container.querySelector('[data-slot="empty-state"]') as HTMLElement;
  expect(root).toHaveTextContent("No sessions yet");
  expect(root).toHaveTextContent("Start a session in Claude Code or Codex.");
  expect(screen.getByTestId("art").element()).toBeInTheDocument();
  expect(root.className).toContain("py-14");

  await screen.rerender(<EmptyState title='Quiet' compact />);
  expect(root).toHaveTextContent("Quiet");
  expect(root.className).toContain("py-8");
  expect(screen.container.querySelector('[data-testid="art"]')).toBeNull();
});
