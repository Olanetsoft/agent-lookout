import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { APP_MENU_BAR_PATH, APP_MENU_BAR_SETTING_PATH } from "@core/appMenuBar";
import { useMenuBarSetting } from "@dashboard/hooks/app/useMenuBarSetting";
import { setApiHost } from "@dashboard/lib/api/apiHost";

afterEach(() => {
  setApiHost();
});

test("reads menu bar status on mount and updates on setShown", async () => {
  let show = true;
  setApiHost(async (path, init) => {
    if (path === APP_MENU_BAR_PATH) {
      return new Response(JSON.stringify({ show }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_MENU_BAR_SETTING_PATH) {
      const body = JSON.parse(String(init?.body)) as { show: boolean };
      show = body.show;
      return new Response(JSON.stringify({ show }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  });

  const hook = await renderHook(() => useMenuBarSetting());
  await expect.poll(() => hook.result.current.reading).toEqual({ show: true });

  await hook.act(() => {
    hook.result.current.setShown(false);
  });
  await expect.poll(() => hook.result.current.reading).toEqual({ show: false });
  await hook.unmount();
});

test("reports unknown when initial menu bar read fails", async () => {
  setApiHost(async () => new Response("{}", { status: 500 }));
  const hook = await renderHook(() => useMenuBarSetting());
  await expect.poll(() => hook.result.current.reading).toBe("unknown");
  await hook.unmount();
});
