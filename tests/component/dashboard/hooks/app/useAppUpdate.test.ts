import { afterEach, expect, test } from "vitest";
import { renderHook } from "vitest-browser-react";

import {
  APP_UPDATE_CHECK_PATH,
  APP_UPDATE_INSTALL_PATH,
  APP_UPDATE_PATH,
  APP_UPDATE_SETTING_PATH,
  type AppUpdateStatus,
} from "@core/appUpdate";
import { useAppUpdate } from "@dashboard/hooks/app/useAppUpdate";
import { setApiHost } from "@dashboard/lib/api/apiHost";

const IDLE: AppUpdateStatus = {
  version: "0.2.33",
  automatic: true,
  lastCheckedAt: null,
  releasesUrl: "https://github.com/Olanetsoft/agent-lookout/releases",
  update: { phase: "idle" },
};

const READY: AppUpdateStatus = {
  version: "0.2.33",
  automatic: true,
  lastCheckedAt: 1_700_000_000_000,
  releasesUrl: "https://github.com/Olanetsoft/agent-lookout/releases",
  update: {
    phase: "ready",
    version: "0.2.34",
    notesUrl: "https://github.com/Olanetsoft/agent-lookout/releases/tag/v0.2.34",
  },
};

afterEach(() => {
  setApiHost();
});

test("reads status, transitions check -> ready, install -> installing, and toggles automatic updates", async () => {
  const asked: string[] = [];
  let status: AppUpdateStatus = IDLE;
  setApiHost(async (path, init) => {
    asked.push(`${init?.method ?? "GET"} ${path}`);
    if (path === APP_UPDATE_PATH) {
      return new Response(JSON.stringify(status), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_UPDATE_CHECK_PATH) {
      status = READY;
      return new Response(JSON.stringify(READY), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_UPDATE_SETTING_PATH) {
      const body = JSON.parse(String(init?.body)) as { automatic: boolean };
      status = { ...status, automatic: body.automatic };
      return new Response(JSON.stringify(status), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === APP_UPDATE_INSTALL_PATH) {
      const installing: AppUpdateStatus = {
        ...status,
        update: {
          phase: "installing",
          version: "0.2.34",
          notesUrl: "https://github.com/Olanetsoft/agent-lookout/releases/tag/v0.2.34",
        },
      };
      status = installing;
      return new Response(JSON.stringify(installing), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  });

  const hook = await renderHook(() => useAppUpdate());
  await expect.poll(() => hook.result.current.reading).toEqual(IDLE);

  await hook.act(() => {
    hook.result.current.check();
  });
  await expect.poll(() => hook.result.current.reading).toEqual(READY);

  await hook.act(() => {
    hook.result.current.setAutomatic(false);
  });
  await expect
    .poll(() => {
      const r = hook.result.current.reading;
      return r !== null && r !== "unknown" ? r.automatic : null;
    })
    .toBe(false);

  await hook.act(() => {
    hook.result.current.install();
  });
  await expect
    .poll(() => {
      const r = hook.result.current.reading;
      return r !== null && r !== "unknown" ? r.update.phase : null;
    })
    .toBe("installing");
  expect(asked).toContain(`POST ${APP_UPDATE_CHECK_PATH}`);
  expect(asked).toContain(`POST ${APP_UPDATE_SETTING_PATH}`);
  expect(asked).toContain(`POST ${APP_UPDATE_INSTALL_PATH}`);
  await hook.unmount();
});
