import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useTheme } from "@dashboard/hooks/shell/useTheme";
import { setThemePreference, THEME_STORAGE_KEY } from "@dashboard/lib/shell/theme";

afterEach(() => {
  localStorage.removeItem(THEME_STORAGE_KEY);
  setThemePreference("dark");
});

test("reads current theme state and updates via setPreference", async () => {
  setThemePreference("dark");
  const hook = await renderHook(() => useTheme());
  expect(hook.result.current.preference).toBe("dark");
  expect(hook.result.current.resolved).toBe("dark");

  await hook.act(() => {
    hook.result.current.setPreference("light");
  });
  expect(hook.result.current.preference).toBe("light");
  expect(hook.result.current.resolved).toBe("light");
  await hook.unmount();
});
