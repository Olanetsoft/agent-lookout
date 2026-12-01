import { execFileSync } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { describe, expect, onTestFinished, test, vi } from "vitest";

import { runStandalone } from "@collector/hosts/standalone";
import { request } from "@tests/support/node/http";
import {
  makeClaudeHome,
  NO_SETTINGS_FILE,
  tempDir,
  writeStub,
} from "@tests/support/node/tempFiles";

// The standalone host, run inside this process against a temporary folder, so
// what it does with a built dashboard, and without one, is checked on every run
// whether or not `npm run build` has been. The real `npm start` process is
// started in serve.test.ts.

type Signal = "SIGINT" | "SIGTERM" | "SIGHUP";

/** Where the stand-in process prints, and the system it says it runs on. */
interface StandIn {
  /** The file descriptor its output goes to. A terminal's when left out. */
  printsTo?: number;
  /** This one's when left out. */
  platform?: NodeJS.Platform;
}

/**
 * A stand-in for the process the host runs in: it records the signals it is
 * given and every exit.
 */
function standInProcess({ printsTo, platform = process.platform }: StandIn = {}) {
  const listeners = new Map<Signal, () => void>();
  const exits: number[] = [];
  const output = printsTo === undefined ? { fd: 1, isTTY: true } : { fd: printsTo, isTTY: false };
  return {
    host: {
      once(signal: Signal, listener: () => void) {
        listeners.set(signal, listener);
      },
      on(signal: Signal, listener: () => void) {
        listeners.set(signal, listener);
      },
      stdout: output,
      stderr: output,
      platform,
      exit(code: number) {
        exits.push(code);
      },
    },
    listeners,
    exits,
    /** Sends a signal, as Ctrl+C or `kill` would, if the host listens for it. */
    send(signal: Signal) {
      const listener = listeners.get(signal);
      // The host listens for SIGHUP each time, and for the others once.
      if (signal !== "SIGHUP") listeners.delete(signal);
      listener?.();
    },
  };
}

/** Collects what the host prints, as `console` would show it. */
function printer() {
  const logged: string[] = [];
  const errors: string[] = [];
  return {
    print: { log: (line: string) => logged.push(line), error: (line: string) => errors.push(line) },
    logged,
    errors,
  };
}

/** A folder laid out like `dist/`, with a page in it or not. */
async function distFolder(withPage: boolean): Promise<string> {
  const dir = await tempDir();
  if (withPage) {
    await writeFile(path.join(dir, "index.html"), "<!doctype html><title>Agent Lookout</title>");
  }
  return dir;
}

/**
 * Settings that name nothing on this machine: an empty Claude home, a
 * stand-in `claude` that lists no sessions, an empty Codex home, empty
 * Antigravity, Mistral Vibe, Gemini CLI, OpenCode, Qwen Code, Hermes Agent,
 * Cline, Goose, Pi, Kimi Code, Continue, Crush, Kilo Code, MiMo Code, Kimchi, Prime Agent, fx,
 * Unreal Agent, Autohand Code, DeepSeek Harness, Droid, Grok Build, Oh My Pi, Muse Code, Copilot CLI and Kiro CLI folders, an empty folder of status files and tmux turned off, on a free port. The poller runs in
 * this process, so anything less would read the real `~/.claude`, `~/.codex`, `~/.vibe`,
 * `~/.gemini`, `~/.local/share/opencode`, `~/.qwen`, `~/.hermes`, `~/.cline`,
 * `~/.local/share/goose`, `~/.pi`, `~/.kimi-code`, `~/.continue`, `~/.local/share/crush`,
 * `~/.local/share/kilo`, `~/.local/share/mimocode`, `~/.config/kimchi`, `~/.prime/agent`, `~/.fx`,
 * `~/.local/state/unreal-agent`, `~/.autohand`, `~/.dsh`, `~/.factory`, `~/.grok`, `~/.omp`, `~/.local/share/muse`, `~/.copilot`, `~/.kiro` and `~/.agent-lookout` and run the real `claude`.
 */
