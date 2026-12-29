import { expect, test } from "vitest";

import { APP_HOST, APP_ORIGIN, APP_PROTOCOL, APP_SCHEME, APP_START_URL } from "@core/appAddress";

test("the Mac app address parts assemble into one consistent origin and start URL", () => {
  expect(APP_SCHEME).toBe("agent-lookout");
  expect(APP_HOST).toBe("app");
  expect(APP_PROTOCOL).toBe(`${APP_SCHEME}:`);
  expect(APP_ORIGIN).toBe(`${APP_SCHEME}://${APP_HOST}`);
  expect(APP_START_URL).toBe(`${APP_ORIGIN}/`);

  const parsed = new URL(APP_START_URL);
  expect(parsed.protocol).toBe(APP_PROTOCOL);
  expect(parsed.hostname).toBe(APP_HOST);
  expect(parsed.pathname).toBe("/");
});
