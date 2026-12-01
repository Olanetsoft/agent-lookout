import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync } from "node:fs";
import { copyFile, mkdir, readFile, realpath, symlink, writeFile } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build, transform } from "esbuild";
import { describe, expect, onTestFinished, test, vi } from "vitest";

import { createCollector } from "@collector/collector";
import { createAppServer } from "@collector/hosts/server";
import type { SessionsSnapshot } from "@core/sessions/session";
import { makeSession } from "@tests/fixtures/session";
import { statusFile } from "@tests/fixtures/statusFiles";
import { closedPort, listen, request } from "@tests/support/node/http";
import { makeClaudeHome, NO_SETTINGS_FILE, tempDir } from "@tests/support/node/tempFiles";
import { fakeSystemNotifier } from "@tests/support/channels/systemNotifier";

// The command as people run it: `bin/agent-lookout.mjs`, as a process of its
// own, asking a real collector that reads stand-in folders on a free port.
// Every run names its address, so no test ever asks an Agent Lookout that is
// running on this machine for real.

const bin = fileURLToPath(new URL("../../../bin/agent-lookout.mjs", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const moduleLogUrl = new URL("../../support/node/moduleLog.mjs", import.meta.url).href;

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

interface Ran {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface RunHow {
  /** Another copy of the command's file to run. */
  program?: string;
  /** An output closed before the command can write to it, as `| head -0` closes stdout. */
  close?: "stdout" | "stderr";
  /** Options for Node itself, given before the command's file. */
  nodeOptions?: string[];
}

/** Runs the command with an environment that holds nothing from the shell but PATH. */
function run(
  args: string[],
  env: Record<string, string> = {},
  { program = bin, close, nodeOptions = [] }: RunHow = {},
): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...nodeOptions, program, ...args], {
      env: { PATH: process.env.PATH ?? "/usr/bin:/bin", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    if (close === "stdout") child.stdout.destroy();
    else child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    if (close === "stderr") child.stderr.destroy();
    else child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/**
 * A real collector and server on a free loopback port, reading an empty Claude
 * home, an empty Codex home and a folder of status files holding `files`, with
 * tmux off, the `claude` command never run and notifications shown nowhere.
 * Resolves once a poll has read the files.
 */
async function startLookout(files: Record<string, string>): Promise<string> {
  const statusDir = await tempDir();
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(statusDir, name), content);
  }
  const collector = createCollector({
    version: "0.0.0-test",
    env: {
      AGENT_LOOKOUT_HISTORY: "off",
      AGENT_LOOKOUT_SETTINGS_FILE: NO_SETTINGS_FILE,
      AGENT_LOOKOUT_CLAUDE_HOME: await makeClaudeHome(),
      AGENT_LOOKOUT_CLAUDE_FEED: "off",
      AGENT_LOOKOUT_CODEX_HOME: await tempDir(),
      AGENT_LOOKOUT_ANTIGRAVITY_HOME: await tempDir(),
      AGENT_LOOKOUT_ANTIGRAVITY_APP_HOME: await tempDir(),
      AGENT_LOOKOUT_VIBE_SESSION_DIR: await tempDir(),
      AGENT_LOOKOUT_GEMINI_CLI_HOME: await tempDir(),
      AGENT_LOOKOUT_OPENCODE_HOME: await tempDir(),
      AGENT_LOOKOUT_QWEN_HOME: await tempDir(),
      AGENT_LOOKOUT_HERMES_HOME: await tempDir(),
      AGENT_LOOKOUT_CLINE_HOME: await tempDir(),
      AGENT_LOOKOUT_GOOSE_HOME: await tempDir(),
      AGENT_LOOKOUT_PI_HOME: await tempDir(),
      AGENT_LOOKOUT_KIMI_CODE_HOME: await tempDir(),
      AGENT_LOOKOUT_CONTINUE_HOME: await tempDir(),
      AGENT_LOOKOUT_CRUSH_HOME: await tempDir(),
      AGENT_LOOKOUT_KILO_HOME: await tempDir(),
      AGENT_LOOKOUT_MIMO_CODE_HOME: await tempDir(),
      AGENT_LOOKOUT_KIMCHI_HOME: await tempDir(),
      AGENT_LOOKOUT_PRIME_AGENT_HOME: await tempDir(),
      AGENT_LOOKOUT_FX_HOME: await tempDir(),
      AGENT_LOOKOUT_UNREAL_AGENT_SESSION_DIR: await tempDir(),
      AGENT_LOOKOUT_AUTOHAND_HOME: await tempDir(),
      AGENT_LOOKOUT_DEEPSEEK_HARNESS_HOME: await tempDir(),
      AGENT_LOOKOUT_DROID_HOME: await tempDir(),
      AGENT_LOOKOUT_GROK_HOME: await tempDir(),
      AGENT_LOOKOUT_OMP_HOME: await tempDir(),
      AGENT_LOOKOUT_MUSE_CODE_HOME: await tempDir(),
      AGENT_LOOKOUT_COPILOT_HOME: await tempDir(),
      AGENT_LOOKOUT_KIRO_HOME: await tempDir(),
      AGENT_LOOKOUT_STATUS_DIR: statusDir,
      AGENT_LOOKOUT_TMUX: "off",
    },
    notifier: fakeSystemNotifier(),
  });
  const port = await listen(createAppServer({ distDir: await tempDir(), api: collector.handler }));
  collector.start();
  onTestFinished(() => collector.stop());
  await vi.waitFor(
    async () => {
      const snapshot = (await request(port, "/api/sessions")).json<SessionsSnapshot>();
      expect(snapshot.sessions).toHaveLength(Object.keys(files).length);
    },
    { timeout: 10_000 },
  );
  return `http://127.0.0.1:${port}`;
}

/** A server of the test's own that answers every request as it is told, and writes each one down. */
async function standIn(status: number, body: string) {
  const requests: { method?: string; url?: string; headers: IncomingHttpHeaders }[] = [];
  const port = await listen(
    createServer((req, res) => {
      requests.push({ method: req.method, url: req.url, headers: req.headers });
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(body);
    }),
  );
  return { address: `http://127.0.0.1:${port}`, requests };
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

/** Two sessions waiting, from now: called in each test, so a slow run does not age the waits. */
function someWaiting(): Record<string, string> {
  return {
    "checkout-flow.json": statusFile({
      name: "checkout-flow",
      status: "waiting",
      reason: "permission",
      since: ago(4 * MINUTE + 12 * SECOND),
    }),
    "search-indexing.json": statusFile({
      name: "search-indexing",
      status: "waiting",
      reason: "question",
      since: ago(31 * SECOND),
    }),
    "billing-webhooks.json": statusFile({ name: "billing-webhooks", status: "working" }),
    "docs-site.json": statusFile({ name: "docs-site", status: "working" }),
    "api-rate-limits.json": statusFile({ name: "api-rate-limits", status: "idle" }),
  };
}

const NONE_WAITING = {
  "billing-webhooks.json": statusFile({ name: "billing-webhooks", status: "working" }),
  "email-templates.json": statusFile({ name: "email-templates", status: "idle" }),
};

describe("with sessions waiting", () => {
  test("prints the counts and a line for each, longest wait first, and exits with 1", async () => {
    const address = await startLookout(someWaiting());
    const ran = await run(["status", "--url", address]);

    expect(ran.stderr).toBe("");
    expect(ran.code).toBe(1);
    const lines = ran.stdout.split("\n");
    expect(lines[0]).toBe("2 need you · 2 working · 1 idle");
    // The waits have grown by however long the collector took to read them.
    expect(lines[1]).toMatch(/^checkout-flow {4}Waiting for permission {2}4m \d\ds$/);
    expect(lines[2]).toMatch(/^search-indexing {2}Asked you a question {4}\d\ds$/);
    expect(lines.slice(3)).toEqual([""]);
  }, 20_000);

  test("--json gives the same as JSON, and exits with 1", async () => {
    const address = await startLookout(someWaiting());
    const ran = await run(["status", "--json", "--url", address]);

    expect(ran.code).toBe(1);
    const json = JSON.parse(ran.stdout);
    expect(json).toMatchObject({ counted: true, needsYou: 2, working: 2, idle: 1, stale: 0 });
    expect(json.waiting).toEqual([
      {
        id: "status-files:checkout-flow.json",
        name: "checkout-flow",
        agent: "Night Shift",
        machine: null,
        reason: "permission",
        waitingSince: expect.any(Number),
        waitedMs: expect.any(Number),
      },
      expect.objectContaining({ name: "search-indexing", reason: "question" }),
    ]);
    expect(json.waiting[0].waitedMs).toBeGreaterThanOrEqual(4 * MINUTE + 12 * SECOND);
  }, 20_000);

  test("--count prints only the number, and exits with 1", async () => {
    const address = await startLookout(someWaiting());
    expect(await run(["status", "--count", "--url", address])).toEqual({
      code: 1,
      stdout: "2\n",
      stderr: "",
    });
  }, 20_000);

  test("AGENT_LOOKOUT_URL names the address when --url does not", async () => {
    const address = await startLookout(someWaiting());
    expect(await run(["status", "--count"], { AGENT_LOOKOUT_URL: address })).toEqual({
      code: 1,
      stdout: "2\n",
      stderr: "",
    });
  }, 20_000);
});

describe("with nothing waiting", () => {
  test("each way of printing says so, and exits with 0", async () => {
    const address = await startLookout(NONE_WAITING);

    expect(await run(["status", "--url", address])).toEqual({
      code: 0,
      stdout: "Nothing needs you · 1 working · 1 idle\n",
      stderr: "",
    });
    expect(await run(["status", "--count", "--url", address])).toEqual({
      code: 0,
      stdout: "0\n",
      stderr: "",
    });
    const json = await run(["status", "--json", "--url", address]);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.stdout)).toEqual({
      counted: true,
      needsYou: 0,
      working: 1,
      idle: 1,
      stale: 0,
      waiting: [],
      notConnected: [],
      connecting: [],
    });
  }, 20_000);
});

describe("when it cannot find out", () => {
  test("with nothing listening, it says so in one line, with how to start it, and exits with 2", async () => {
    const address = `http://127.0.0.1:${await closedPort()}`;
    for (const mode of [[], ["--json"], ["--count"]]) {
      const ran = await run(["status", ...mode, "--url", address]);
      expect(ran).toEqual({
        code: 2,
        stdout: "",
        stderr: `Agent Lookout is not running at ${address}. Start it with npx agent-lookout, agent-lookout, or npm start or npm run dev in its folder.\n`,
      });
    }
  }, 20_000);

  test("an answer that is not Agent Lookout's is said in one line, and exits with 2", async () => {
    const page = await standIn(200, "<!doctype html><title>Something else</title>");
    expect(await run(["status", "--url", page.address])).toEqual({
      code: 2,
      stdout: "",
      stderr: `Agent Lookout could not be read at ${page.address}: its answer is not JSON.\n`,
    });

    const refused = await standIn(403, '{"error":"No."}');
    expect((await run(["status", "--count", "--url", refused.address])).stderr).toBe(
      `Agent Lookout could not be read at ${refused.address}: it answered with status 403.\n`,
    );
  }, 20_000);

  test("a server that takes the connection and never answers is given half a second, then exits with 2", async () => {
    let connectedAt = 0;
    const silent = createServer(() => {});
    silent.on("connection", () => (connectedAt = Date.now()));
    const address = `http://127.0.0.1:${await listen(silent)}`;

    const ran = await run(["status", "--count", "--url", address]);
    const waited = Date.now() - connectedAt;
    expect(ran).toEqual({
      code: 2,
      stdout: "",
      stderr: `Agent Lookout could not be read at ${address}: it did not answer in time.\n`,
    });
    // Measured from the connection, so the time it takes Node to start is left out.
    expect(waited).toBeLessThan(1_500);
  }, 20_000);

  test("when the command itself cannot load, it says so in one line, and exits with 2", async () => {
    // A copy of the file where nothing it loads can be found, as while npm ci
    // has removed node_modules in the clone.
    const copy = path.join(await tempDir(), "agent-lookout.mjs");
    await copyFile(bin, copy);

    const ran = await run(["status", "--count"], {}, { program: copy });
    expect(ran.code).toBe(2);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toMatch(/^agent-lookout could not run: .+\n$/);
  }, 20_000);

  test("an address that is not on this machine is refused before anything is asked", async () => {
    const ran = await run(["status", "--url", "http://example.com:4777"]);
    expect(ran.code).toBe(2);
    expect(ran.stdout).toBe("");
    expect(ran.stderr.trimEnd().split("\n")).toHaveLength(1);
    expect(ran.stderr).toMatch(/^--url must be an http address on this machine/);
  }, 20_000);

  test("a mistyped command says what went wrong in one line, and exits with 2", async () => {
    const ran = await run(["status", "--json", "--count"]);
    expect(ran).toEqual({
      code: 2,
      stdout: "",
      stderr: "Choose one of --json and --count. Run agent-lookout --help to see what it takes.\n",
    });
  }, 20_000);
});

describe("what it sends and what it prints", () => {
  test("a plain GET of /api/sessions, with no Origin and nothing said about notifications", async () => {
    const snapshot: SessionsSnapshot = {
      generatedAt: Date.now(),
      sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: Date.now() }],
      sessions: [],
    };
    const server = await standIn(200, JSON.stringify(snapshot));
    expect((await run(["status", "--url", server.address])).code).toBe(0);

    expect(server.requests).toHaveLength(1);
    const [asked] = server.requests;
    expect(asked?.method).toBe("GET");
    expect(asked?.url).toBe("/api/sessions");
    expect(asked?.headers.host).toBe(server.address.slice("http://".length));
    expect(asked?.headers.origin).toBeUndefined();
    expect(asked?.headers["x-agent-lookout-notifications"]).toBeUndefined();
  }, 20_000);

  test("localhost reaches Agent Lookout listening on [::1] only, as npm run dev may", async () => {
    const snapshot = {
      generatedAt: Date.now(),
      sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: Date.now() }],
      sessions: [makeSession({ name: "docs-site", status: "needs-you", statusSince: null })],
    };
    const port = await listen(
      createServer((_req, res) => res.end(JSON.stringify(snapshot))),
      "::1",
    );
    expect(await run(["status", "--count", "--url", `http://localhost:${port}`])).toEqual({
      code: 1,
      stdout: "1\n",
      stderr: "",
    });
  }, 20_000);

  test("a reader that stops early changes nothing: the exit code still says what was found", async () => {
    const quiet: SessionsSnapshot = {
      generatedAt: Date.now(),
      sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: Date.now() }],
      sessions: [],
    };
    const server = await standIn(200, JSON.stringify(quiet));
    for (const mode of [[], ["--json"], ["--count"]]) {
      const ran = await run(["status", ...mode, "--url", server.address], {}, { close: "stdout" });
      expect(ran, JSON.stringify(mode)).toEqual({ code: 0, stdout: "", stderr: "" });
    }

    const address = `http://127.0.0.1:${await closedPort()}`;
    const unheard = await run(["status", "--count", "--url", address], {}, { close: "stderr" });
    expect(unheard.code).toBe(2);
  }, 20_000);

  test("a hostile name reaches the terminal with nothing in it a terminal would act on", async () => {
    const esc = String.fromCharCode(0x1b);
    const bel = String.fromCharCode(0x07);
    const name = `${esc}]0;owned${bel}${esc}[2J${esc}[31mcheckout-flow${esc}[0m\nsecond line`;
    const snapshot = {
      generatedAt: Date.now(),
      sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: Date.now() }],
      sessions: [
        makeSession({ name, status: "needs-you", waitingReason: "permission", statusSince: null }),
      ],
    };
    const server = await standIn(200, JSON.stringify(snapshot));

    const text = await run(["status", "--url", server.address]);
    expect(text.code).toBe(1);
    expect(text.stdout).toBe(
      "1 needs you · 0 working · 0 idle\ncheckout-flow second line  Waiting for permission  –\n",
    );

    const json = await run(["status", "--json", "--url", server.address]);
    expect(json.stdout).not.toContain(esc);
    expect(JSON.parse(json.stdout).waiting[0].name).toBe(name);
  }, 20_000);

  test("run as tmux runs a status line, a # in a name is doubled, and only then", async () => {
    const snapshot = {
      generatedAt: Date.now(),
      sources: [{ id: "claude-code", label: "Claude Code", state: "ok", checkedAt: Date.now() }],
      sessions: [makeSession({ name: "#[fg=red]#{host}", status: "needs-you", statusSince: null })],
    };
    const server = await standIn(200, JSON.stringify(snapshot));

    // Neither stdin nor stdout of the child is a terminal, as with a job tmux runs.
    const asTmux = await run(["status", "--url", server.address], { TMUX: "/tmp/tmux-0/x,1,0" });
    expect(asTmux.stdout.split("\n")[1]).toBe("##[fg=red]##{host}  Waiting for you  –");
    const elsewhere = await run(["status", "--url", server.address]);
    expect(elsewhere.stdout.split("\n")[1]).toBe("#[fg=red]#{host}  Waiting for you  –");
  }, 20_000);

  test("--version and -v print the version in package.json, and exit with 0", async () => {
    const pkg = JSON.parse(await readFile(path.join(repoRoot, "package.json"), "utf8")) as {
      version: string;
    };
    for (const flag of ["--version", "-v"]) {
      expect(await run([flag])).toEqual({ code: 0, stdout: `${pkg.version}\n`, stderr: "" });
    }
  }, 20_000);

  test("--help prints the usage and the exit codes, and exits with 0", async () => {
    const ran = await run(["--help"]);
    expect(ran.code).toBe(0);
    expect(ran.stdout).toMatch(/^Usage: agent-lookout \[start\] \[--port <number>\] \[--open\]\n/);
    expect(ran.stdout).toContain("agent-lookout status [--json | --count]");
    expect(ran.stdout).toContain("1  One or more sessions need you");
  }, 20_000);
});

