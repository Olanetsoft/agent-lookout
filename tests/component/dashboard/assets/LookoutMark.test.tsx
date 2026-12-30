import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { LookoutMark } from "@dashboard/assets/LookoutMark";

test("draws an unlit hollow lamp by default and a lit amber lamp with glint when lit", async () => {
  const screen = await render(<LookoutMark />);
  const svg = screen.container.querySelector('[data-slot="lookout-mark"]') as SVGSVGElement;
  expect(svg.getAttribute("data-lit")).toBe("false");
  expect(svg.getAttribute("aria-hidden")).toBe("true");
  expect(svg.querySelector('[data-part="lamp"]')).not.toBeNull();
  expect(svg.querySelector('[data-part="glint"]')).toBeNull();

  await screen.rerender(<LookoutMark lit />);
  expect(svg.getAttribute("data-lit")).toBe("true");
  expect(svg.querySelector('[data-part="lamp"]')).not.toBeNull();
  expect(svg.querySelector('[data-part="glint"]')).not.toBeNull();
});
