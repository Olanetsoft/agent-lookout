import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useNotificationSetting } from "@dashboard/hooks/notifications/useNotificationSetting";
import { setNotificationHost } from "@dashboard/lib/notifications/notificationHost";
import {
  NOTIFICATION_EVENTS_STORAGE_KEY,
  NOTIFICATIONS_STORAGE_KEY,
  turnOffNotifications,
} from "@dashboard/lib/notifications/notificationSetting";

afterEach(() => {
  turnOffNotifications();
  localStorage.removeItem(NOTIFICATIONS_STORAGE_KEY);
  localStorage.removeItem(NOTIFICATION_EVENTS_STORAGE_KEY);
  setNotificationHost();
});

test("exposes notification choice and updates on turnOn, chooseEvent, and turnOff", async () => {
  setNotificationHost({
    permission: () => "granted",
    requestPermission: async () => "granted",
    show: () => ({ close() {}, onClosed() {} }),
  });

  const hook = await renderHook(() => useNotificationSetting());
  expect(hook.result.current.choice).toBe("off");

  await hook.act(() => {
    hook.result.current.turnOn();
  });
  await expect.poll(() => hook.result.current.choice).toBe("on");

  await hook.act(() => {
    hook.result.current.chooseEvent("finished", true);
  });
  expect(hook.result.current.events).toContain("finished");

  await hook.act(() => {
    hook.result.current.turnOff();
  });
  expect(hook.result.current.choice).toBe("off");
  await hook.unmount();
});
