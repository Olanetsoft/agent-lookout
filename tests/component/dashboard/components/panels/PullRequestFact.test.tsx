import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { PullRequestFact } from "@dashboard/components/panels/PullRequestFact";
import { FactList } from "@dashboard/components/ui/facts/FactRow";

test("renders pull request number, title link opening in a new tab, and check summary", async () => {
  const screen = await render(
    <FactList>
      <PullRequestFact
        pullRequest={{
          number: 42,
          title: "Improve sidebar focus handling",
          state: "open",
          url: "https://github.com/example/demo/pull/42",
          checks: { state: "failing", failing: 1, pending: 0, passing: 3 },
        }}
      />
    </FactList>,
  );

  const link = screen.container.querySelector('a[data-part="pull-request"]') as HTMLAnchorElement;
  expect(link.getAttribute("href")).toBe("https://github.com/example/demo/pull/42");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noreferrer noopener");
  expect(link).toHaveTextContent("#42 Improve sidebar focus handling");

  const state = screen.container.querySelector('[data-part="pull-request-state"]') as HTMLElement;
  expect(state).toHaveTextContent("Open");
  expect(state).toHaveTextContent("1 check failing");
  expect(state).toHaveTextContent("3 passing");
});
