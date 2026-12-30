import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useSessionsLayout } from "@dashboard/hooks/shell/useSessionsLayout";
import { SESSIONS_LAYOUT_STORAGE_KEY } from "@dashboard/lib/shell/sessionsLayout";

afterEach(() => {
  localStorage.removeItem(SESSIONS_LAYOUT_STORAGE_KEY);
  window.history.replaceState(null, "", window.location.pathname);
});

test("persists chosen layout to URL and storage and syncs on popstate", async () => {
  const hook = await renderHook(() => useSessionsLayout());
  expect(hook.result.current[0]).toBe("list");

  await hook.act(() => {
    hook.result.current[1]("board");
  });
  expect(hook.result.current[0]).toBe("board");
  expect(localStorage.getItem(SESSIONS_LAYOUT_STORAGE_KEY)).toBe("board");
  expect(new URLSearchParams(window.location.search).get("layout")).toBe("board");

  await hook.act(() => {
    window.history.replaceState(null, "", `${window.location.pathname}?layout=repositories`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(hook.result.current[0]).toBe("repositories");
  await hook.unmount();
});
