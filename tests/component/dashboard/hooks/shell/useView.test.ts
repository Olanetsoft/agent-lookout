import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useSessionAddress, useView } from "@dashboard/hooks/shell/useView";

afterEach(() => {
  window.location.hash = "";
});

test("useView and useSessionAddress follow hashchange updates", async () => {
  window.location.hash = "";
  const viewHook = await renderHook(() => useView());
  const sessionHook = await renderHook(() => useSessionAddress());

  expect(viewHook.result.current).toBe("overview");
  expect(sessionHook.result.current).toBeNull();

  await viewHook.act(() => {
    window.location.hash = "#sources";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(viewHook.result.current).toBe("sources");
  expect(sessionHook.result.current).toBeNull();

  await sessionHook.act(() => {
    window.location.hash = "#overview/session/claude-code:sess-1";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(viewHook.result.current).toBe("overview");
  expect(sessionHook.result.current).toBe("claude-code:sess-1");

  await viewHook.unmount();
  await sessionHook.unmount();
});
