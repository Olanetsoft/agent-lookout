import { expect, test } from "vitest";

import {
  isMachineName,
  isPartKey,
  isRemoteSource,
  keptUnread,
  machineInId,
  MAX_KEPT_ASIDE,
  MAX_REMOTE_SESSIONS,
  nameOnMachine,
  readWays,
  remoteSourceId,
  surfaceLabel,
  waysToLetGo,
  withoutWaitingText,
  type HistoryPoint,
  type SessionEvent,
  type SessionsSnapshot,
} from "@core/sessions/session";

// These fixtures name every field of the session model. `tsc -b` checks this file,
// so renaming or removing a field fails the typecheck here before it reaches an
// adapter or the dashboard. All values are generic and invented for the test.

const snapshot: SessionsSnapshot = {
  generatedAt: 1_700_000_060_000,
  sources: [
    {
      id: "claude-code",
      label: "Claude Code",
      state: "ok",
      detail: "Found 1 session.",
      watching: [
        { label: "Registry folder", value: "~/.claude/sessions" },
        { label: "Command run", value: "every 30 seconds" },
      ],
      advice: "Correct AGENT_LOOKOUT_CLAUDE_BIN, or unset it.",
      capabilities: {
        "working-and-idle": { level: "yes" },
        "needs-you": { level: "yes" },
        finished: { level: "partly", reason: "Only background jobs." },
        failed: { level: "partly", reason: "Only background jobs." },
        names: { level: "yes" },
        jump: { level: "partly", reason: "Only where a place is found." },
        "quiet-for": { level: "no", reason: "The file read is not rewritten." },
        tokens: { level: "no", reason: "Its transcripts are not read for them." },
        stop: { level: "partly", reason: "Not in the desktop app." },
        answer: { level: "partly", reason: "With the plugin installed." },
      },
      checkedAt: 1_700_000_060_000,
    },
    {
      id: "remote:devbox",
      label: "devbox",
      machine: "devbox",
      state: "ok",
      basis: "api",
      parts: { "remote:devbox:claude-code:": "registry+feed" },
      agents: [
        {
          label: "Claude Code",
          capabilities: {
            "working-and-idle": { level: "yes" },
            "needs-you": { level: "yes" },
            finished: { level: "partly", reason: "Only background jobs." },
            failed: { level: "partly", reason: "Only background jobs." },
            names: { level: "yes" },
            jump: { level: "no", reason: "Jump acts on this computer only, not on devbox." },
            "quiet-for": { level: "no", reason: "The file read is not rewritten." },
            tokens: { level: "no", reason: "Its transcripts are not read for them." },
            stop: { level: "no", reason: "Stop acts on this computer only, not on devbox." },
            answer: { level: "no", reason: "Answer acts on this computer only, not on devbox." },
          },
        },
      ],
      checkedAt: 1_700_000_060_000,
    },
  ],
  sessions: [
    {
      id: "claude-code:00000000-0000-4000-8000-000000000001",
      source: "claude-code",
      surface: "vscode",
      name: "demo-project",
      cwd: "/Users/example/code/demo",
      project: "demo",
      status: "needs-you",
      waitingReason: "permission",
      waitingDetail: "permission prompt",
      waitingText: "Run: npm test",
      startedAt: 1_700_000_000_000,
      statusSince: 1_700_000_030_000,
      pid: 4242,
      alive: true,
      links: {
        open: "vscode://anthropic.claude-code/open?session=00000000-0000-4000-8000-000000000001",
      },
      stale: false,
    },
    {
      id: "remote:devbox:claude-code:00000000-0000-4000-8000-000000000002",
      source: "remote:devbox",
      agent: "Claude Code",
      machine: "devbox",
      surface: "terminal",
      name: "demo-api",
      cwd: "/Users/example/code/demo-api",
      project: "demo-api",
      status: "working",
      startedAt: 1_700_000_000_000,
      statusSince: 1_700_000_040_000,
      links: {},
      stale: false,
    },
  ],
};

