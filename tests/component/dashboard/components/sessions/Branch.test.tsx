import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { Branch } from "@dashboard/components/sessions/Branch";

test("renders a branch name, a detached commit in mono, or nothing when both are absent", async () => {
  const screen = await render(
    <div>
      <Branch git={{ branch: "checkout-flow" }} />
    </div>,
  );
  expect(screen.container.querySelector('[data-part="branch"]')).toHaveTextContent("checkout-flow");
  expect(screen.container).toHaveTextContent("on branch checkout-flow");

  await screen.rerender(
    <div>
      <Branch git={{ branch: "checkout-flow" }} inSentence />
    </div>,
  );
  expect(screen.container).toHaveTextContent("on branch checkout-flow");
  expect(screen.container.querySelector(".sr-only")).toHaveTextContent("branch");

  await screen.rerender(
    <div>
      <Branch git={{ commit: "3f9a2c1" }} inSentence />
    </div>,
  );
  expect(screen.container.querySelector('[data-part="commit"]')).toHaveTextContent("3f9a2c1");
  expect(screen.container).toHaveTextContent("at commit 3f9a2c1");

  await screen.rerender(
    <div>
      <Branch git={{}} />
    </div>,
  );
  expect(screen.container.textContent).toBe("");
});