async function isolatedEnv(overrides: Record<string, string> = {}) {
  const claudeHome = await makeClaudeHome();
  const codexHome = await tempDir();
  const antigravityHome = await tempDir();
  const antigravityAppHome = await tempDir();
  const vibeSessionDir = await tempDir();
  const geminiCliHome = await tempDir();
  const opencodeHome = await tempDir();
  const qwenHome = await tempDir();
  const hermesHome = await tempDir();
  const clineHome = await tempDir();
  const gooseHome = await tempDir();
  const piHome = await tempDir();
  const kimiCodeHome = await tempDir();
  const continueHome = await tempDir();
  const crushHome = await tempDir();
  const kiloHome = await tempDir();
  const mimoCodeHome = await tempDir();
  const kimchiHome = await tempDir();
  const primeAgentHome = await tempDir();
  const fxHome = await tempDir();
  const unrealAgentSessionDir = await tempDir();
  const autohandHome = await tempDir();
  const deepseekHarnessHome = await tempDir();
  const droidHome = await tempDir();
  const grokHome = await tempDir();
  const ompHome = await tempDir();
  const museHome = await tempDir();
  const copilotHome = await tempDir();
  const kiroHome = await tempDir();
  const statusDir = await tempDir();
  const stub = await writeStub("echo '[]'");
  return {
    claudeHome,
    codexHome,
    antigravityHome,
    antigravityAppHome,
    vibeSessionDir,
    geminiCliHome,
    opencodeHome,
    qwenHome,
    hermesHome,
    clineHome,
    gooseHome,
    piHome,
    kimiCodeHome,
    continueHome,
    crushHome,
    kiloHome,
    mimoCodeHome,
    kimchiHome,
    primeAgentHome,
    fxHome,
    unrealAgentSessionDir,
    autohandHome,
    deepseekHarnessHome,
    droidHome,
    grokHome,
    ompHome,
    museHome,
    copilotHome,
    kiroHome,
    statusDir,
    env: {
      AGENT_LOOKOUT_CLAUDE_HOME: claudeHome,
      AGENT_LOOKOUT_CLAUDE_BIN: stub,
      AGENT_LOOKOUT_CODEX_HOME: codexHome,
      AGENT_LOOKOUT_ANTIGRAVITY_HOME: antigravityHome,
      AGENT_LOOKOUT_ANTIGRAVITY_APP_HOME: antigravityAppHome,
      AGENT_LOOKOUT_VIBE_SESSION_DIR: vibeSessionDir,
      AGENT_LOOKOUT_GEMINI_CLI_HOME: geminiCliHome,
      AGENT_LOOKOUT_OPENCODE_HOME: opencodeHome,
      AGENT_LOOKOUT_QWEN_HOME: qwenHome,
      AGENT_LOOKOUT_HERMES_HOME: hermesHome,
      AGENT_LOOKOUT_CLINE_HOME: clineHome,
      AGENT_LOOKOUT_GOOSE_HOME: gooseHome,
      AGENT_LOOKOUT_PI_HOME: piHome,
      AGENT_LOOKOUT_KIMI_CODE_HOME: kimiCodeHome,
      AGENT_LOOKOUT_CONTINUE_HOME: continueHome,
      AGENT_LOOKOUT_CRUSH_HOME: crushHome,
      AGENT_LOOKOUT_KILO_HOME: kiloHome,
      AGENT_LOOKOUT_MIMO_CODE_HOME: mimoCodeHome,
      AGENT_LOOKOUT_KIMCHI_HOME: kimchiHome,
      AGENT_LOOKOUT_PRIME_AGENT_HOME: primeAgentHome,
      AGENT_LOOKOUT_FX_HOME: fxHome,
      AGENT_LOOKOUT_UNREAL_AGENT_SESSION_DIR: unrealAgentSessionDir,
      AGENT_LOOKOUT_AUTOHAND_HOME: autohandHome,
      AGENT_LOOKOUT_DEEPSEEK_HARNESS_HOME: deepseekHarnessHome,
      AGENT_LOOKOUT_DROID_HOME: droidHome,
      AGENT_LOOKOUT_GROK_HOME: grokHome,
      AGENT_LOOKOUT_OMP_HOME: ompHome,
      AGENT_LOOKOUT_MUSE_CODE_HOME: museHome,
      AGENT_LOOKOUT_COPILOT_HOME: copilotHome,
      AGENT_LOOKOUT_KIRO_HOME: kiroHome,
      AGENT_LOOKOUT_STATUS_DIR: statusDir,
      AGENT_LOOKOUT_TMUX: "off",
      AGENT_LOOKOUT_PORT: "0",
      AGENT_LOOKOUT_HISTORY: "off",
      AGENT_LOOKOUT_SETTINGS_FILE: NO_SETTINGS_FILE,
      ...overrides,
    },
  };
}

