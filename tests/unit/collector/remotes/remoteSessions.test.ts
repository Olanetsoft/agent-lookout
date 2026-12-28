import { describe, expect, test } from "vitest";

import * as antigravityApp from "@collector/adapters/antigravity/app/index";
import * as antigravityCli from "@collector/adapters/antigravity/cli/index";
import * as autohandCode from "@collector/adapters/autohand-code/index";
import { CLAUDE_CODE_CAPABILITIES } from "@collector/adapters/claude-code/index";
import * as codex from "@collector/adapters/codex/index";
import * as continueAdapter from "@collector/adapters/continue/index";
import * as copilotCli from "@collector/adapters/copilot-cli/index";
import * as crush from "@collector/adapters/crush/index";
import * as deepseekHarness from "@collector/adapters/deepseek-harness/index";
import * as droid from "@collector/adapters/droid/index";
import * as fx from "@collector/adapters/fx/index";
import * as geminiCli from "@collector/adapters/gemini-cli/index";
import * as goose from "@collector/adapters/goose/index";
import * as grokBuild from "@collector/adapters/grok-build/index";
import * as museCode from "@collector/adapters/muse-code/index";
import * as ohMyPi from "@collector/adapters/oh-my-pi/index";
import * as pi from "@collector/adapters/pi/index";
import * as primeAgent from "@collector/adapters/prime-agent/index";
import * as kiloCode from "@collector/adapters/kilo-code/index";
import * as kimchi from "@collector/adapters/kimchi/index";
import * as mimoCode from "@collector/adapters/mimo-code/index";
import * as kimiCode from "@collector/adapters/kimi-code/index";
import * as kiroCli from "@collector/adapters/kiro-cli/index";
import * as cline from "@collector/adapters/cline/index";
import * as hermesAgent from "@collector/adapters/hermes-agent/index";
import * as mistralVibe from "@collector/adapters/mistral-vibe/index";
import * as opencode from "@collector/adapters/opencode/index";
import * as qwenCode from "@collector/adapters/qwen-code/index";
import * as statusFiles from "@collector/adapters/status-files/index";
import * as unrealAgent from "@collector/adapters/unreal-agent/index";
import {
  KNOWN_WAYS,
  MAX_REMOTE_PARTS,
  MAX_REMOTE_SESSIONS,
  MAX_REMOTE_SOURCES,
  readRemoteSnapshot,
} from "@collector/remotes/remoteSessions";
import { MAX_ANSWER_BYTES } from "@collector/remotes/remoteReader";
import { repositoryId } from "@collector/git/repository";
import { readSource } from "@dashboard/lib/api/readApi";
import type {
  RemoteSourceId,
  Session,
  SessionsSnapshot,
  SourceHealth,
  SourceId,
  SourceState,
} from "@core/sessions/session";
import { sessionChanges, EMPTY_CHANGE_MEMORY } from "@core/notices/sessionChanges";
import { readWays, SESSION_STATUSES, SURFACES } from "@core/sessions/session";
import { DEFAULT_TIME_RULES } from "@core/time-rules/timeRules";
import {
  CRUSH_PROJECTS_THERE,
  crushSessionThere,
  everySourceThere,
  HERMES_PROFILES_THERE,
  NOW,
  snapshotThere,
  sourcesThere,
  waitingThere,
  workingThere,
} from "@tests/fixtures/remote";

/** Why Claude Code on devbox has no Tokens, as seen from here. */
const CLAUDE_CODE_TOKENS_THERE = "Read only on devbox, while a session's details are open there.";

function read(value: unknown) {
  const snapshot = readRemoteSnapshot(value, "devbox", NOW);
  if (snapshot === null) throw new Error("expected a snapshot");
  return snapshot;
}

