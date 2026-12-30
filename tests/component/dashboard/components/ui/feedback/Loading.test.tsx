import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { Loading } from "@dashboard/components/ui/feedback/Loading";

test("renders a status region with the waiting label and decorative spinner", async () => {
  const screen = await render(<Loading label='Reading sessions' />);
  const status = screen.getByRole("status");
  await expect.element(status).toHaveTextContent("Reading sessions");
  expect(status.element().getAttribute("data-slot")).toBe("loading");
  expect(status.element().querySelector('[aria-hidden="true"]')).not.toBeNull();
});
