import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import {
  APP_NOTIFICATIONS_PATH,
  APP_NOTIFICATIONS_TEST_PATH,
} from "@core/notices/appNotifications";
import { useNotificationTest } from "@dashboard/hooks/app/useNotificationTest";
import { setApiHost } from "@dashboard/lib/api/apiHost";

afterEach(() => {
  setApiHost();
});

test("asks nothing outside the Mac app, and tracks lastRefusal and test outcomes inside it", async () => {
  const asked: string[] = [];
  let testReply: unknown = { outcome: "shown" };
  setApiHost(async (path) => {
    asked.push(path);
    if (path === APP_NOTIFICATIONS_PATH) {
      return new Response(JSON.stringify({ lastRefusal: "Notifications are turned off." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_NOTIFICATIONS_TEST_PATH) {
      return new Response(JSON.stringify(testReply), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  });

  // In browser (inApp=false), nothing is requested.
  const outside = await renderHook(() => useNotificationTest(false));
  await outside.act(() => {
    outside.result.current.send();
  });
  expect(asked).toEqual([]);
  await outside.unmount();

  // In app, reads lastRefusal, clears it when a test is shown, and sets it on refusal.
  const inside = await renderHook(() => useNotificationTest(true));
  await expect.poll(() => inside.result.current.lastRefusal).toBe("Notifications are turned off.");

  await inside.act(() => {
    inside.result.current.send();
  });
  await expect.poll(() => inside.result.current.step.kind).toBe("answered");
  expect(inside.result.current.lastRefusal).toBeNull();

  testReply = { outcome: "refused", reason: "Denied in System Settings." };
  await inside.act(() => {
    inside.result.current.send();
  });
  await expect.poll(() => inside.result.current.lastRefusal).toBe("Denied in System Settings.");
  await inside.unmount();
});
