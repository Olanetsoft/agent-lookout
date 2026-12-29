import { createElement } from "react";
import { expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { AnswerDecision, Session } from "@core/sessions/session";
import { useAnswer } from "@dashboard/hooks/actions/useAnswer";
import type { AnswerOutcome } from "@dashboard/lib/answer/answerRequest";
import { makeSession } from "@tests/fixtures/session";

const ASK = {
  requestId: "req-1",
  tool: "Bash",
  command: "npm test",
  allow: true,
  until: 1_700_000_060_000,
};

function Harness({
  session,
  request,
  onAnswered,
  settleMs = 0,
}: {
  session: Pick<Session, "id" | "ask" | "statusSince">;
  request: (id: string, reqId: string, decision: AnswerDecision) => Promise<AnswerOutcome>;
  onAnswered?: () => void;
  settleMs?: number;
}) {
  const { step, press, settling, buttonsId, outcomeId } = useAnswer(session, {
    request,
    onAnswered,
    settleMs,
  });
  return createElement(
    "div",
    null,
    createElement("div", { "data-testid": "step" }, JSON.stringify(step)),
    createElement("div", { "data-testid": "settling" }, String(settling)),
    createElement(
      "div",
      { id: buttonsId },
      createElement("button", { "data-testid": "allow", onClick: () => press("allow") }, "Allow"),
      createElement("button", { "data-testid": "deny", onClick: () => press("deny") }, "Deny"),
    ),
    step.kind === "answered"
      ? createElement("p", { id: outcomeId, tabIndex: -1, "data-testid": "outcome" }, step.outcome)
      : null,
  );
}

test("sends one request, ignores presses while busy, calls onAnswered on allow/deny, and focuses outcome", async () => {
  let finish!: (outcome: AnswerOutcome) => void;
  const request = vi.fn(
    () =>
      new Promise<AnswerOutcome>((resolve) => {
        finish = resolve;
      }),
  );
  const onAnswered = vi.fn();
  const session = makeSession({ id: "claude-code:1", ask: ASK, statusSince: 1_700_000_000_000 });

  const screen = await render(createElement(Harness, { session, request, onAnswered }));
  await expect.poll(() => screen.getByTestId("settling").element().textContent).toBe("false");
  expect(JSON.parse(screen.getByTestId("step").element().textContent ?? "")).toEqual({
    kind: "idle",
  });

  (screen.getByTestId("allow").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "busy", decision: "allow", requestId: "req-1" });

  // A second press while under way does nothing.
  (screen.getByTestId("deny").element() as HTMLButtonElement).click();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("claude-code:1", "req-1", "allow");

  finish("allowed");
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({
      kind: "answered",
      outcome: "allowed",
      requestId: "req-1",
      since: 1_700_000_000_000,
    });
  expect(onAnswered).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(screen.getByTestId("outcome").element());
});

test("does not call onAnswered when an answer fails, and ignores presses when there is no ask", async () => {
  const request = vi.fn(async (): Promise<AnswerOutcome> => "gone");
  const onAnswered = vi.fn();

  const noAsk = makeSession({ id: "claude-code:2", ask: undefined, statusSince: null });
  const screen = await render(createElement(Harness, { session: noAsk, request, onAnswered }));
  (screen.getByTestId("allow").element() as HTMLButtonElement).click();
  expect(request).not.toHaveBeenCalled();

  const withAsk = makeSession({ id: "claude-code:2", ask: ASK, statusSince: null });
  await screen.rerender(createElement(Harness, { session: withAsk, request, onAnswered }));
  await expect.poll(() => screen.getByTestId("settling").element().textContent).toBe("false");
  (screen.getByTestId("deny").element() as HTMLButtonElement).click();
  await expect
    .poll(() => JSON.parse(screen.getByTestId("step").element().textContent ?? ""))
    .toEqual({ kind: "answered", outcome: "gone", requestId: "req-1", since: null });
  expect(onAnswered).not.toHaveBeenCalled();
});

test("blocks presses while settling and accepts once settled", async () => {
  const request = vi.fn(async (): Promise<AnswerOutcome> => "denied");
  const session = makeSession({ id: "claude-code:3", ask: ASK, statusSince: null });
  const screen = await render(createElement(Harness, { session, request, settleMs: 200 }));

  expect(screen.getByTestId("settling").element().textContent).toBe("true");
  (screen.getByTestId("deny").element() as HTMLButtonElement).click();
  expect(request).not.toHaveBeenCalled();

  await expect.poll(() => screen.getByTestId("settling").element().textContent).toBe("false");
  (screen.getByTestId("deny").element() as HTMLButtonElement).click();
  await expect.poll(() => request.mock.calls.length).toBe(1);
});
