import { afterEach, expect, test, vi } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useShowSession } from "@dashboard/hooks/dom/useShowSession";
import type { ViewId } from "@dashboard/lib/shell/view";
import { makeSession } from "@tests/fixtures/session";

afterEach(() => {
  window.location.hash = "";
});

test("clicks the row Jump button on Overview when the session has a jump, or opens details otherwise", async () => {
  const onJump = vi.fn();
  const jumpable = makeSession({
    id: "claude-code:show-1",
    jump: { kind: "tmux", place: "main:0.0" },
  });

  const container = document.createElement("div");
  const row = document.createElement("div");
  row.setAttribute("data-slot", "session-row");
  row.setAttribute("data-session", jumpable.id);
  const jumpBtn = document.createElement("button");
  jumpBtn.setAttribute("data-part", "jump");
  jumpBtn.textContent = "Jump";
  jumpBtn.addEventListener("click", onJump);
  row.append(jumpBtn);
  container.append(row);
  document.body.append(container);

  const main = { current: container };
  try {
    const hook = await renderHook((props) => useShowSession(main, props!.view), {
      initialProps: { view: "overview" as ViewId },
    });

    await hook.act(() => {
      hook.result.current(jumpable);
    });
    expect(onJump).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(jumpBtn);

    // Without a jump, opens the session details hash.
    const noJump = makeSession({ id: "codex:show-2", source: "codex", jump: undefined });
    await hook.act(() => {
      hook.result.current(noJump);
    });
    expect(window.location.hash).toBe("#overview/session/codex:show-2");

    // From another view, moves to #overview first and jumps once overview renders.
    window.location.hash = "#sources";
    await hook.rerender({ view: "sources" });
    await hook.act(() => {
      hook.result.current(jumpable);
    });
    expect(window.location.hash).toBe("#overview");
    await hook.rerender({ view: "overview" });
    expect(onJump).toHaveBeenCalledTimes(2);
    await hook.unmount();
  } finally {
    container.remove();
  }
});
