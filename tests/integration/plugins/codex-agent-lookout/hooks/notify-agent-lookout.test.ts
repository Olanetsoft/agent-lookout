import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, onTestFinished, test as anyTest, vi } from "vitest";

import { createCodexHookWaits } from "@collector/adapters/codex/waits/hookWaits";
import { createHookSocket } from "@collector/answers/hookSocket";
import { tempDir } from "@tests/support/node/tempFiles";

// The Codex hook is a POSIX sh script talking to a Unix socket.
const test = anyTest.skipIf(process.platform === "win32");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const HOOK_SCRIPT = path.join(ROOT, "plugins/codex-agent-lookout/hooks/notify-agent-lookout.sh");
const THREAD = "0199f2c0-7f6b-7000-8000-000000000001";

function runHook(
  input: string,
  env: Record<string, string>,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = execFile(
      "/bin/sh",
      [HOOK_SCRIPT],
      { env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env }, timeout: 5_000 },
      (error, stdout, stderr) => {
        const code = error && typeof error.code === "number" ? error.code : error ? 1 : 0;
        resolve({ code, stdout, stderr });
      },
    );
    // The script exits at once when the socket is missing, which can close stdin before write completes.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });
}

test("exits 0 with no output when no Agent Lookout socket exists", async () => {
  const dir = await tempDir();
  const result = await runHook(
    JSON.stringify({ hook_event_name: "PermissionRequest", session_id: THREAD }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: path.join(dir, "missing.sock") },
  );
  expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
});

test("delivers PermissionRequest and PostToolUse to the local socket and returns at once with no output", async () => {
  const dir = path.join(await tempDir(), "al");
  const socketPath = path.join(dir, "answer.sock");
  let now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const waits = createCodexHookWaits({ now: () => now });
  const asks = { receive: vi.fn(), noteRequest: vi.fn(), dropAll: vi.fn() };
  const socket = createHookSocket({
    socketPath,
    asks,
    onCodexEvent: (body) => waits.record(body),
  });
  expect(await socket.start()).toEqual({ ok: true });
  onTestFinished(() => socket.close());

  const waitRes = await runHook(
    JSON.stringify({
      hook_event_name: "PermissionRequest",
      session_id: THREAD,
      tool_name: "shell",
      tool_input: { command: "npm test" },
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(waitRes).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(asks.receive).not.toHaveBeenCalled();
  expect(asks.noteRequest).not.toHaveBeenCalled();

  now += 2_000;
  expect(waits.activeWait(THREAD, now, now - 5_000)).toBe(now - 2_000);

  const clearRes = await runHook(
    JSON.stringify({ hook_event_name: "PostToolUse", session_id: THREAD }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(clearRes).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(waits.activeWait(THREAD, now, now - 5_000)).toBeNull();
});
