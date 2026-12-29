import { createElement } from "react";
import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { useFocusFollowsRow } from "@dashboard/hooks/dom/useFocusFollowsRow";

interface RowItem {
  id: string;
  group: "waiting" | "working";
  slot?: string;
  hasStop?: boolean;
}

function List({ items }: { items: RowItem[] }) {
  const [ref, handlers] = useFocusFollowsRow<HTMLDivElement>("[data-row-id]", "data-row-id");
  const waiting = items.filter((item) => item.group === "waiting");
  const working = items.filter((item) => item.group === "working");
  const drawRow = (item: RowItem) =>
    createElement(
      "div",
      {
        key: `${item.group}-${item.slot ?? "row"}-${item.id}`,
        "data-row-id": item.id,
        "data-slot": item.slot ?? "session-row",
      },
      createElement(
        "button",
        {
          "data-part": "jump",
          "data-testid": `${item.group}-${item.slot ?? "row"}-${item.id}-jump`,
        },
        "Jump",
      ),
      item.hasStop
        ? createElement(
            "button",
            {
              "data-part": "stop",
              "data-testid": `${item.group}-${item.slot ?? "row"}-${item.id}-stop`,
            },
            "Stop",
          )
        : null,
    );

  return createElement(
    "div",
    null,
    createElement("button", { "data-testid": "outside" }, "Outside"),
    createElement(
      "div",
      { ref, ...handlers },
      createElement("section", { "data-group": "waiting" }, waiting.map(drawRow)),
      createElement("section", { "data-group": "working" }, working.map(drawRow)),
    ),
  );
}

test("follows focus to the same part when a row moves groups, and falls back to jump when that part disappears", async () => {
  const screen = await render(
    createElement(List, {
      items: [{ id: "s1", group: "waiting", hasStop: true }],
    }),
  );

  const stopBtn = screen.getByTestId("waiting-row-s1-stop").element() as HTMLButtonElement;
  stopBtn.focus();
  expect(document.activeElement).toBe(stopBtn);

  // Moving s1 from waiting to working keeps focus on s1's stop button.
  await screen.rerender(
    createElement(List, {
      items: [{ id: "s1", group: "working", hasStop: true }],
    }),
  );
  expect(document.activeElement).toBe(screen.getByTestId("working-row-s1-stop").element());

  // Moving back without the stop button falls back to jump.
  await screen.rerender(
    createElement(List, {
      items: [{ id: "s1", group: "waiting", hasStop: false }],
    }),
  );
  expect(document.activeElement).toBe(screen.getByTestId("waiting-row-s1-jump").element());
});

test("prefers the row with the matching data-slot when two rows share a key, and forgets focus moved outside", async () => {
  const screen = await render(
    createElement(List, {
      items: [
        { id: "s1", group: "waiting", slot: "hero" },
        { id: "s1", group: "waiting", slot: "card" },
      ],
    }),
  );

  const cardJump = screen.getByTestId("waiting-card-s1-jump").element() as HTMLButtonElement;
  cardJump.focus();
  expect(document.activeElement).toBe(cardJump);

  // Move both rows to working; focus follows the "card" slot rather than the first matching row.
  await screen.rerender(
    createElement(List, {
      items: [
        { id: "s1", group: "working", slot: "hero" },
        { id: "s1", group: "working", slot: "card" },
      ],
    }),
  );
  expect(document.activeElement).toBe(screen.getByTestId("working-card-s1-jump").element());

  // Moving focus outside the container forgets the tracked row.
  const outside = screen.getByTestId("outside").element() as HTMLButtonElement;
  outside.focus();
  expect(document.activeElement).toBe(outside);

  await screen.rerender(
    createElement(List, {
      items: [{ id: "s1", group: "waiting", slot: "card" }],
    }),
  );
  expect(document.activeElement).toBe(outside);
});