/**
 * A folder laid out as the package is, with a copy of the command's file in
 * `bin/` and whatever else the test writes. `link` names folders of this
 * clone to put in it as links, such as `src` and `node_modules`, so the copy
 * runs this clone's own code.
 */
async function packageFolder(
  files: Record<string, string>,
  link: string[] = [],
): Promise<{ dir: string; program: string }> {
  // By its real path, which is how Node names the file it runs.
  const dir = await realpath(await tempDir());
  await mkdir(path.join(dir, "bin"));
  const program = path.join(dir, "bin", "agent-lookout.mjs");
  await copyFile(bin, program);
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), content);
  }
  for (const name of link) await symlink(path.join(repoRoot, name), path.join(dir, name));
  return { dir, program };
}

/** A stand-in for a module the command loads, which says which one ran and with what. */
const standInCommand = (which: string) => `
export async function runCommand({ argv, stdout, distDir }) {
  stdout.write(${JSON.stringify(which)} + " ran " + JSON.stringify(argv) + " for " + distDir + "\\n");
  return 0;
}
`;

describe("which code it runs", () => {
  test("installed, with no src/ beside it, it runs the bundle in dist/cli/ and serves dist/", async () => {
    const pkg = await packageFolder({
      "dist/cli/agent-lookout.js": standInCommand("the bundle"),
    });

    const ran = await run(["status", "--count"], {}, { program: pkg.program });

    expect(ran).toEqual({
      code: 0,
      stdout: `the bundle ran ["status","--count"] for ${path.join(pkg.dir, "dist")}${path.sep}\n`,
      stderr: "",
    });
  }, 20_000);

  test("in a clone, with src/ beside it, it runs the source through tsx, not a bundle left in dist/", async () => {
    const clone = await packageFolder(
      {
        "package.json": JSON.stringify({ type: "module" }),
        "src/cli/agentLookout.ts": standInCommand("the source"),
        "dist/cli/agent-lookout.js": standInCommand("the bundle"),
      },
      ["node_modules"],
    );

    const ran = await run(["mcp"], {}, { program: clone.program });

    expect(ran.stderr).toBe("");
    expect(ran.stdout).toBe(
      `the source ran ["mcp"] for ${path.join(clone.dir, "dist")}${path.sep}\n`,
    );
    expect(ran.code).toBe(0);
  }, 20_000);

  test("installed, the bundle prints the version in the package's own package.json", async () => {
    const installed = await packageFolder(
      {
        "package.json": JSON.stringify({
          name: "agent-lookout",
          version: "9.8.7-test",
          type: "module",
        }),
      },
      ["node_modules"],
    );
    // Bundled as scripts/build-package.mjs bundles it: split into files, all directly in dist/cli/.
    await build({
      absWorkingDir: repoRoot,
      entryPoints: { "agent-lookout": "src/cli/agentLookout.ts" },
      outdir: path.join(installed.dir, "dist", "cli"),
      bundle: true,
      splitting: true,
      format: "esm",
      platform: "node",
      target: "node22.12",
      packages: "external",
      chunkNames: "[name]-[hash]",
      logLevel: "silent",
    });

    for (const flag of ["--version", "-v"]) {
      expect(await run([flag], {}, { program: installed.program })).toEqual({
        code: 0,
        stdout: "9.8.7-test\n",
        stderr: "",
      });
    }
  }, 30_000);

  test("with neither, it says so in one line, and exits with 2", async () => {
    const empty = await packageFolder({});

    const ran = await run(["--help"], {}, { program: empty.program });

    expect(ran.code).toBe(2);
    expect(ran.stdout).toBe("");
    expect(ran.stderr).toMatch(/^agent-lookout could not run: .+\n$/);
  }, 20_000);
});

