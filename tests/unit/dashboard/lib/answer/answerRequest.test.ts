import { afterEach, expect, test, vi } from "vitest";

import { ACTION_HEADER, ANSWER_ACTION } from "@core/api";
import {
  ANSWER_REQUEST_TIMEOUT_MS,
  requestAnswer,
  type AnswerOutcome,
} from "@dashboard/lib/answer/answerRequest";
import { setApiHost, type ApiHost } from "@dashboard/lib/api/apiHost";

afterEach(() => {
  setApiHost();
  vi.restoreAllMocks();
});

const SESSION = "claude-code:00000000-0000-4000-8000-000000000001";
const REQUEST = "req-0001";

function answering(status: number, body: unknown) {
  const host = vi.fn<ApiHost>(
    async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  setApiHost(host);
  return host;
}

test("requestAnswer sends one POST naming the session, request, and decision", async () => {
  const host = answering(200, { ok: true, decision: "allow" });
  const timeout = vi.spyOn(AbortSignal, "timeout");

  expect(await requestAnswer(SESSION, REQUEST, "allow")).toBe("allowed");
  const [path, init] = host.mock.calls[0] ?? [];
  expect(path).toBe("/api/permission/answer");
  expect(init?.method).toBe("POST");
  expect(init?.body).toBe(
    JSON.stringify({ sessionId: SESSION, requestId: REQUEST, decision: "allow" }),
  );
  const headers = new Headers(init?.headers);
  expect(headers.get("Content-Type")).toBe("application/json");
  expect(headers.get(ACTION_HEADER)).toBe(ANSWER_ACTION);
  expect(timeout).toHaveBeenCalledWith(ANSWER_REQUEST_TIMEOUT_MS);
});

test.each<[number, unknown, AnswerOutcome]>([
  [200, { ok: true, decision: "allow" }, "allowed"],
  [200, { ok: true, decision: "deny" }, "denied"],
  [200, { ok: true, decision: "other" }, "failed"],
  [200, { ok: false, decision: "allow" }, "failed"],
  [200, [], "failed"],
  [404, { reason: "no-ask" }, "no-ask"],
  [403, { reason: "not-allowable" }, "not-allowable"],
  [410, { reason: "gone" }, "gone"],
  [429, { reason: "too-soon" }, "too-soon"],
  [500, { reason: "failed" }, "failed"],
  [500, { reason: "unexpected-reason" }, "failed"],
  [200, "not-json", "no-answer"],
])("response %i with %j maps to %s", async (status, body, outcome) => {
  answering(status, body);
  expect(await requestAnswer(SESSION, REQUEST, "deny")).toBe(outcome);
});

test("network failure returns no-answer without rejecting", async () => {
  setApiHost(async () => {
    throw new TypeError("Failed to fetch");
  });
  expect(await requestAnswer(SESSION, REQUEST, "allow", 250)).toBe("no-answer");
});
