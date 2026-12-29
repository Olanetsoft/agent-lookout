import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { SETTINGS_PATH, TIME_RULES_PATH, type SettingsResponse } from "@core/api";
import { DEFAULT_TIME_RULES, type TimeRules } from "@core/time-rules/timeRules";
import {
  NOT_ANSWERED,
  useTimeRules,
  type RulesInForce,
} from "@dashboard/hooks/settings/useTimeRules";
import { setApiHost } from "@dashboard/lib/api/apiHost";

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

test("reads settings, saves changes, skips no-op updates, and follows newer snapshot rules", async () => {
  const saved: TimeRules[] = [];
  let postReply: (rules: TimeRules) => Response = (rules) =>
    new Response(JSON.stringify({ ok: true, timeRules: rules }), {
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
    if (path === TIME_RULES_PATH && init?.method === "POST") {
      const parsed = JSON.parse(String(init.body)) as TimeRules;
      saved.push(parsed);
      return postReply(parsed);
    }
    return new Response("{}", { status: 404 });
  });

  const onChanged = vi.fn();
  const hook = await renderHook((props) => useTimeRules(onChanged, props?.inForce), {
    initialProps: { inForce: null as RulesInForce | null },
  });

  await expect.poll(() => hook.result.current.reading).toEqual(SETTINGS);

  // No-op change sends nothing.
  await hook.act(() => {
    hook.result.current.change((rules) => ({ ...rules }));
  });
  expect(saved).toHaveLength(0);

  // Valid change saves and calls onChanged.
  await hook.act(() => {
    hook.result.current.change((rules) => ({ ...rules, idle: { on: true, hours: 4 } }));
  });
  await expect.poll(() => onChanged.mock.calls.length).toBe(1);
  expect(saved).toHaveLength(1);
  expect(hook.result.current.refused).toBeNull();
  const afterSave = hook.result.current.reading;
  expect(
    afterSave !== null && afterSave !== "unknown" ? afterSave.timeRules.idle.hours : null,
  ).toBe(4);

  // A snapshot generated after the save updates the displayed rules.
  const externalRules: TimeRules = { ...DEFAULT_TIME_RULES, idle: { on: true, hours: 8 } };
  await hook.rerender({
    inForce: { timeRules: externalRules, generatedAt: Date.now() + 60_000 },
  });
  await expect
    .poll(() => {
      const r = hook.result.current.reading;
      return r !== null && r !== "unknown" ? r.timeRules.idle.hours : null;
    })
    .toBe(8);

  // A refusal sets refused with server error or fallback NOT_ANSWERED.
  postReply = () => new Response("not json", { status: 500 });
  await hook.act(() => {
    hook.result.current.change((rules) => ({ ...rules, idle: { on: true, hours: 12 } }));
  });
  await expect.poll(() => hook.result.current.refused).toBe(NOT_ANSWERED);

  await hook.unmount();
});
