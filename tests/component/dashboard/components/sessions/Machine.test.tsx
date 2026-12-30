import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { Machine, OnMachine } from "@dashboard/components/sessions/Machine";

test("Machine renders a neutral badge with screen-reader prefix for remote sessions and nothing locally", async () => {
  const screen = await render(<Machine session={{ machine: undefined }} />);
  expect(screen.container.querySelector('[data-part="machine"]')).toBeNull();

  await screen.rerender(<Machine session={{ machine: "devbox" }} />);
  const badge = screen.container.querySelector('[data-part="machine"]') as HTMLElement;
  expect(badge).toHaveTextContent("on devbox");
});

test("OnMachine renders inline words when machine is set and nothing for null", async () => {
  const screen = await render(
    <p>
      checkout-flow
      <OnMachine machine={null} />
    </p>,
  );
  expect(screen.container.querySelector('[data-part="machine"]')).toBeNull();

  await screen.rerender(
    <p>
      checkout-flow
      <OnMachine machine='devbox' />
    </p>,
  );
  expect(screen.container.querySelector('[data-part="machine"]')).toHaveTextContent("on devbox");
});
