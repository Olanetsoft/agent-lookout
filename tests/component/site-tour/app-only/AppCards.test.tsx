import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { KeepAwakeCard, MenuBarCard, UpdatesCard } from "@site-tour/app-only/AppCards";

test("renders nothing for all three Mac-app-only Settings cards in the site tour", async () => {
  const screen = await render(
    <div>
      <MenuBarCard />
      <KeepAwakeCard />
      <UpdatesCard />
    </div>,
  );
  expect(screen.container.textContent).toBe("");
  expect(screen.container.firstElementChild?.children).toHaveLength(0);
});
