import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { renderHook } from "vitest-browser-react";

import { NARROW, useMediaQuery, useNarrow } from "@dashboard/hooks/dom/useMediaQuery";

test("updates when the viewport crosses the narrow breakpoint", async () => {
  await page.viewport(1024, 700);
  const hook = await renderHook(() => ({
    narrow: useNarrow(),
    matches: useMediaQuery(NARROW),
  }));
  expect(hook.result.current).toEqual({ narrow: false, matches: false });

  await page.viewport(640, 700);
  await expect.poll(() => hook.result.current).toEqual({ narrow: true, matches: true });

  await page.viewport(900, 700);
  await expect.poll(() => hook.result.current).toEqual({ narrow: false, matches: false });
  await hook.unmount();
});
