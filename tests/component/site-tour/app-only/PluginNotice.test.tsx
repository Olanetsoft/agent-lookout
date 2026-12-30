import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { PluginNotice } from "@site-tour/app-only/PluginNotice";

test("renders nothing for the Mac-app-only PluginNotice in the site tour", async () => {
  const screen = await render(<PluginNotice />);
  expect(screen.container.textContent).toBe("");
  expect(screen.container.children).toHaveLength(0);
});
