import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { PERMISSION_RULES_PATH, SETTINGS_PATH, type SettingsResponse } from "@core/api";
import type { PermissionRule } from "@core/permission-rules/permissionRules";
import { DEFAULT_TIME_RULES } from "@core/time-rules/timeRules";
import {
  RULES_NOT_ANSWERED,
  usePermissionRules,
} from "@dashboard/hooks/settings/usePermissionRules";
import { setApiHost } from "@dashboard/lib/api/apiHost";

const RULE_ONE: PermissionRule = {
  id: "rule-1",
  decision: "allow",
  tool: "Read",
};

const SETTINGS: SettingsResponse = {
  timeRules: DEFAULT_TIME_RULES,
  file: "~/.agent-lookout/settings.json",
  problem: null,
  permissionRules: [],
  permissionRulesProblem: null,
  ruleAnswers: [],
  ruleAnswersSince: 1_700_000_000_000,
};

afterEach(() => {
  setApiHost();
  vi.restoreAllMocks();
});

test("reads settings on mount, applies successful rule changes, and records list vs form refusals", async () => {
  let postReply: () => Response = () =>
    new Response(JSON.stringify({ ok: true, permissionRules: [RULE_ONE] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  setApiHost(async (path, init) => {
    if (path === SETTINGS_PATH) {
      return new Response(JSON.stringify(SETTINGS), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (path === PERMISSION_RULES_PATH && init?.method === "POST") {
      return postReply();
    }
    return new Response("{}", { status: 404 });
  });

  const hook = await renderHook(() => usePermissionRules());
  await expect.poll(() => hook.result.current.reading).toEqual(SETTINGS);
  expect(hook.result.current.refused).toBeNull();

  // Adding a rule updates reading and clears refused.
  const added = await hook.result.current.change(
    { add: { decision: "allow", tool: "Read" } },
    "form",
  );
  expect(added).toEqual({ taken: true });
  await expect
    .poll(() => {
      const r = hook.result.current.reading;
      return r !== null && r !== "unknown" ? r.permissionRules : null;
    })
    .toEqual([RULE_ONE]);

  // Refusal from form returns problem without setting card-level refused.
  postReply = () =>
    new Response(JSON.stringify({ ok: false, reason: "duplicate", error: "Already listed." }), {
      status: 409,
      headers: { "Content-Type": "application/json" },
    });
  const dup = await hook.result.current.change(
    { add: { decision: "allow", tool: "Read" } },
    "form",
  );
  expect(dup).toEqual({ taken: false, problem: "Already listed." });
  expect(hook.result.current.refused).toBeNull();

  // Refusal from list sets card-level refused, using fallback text when server omits error.
  postReply = () => new Response("not json", { status: 500 });
  const failed = await hook.result.current.change({ remove: { id: "rule-1" } }, "list");
  expect(failed).toEqual({ taken: false, problem: RULES_NOT_ANSWERED });
  await expect.poll(() => hook.result.current.refused).toBe(RULES_NOT_ANSWERED);

  await hook.unmount();
});

test("reports unknown when initial settings read fails", async () => {
  setApiHost(async () => new Response("{}", { status: 500 }));
  const hook = await renderHook(() => usePermissionRules());
  await expect.poll(() => hook.result.current.reading).toBe("unknown");
  await hook.unmount();
});
