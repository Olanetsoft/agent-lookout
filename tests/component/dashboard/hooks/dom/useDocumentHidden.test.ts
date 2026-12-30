import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useDocumentHidden } from "@dashboard/hooks/dom/useDocumentHidden";

afterEach(() => {
  delete (document as { hidden?: boolean }).hidden;
});

test("tracks document.hidden across visibilitychange events", async () => {
  let hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });

  const hook = await renderHook(() => useDocumentHidden());
  expect(hook.result.current).toBe(false);

  await hook.act(() => {
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(hook.result.current).toBe(true);

  await hook.act(() => {
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(hook.result.current).toBe(false);
  await hook.unmount();
});
