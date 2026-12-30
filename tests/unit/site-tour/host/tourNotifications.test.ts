import { describe, expect, test, vi } from "vitest";

import { createTourNotifications } from "@site-tour/host/tourNotifications";

describe("createTourNotifications", () => {
  test("reports granted permission and notifies shown and gone listeners once per close", async () => {
    const host = createTourNotifications();
    expect(host.permission()).toBe("granted");
    expect(await host.requestPermission()).toBe("granted");

    const shown = vi.fn();
    const gone = vi.fn();
    const onClosed = vi.fn();
    host.onShown(shown);
    host.onGone(gone);

    const content = {
      tag: "wait-1",
      title: "checkout-flow needs you",
      body: "Waiting for permission",
    };
    const handle = host.show(content);
    expect(handle).not.toBeNull();
    handle!.onClosed(onClosed);
    expect(shown).toHaveBeenCalledWith(content);

    handle!.close();
    handle!.close(); // Second close is a no-op.
    expect(gone).toHaveBeenCalledOnce();
    expect(gone).toHaveBeenCalledWith("wait-1");
    expect(onClosed).toHaveBeenCalledOnce();
  });
});
