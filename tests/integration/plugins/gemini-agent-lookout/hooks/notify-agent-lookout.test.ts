import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, onTestFinished, test as anyTest, vi } from "vitest";

import { createGeminiHookWaits } from "@collector/adapters/gemini-cli/waits/hookWaits";
import { createHookSocket } from "@collector/answers/hookSocket";
import { tempDir } from "@tests/support/node/tempFiles";

// The Gemini CLI hook is a POSIX sh script talking to a Unix socket.
const test = anyTest.skipIf(process.platform === "win32");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const HOOK_SCRIPT = path.join(ROOT, "plugins/gemini-agent-lookout/hooks/notify-agent-lookout.sh");
const SESSION = "gem-session-1";
const CHAT_FILE = "/Users/example/.gemini/tmp/demo/chats/session-2026-11-20T12-00-gemsessi.jsonl";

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
    JSON.stringify({
      hook_event_name: "Notification",
      notification_type: "ToolPermission",
      session_id: SESSION,
      transcript_path: CHAT_FILE,
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: path.join(dir, "missing.sock") },
  );
  expect(result).toEqual({ code: 0, stdout: "", stderr: "" });
});

test("strips sensitive fields before sending to the local socket and prints nothing", async () => {
  const dir = path.join(await tempDir(), "al");
  const socketPath = path.join(dir, "answer.sock");
  const now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const waits = createGeminiHookWaits({ now: () => now });
  const receivedBodies: string[] = [];
  const asks = { receive: vi.fn(), noteRequest: vi.fn(), dropAll: vi.fn() };
  const socket = createHookSocket({
    socketPath,
    asks,
    onGeminiEvent: (body) => {
      receivedBodies.push(body);
      waits.record(body);
    },
  });
  expect(await socket.start()).toEqual({ ok: true });
  onTestFinished(() => socket.close());

  const waitRes = await runHook(
    JSON.stringify({
      hook_event_name: "Notification",
      notification_type: "ToolPermission",
      session_id: SESSION,
      transcript_path: CHAT_FILE,
      message: "SUPER_SECRET_MSG",
      tool_input: { command: "SUPER_SECRET_CMD" },
      prompt: "SUPER_SECRET_PROMPT",
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(waitRes).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(asks.receive).not.toHaveBeenCalled();
  expect(receivedBodies).toHaveLength(1);
  expect(JSON.parse(receivedBodies[0]!)).toEqual({
    hook_event_name: "Notification",
    notification_type: "ToolPermission",
    session_id: SESSION,
    transcript_path: CHAT_FILE,
  });
  expect(waits.activeWait(CHAT_FILE, SESSION, now, now - 5_000)).toBe(now);

  const clearRes = await runHook(
    JSON.stringify({
      hook_event_name: "AfterTool",
      session_id: SESSION,
      transcript_path: CHAT_FILE,
    }),
    { AGENT_LOOKOUT_ANSWER_SOCKET: socketPath },
  );
  expect(clearRes).toEqual({ code: 0, stdout: "", stderr: "" });
  expect(waits.activeWait(CHAT_FILE, SESSION, now, now - 5_000)).toBeNull();
});