/**
 * The option that makes this Node say it is `version`, in `process.versions`
 * and `process.version`, before the command's file runs, as an older Node would.
 */
function asNode(version: string): string {
  const code = [
    `Object.defineProperty(process.versions, "node", { value: ${JSON.stringify(version)} });`,
    `Object.defineProperty(process, "version", { value: ${JSON.stringify(`v${version}`)} });`,
  ].join("");
  return `--import=data:text/javascript,${encodeURIComponent(code)}`;
}

const tooOld = (version: string) =>
  `Agent Lookout needs Node.js 22.12 or newer, and this is Node.js ${version}.\n`;

describe("on a Node.js older than 22.12", () => {
  test("it says in one line which version it needs and which it has, and exits with 1", async () => {
    for (const version of ["16.20.2", "20.19.4", "21.6.1", "22.11.0"]) {
      for (const args of [[], ["start", "--port", "0"], ["mcp"], ["--help"], ["--version"]]) {
        const ran = await run(args, {}, { nodeOptions: [asNode(version)] });
        expect(ran, `${version} ${JSON.stringify(args)}`).toEqual({
          code: 1,
          stdout: "",
          stderr: tooOld(version),
        });
      }
    }
  }, 30_000);

  test("status says the same and exits with 2, because 1 would say a session needs you", async () => {
    for (const args of [["status"], ["status", "--count"], ["status", "--json"]]) {
      expect(await run(args, {}, { nodeOptions: [asNode("20.19.4")] })).toEqual({
        code: 2,
        stdout: "",
        stderr: tooOld("20.19.4"),
      });
    }
  }, 20_000);

  test("it says so before it loads anything, and from 22.12.0 it runs as before", async () => {
    const loaded = async (version: string) => {
      const log = path.join(await tempDir(), "modules.txt");
      await writeFile(log, "");
      const ran = await run(
        ["--version"],
        { MODULE_LOG_FILE: log },
        { nodeOptions: [`--import=${moduleLogUrl}`, asNode(version)] },
      );
      const modules = (await readFile(log, "utf8")).split("\n").filter(Boolean);
      // Less the option that set the version, which Node loads before the command's file.
      return { ran, modules: modules.filter((url) => !url.startsWith("data:")) };
    };

    const old = await loaded("22.11.0");
    expect(old.ran.stderr).toBe(tooOld("22.11.0"));
    expect(old.modules).toEqual([pathToFileURL(bin).href]);

    const enough = await loaded("22.12.0");
    expect(enough.ran).toMatchObject({ code: 0, stderr: "" });
    expect(enough.ran.stdout).toMatch(/^\d+\.\d+\.\d+/);
    expect(enough.modules).toContain("node:fs");
  }, 20_000);

  test("the command's file uses nothing newer than Node 14 can read", async () => {
    // An older Node reads the whole file before it runs the check, so it must
    // be able to read all of it. esbuild rewrites, or refuses, whatever Node
    // 14 cannot read, so the file comes out the same only if it holds none.
    const source = await readFile(bin, "utf8");
    const as = async (target: string) =>
      (await transform(source, { target, format: "esm", loader: "js" })).code;
    expect(await as("node14")).toBe(await as("esnext"));
  }, 20_000);
});

