import { createElement } from "react";
import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { useElementWidth } from "@dashboard/hooks/dom/useElementWidth";

function Box({ width }: { width: number }) {
  const [ref, measured] = useElementWidth<HTMLDivElement>();
  return createElement(
    "div",
    { ref, "data-testid": "box", style: { width: `${width}px`, height: "20px" } },
    String(measured),
  );
}

test("measures element width in whole pixels and updates on resize", async () => {
  const screen = await render(createElement(Box, { width: 240 }));
  await expect.poll(() => screen.getByTestId("box").element().textContent).toBe("240");

  await screen.rerender(createElement(Box, { width: 380 }));
  await expect.poll(() => screen.getByTestId("box").element().textContent).toBe("380");
});