const event: SessionEvent = {
  id: "event-1",
  at: 1_700_000_030_000,
  sessionId: "claude-code:00000000-0000-4000-8000-000000000001",
  sessionName: "demo-project",
  kind: "status-changed",
  from: "working",
  to: "needs-you",
  severity: "warning",
};

const point: HistoryPoint = {
  at: 1_700_000_060_000,
  needsYou: 1,
  working: 0,
  idle: 0,
  total: 1,
};

test("a snapshot survives the JSON round trip the API puts it through", () => {
  expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  expect(JSON.parse(JSON.stringify({ events: [event], points: [point] }))).toEqual({
    events: [event],
    points: [point],
  });
});

test("a session id starts with its source", () => {
  for (const session of snapshot.sessions) {
    expect(session.id.startsWith(`${session.source}:`)).toBe(true);
  }
});

test("each app the model knows has a name, and an app that is not known has none", () => {
  expect(surfaceLabel("terminal")).toBe("Terminal");
  expect(surfaceLabel("vscode")).toBe("VS Code");
  expect(surfaceLabel("desktop")).toBe("Desktop app");
  expect(surfaceLabel("cloud")).toBe("Cloud");
  expect(surfaceLabel("browser")).toBe("Browser");
  expect(surfaceLabel("unknown")).toBeNull();
});

test("a session kept past its wait is kept without what it was asking, and one with nothing to forget is the same session", () => {
  const asking = snapshot.sessions[0]!;
  const kept = withoutWaitingText(asking);
  expect(kept).not.toHaveProperty("waitingText");
  expect(kept).toEqual({ ...asking, waitingText: undefined });
  expect(asking.waitingText).toBe("Run: npm test");
  expect(withoutWaitingText(kept)).toBe(kept);
});

test("a held permission request is forgotten with what the session was asking", () => {
  const asking = snapshot.sessions[0]!;
  const held = {
    ...asking,
    ask: {
      requestId: "0123456789abcdef0123456789abcdef",
      tool: "Bash",
      command: "npm test",
      allow: true,
      until: 1_700_000_300_000,
    },
  };
  const kept = withoutWaitingText(held);
  expect(kept).not.toHaveProperty("ask");
  expect(kept).not.toHaveProperty("waitingText");
  expect(JSON.stringify(kept)).not.toContain("npm test");
});

test("another machine's source is remote: and its name, and its name is letters, digits and dashes", () => {
  expect(remoteSourceId("devbox")).toBe("remote:devbox");
  expect(isRemoteSource("remote:devbox")).toBe(true);
  expect(isRemoteSource("claude-code")).toBe(false);
  expect(isRemoteSource("status-files")).toBe(false);
  expect(isMachineName("gpu-vm-2")).toBe(true);
  for (const name of ["", "-devbox", "dev box", "dev:box", "a".repeat(25), 7]) {
    expect(isMachineName(name), String(name)).toBe(false);
  }
});

test("the machine a session's id names, for what carries its id and not the session", () => {
  expect(machineInId("remote:devbox:claude-code:00000000-0000-4000-8000-0000000000aa")).toBe(
    "devbox",
  );
  expect(machineInId("remote:gpu-vm-2:status-files:night-shift.json")).toBe("gpu-vm-2");
  expect(machineInId("claude-code:00000000-0000-4000-8000-0000000000aa")).toBeNull();
  // An id that is not one a machine's source gives names no machine.
  expect(machineInId("remote:")).toBeNull();
  expect(machineInId("remote:devbox")).toBeNull();
  expect(machineInId("remote:dev box:claude-code:1")).toBeNull();
  expect(machineInId("remote::claude-code:1")).toBeNull();
});

test("a session's name says the other machine it runs on after it, and nothing for this one", () => {
  expect(nameOnMachine("demo-local", "devbox")).toBe("demo-local on devbox");
  expect(nameOnMachine("demo-local", null)).toBe("demo-local");
  expect(nameOnMachine("demo-local", undefined)).toBe("demo-local");
});

