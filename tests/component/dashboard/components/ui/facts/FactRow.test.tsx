import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import { FactList, FactRow } from "@dashboard/components/ui/facts/FactRow";

test("a row is its label at the left and its value at the right, on one line", async () => {
  const screen = await render(
    <div style={{ width: 300 }}>
      <FactList>
        <FactRow label='Registry read'>every 2 seconds</FactRow>
      </FactList>
    </div>,
  );
  // The row is measured once its fonts are in, which on Windows can be after the first layout.
  await document.fonts.ready;
  const row = screen.container.querySelector('[data-slot="fact-row"]') as HTMLElement;
  const [label, value] = [row.querySelector("dt"), row.querySelector("dd")] as HTMLElement[];

  expect(row.querySelectorAll("dd")).toHaveLength(1);
  expect(label?.getBoundingClientRect().top).toBe(value?.getBoundingClientRect().top);
  expect(value?.getBoundingClientRect().right).toBe(row.getBoundingClientRect().right);
});

test("a note is a line of its own under the pair, across the whole row, in the caption size", async () => {
  const note = "Only background jobs. Any other session leaves the list when it ends.";
  const screen = await render(
    <div style={{ width: 240 }}>
      <FactList>
        <FactRow label='Finished' note={note}>
          Partly
        </FactRow>
      </FactList>
    </div>,
  );
  // The row is measured once its fonts are in, which on Windows can be after the first layout.
  await document.fonts.ready;
  const row = screen.container.querySelector('[data-slot="fact-row"]') as HTMLElement;
  const [label, value, said] = [...row.children] as HTMLElement[];

  expect([label?.tagName, value?.tagName, said?.tagName]).toEqual(["DT", "DD", "DD"]);
  expect(said?.textContent).toBe(note);
  // The pair keeps its two sides.
  expect(label?.getBoundingClientRect().top).toBe(value?.getBoundingClientRect().top);
  expect(value?.getBoundingClientRect().right).toBe(row.getBoundingClientRect().right);
  // The note starts under both, at the row's left, and takes its whole width.
  const box = (said as HTMLElement).getBoundingClientRect();
  expect(box.top).toBeGreaterThanOrEqual((label as HTMLElement).getBoundingClientRect().bottom);
  expect(box.left).toBe(row.getBoundingClientRect().left);
  expect(box.width).toBe(row.getBoundingClientRect().width);
  expect(getComputedStyle(said as HTMLElement).fontSize).toBe("12px");
  expect(getComputedStyle(said as HTMLElement).textAlign).toBe("start");
});

test("a literal string that does not fit beside its label takes a line of its own under it, at the right", async () => {
  const screen = await render(
    <div style={{ width: 240 }}>
      <FactList>
        <FactRow label='Version' mono>
          v0.2.4
        </FactRow>
        <FactRow label='Registry folder' mono>
          /tmp/example-home/sessions
        </FactRow>
      </FactList>
    </div>,
  );
  await document.fonts.ready;
  const [short, long] = [...screen.container.querySelectorAll('[data-slot="fact-row"]')].map(
    (row) =>
      [row, row.querySelector("dt"), row.querySelector("dd")].map((element) =>
        (element as HTMLElement).getBoundingClientRect(),
      ),
  ) as DOMRect[][];

  // One that fits stays on the label's line, on its baseline.
  const [shortRow, shortLabel, shortValue] = short as DOMRect[];
  expect(shortValue?.top).toBeLessThan((shortLabel as DOMRect).bottom);
  expect(shortValue?.right).toBe(shortRow?.right);
  // One that does not goes under the label, 4px down, and still keeps to the right.
  const [longRow, longLabel, longValue] = long as DOMRect[];
  expect(longValue?.top).toBe((longLabel as DOMRect).bottom + 4);
  expect(longValue?.right).toBe(longRow?.right);
  expect(longValue?.width).toBeLessThanOrEqual((longRow as DOMRect).width);
  // Given as a string, it breaks as a literal does: after a slash, never at a hyphen.
  const value = screen.container.querySelectorAll("dd")[1] as HTMLElement;
  expect(value.querySelector('[data-slot="literal"]')?.textContent).toBe(
    "/tmp/example-home/sessions",
  );
});

test("with a note, a literal string that does not fit beside its label still takes a line of its own under it, and the note goes under that", async () => {
  const note = "This page is from v0.2.32, not the version running. Reload it.";
  const screen = await render(
    <div style={{ width: 100 }}>
      <FactList>
        <FactRow label='Version' mono note={note}>
          v0.2.33
        </FactRow>
      </FactList>
    </div>,
  );
  await document.fonts.ready;
  const row = screen.container.querySelector('[data-slot="fact-row"]') as HTMLElement;
  const [label, value, said] = [...row.children].map((part) => part.getBoundingClientRect());
  const words = document.createRange();
  words.selectNodeContents(row.children[1] as HTMLElement);
  const box = row.getBoundingClientRect();

  // Under the label, 4px down, at the right, and whole inside the row.
  expect(value?.top).toBe((label as DOMRect).bottom + 4);
  expect(value?.right).toBe(box.right);
  expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(box.right);
  // The note 4px under it, at the row's left, across its whole width.
  expect(said?.top).toBe((value as DOMRect).bottom + 4);
  expect(said?.left).toBe(box.left);
  expect(said?.width).toBe(box.width);
  expect(row.children[2]?.textContent).toBe(note);
});