/** Starts the host and makes sure it is stopped when the test finishes, however it ends. */
async function start(distDir: string, env: Record<string, string>, standIn?: StandIn) {
  const proc = standInProcess(standIn);
  const out = printer();
  const address = await runStandalone({ distDir, env, print: out.print, process: proc.host });
  onTestFinished(async () => {
    if (!proc.listeners.has("SIGTERM")) return;
    const before = proc.exits.length;
    proc.send("SIGTERM");
    await vi.waitFor(() => expect(proc.exits.length).toBeGreaterThan(before));
  });
  return { address, ...proc, ...out };
}

describe("the standalone host", () => {
  test("with no page in the folder it says how to build one, listens on nothing and fails", async () => {
    const { env } = await isolatedEnv();
    const host = await start(await distFolder(false), env);

    expect(host.address).toBeNull();
    expect(host.errors).toEqual([
      "The dashboard has not been built yet. Run `npm run build`, then start it again.",
    ]);
    expect(host.logged).toEqual([]);
    expect(host.exits).toEqual([1]);
    // Nothing was started, so there is nothing for a signal to stop.
    expect([...host.listeners.keys()]).toEqual([]);
  });

  test("a refused address or port is said before a missing build", async () => {
    const noPage = await distFolder(false);

    const host = await start(noPage, (await isolatedEnv({ AGENT_LOOKOUT_HOST: "0.0.0.0" })).env);
    expect(host.address).toBeNull();
    expect(host.exits).toEqual([1]);
    expect(host.errors).toHaveLength(1);
    expect(host.errors[0]).toMatch(
      /^AGENT_LOOKOUT_HOST is set to 0\.0\.0\.0\. Agent Lookout only listens on this machine/,
    );

    const port = await start(noPage, (await isolatedEnv({ AGENT_LOOKOUT_PORT: "http" })).env);
    expect(port.address).toBeNull();
    expect(port.exits).toEqual([1]);
    expect(port.errors).toEqual([
      "AGENT_LOOKOUT_PORT is set to http. Use a port number from 0 to 65535, or leave it unset for 4777.",
    ]);
  });

  test("with a page it serves the page and the API on loopback, refuses a foreign Host and stops cleanly", async () => {
    const {
      env,
      claudeHome,
      codexHome,
      antigravityHome,
      antigravityAppHome,
      vibeSessionDir,
      geminiCliHome,
      opencodeHome,
      qwenHome,
      hermesHome,
      clineHome,
      gooseHome,
      piHome,
      kimiCodeHome,
      continueHome,
      crushHome,
      kiloHome,
      mimoCodeHome,
      kimchiHome,
      primeAgentHome,
      fxHome,
      unrealAgentSessionDir,
      autohandHome,
      deepseekHarnessHome,
      droidHome,
      grokHome,
      ompHome,
      museHome,
      copilotHome,
      kiroHome,
      statusDir,
    } = await isolatedEnv();
    const host = await start(await distFolder(true), env);

    const address = host.address as AddressInfo;
    expect(address.address).toBe("127.0.0.1");
    expect(address.port).toBeGreaterThan(0);
    expect(host.logged).toEqual([
      `Agent Lookout is running at http://127.0.0.1:${address.port}`,
      "It listens on this machine only. Press Ctrl+C to stop.",
    ]);
    expect(host.errors).toEqual([]);
    expect(host.exits).toEqual([]);
    expect([...host.listeners.keys()].sort()).toEqual(["SIGHUP", "SIGINT", "SIGTERM"]);

    const page = await request(address.port, "/");
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(page.headers["x-frame-options"]).toBe("DENY");
    expect(page.body).toContain("<title>Agent Lookout</title>");

    const health = await request(address.port, "/api/health");
    expect(health.status).toBe(200);
    expect(health.json()).toMatchObject({ ok: true });

    // The settings it was given reached the adapters: Claude Code reads the
    // temporary registry folder, the stand-in claude lists nothing, Codex
    // looks in the empty temporary folder, and so do status files.
    await expect
      .poll(
        async () =>
          (await request(address.port, "/api/sessions")).json<{
            sources: { id: string; state: string; watching?: { label: string; value: string }[] }[];
            sessions: unknown[];
          }>(),
        { timeout: 10_000 },
      )
      .toMatchObject({
        sources: [
          {
            id: "claude-code",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Registry folder", value: path.join(claudeHome, "sessions") },
            ]),
          },
          {
            id: "codex",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(codexHome, "sessions") },
            ]),
          },
          {
            id: "antigravity-cli",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Conversations folder", value: path.join(antigravityHome, "brain") },
            ]),
          },
          {
            id: "antigravity-app",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Conversations folder", value: path.join(antigravityAppHome, "brain") },
            ]),
          },
          {
            id: "mistral-vibe",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(vibeSessionDir, "unified") },
            ]),
          },
          {
            id: "gemini-cli",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(geminiCliHome, "tmp") },
            ]),
          },
          {
            id: "opencode",
            // Nothing of OpenCode's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Database", value: path.join(opencodeHome, "opencode.db") },
            ]),
          },
          {
            id: "qwen-code",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(qwenHome, "sessions") },
            ]),
          },
          {
            id: "hermes-agent",
            // Nothing of Hermes Agent's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Hermes folder", value: hermesHome },
              {
                label: "Command run",
                value:
                  process.platform === "win32" ? "not run on Windows" : "when a database changes",
              },
            ]),
          },
          {
            id: "cline",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(clineHome, "data", "sessions") },
            ]),
          },
          {
            id: "goose",
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Data folder", value: gooseHome },
              {
                label: "Command run",
                value:
                  process.platform === "win32" ? "not run on Windows" : "when the database changes",
              },
            ]),
          },
          {
            id: "pi",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(piHome, "sessions") },
            ]),
          },
          {
            id: "kimi-code",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(kimiCodeHome, "sessions") },
            ]),
          },
          {
            id: "continue",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(continueHome, "sessions") },
            ]),
          },
          {
            id: "crush",
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Data folder", value: crushHome },
              {
                label: "Command run",
                value:
                  process.platform === "win32" ? "not run on Windows" : "when a database changes",
              },
            ]),
          },
          {
            id: "kilo-code",
            // Nothing of Kilo Code's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Data folder", value: kiloHome },
              {
                label: "Command run",
                value:
                  process.platform === "win32" ? "not run on Windows" : "when the database changes",
              },
            ]),
          },
          {
            id: "mimo-code",
            // Nothing of MiMo Code's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Data folder", value: mimoCodeHome },
              {
                label: "Command run",
                value:
                  process.platform === "win32" ? "not run on Windows" : "when the database changes",
              },
            ]),
          },
          {
            id: "kimchi",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(kimchiHome, "sessions") },
            ]),
          },
          {
            id: "prime-agent",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(primeAgentHome, "sessions") },
              { label: "Leases folder", value: path.join(primeAgentHome, "session-leases") },
            ]),
          },
          {
            id: "fx",
            // Nothing of fx's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(fxHome, "sessions", "v2") },
            ]),
          },
          {
            id: "unreal-agent",
            // Nothing of Unreal Agent's is read on Windows.
            state: process.platform === "win32" ? "unavailable" : "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: unrealAgentSessionDir },
            ]),
          },
          {
            id: "autohand-code",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Heartbeats folder", value: path.join(autohandHome, "active-agents") },
              { label: "Sessions folder", value: path.join(autohandHome, "sessions") },
            ]),
          },
          {
            id: "deepseek-harness",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(deepseekHarnessHome, "sessions") },
            ]),
          },
          {
            id: "droid",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(droidHome, "sessions") },
            ]),
          },
          {
            id: "grok-build",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(grokHome, "sessions") },
            ]),
          },
          {
            id: "oh-my-pi",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(ompHome, "sessions") },
            ]),
          },
          {
            id: "muse-code",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(museHome, "sessions") },
            ]),
          },
          {
            id: "copilot-cli",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(copilotHome, "session-state") },
            ]),
          },
          {
            id: "kiro-cli",
            state: "ok",
            watching: expect.arrayContaining([
              { label: "Sessions folder", value: path.join(kiroHome, "sessions") },
            ]),
          },
          {
            id: "status-files",
            state: "ok",
            watching: expect.arrayContaining([{ label: "Folder", value: statusDir }]),
          },
        ],
        sessions: [],
      });

    for (const target of ["/", "/api/sessions"]) {
      const refused = await request(address.port, target, { headers: { Host: "evil.example" } });
      expect(refused.status, target).toBe(403);
    }

    host.send("SIGTERM");
    await vi.waitFor(() => expect(host.exits).toEqual([0]));
    // Closed: a new connection is refused, or reset if it caught the socket closing.
    await expect(request(address.port, "/api/health")).rejects.toThrow(/ECONNREFUSED|ECONNRESET/);
  });

  test.each([
    ["Ctrl+C", "SIGINT"],
    ["its terminal closing", "SIGHUP"],
  ] as const)("%s stops it the same way", async (_, signal) => {
    const { env } = await isolatedEnv();
    const host = await start(await distFolder(true), env);
    const { port } = host.address as AddressInfo;

    host.send(signal);

    await vi.waitFor(() => expect(host.exits).toEqual([0]));
    await expect(request(port, "/api/health")).rejects.toThrow(/ECONNREFUSED|ECONNRESET/);
  });

  /** Opens a file to print to for as long as the test runs. */
  const printingTo = (file: string, flags: string) => {
    const fd = openSync(file, flags);
    onTestFinished(() => closeSync(fd));
    return fd;
  };

  const keptOutputs: [string, () => Promise<string>][] = [
    ["a file", async () => path.join(await tempDir(), "agent-lookout.log")],
  ];
  // Windows has no /dev/null.
  if (process.platform !== "win32") keptOutputs.push(["/dev/null", async () => "/dev/null"]);

  test.each(keptOutputs)(
    "away from Windows, with its output going to %s, a terminal closing leaves it running, and SIGTERM still stops it",
    async (_, file) => {
      const { env } = await isolatedEnv();
      const host = await start(await distFolder(true), env, {
        printsTo: printingTo(await file(), "w"),
        // As on macOS, whatever system the test runs on.
        platform: "darwin",
      });
      const { port } = host.address as AddressInfo;

      host.send("SIGHUP");
      host.send("SIGHUP");

      expect(host.exits).toEqual([]);
      expect((await request(port, "/api/health")).status).toBe(200);
      host.send("SIGTERM");
      await vi.waitFor(() => expect(host.exits).toEqual([0]));
    },
  );

  // Windows sends SIGHUP as the console window closes, and ends the process
  // about 10 seconds later whatever it does.
  test("on Windows, with its output going to a file, its console window closing stops it", async () => {
    const { env } = await isolatedEnv();
    const log = path.join(await tempDir(), "agent-lookout.log");
    const host = await start(await distFolder(true), env, {
      printsTo: printingTo(log, "w"),
      platform: "win32",
    });
    const { port } = host.address as AddressInfo;

    host.send("SIGHUP");
    host.send("SIGHUP");

    await vi.waitFor(() => expect(host.exits).toEqual([0]));
    await expect(request(port, "/api/health")).rejects.toThrow(/ECONNREFUSED|ECONNRESET/);
  });

  // As `agent-lookout | tee agent-lookout.log` prints. mkfifo is POSIX's.
  test.skipIf(process.platform === "win32")(
    "with its output going to a pipe, its terminal closing stops it",
    async () => {
      const fifo = path.join(await tempDir(), "output");
      execFileSync("mkfifo", [fifo]);
      const { env } = await isolatedEnv();
      // Read and written, so it opens without waiting for a reader.
      const host = await start(await distFolder(true), env, { printsTo: printingTo(fifo, "r+") });
      const { port } = host.address as AddressInfo;

      host.send("SIGHUP");

      await vi.waitFor(() => expect(host.exits).toEqual([0]));
      await expect(request(port, "/api/health")).rejects.toThrow(/ECONNREFUSED|ECONNRESET/);
    },
  );

  test("a port that is already taken is reported in plain words", async () => {
    const dist = await distFolder(true);
    const first = await start(dist, (await isolatedEnv()).env);
    const { port } = first.address as AddressInfo;

    const second = await start(dist, (await isolatedEnv({ AGENT_LOOKOUT_PORT: String(port) })).env);

    expect(second.address).toBeNull();
    expect(second.exits).toEqual([1]);
    expect(second.errors).toEqual([
      `Port ${port} is already in use. Stop the other program, or choose another port with AGENT_LOOKOUT_PORT.`,
    ]);
    expect(second.logged).toEqual([]);
    // The first is untouched by it.
    expect((await request(port, "/api/health")).status).toBe(200);
  });
});