describe("readRemoteSnapshot", () => {
  test("each session there is one here, its id after the machine's source, with the machine's name on it", () => {
    const { sessions } = read(snapshotThere());
    expect(sessions.map((session) => [session.id, session.source, session.machine])).toEqual([
      ["remote:devbox:claude-code:00000000-0000-4000-8000-0000000000aa", "remote:devbox", "devbox"],
      ["remote:devbox:status-files:night-shift.json", "remote:devbox", "devbox"],
    ]);
  });

  test("what a session is doing, where and since when is kept as it was sent, and its agent is named", () => {
    const [waiting, working] = read(snapshotThere()).sessions;
    expect(waiting).toEqual({
      id: "remote:devbox:claude-code:00000000-0000-4000-8000-0000000000aa",
      source: "remote:devbox",
      agent: "Claude Code",
      machine: "devbox",
      surface: "terminal",
      name: "demo-api",
      cwd: "/Users/example/code/demo-api",
      project: "demo-api",
      git: {
        branch: "fix-login",
        repository: {
          id: repositoryId("devbox\n0123456789abcdef0123456789abcdef"),
          name: "demo-api",
        },
      },
      status: "needs-you",
      waitingReason: "permission",
      waitingDetail: "Claude needs your permission to use Bash",
      waitingText: "Run: npm test",
      startedAt: NOW - 30 * 60_000,
      statusSince: NOW - 2 * 60_000,
      alive: true,
      links: {},
      stale: false,
    });
    expect(working).toMatchObject({
      agent: "Night Shift",
      status: "working",
      lastWriteAt: NOW - 20_000,
    });
  });

  test("a session there has no Jump, no Stop, no request to answer, no link to open and no process ID here", () => {
    const { sessions } = read(snapshotThere());
    // The one waiting there was sent with all of them.
    expect(snapshotThere().sessions[0]).toMatchObject({
      jump: expect.any(Object),
      stop: expect.any(Object),
      ask: expect.any(Object),
    });
    for (const session of sessions) {
      expect(session).not.toHaveProperty("jump");
      expect(session).not.toHaveProperty("stop");
      expect(session).not.toHaveProperty("ask");
      expect(session).not.toHaveProperty("pid");
      expect(session.links).toEqual({});
    }
    expect(JSON.stringify(sessions)).not.toContain("npm run build");
  });

  test("a session there keeps its branch, but not the pull request read there, whose link would open from here", () => {
    const [waiting] = read(snapshotThere()).sessions;
    expect(waiting?.git?.branch).toBe("fix-login");
    expect(waiting?.git).not.toHaveProperty("pullRequest");
  });

  test("a repository there is never grouped with one here of the same path", () => {
    const [waiting] = read(snapshotThere()).sessions;
    expect(waiting?.git?.repository?.id).not.toBe("0123456789abcdef0123456789abcdef");
    expect(waiting?.git?.repository?.id).toMatch(/^[0-9a-f]{16,64}$/);
  });

  test("a session there with its repository alone keeps it, and one with nothing that can be read has none", () => {
    const repository = { id: "0123456789abcdef0123456789abcdef", name: "demo-api" };
    const gitOf = (git: unknown) =>
      read({ ...snapshotThere(), sessions: [{ ...waitingThere(), git }] }).sessions[0]?.git;
    expect(gitOf({ repository })).toEqual({
      repository: { id: repositoryId(`devbox\n${repository.id}`), name: "demo-api" },
    });
    // As an earlier Agent Lookout there sends a repository in git's reftable format.
    expect(gitOf({ branch: ".invalid", repository })).toEqual(gitOf({ repository }));
    expect(gitOf({ branch: ".invalid" })).toBeUndefined();
    expect(gitOf({})).toBeUndefined();
    expect(gitOf({ repository: { id: "x", name: "demo-api" } })).toBeUndefined();
    expect(gitOf({ branch: 7, repository })).toBeUndefined();
  });

  test("a session the other machine read from yet another is left out, with that machine's source", () => {
    const relayed = waitingThere({
      id: "remote:gpu:claude-code:1",
      source: "remote:gpu",
      machine: "gpu",
    });
    const snapshot = snapshotThere([relayed, workingThere()]);
    snapshot.sources.push({
      id: "remote:gpu",
      label: "gpu",
      machine: "gpu",
      state: "ok",
      checkedAt: NOW,
    });
    const read_ = read(snapshot);
    expect(read_.sessions.map((session) => session.id)).toEqual([
      "remote:devbox:status-files:night-shift.json",
    ]);
    expect(read_.sources.map((source) => source.label)).toEqual([
      "Claude Code",
      "Codex",
      "Status files",
    ]);
  });

  test("the other machine's time rules and its word on quiet hours are not taken, and its stale is only what it said", () => {
    const answer = {
      ...snapshotThere([workingThere({ status: "idle", statusSince: NOW - 60_000, stale: true })]),
      timeRules: {
        ...DEFAULT_TIME_RULES,
        idle: { on: true, hours: 1 },
        quietHours: { ...DEFAULT_TIME_RULES.quietHours, on: true },
      },
      quiet: true,
    };
    const taken = read(answer);
    expect(taken).not.toHaveProperty("timeRules");
    expect(taken).not.toHaveProperty("quiet");
    // What that machine said, which the poller here works out again by this computer's rule.
    expect(taken.sessions[0]?.stale).toBe(true);
  });

  test("a wait answered there is marked answered here, only while it waits and only for true", () => {
    const answered = (value: unknown, status: "needs-you" | "working" = "needs-you") =>
      read({ ...snapshotThere([]), sessions: [{ ...waitingThere({ status }), answered: value }] })
        .sessions[0];
    expect(answered(true)).toMatchObject({ status: "needs-you", answered: true });
    for (const value of [false, "true", 1, {}, null]) {
      expect(answered(value), String(value)).not.toHaveProperty("answered");
    }
    expect(answered(true, "working")).not.toHaveProperty("answered");
    expect(read(snapshotThere([waitingThere()])).sessions[0]).not.toHaveProperty("answered");
  });

  test("a Hermes Agent scheduled run's title, which an older Agent Lookout there sends, is not taken, and the session takes its folder's name, or its id there", () => {
    const prompt = "Read my inbox and say what matters";
    const id = "hermes-agent:default/local-0a1b2c3d";
    const run = (fields: Record<string, unknown> = {}) => {
      const answer = read({
        ...snapshotThere([]),
        sessions: [
          {
            id,
            source: "hermes-agent",
            name: `${prompt} · Nov 24 10:00`,
            status: "idle",
            surface: "unknown",
            project: "demo-api",
            ...fields,
          },
        ],
      });
      return { name: answer.sessions[0]?.name, whole: JSON.stringify(answer) };
    };
    for (const name of [
      `${prompt} · Nov 24 10:00`,
      `${prompt} · Nov 24 10:00 #2`,
      `${prompt} · Nov 24 10:00 fork`,
    ]) {
      const there = run({ name });
      expect([name, there.name]).toEqual([name, "demo-api"]);
      expect(there.whole).not.toContain(prompt);
      // With no folder, as a run with none is named there by a newer one.
      expect([name, run({ name, project: null }).name]).toEqual([name, id]);
    }
    // Any other name of its, and another agent's of the same form, is taken as it was sent.
    expect(run({ name: "Rename the helper" }).name).toBe("Rename the helper");
    const other = { id: "codex:0199", source: "codex" };
    expect(run(other).name).toBe(`${prompt} · Nov 24 10:00`);
  });

  test("what a waiting session asks is kept only while it waits", () => {
    const [idle] = read(
      snapshotThere([waitingThere({ status: "idle", waitingText: "Run: npm test" })]),
    ).sessions;
    expect(idle).not.toHaveProperty("waitingText");
    expect(idle).not.toHaveProperty("waitingReason");
  });

  test("text is cleaned again, and a time that cannot be right is not known", () => {
    const [session] = read(
      snapshotThere([
        waitingThere({
          name: "demo\u0000api‮",
          waitingText: "Run:\nnpm test",
          statusSince: NOW + 24 * 60 * 60_000,
          startedAt: 12,
        }),
      ]),
    ).sessions;
    expect(session?.name).toBe("demo api");
    expect(session?.waitingText).toBe("Run: npm test");
    expect(session?.statusSince).toBeNull();
    expect(session?.startedAt).toBeNull();
  });

  test("a session with no id or no source, or an id that is not clean, is left out", () => {
    const { sessions } = read({
      generatedAt: NOW,
      sources: sourcesThere(),
      sessions: [
        { ...waitingThere(), id: undefined },
        { ...waitingThere(), source: 3 },
        { ...waitingThere(), id: "claude-code:a\u0000b" },
        "not a session",
        workingThere(),
      ],
    });
    expect(sessions.map((session) => session.id)).toEqual([
      "remote:devbox:status-files:night-shift.json",
    ]);
  });

  test(`at most ${MAX_REMOTE_SESSIONS} sessions are taken, and the source of those left out is not read`, () => {
    const many = Array.from({ length: MAX_REMOTE_SESSIONS + 5 }, (_, index) =>
      workingThere({ id: `status-files:${index}.json` }),
    );
    const snapshot = read(snapshotThere(many));
    expect(snapshot.sessions).toHaveLength(MAX_REMOTE_SESSIONS);
    expect(snapshot.leftOut).toBe(5);
    expect(snapshot.notRead).toEqual(["remote:devbox:codex:", "remote:devbox:status-files:"]);
  });

  test("as many sessions are taken as the most of an answer read holds, at the fewest bytes this version writes one in", () => {
    const shortest = <T extends string>(words: readonly T[]) =>
      words.reduce((one, other) => (other.length < one.length ? other : one));
    const source = shortest([...KNOWN_WAYS.keys()]) as SourceId;
    const smallest = {
      id: `${source}:a`,
      source,
      surface: shortest(SURFACES),
      name: "a",
      cwd: null,
      project: null,
      status: shortest(SESSION_STATUSES),
      startedAt: null,
      statusSince: null,
      links: {},
      stale: false,
    } satisfies Session;
    // With the comma after it.
    const bytes = JSON.stringify(smallest).length + 1;
    expect(MAX_REMOTE_SESSIONS).toBe(Math.floor(MAX_ANSWER_BYTES / bytes));
  });

  test("of the sessions past the most taken, each is counted once, and only a source the answer lists is named not read", () => {
    const value = {
      generatedAt: NOW,
      sources: sourcesThere(),
      sessions: [
        waitingThere(),
        workingThere(),
        workingThere(),
        workingThere({ id: "gemini-cli:a", source: "gemini-cli" }),
        { ...workingThere({ id: "status-files:b.json" }), machine: "elsewhere" },
        "not a session",
      ],
    };
    const snapshot = readRemoteSnapshot(value, "devbox", NOW, { maxSessions: 1 });
    expect(snapshot?.sessions.map((session) => session.id)).toEqual([
      "remote:devbox:claude-code:00000000-0000-4000-8000-0000000000aa",
    ]);
    expect(snapshot?.leftOut).toBe(2);
    expect(snapshot?.notRead).toEqual(["remote:devbox:codex:", "remote:devbox:status-files:"]);
  });

  test("an agent there that the other machine has no label for is named by its source", () => {
    const [session] = read({
      generatedAt: NOW,
      sources: [],
      sessions: [waitingThere({ source: "claude-code" })],
    }).sessions;
    expect(session?.agent).toBe("claude-code");
  });

  test(`at most ${MAX_REMOTE_SOURCES} sources are taken, so at most that many agents are shown`, () => {
    const [claude] = sourcesThere();
    if (!claude) throw new Error("expected a source");
    const many = Array.from({ length: MAX_REMOTE_SOURCES + 30 }, (_, index) => ({
      ...claude,
      id: `source-${index}`,
      label: `Agent ${index}`,
    }));
    const snapshot = read({ generatedAt: NOW, sources: many, sessions: [] });
    expect(snapshot.sources).toHaveLength(MAX_REMOTE_SOURCES);
    expect(snapshot.agents).toHaveLength(MAX_REMOTE_SOURCES);
    expect(snapshot.agents.at(-1)?.label).toBe(`Agent ${MAX_REMOTE_SOURCES - 1}`);
  });

  test("more sources are taken than Agent Lookout has of its own", () => {
    // KNOWN_WAYS names each of Agent Lookout's own sources once.
    expect(KNOWN_WAYS.size).toBeLessThan(MAX_REMOTE_SOURCES);
  });

  test("the page reads the agent of every source taken", () => {
    const [claude] = sourcesThere();
    if (!claude) throw new Error("expected a source");
    const many = Array.from({ length: MAX_REMOTE_SOURCES }, (_, index) => ({
      ...claude,
      id: `source-${index}`,
      label: `Agent ${index}`,
    }));
    const { agents } = read({ generatedAt: NOW, sources: many, sessions: [] });
    const kept = readSource({ id: "remote:devbox", state: "ok", agents }, NOW)?.agents;
    expect(kept).toHaveLength(MAX_REMOTE_SOURCES);
  });

  test("a source sent twice is kept once", () => {
    const sources = [...sourcesThere(), ...sourcesThere()];
    expect(read({ generatedAt: NOW, sources, sessions: [] }).sources).toHaveLength(3);
  });

  test("with what a session asks turned off here, a waiting session there keeps its reason alone", () => {
    const snapshot = readRemoteSnapshot(snapshotThere(), "devbox", NOW, { waitingText: false });
    const [waiting] = snapshot?.sessions ?? [];
    expect(waiting).toMatchObject({
      status: "needs-you",
      waitingReason: "permission",
      waitingDetail: "Claude needs your permission to use Bash",
    });
    expect(waiting).not.toHaveProperty("waitingText");
  });

  test("the way each source there was read is kept, by the start of its sessions' ids here, when this version knows it", () => {
    const there = (id: string, state: SourceState, basis: string): SourceHealth => ({
      ...sourcesThere()[0]!,
      id: id as SourceId,
      state,
      basis,
    });
    const sources = [
      there("claude-code", "ok", "registry+feed"),
      there("codex", "ok", "files-without-locks"),
      there("status-files", "not-set-up", "files"),
      // A way this version does not name for that source, and sources it does not know.
      there("opencode", "ok", "Database Closed"),
      there("gemini-cli", "ok", "database-closed"),
      there("new-agent", "ok", "files"),
      there("constructor", "ok", "files"),
      // A source there that did not answer is not compared, whatever it says.
      there("mistral-vibe", "error", "files"),
    ];
    expect(read({ generatedAt: NOW, sources, sessions: [] }).parts).toEqual({
      "remote:devbox:claude-code:": "registry+feed",
      "remote:devbox:codex:": "files-without-locks",
      "remote:devbox:status-files:": "files",
    });
    expect(read(snapshotThere()).parts).toEqual({});
  });

  test("every way this version's adapters read is one it takes from another machine", () => {
    const ways = (module: Record<string, unknown>) =>
      Object.entries(module)
        .filter(([name, value]) => name.startsWith("BASIS") && typeof value === "string")
        .map(([, value]) => value);
    // Every source of this machine but Claude Code, by the module that names its ways.
    // A source added to `SourceId` and left out here fails the typecheck.
    const modules: Record<
      Exclude<SourceId, RemoteSourceId | "claude-code">,
      Record<string, unknown>
    > = {
      "antigravity-app": antigravityApp,
      "antigravity-cli": antigravityCli,
      "autohand-code": autohandCode,
      cline,
      codex,
      continue: continueAdapter,
      "gemini-cli": geminiCli,
      goose,
      "hermes-agent": hermesAgent,
      "kimi-code": kimiCode,
      crush,
      "deepseek-harness": deepseekHarness,
      droid,
      "grok-build": grokBuild,
      "oh-my-pi": ohMyPi,
      "muse-code": museCode,
      "copilot-cli": copilotCli,
      "kiro-cli": kiroCli,
      fx,
      "kilo-code": kiloCode,
      "mimo-code": mimoCode,
      kimchi,
      "mistral-vibe": mistralVibe,
      opencode,
      pi,
      "prime-agent": primeAgent,
      "qwen-code": qwenCode,
      "status-files": statusFiles,
      "unreal-agent": unrealAgent,
    };
    for (const [source, module] of Object.entries(modules)) {
      expect(ways(module).length, source).toBeGreaterThan(0);
      expect([...(KNOWN_WAYS.get(source) ?? [])].sort(), source).toEqual(ways(module).sort());
    }
    // Claude Code's adapter names its three where it reads, in claude-code/index.ts.
    expect(KNOWN_WAYS.get("claude-code")).toEqual(["registry+feed", "registry", "feed"]);
    expect([...KNOWN_WAYS.keys()].sort()).toEqual(["claude-code", ...Object.keys(modules)].sort());
  });

  test("another machine's Qwen Code sessions are compared under their own way", () => {
    const qwenThere: SourceHealth = {
      ...sourcesThere()[0]!,
      id: "qwen-code",
      state: "ok",
      basis: qwenCode.BASIS,
    };
    expect(read({ generatedAt: NOW, sources: [qwenThere], sessions: [] }).parts).toEqual({
      "remote:devbox:qwen-code:": "files",
    });
  });

  test("another machine's Hermes Agent sessions are compared under their own way", () => {
    const hermesThere: SourceHealth = {
      ...sourcesThere()[0]!,
      id: "hermes-agent",
      state: "ok",
      basis: hermesAgent.BASIS,
    };
    expect(read({ generatedAt: NOW, sources: [hermesThere], sessions: [] }).parts).toEqual({
      "remote:devbox:hermes-agent:": "database",
    });
  });

  describe("a source there read in parts of its own, as Hermes Agent's is, one for each profile", () => {
    const DEFAULT_ID = "hermes-agent:default/20261001_110000_0000a1";
    const CODER_ID = "hermes-agent:coder/20261001_110000_0000b1";
    const BOTH = { "hermes-agent:default/": "database", "hermes-agent:coder/": "database" };
    const hermesThere = (parts: unknown): SourceHealth =>
      ({
        ...sourcesThere()[0]!,
        id: "hermes-agent",
        state: "ok",
        basis: hermesAgent.BASIS,
        parts,
      }) as SourceHealth;
    const waitingThereAs = (id: string) => ({
      ...waitingThere(),
      id,
      source: "hermes-agent",
      statusSince: NOW - 60_000,
    });

    test("each of its parts is kept here, instead of one for the source", () => {
      expect(read({ generatedAt: NOW, sources: [hermesThere(BOTH)], sessions: [] }).parts).toEqual({
        "remote:devbox:hermes-agent:default/": "database",
        "remote:devbox:hermes-agent:coder/": "database",
      });
    });

    test("a part is taken only when it is clean, starts with its source's id and names a way this version knows for it", () => {
      const parts = read({
        generatedAt: NOW,
        sources: [
          hermesThere({
            "hermes-agent:default/": "database",
            "opencode:x/": "database",
            "hermes-agent:a\nb/": "database",
            "hermes-agent:coder/": "files",
            "hermes-agent:other/": 3,
            "hermes-agent:writer/": "database",
          }),
        ],
        sessions: [],
      }).parts;
      expect(parts).toEqual({
        "remote:devbox:hermes-agent:default/": "database",
        "remote:devbox:hermes-agent:writer/": "database",
      });
      // With none it can take, the source is one part, as before.
      expect(
        read({ generatedAt: NOW, sources: [hermesThere({ "x:": "database" })], sessions: [] })
          .parts,
      ).toEqual({ "remote:devbox:hermes-agent:": "database" });
      expect(
        read({ generatedAt: NOW, sources: [hermesThere(["database"])], sessions: [] }).parts,
      ).toEqual({ "remote:devbox:hermes-agent:": "database" });
    });

    test("when the parts would be more than the page reads, each source is one part again", () => {
      const many = Object.fromEntries(
        Array.from({ length: MAX_REMOTE_PARTS }, (_, index) => [
          `hermes-agent:p${index}/`,
          "database",
        ]),
      );
      const codexThere: SourceHealth = {
        ...sourcesThere()[0]!,
        id: "codex",
        state: "ok",
        basis: "files",
      };
      const parts = read({
        generatedAt: NOW,
        sources: [codexThere, hermesThere(many)],
        sessions: [],
      }).parts;
      expect(parts).toEqual({
        "remote:devbox:codex:": "files",
        "remote:devbox:hermes-agent:": "database",
      });
      // Just as many as the page reads are kept.
      const fit = Object.fromEntries(Object.entries(many).slice(0, MAX_REMOTE_PARTS - 1));
      expect(
        Object.keys(
          read({ generatedAt: NOW, sources: [codexThere, hermesThere(fit)], sessions: [] }).parts,
        ),
      ).toHaveLength(MAX_REMOTE_PARTS);
    });

    test("a profile that is not read there for one poll ends nothing here and starts no wait again", () => {
      const answer = (parts: Record<string, string>, ids: string[]) => {
        const snapshot = read({
          generatedAt: NOW,
          sources: [hermesThere(parts)],
          sessions: ids.map(waitingThereAs),
        });
        const health: SourceHealth = {
          id: "remote:devbox",
          label: "devbox",
          state: "ok",
          basis: "api",
          parts: snapshot.parts,
          checkedAt: NOW,
        };
        return { generatedAt: NOW, sources: [health], sessions: snapshot.sessions };
      };
      // Each profile's sessions are compared under their own part.
      const ways = readWays(answer(BOTH, []).sources[0]!);
      expect(ways.keyOf(`remote:devbox:${CODER_ID}`)).not.toBe(
        ways.keyOf(`remote:devbox:${DEFAULT_ID}`),
      );

      let memory = EMPTY_CHANGE_MEMORY;
      const told: string[] = [];
      for (const each of [
        answer(BOTH, [DEFAULT_ID, CODER_ID]),
        answer(BOTH, [DEFAULT_ID, CODER_ID]),
        // The coder profile could not be read there.
        answer({ "hermes-agent:default/": "database" }, [DEFAULT_ID]),
        answer(BOTH, [DEFAULT_ID, CODER_ID]),
      ]) {
        const result = sessionChanges(memory, each);
        memory = result.memory;
        told.push(...result.changes.map(({ event }) => event), ...result.stopped);
      }
      expect(told).toEqual([]);
    });
  });

  describe("what a machine's answer says nothing of", () => {
    const hermesThere = (notRead: unknown): SourceHealth =>
      ({
        id: "hermes-agent",
        label: "Hermes Agent",
        state: "ok",
        basis: hermesAgent.BASIS,
        notRead,
        checkedAt: NOW,
      }) as SourceHealth;
    const sourceThere = (id: string, state: SourceState): SourceHealth => ({
      id: id as SourceId,
      label: id,
      state,
      checkedAt: NOW,
    });

    test("is each source there that did not answer, whole, and none that did", () => {
      expect(read(snapshotThere()).notRead).toEqual(["remote:devbox:codex:"]);
      const sources = [
        sourceThere("claude-code", "ok"),
        sourceThere("codex", "error"),
        sourceThere("opencode", "searching"),
        sourceThere("gemini-cli", "not-set-up"),
        sourceThere("qwen-code", "unavailable"),
      ];
      expect(read({ generatedAt: NOW, sources, sessions: [] }).notRead).toEqual([
        "remote:devbox:codex:",
        "remote:devbox:opencode:",
        "remote:devbox:qwen-code:",
      ]);
    });

    test("is each part a source there names as not read, when it is clean and starts with that source's id, once", () => {
      const named = read({
        generatedAt: NOW,
        sources: [
          hermesThere([
            "hermes-agent:coder/",
            "opencode:x/",
            "hermes-agent:a\nb/",
            3,
            "hermes-agent:coder/",
            "hermes-agent:writer/",
          ]),
        ],
        sessions: [],
      }).notRead;
      expect(named).toEqual([
        "remote:devbox:hermes-agent:coder/",
        "remote:devbox:hermes-agent:writer/",
      ]);
      for (const odd of [undefined, "hermes-agent:coder/", { "hermes-agent:coder/": true }]) {
        expect(
          read({ generatedAt: NOW, sources: [hermesThere(odd)], sessions: [] }).notRead,
        ).toEqual([]);
      }
    });

    test("past the limit is each source with any, whole", () => {
      const parts = (count: number, source: string) =>
        Array.from({ length: count }, (_, index) => `${source}:p${index}/`);
      expect(
        read({
          generatedAt: NOW,
          sources: [hermesThere(parts(MAX_REMOTE_PARTS + 1, "hermes-agent"))],
          sessions: [],
        }).notRead,
      ).toEqual(["remote:devbox:hermes-agent:"]);
      const crushThere = { ...hermesThere(parts(2, "crush")), id: "crush", basis: crush.BASIS };
      const fit = read({
        generatedAt: NOW,
        sources: [hermesThere(parts(MAX_REMOTE_PARTS - 2, "hermes-agent")), crushThere],
        sessions: [],
      }).notRead;
      expect(fit).toHaveLength(MAX_REMOTE_PARTS);
      // A source read whole is not named, past the limit either.
      const past = read({
        generatedAt: NOW,
        sources: [
          hermesThere(parts(MAX_REMOTE_PARTS - 1, "hermes-agent")),
          sourceThere("gemini-cli", "ok"),
          crushThere,
          sourceThere("codex", "error"),
        ],
        sessions: [],
      }).notRead;
      expect(past).toEqual([
        "remote:devbox:hermes-agent:",
        "remote:devbox:crush:",
        "remote:devbox:codex:",
      ]);
      // A source with sessions past the most taken counts as one more.
      const cutAt = (maxSessions: number) =>
        readRemoteSnapshot(
          {
            generatedAt: NOW,
            sources: [
              hermesThere(parts(MAX_REMOTE_PARTS, "hermes-agent")),
              sourceThere("claude-code", "ok"),
              sourceThere("gemini-cli", "ok"),
            ],
            sessions: [waitingThere(), waitingThere({ id: "claude-code:b" })],
          },
          "devbox",
          NOW,
          { maxSessions },
        )?.notRead;
      expect(cutAt(2)).toHaveLength(MAX_REMOTE_PARTS);
      expect(cutAt(1)).toEqual(["remote:devbox:hermes-agent:", "remote:devbox:claude-code:"]);
    });

    test("tells of no session past the most taken as ended as the order there moves, and of one that has gone once none is cut", () => {
      const here = (sessions: Session[]): SessionsSnapshot => {
        const snapshot = readRemoteSnapshot(snapshotThere(sessions), "devbox", NOW, {
          maxSessions: 2,
        });
        if (snapshot === null) throw new Error("expected a snapshot");
        const health: SourceHealth = {
          id: "remote:devbox",
          label: "devbox",
          state: "ok",
          basis: "api",
          parts: snapshot.parts,
          notRead: snapshot.notRead,
          checkedAt: NOW,
        };
        return { generatedAt: NOW, sources: [health], sessions: snapshot.sessions };
      };
      const [a, b, c] = ["a", "b", "c"].map((id) =>
        workingThere({ id: `status-files:${id}.json`, name: id, status: "idle" }),
      ) as [Session, Session, Session];
      let memory = EMPTY_CHANGE_MEMORY;
      const toldOf = (sessions: Session[]) => {
        const result = sessionChanges(memory, here(sessions));
        memory = result.memory;
        return result.changes.map(({ event, session }) => `${event} ${session.name}`);
      };
      expect(toldOf([a, b, c])).toEqual([]);
      // c starts working there, and goes before b, which is left out.
      expect(toldOf([{ ...c, status: "working" }, a, b])).toEqual([]);
      expect(toldOf([a, b, c])).toEqual([]);
      // c has gone, and nothing is cut.
      expect(toldOf([a, b])).toEqual(["ended c"]);
    });
  });

  describe("a machine whose sources name every part they can", () => {
    const NAMED = KNOWN_WAYS.size - 2 + CRUSH_PROJECTS_THERE.length + HERMES_PROFILES_THERE.length;
    const SESSIONS = CRUSH_PROJECTS_THERE.map(crushSessionThere);
    const [FAILED, ...READ] = CRUSH_PROJECTS_THERE as [string, ...string[]];

    /** The other machine's answer as this machine's snapshot holds it. */
    const here = (value: unknown) => {
      const snapshot = read(value);
      const health: SourceHealth = {
        id: "remote:devbox",
        label: "devbox",
        state: "ok",
        basis: "api",
        parts: snapshot.parts,
        checkedAt: NOW,
      };
      return { generatedAt: NOW, sources: [health], sessions: snapshot.sessions };
    };

    /** What each answer, compared with the last, would tell. */
    const toldOf = (answers: unknown[]) => {
      let memory = EMPTY_CHANGE_MEMORY;
      const told: string[] = [];
      for (const each of answers) {
        const result = sessionChanges(memory, here(each));
        memory = result.memory;
        told.push(...result.changes.map(({ event }) => event), ...result.stopped);
      }
      return told;
    };

    test("each is kept: each Crush project, each Hermes Agent profile and each other source", () => {
      const { parts } = read(everySourceThere(CRUSH_PROJECTS_THERE));
      expect(Object.keys(parts)).toHaveLength(NAMED);
      for (const start of [...CRUSH_PROJECTS_THERE, ...HERMES_PROFILES_THERE]) {
        expect(parts[`remote:devbox:${start}`], start).toBe("database");
      }
    });

    test("the page reads as many as are taken, so it compares that machine's sessions alike", () => {
      const parts = Object.fromEntries(
        Array.from({ length: MAX_REMOTE_PARTS + 1 }, (_, index) => [
          `crush:p${index}/`,
          "database",
        ]),
      );
      const kept = readSource({ id: "remote:devbox", state: "ok", parts }, NOW)?.parts;
      expect(Object.keys(kept ?? {})).toHaveLength(MAX_REMOTE_PARTS);
    });

    test("a Crush project not read there for one poll ends none of its sessions here", () => {
      const every = everySourceThere(CRUSH_PROJECTS_THERE, SESSIONS);
      const oneNotRead = everySourceThere(
        READ,
        SESSIONS.filter((session) => !session.id.startsWith(FAILED)),
      );
      expect(toldOf([every, every, oneNotRead, every])).toEqual([]);
    });

    test("past the limit each source is one part, so a project not read there shows its session as ended here", () => {
      const more = Array.from({ length: MAX_REMOTE_PARTS }, (_, index) => `crush:more-${index}/`);
      const past = [...CRUSH_PROJECTS_THERE, ...more];
      const { parts } = read(everySourceThere(past));
      expect(Object.keys(parts)).toHaveLength(KNOWN_WAYS.size);
      expect(parts["remote:devbox:crush:"]).toBe("database");

      const every = everySourceThere(past, SESSIONS);
      const oneNotRead = everySourceThere(
        past.filter((start) => start !== FAILED),
        SESSIONS.filter((session) => !session.id.startsWith(FAILED)),
      );
      expect(toldOf([every, every, oneNotRead])).toEqual(["ended"]);
    });
  });

  test("each source there is kept as its name and its state", () => {
    expect(read(snapshotThere()).sources).toEqual([
      { label: "Claude Code", state: "ok" },
      { label: "Codex", state: "unavailable" },
      { label: "Status files", state: "ok" },
    ]);
  });

  test("a source there that misses waits is named in partsMissWaits for its sessions here", () => {
    const sources = sourcesThere().map((each) =>
      each.id === "claude-code" ? { ...each, basis: "registry", missesWaits: true } : each,
    );
    expect(read({ generatedAt: NOW, sources, sessions: [] }).partsMissWaits).toEqual([
      "remote:devbox:claude-code:",
    ]);
  });

  test("each agent there that was found can report what it says, with no Jump, no Stop and no Answer, and Claude Code no Tokens", () => {
    const { agents } = read(snapshotThere());
    // Codex is not on the other machine, so it has no row.
    expect(agents.map((agent) => agent.label)).toEqual(["Claude Code", "Status files"]);
    expect(agents[0]?.capabilities).toEqual({
      ...CLAUDE_CODE_CAPABILITIES,
      jump: { level: "no", reason: "Jump acts on this computer only, not on devbox." },
      tokens: { level: "no", reason: CLAUDE_CODE_TOKENS_THERE },
      stop: { level: "no", reason: "Stop acts on this computer only, not on devbox." },
      answer: { level: "no", reason: "Answer acts on this computer only, not on devbox." },
    });
    expect(agents[1]?.capabilities["needs-you"]).toEqual(
      statusFiles.STATUS_FILE_CAPABILITIES["needs-you"],
    );
  });

  test("an agent there whose Agent Lookout is older, and sends no Stop or Answer, keeps its row, with both as no", () => {
    const sources = sourcesThere();
    const [claude] = sources;
    if (!claude?.capabilities) throw new Error("expected capabilities");
    const { stop: _stop, answer: _answer, ...older } = claude.capabilities;
    claude.capabilities = older as typeof claude.capabilities;
    const [agent] = read({ generatedAt: NOW, sources, sessions: [] }).agents;
    expect(agent?.label).toBe("Claude Code");
    expect(agent?.capabilities.stop.level).toBe("no");
    expect(agent?.capabilities.answer.level).toBe("no");
    expect(agent?.capabilities.names).toEqual(CLAUDE_CODE_CAPABILITIES.names);
  });

  test("an agent there whose Agent Lookout is from before token counts keeps its row, with Tokens as no, naming the machine", () => {
    const sources = sourcesThere().map((source) => ({ ...source, state: "ok" as const }));
    for (const source of sources) {
      if (!source.capabilities) throw new Error("expected capabilities");
      const { tokens: _tokens, ...older } = source.capabilities;
      source.capabilities = older as typeof source.capabilities;
    }
    const { agents } = read({ generatedAt: NOW, sources, sessions: [] });
    expect(agents.map((agent) => agent.label)).toEqual(["Claude Code", "Codex", "Status files"]);
    for (const agent of agents) {
      expect(agent.capabilities.tokens, agent.label).toEqual({
        level: "no",
        reason: "The Agent Lookout on devbox does not send token counts.",
      });
    }
    expect(agents[1]?.capabilities.names).toEqual(codex.CODEX_CAPABILITIES.names);
  });

  test("a Tokens cell that is sent is taken as it was sent, and one that cannot be read loses the row", () => {
    const sources = sourcesThere().map((source) => ({ ...source, state: "ok" as const }));
    const { agents } = read({ generatedAt: NOW, sources, sessions: [] });
    expect(agents.map((agent) => [agent.label, agent.capabilities.tokens])).toEqual([
      ["Claude Code", { level: "no", reason: CLAUDE_CODE_TOKENS_THERE }],
      ["Codex", { level: "yes" }],
      ["Status files", statusFiles.STATUS_FILE_CAPABILITIES.tokens],
    ]);

    const [, codex] = sources;
    if (!codex?.capabilities) throw new Error("expected capabilities");
    codex.capabilities = {
      ...codex.capabilities,
      tokens: { level: "partly" } as unknown as typeof codex.capabilities.tokens,
    };
    expect(read({ generatedAt: NOW, sources, sessions: [] }).agents.map((a) => a.label)).toEqual([
      "Claude Code",
      "Status files",
    ]);
  });

  test("Claude Code there has no Tokens when its machine says yes or partly, or sends a cell that cannot be read, since its counts are read only on that machine", () => {
    const sources = sourcesThere();
    const [claude] = sources;
    if (!claude?.capabilities) throw new Error("expected capabilities");
    for (const tokens of [
      { level: "partly", reason: "On the computer it runs on." },
      { level: "yes" },
      { level: "partly" },
      { level: "no" },
      "partly",
    ]) {
      claude.capabilities = {
        ...claude.capabilities,
        tokens: tokens as typeof claude.capabilities.tokens,
      };
      const [agent] = read({ generatedAt: NOW, sources, sessions: [] }).agents;
      expect(agent?.label).toBe("Claude Code");
      expect(agent?.capabilities.tokens, JSON.stringify(tokens)).toEqual({
        level: "no",
        reason: CLAUDE_CODE_TOKENS_THERE,
      });
    }
  });

  test("Claude Code there keeps the reason its machine gives when it says no to Tokens itself", () => {
    const sources = sourcesThere();
    const [claude] = sources;
    if (!claude?.capabilities) throw new Error("expected capabilities");
    for (const reason of [
      "Agent Lookout does not read the token counts in its transcripts yet.",
      "AGENT_LOOKOUT_LAST_MESSAGE is off.",
    ]) {
      claude.capabilities = { ...claude.capabilities, tokens: { level: "no", reason } };
      const [agent] = read({ generatedAt: NOW, sources, sessions: [] }).agents;
      expect(agent?.label).toBe("Claude Code");
      expect(agent?.capabilities.tokens).toEqual({ level: "no", reason });
    }
  });

  test("a session there keeps the token counts it was sent, through the same check as this machine's", () => {
    const counted = (tokens: unknown) =>
      read(snapshotThere([workingThere({ tokens } as never)])).sessions[0];

    expect(counted({ input: 182_431, cached: 141_002, output: 9_120 })?.tokens).toEqual({
      input: 182_431,
      cached: 141_002,
      output: 9_120,
    });
    expect(counted({ input: 2_048, output: 64 })?.tokens).toEqual({ input: 2_048, output: 64 });
    // Only the three counts are copied.
    expect(
      Object.keys(
        counted({ input: 2_048, cached: 0, output: 64, costUSD: 1, plan_type: "pro" })?.tokens ??
          {},
      ),
    ).toEqual(["input", "cached", "output"]);
    for (const bad of [
      { input: 0, output: 0 },
      { input: -1, output: 10 },
      { input: 10, cached: 11, output: 1 },
      { input: 10.5, output: 1 },
      { input: "10", output: 1 },
      { input: Number.MAX_SAFE_INTEGER + 1, output: 1 },
      "182431 in",
      null,
      undefined,
    ]) {
      const session = counted(bad);
      expect(session?.status, JSON.stringify(bad)).toBe("working");
      expect(session, JSON.stringify(bad)).not.toHaveProperty("tokens");
    }
  });

  test("an agent whose cells cannot all be read has no row", () => {
    const sources = sourcesThere();
    const [claude] = sources;
    if (!claude?.capabilities) throw new Error("expected capabilities");
    const { finished: _left, ...rest } = claude.capabilities;
    claude.capabilities = rest as typeof claude.capabilities;
    expect(read({ generatedAt: NOW, sources, sessions: [] }).agents.map((a) => a.label)).toEqual([
      "Status files",
    ]);
  });

  test("an answer with no list of sessions or of sources is not one", () => {
    expect(readRemoteSnapshot({ sessions: [] }, "devbox", NOW)).toBeNull();
    expect(readRemoteSnapshot({ sources: [] }, "devbox", NOW)).toBeNull();
    expect(readRemoteSnapshot([], "devbox", NOW)).toBeNull();
    expect(readRemoteSnapshot(null, "devbox", NOW)).toBeNull();
  });
});
