import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import {
  APP_KEEP_AWAKE_PATH,
  APP_KEEP_AWAKE_SETTING_PATH,
  type KeepAwakeStatus,
} from "@core/keep-awake/appKeepAwake";
import { useKeepAwakeSetting } from "@dashboard/hooks/app/useKeepAwakeSetting";
import { setApiHost } from "@dashboard/lib/api/apiHost";

afterEach(() => {
  setApiHost();
});

test("reads keep-awake status, updates on setOn, and re-reads when snapshotAt changes", async () => {
  let state: KeepAwakeStatus = { on: false, holding: false, failed: false };
  let gets = 0;
  setApiHost(async (path, init) => {
    if (path === APP_KEEP_AWAKE_PATH) {
      gets += 1;
      return new Response(JSON.stringify(state), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_KEEP_AWAKE_SETTING_PATH) {
      const body = JSON.parse(String(init?.body)) as { on: boolean };
      state = { on: body.on, holding: body.on, failed: false };
      return new Response(JSON.stringify(state), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  });

  const hook = await renderHook((props) => useKeepAwakeSetting(props!.at), {
    initialProps: { at: 1_000 as number | null },
  });
  await expect
    .poll(() => hook.result.current.reading)
    .toEqual({
      on: false,
      holding: false,
      failed: false,
    });

  await hook.act(() => {
    hook.result.current.setOn(true);
  });
  await expect
    .poll(() => hook.result.current.reading)
    .toEqual({
      on: true,
      holding: true,
      failed: false,
    });

  await hook.rerender({ at: 2_000 });
  await expect.poll(() => gets).toBe(2);
  await hook.unmount();
});

test("reports unknown when initial read fails", async () => {
  setApiHost(async () => new Response("{}", { status: 500 }));
  const hook = await renderHook(() => useKeepAwakeSetting(null));
  await expect.poll(() => hook.result.current.reading).toBe("unknown");
  await hook.unmount();
});
