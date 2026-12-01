// The standalone host: the built dashboard and `/api/*` from one Node process,
// on this machine only. `serve.ts` runs it for `npm start`, and the
// `agent-lookout` command for `agent-lookout start`.
//
// Everything it would otherwise take from the process it runs in is passed in:
// the folder of built files, the environment, where messages go, and the
// process to hang the stop signals on and to end. Tests run it against a
// temporary folder, without a build and without starting another process.

import { existsSync, fstatSync } from "node:fs";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { createCollector } from "../collector.ts";
import { readAppVersion } from "../version.ts";
import {
  createAppServer,
  listenOnLoopback,
  resolveBindHost,
  resolvePort,
  urlFor,
} from "./server.ts";

/** Where the messages for the person go. `npm start` passes `console`. */
export interface Printer {
  log(line: string): void;
  error(line: string): void;
}

/** What the host needs from the process it runs in. `npm start` passes `process`. */
export interface HostProcess {
  /** Listens once for a signal that asks the server to stop. */
  once(signal: "SIGINT" | "SIGTERM", listener: () => void): unknown;
  /** Listens for each SIGHUP, which a terminal sends as it closes. */
  on(signal: "SIGHUP", listener: () => void): unknown;
  /** Where it prints: its file descriptor, and `isTTY`, true for a terminal. */
  stdout: Output;
  stderr: Output;
  /** The system it runs on, as `process.platform` names it. */
  platform: NodeJS.Platform;
  /** Ends the process with this exit code. */
  exit(code: number): void;
}

/** One of the streams the host prints to. */
export interface Output {
  fd: number;
  isTTY?: boolean;
}

export interface StandaloneOptions {
  /** The built dashboard: the folder that holds `index.html`, normally `dist/`. */
  distDir: string;
  /**
   * Where the settings are read: `AGENT_LOOKOUT_HOST`, `AGENT_LOOKOUT_PORT`,
   * each adapter's own, and the email, webhook, ntfy and Pushover settings.
   */
  env: NodeJS.ProcessEnv;
  print: Printer;
  process: HostProcess;
  /**
   * What a message about the port tells the person to choose another one with.
   * `AGENT_LOOKOUT_PORT` unless given: the `agent-lookout` command says `--port`.
   */
  portSetting?: string;
}

/**
 * Starts the standalone server and stops it on SIGINT or SIGTERM, or on SIGHUP
 * when its terminal closes, ending the process with 0 once it has closed.
 *
 * On macOS and Linux, a start whose output all goes to a file or `/dev/null`,
 * as one run in the background does, keeps running on SIGHUP. `nohup` cannot
 * do that for it: Node puts the SIGHUP that `nohup` ignores back to its
 * default as it starts, so a handler that does nothing is what keeps it. One
 * that prints to a pipe, as to `tee`, stops as one in a terminal does: the
 * terminal closing ends `tee` too.
 *
 * On Windows, SIGHUP is its console window closing, and Windows ends the
 * process about 10 seconds later whatever a handler does. So there it stops
 * on SIGHUP wherever its output goes, and writes the rest of the history and
 * ends each ssh before it is ended.
 *
 * A problem the person can act on, such as a refused address, a taken port or a
 * missing build, is printed as a sentence and ends the process with 1.
 *
 * Resolves with the address it listens on, or with null when it stopped with a
 * message. A real process has ended by then; one passed in by a test may not.
 */
export async function runStandalone(options: StandaloneOptions): Promise<AddressInfo | null> {
  const { distDir, env, print, process: host } = options;
  const portSetting = options.portSetting ?? "AGENT_LOOKOUT_PORT";

  const stopWith = (message: string): null => {
    print.error(message);
    host.exit(1);
    return null;
  };

  // What the person asked for is checked first, so a mistyped address or port
  // is reported as that and not hidden behind another message.
  let bindHost: string;
  let port: number;
  try {
    bindHost = resolveBindHost(env);
    port = resolvePort(env);
  } catch (error) {
    return stopWith((error as Error).message);
  }

  if (!existsSync(path.join(distDir, "index.html"))) {
    return stopWith(
      "The dashboard has not been built yet. Run `npm run build`, then start it again.",
    );
  }

  const collector = createCollector({
    version: readAppVersion(),
    env,
    warn: (line) => print.error(line),
  });
  const server = createAppServer({ distDir, api: collector.handler });

  let address: AddressInfo;
  try {
    address = await listenOnLoopback(server, bindHost, port);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EADDRINUSE") {
      return stopWith(
        `Port ${port} is already in use. Stop the other program, or choose another port with ${portSetting}.`,
      );
    }
    if (code === "EACCES") {
      return stopWith(
        `This user may not listen on port ${port}. Choose another port with ${portSetting}.`,
      );
    }
    return stopWith((error as Error).message);
  }

  collector.start();
  print.log(`Agent Lookout is running at ${urlFor(address)}`);
  print.log("It listens on this machine only. Press Ctrl+C to stop.");

  const shutDown = () => {
    collector.stop();
    server.close(() => host.exit(0));
    // Open browser tabs keep their connections alive. Do not wait for them.
    server.closeAllConnections();
  };
  host.once("SIGINT", shutDown);
  host.once("SIGTERM", shutDown);
  let hungUp = false;
  // Windows ends the process soon after its SIGHUP, so there it always stops in time.
  const keepsRunning = () =>
    host.platform !== "win32" && outlivesTerminal(host.stdout) && outlivesTerminal(host.stderr);
  host.on("SIGHUP", () => {
    if (hungUp || keepsRunning()) return;
    hungUp = true;
    shutDown();
  });

  return address;
}

/**
 * Whether what is printed to this stream still goes somewhere once the
 * terminal closes: true for a file or `/dev/null`, and false for a terminal or
 * a pipe, or one that cannot be told.
 */
function outlivesTerminal(output: Output): boolean {
  if (output.isTTY) return false;
  try {
    const stats = fstatSync(output.fd);
    return stats.isFile() || stats.isCharacterDevice();
  } catch {
    return false;
  }
}