describe("agent-lookout start, as a process", () => {
  /**
   * This clone's own code, serving a stand-in for dist/, so no build is needed
   * or read, started on a port the system picks. Resolves once it has printed
   * where it runs. With `toFile`, it prints to a file, as a start in the
   * background does. With `terminal`, its output says it is a terminal's, as
   * Node says of a real one, so the test needs no terminal of its own.
   */
  async function startClone({ toFile = false, terminal = false } = {}) {
    const clone = await packageFolder(
      { "dist/index.html": "<!doctype html><title>Agent Lookout</title>" },
      ["src", "node_modules"],
    );
    const home = await tempDir();
    const log = path.join(home, "agent-lookout.log");
    const output = toFile ? openSync(log, "w") : "pipe";
    const asTerminal = terminal
      ? [
          `--import=data:text/javascript,${encodeURIComponent(
            'for (const stream of [process.stdout, process.stderr]) Object.defineProperty(stream, "isTTY", { value: true });',
          )}`,
        ]
      : [];
    const child = spawn(process.execPath, [...asTerminal, clone.program, "--port", "0"], {
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: home,
        USERPROFILE: home,
        AGENT_LOOKOUT_CLAUDE_HOME: await makeClaudeHome(),
        AGENT_LOOKOUT_CLAUDE_FEED: "off",
        AGENT_LOOKOUT_CODEX_HOME: await tempDir(),
        AGENT_LOOKOUT_ANTIGRAVITY_HOME: await tempDir(),
        AGENT_LOOKOUT_ANTIGRAVITY_APP_HOME: await tempDir(),
        AGENT_LOOKOUT_VIBE_SESSION_DIR: await tempDir(),
        AGENT_LOOKOUT_GEMINI_CLI_HOME: await tempDir(),
        AGENT_LOOKOUT_OPENCODE_HOME: await tempDir(),
        AGENT_LOOKOUT_QWEN_HOME: await tempDir(),
        AGENT_LOOKOUT_HERMES_HOME: await tempDir(),
        AGENT_LOOKOUT_CLINE_HOME: await tempDir(),
        AGENT_LOOKOUT_GOOSE_HOME: await tempDir(),
        AGENT_LOOKOUT_PI_HOME: await tempDir(),
        AGENT_LOOKOUT_KIMI_CODE_HOME: await tempDir(),
        AGENT_LOOKOUT_CONTINUE_HOME: await tempDir(),
        AGENT_LOOKOUT_CRUSH_HOME: await tempDir(),
        AGENT_LOOKOUT_KILO_HOME: await tempDir(),
        AGENT_LOOKOUT_MIMO_CODE_HOME: await tempDir(),
        AGENT_LOOKOUT_KIMCHI_HOME: await tempDir(),
        AGENT_LOOKOUT_PRIME_AGENT_HOME: await tempDir(),
        AGENT_LOOKOUT_FX_HOME: await tempDir(),
        AGENT_LOOKOUT_UNREAL_AGENT_SESSION_DIR: await tempDir(),
        AGENT_LOOKOUT_AUTOHAND_HOME: await tempDir(),
        AGENT_LOOKOUT_DEEPSEEK_HARNESS_HOME: await tempDir(),
        AGENT_LOOKOUT_DROID_HOME: await tempDir(),
        AGENT_LOOKOUT_GROK_HOME: await tempDir(),
        AGENT_LOOKOUT_OMP_HOME: await tempDir(),
        AGENT_LOOKOUT_MUSE_CODE_HOME: await tempDir(),
        AGENT_LOOKOUT_COPILOT_HOME: await tempDir(),
        AGENT_LOOKOUT_KIRO_HOME: await tempDir(),
        AGENT_LOOKOUT_STATUS_DIR: await tempDir(),
        AGENT_LOOKOUT_TMUX: "off",
        AGENT_LOOKOUT_TERMINAL_JUMP: "off",
        AGENT_LOOKOUT_EDITOR_JUMP: "off",
        AGENT_LOOKOUT_HISTORY: "off",
        AGENT_LOOKOUT_SETTINGS_FILE: NO_SETTINGS_FILE,
      },
      stdio: ["ignore", output, output],
    });
    if (typeof output === "number") closeSync(output);
    const exited = new Promise<number | null>((resolve) => child.once("exit", resolve));
    onTestFinished(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await exited;
    });
    let piped = "";
    child.stdout?.on("data", (chunk: Buffer) => (piped += chunk.toString("utf8")));
    child.stderr?.on("data", (chunk: Buffer) => (piped += chunk.toString("utf8")));
    const printed = () => (toFile ? readFileSync(log, "utf8") : piped);

    // The two lines can arrive in separate chunks, so wait for the second as well.
    await vi.waitFor(
      () => expect(printed()).toMatch(/is running at http:\/\/127\.0\.0\.1:\d+\n.*\n/),
      {
        timeout: 15_000,
      },
    );
    const port = Number(/127\.0\.0\.1:(\d+)/.exec(printed())?.[1]);
    return { child, exited, port, printed };
  }

  test("serves the dist/ beside bin/ on the port it is given, and prints the address", async () => {
    const { port, printed } = await startClone();
    expect(printed()).toBe(
      `Agent Lookout is running at http://127.0.0.1:${port}\nIt listens on this machine only. Press Ctrl+C to stop.\n`,
    );
    expect((await request(port, "/")).body).toContain("<title>Agent Lookout</title>");
    expect((await request(port, "/api/health")).status).toBe(200);
  }, 30_000);

  // Windows has no SIGINT to send another program: a signal there ends it outright.
  test.skipIf(process.platform === "win32")(
    "stops on Ctrl+C with 0",
    async () => {
      const { child, exited, port } = await startClone();
      expect((await request(port, "/api/health")).status).toBe(200);
      child.kill("SIGINT");
      expect(await exited).toBe(0);
    },
    30_000,
  );

  // As `nohup npx --yes agent-lookout > agent-lookout.log 2>&1 &` starts it.
  // Node does not keep the SIGHUP that nohup ignores, so what is checked is
  // Agent Lookout's own answer to it, which a closing terminal sends.
  test.skipIf(process.platform === "win32")(
    "printing to a file, it keeps running when its terminal closes",
    async () => {
      const { child, port, printed } = await startClone({ toFile: true });
      child.kill("SIGHUP");
      child.kill("SIGHUP");
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      expect(child.exitCode).toBeNull();
      expect(child.signalCode).toBeNull();
      expect((await request(port, "/api/health")).status).toBe(200);
      expect(printed()).toContain("Press Ctrl+C to stop.");
    },
    30_000,
  );

  test.skipIf(process.platform === "win32")(
    "in a terminal, it stops with 0 when that terminal closes",
    async () => {
      const { child, exited, port } = await startClone({ terminal: true });
      expect((await request(port, "/api/health")).status).toBe(200);
      child.kill("SIGHUP");
      expect(await exited).toBe(0);
    },
    30_000,
  );

  // As `agent-lookout 2>&1 | tee agent-lookout.log` prints, in a terminal
  // that also ends tee as it closes.
  test.skipIf(process.platform === "win32")(
    "printing to a pipe, it stops with 0 when its terminal closes",
    async () => {
      const { child, exited, port } = await startClone();
      expect((await request(port, "/api/health")).status).toBe(200);
      child.kill("SIGHUP");
      expect(await exited).toBe(0);
    },
    30_000,
  );
});
