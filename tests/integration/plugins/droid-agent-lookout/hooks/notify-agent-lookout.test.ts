import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, onTestFinished, test as anyTest, vi } from "vitest";

import { createDroidHookStates } from "@collector/adapters/droid/hookStates";
import { createHookSocket } from "@collector/answers/hookSocket";
import { tempDir } from "@tests/support/node/tempFiles";

// The Droid hook is a POSIX sh script talking to a Unix socket.
const test = anyTest.skipIf(process.platform === "win32");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const HOOK_SCRIPT = path.join(ROOT, "plugins/droid-agent-lookout/hooks/notify-agent-lookout.sh");
const SESSION = "00000000-0000-4000-8000-0000000000d1";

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
    JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: SESSION }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: path.join(dir, "missing.sock") },
  );
  expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
});

test("strips sensitive fields before sending to the local socket and prints nothing", async () => {
  const dir = path.join(await tempDir(), "al");
  const socketPath = path.join(dir, "answer.sock");
  const now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const states = createDroidHookStates({ now: () => now });
  const receivedBodies: string[] = [];
  const asks = { receive: vi.fn(), noteRequest: vi.fn(), dropAll: vi.fn() };
  const socket = createHookSocket({
    socketPath,
    asks,
    onDroidEvent: (body) => {
      receivedBodies.push(body);
      states.record(body);
    },
  });
  expect(await socket.start()).toEqual({ ok: true });
  onTestFinished(() => socket.close());

  const res = await runHook(
    JSON.stringify({
      hook_event_name: "Notification",
      session_id: SESSION,
      notification_type: "permission_prompt",
      prompt: "SUPER_SECRET_PROMPT",
      tool_input: { command: "SUPER_SECRET_CMD" },
      tool_response: { stdout: "SUPER_SECRET_OUT" },
      message: "SUPER_SECRET_MSG",
      transcript_path: "/Users/example/.factory/sessions/secret.jsonl",
      cwd: "/Users/example/secret-repo",
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(res).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(asks.receive).not.toHaveBeenCalled();
  expect(receivedBodies).toHaveLength(1);
  // None of the sensitive fields leave the hook process onto the socket.
  const sent = JSON.parse(receivedBodies[0]!) as Record<string, unknown>;
  expect(sent).toEqual({
    hook_event_name: "Notification",
    session_id: SESSION,
    notification_type: "permission_prompt",
  });
  expect(states.stateFor(SESSION, now, now - 5_000)).toEqual({
    status: "needs-you",
    waitingReason: "permission",
    at: now,
  });

  // Events without notification_type (such as Stop and UserPromptSubmit) must also be delivered cleanly.
  const stopRes = await runHook(
    JSON.stringify({
      hook_event_name: "Stop",
      session_id: SESSION,
      prompt: "SUPER_SECRET_PROMPT",
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(stopRes).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(receivedBodies).toHaveLength(2);
  expect(JSON.parse(receivedBodies[1]!)).toEqual({
    hook_event_name: "Stop",
    session_id: SESSION,
  });
  expect(states.stateFor(SESSION, now, now - 5_000)).toEqual({
    status: "idle",
    at: now,
  });
});
