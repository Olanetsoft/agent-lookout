import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useDocumentTitle } from "@dashboard/hooks/shell/useDocumentTitle";

afterEach(() => {
  document.title = "";
});

test("prefixes the tab title with the waiting count when positive and resets on zero or unmount", async () => {
  const hook = await renderHook((props) => useDocumentTitle(props!.count), {
    initialProps: { count: 0 },
  });
  expect(document.title).toBe("Agent Lookout");

  await hook.rerender({ count: 3 });
  expect(document.title).toBe("(3) Agent Lookout");

  await hook.rerender({ count: 0 });
  expect(document.title).toBe("Agent Lookout");

  await hook.rerender({ count: 1 });
  expect(document.title).toBe("(1) Agent Lookout");

  await hook.unmount();
  expect(document.title).toBe("Agent Lookout");
});