test("a source is read one way, its basis, and another machine's one way for each of its sources it names", () => {
  const plain = readWays({ basis: "files" });
  expect(plain.keys).toEqual(["files"]);
  expect(plain.keyOf("codex:019a0000-0000-7000-8000-000000000001")).toBe("files");
  expect(readWays({}).keys).toEqual([""]);

  const machine = readWays({
    basis: "api",
    parts: {
      "remote:devbox:opencode:": "database-closed",
      "remote:devbox:codex:": "files",
    },
  });
  expect(machine.keys).toHaveLength(3);
  expect(new Set(machine.keys).size).toBe(3);
  const opencode = machine.keyOf("remote:devbox:opencode:ses_000000000000000000000000a1");
  const codex = machine.keyOf("remote:devbox:codex:019a0000-0000-7000-8000-000000000001");
  expect(machine.keys).toEqual(["api", opencode, codex]);
  // A source there that names no way of its own is read as the machine is.
  expect(machine.keyOf("remote:devbox:status-files:night-shift.json")).toBe("api");
  // The same source read another way there is another key.
  const reopened = readWays({ basis: "api", parts: { "remote:devbox:opencode:": "database" } });
  expect(reopened.keyOf("remote:devbox:opencode:ses_000000000000000000000000a1")).not.toBe(
    opencode,
  );
  // And no part's key is ever a source's own basis.
  expect(machine.keys.slice(1)).not.toContain("database-closed");
});

test("a part's key is told from a source's own way", () => {
  const ways = readWays({ basis: "database", parts: { "hermes-agent:coder/": "database" } });
  expect(ways.keys.map(isPartKey)).toEqual([false, true]);
  expect(isPartKey(ways.keyOf("hermes-agent:coder/20261001_110000_0000b1"))).toBe(true);
  // A session of no part named is read the source's own way.
  expect(isPartKey(ways.keyOf("hermes-agent:default/20261001_110000_0000a1"))).toBe(false);
  expect(isPartKey("")).toBe(false);
});

test("what an answer says nothing of stays as it was last seen: what it does not list of a part it did not read", () => {
  const remembered = ["next-agent:a", "next-agent:b", "other:c"].map((id) => [id, id] as const);
  const listed = new Set(["next-agent:b"]);
  expect(keptUnread({ notRead: ["next-agent:"] }, remembered, listed)).toEqual([
    ["next-agent:a", "next-agent:a"],
  ]);
  expect(keptUnread({ notRead: [] }, remembered, listed)).toEqual([]);
  expect(keptUnread({}, remembered, listed)).toEqual([]);
  // A machine that lists new sessions of a part it does not read cannot fill the memory:
  // no more are kept than a machine can list.
  const many = Array.from(
    { length: MAX_REMOTE_SESSIONS + 200 },
    (_, index) => [`next-agent:${index}`, index] as const,
  );
  expect(keptUnread({ notRead: ["next-agent:"] }, many, listed)).toEqual(
    many.slice(0, MAX_REMOTE_SESSIONS),
  );
});

test("the ways not read now keep their last answers for as many sessions as one machine lists, the least lately read let go first", () => {
  expect(MAX_KEPT_ASIDE).toBe(MAX_REMOTE_SESSIONS);
  // In the order they were last read, each with its sessions, and each counting one more.
  const kept = [
    ["oldest", 1],
    ["older", MAX_KEPT_ASIDE - 4],
    ["now", 10],
    ["lately", 1],
  ] as const;
  expect(waysToLetGo(kept, ["now"])).toEqual(["oldest"]);
  expect(waysToLetGo(kept, ["now", "oldest"])).toEqual([]);
  // The ways read now are never let go, however many sessions they hold.
  expect(waysToLetGo([["now", MAX_KEPT_ASIDE * 2]], ["now"])).toEqual([]);
  expect(waysToLetGo([["gone", MAX_KEPT_ASIDE]], [])).toEqual(["gone"]);
  // Ways with no sessions cannot pile up for good either.
  const empty = Array.from(
    { length: MAX_KEPT_ASIDE + 2 },
    (_, index) => [`p${index}/`, 0] as const,
  );
  expect(waysToLetGo(empty, [])).toEqual(["p0/", "p1/"]);
});
