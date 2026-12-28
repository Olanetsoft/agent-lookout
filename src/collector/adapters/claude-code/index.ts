import os from "node:os";

import {
  isClaudeCodeSessionKind,
  mapClaudeCodeStatus,
} from "../../../core/mapping/claudeCodeMapping.ts";
import type {
  Session,
  SourceCapabilities,
  SourceFact,
  SourceHealth,
  SourceState,
} from "../../../core/sessions/session.ts";
import { plausibleTime } from "../../../core/time.ts";
import { STOP_ENV, stopOff, type StopTargets } from "../../actions/stopTargets.ts";
import { homeFolders } from "../../editor/openFolder.ts";
import { pathsOf, tildify } from "../../files/paths.ts";
import type { ReadOnlyIo } from "../../files/readOnlyIo.ts";
import { LAST_MESSAGE_ENV, lastMessageOff } from "../../messages/lastMessageSettings.ts";
import type { TailLimits } from "../../messages/tailReader.ts";
import { POLL_INTERVAL_MS } from "../../poller.ts";
import { isProcessAlive } from "../../processes/pids.ts";
import { PS_PARENTS_ARGS } from "../../processes/processParents.ts";
import {
  createProcessStartCheck,
  START_CHECK_TTL_MS,
  type ReadProcessStarts,
} from "../../processes/processStart.ts";
import type { TabAsker } from "../../terminal/tabFinder.ts";
import type { PaneAsker } from "../../tmux/paneFinder.ts";
import type { Adapter, AdapterResult } from "../adapter.ts";
import { paneFacts } from "../paneFacts.ts";
import { tabFacts } from "../tabFacts.ts";
import { every } from "../words.ts";
import {
  createFeedReader,
  FEED_ARGS,
  FEED_ARGS_WITHOUT_ALL,
  runProgram,
  type FeedEntry,
  type FeedResult,
  type RunCommand,
} from "./feed.ts";
import { CLAUDE_BIN_ENV, findClaudeBinary } from "./findBinary.ts";
import { createFinishedTracker } from "./finishedJobs.ts";
import {
  readRegistry,
  type RegistryEntry,
  type RegistryIo,
  type RegistryRead,
} from "./registry.ts";
import { withStopOffers } from "./stopOffers.ts";
import {
  openTwice,
  sessionFromFeed,
  sessionFromRegistry,
  SOURCE_ID,
  uniqueById,
  type FeedAnswer,
  type SessionContext,
} from "./toSession.ts";
import { createLastMessageReader } from "./transcript/lastMessages.ts";
import {
  createWaitingTextReader,
  WAITING_TEXT_ENV,
  waitingTextOff,
} from "./transcript/waitingTexts.ts";

/** The variable that replaces `~/.claude`. */
export const CLAUDE_HOME_ENV = "AGENT_LOOKOUT_CLAUDE_HOME";

/**
 * Claude Code's own variable for where it keeps its folder, every path under
 * `~/.claude` with it. The `claude` command follows it too.
 */
export const CLAUDE_OWN_HOME_ENV = "CLAUDE_CONFIG_DIR";

/**
 * Claude Code's folder: the one `AGENT_LOOKOUT_CLAUDE_HOME` names, otherwise the
 * one `CLAUDE_CONFIG_DIR` names, otherwise `~/.claude`.
 */
export function claudeHomeFor(
  env: NodeJS.ProcessEnv,
  homeDir: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const paths = pathsOf(platform);
  const named = env[CLAUDE_HOME_ENV]?.trim() || env[CLAUDE_OWN_HOME_ENV]?.trim();
  return paths.resolve(named || paths.join(homeDir, ".claude"));
}

/** The variable that, set to `off`, stops the `claude` command being run at all. */
export const CLAUDE_FEED_ENV = "AGENT_LOOKOUT_CLAUDE_FEED";

/** How often the `claude` command is run while the registry can be relied on. */
export const FEED_INTERVAL_MS = 30_000;

/** How often it is run while the registry cannot be relied on and sessions come from the command. */
export const FEED_FALLBACK_INTERVAL_MS = 5_000;

/**
 * How recently a session must have started to be believed on the registry's
 * word alone. A session this young may have begun after the command last
 * answered, or just before, while it was still writing its first status.
 */
export const NEW_SESSION_GRACE_MS = 10_000;

/** A poll this close to the moment a read is due counts as on time. Timers fire a moment early now and then. */
const DUE_SLACK_MS = 50;

const LABEL = "Claude Code";

/**
 * What a Claude Code session can show, from what this adapter reads.
 *
 * - Working, idle and needs you are the registry's and the command's live
 *   status, and a background job's state (`claudeCodeMapping.ts`).
 * - Finished and failed are a background job's state, which only jobs have.
 *   Any other session leaves the list when it ends, with no word on how.
 * - Its name is the one Claude Code gives it (`toSession.ts`).
 * - Jump is, for a VS Code session on a Mac while its process runs, the
 *   window of the editor it runs under, and otherwise its link; a pane for
 *   tmux; and a tab for Terminal or iTerm2 on a Mac (`toSession.ts`). The
 *   desktop app documents no link to a session, and no other terminal is found.
 * - Quiet for needs a file the agent rewrites as it works, and the registry
 *   file is not one: see `registry.ts`.
 * - Tokens are the counts of its newest reply, read with what it last said
 *   from the same end of its transcript (`transcript/lastUsage.ts`): only
 *   while a page has its details open, and only on the computer it runs on.
 * - Stop is SIGTERM to the process of a session in a terminal or in VS Code,
 *   and `claude stop` for a background job (`stopOffers.ts`). The desktop app
 *   looks after its own process, so its sessions are not stopped from here.
 * - Answer is the Agent Lookout plugin's hook, which hands Agent Lookout each
 *   permission request (`../../answers/`), to answer by a press of Allow or
 *   Deny or by a permission rule. Without the plugin a session's prompts are
 *   answered only in the session.
 *
 * On Windows three of these are less: `CLAUDE_CODE_WINDOWS_CAPABILITIES`.
 * With `AGENT_LOOKOUT_WAITING_TEXT` or `AGENT_LOOKOUT_LAST_MESSAGE` off, on
 * any system, Tokens is no, since nothing reads them.
 */
export const CLAUDE_CODE_CAPABILITIES: SourceCapabilities = {
  "working-and-idle": { level: "yes" },
  "needs-you": { level: "yes" },
  finished: {
    level: "partly",
    reason: "Only background jobs. Any other session leaves the list when it ends.",
  },
  failed: {
    level: "partly",
    reason: "Only background jobs. Any other session leaves the list without saying how it ended.",
  },
  names: { level: "yes" },
  jump: {
    level: "partly",
    reason:
      "In VS Code, in tmux, and in a tab of Terminal or iTerm2 on a Mac. Not in the desktop app or another terminal.",
  },
  "quiet-for": {
    level: "no",
    reason: "The file Agent Lookout reads is not rewritten as a session works.",
  },
  tokens: {
    level: "partly",
    reason: "On the computer it runs on, from its newest reply, read while its details are open.",
  },
  stop: {
    level: "partly",
    reason: "In a terminal, in VS Code and for background jobs. Not in the desktop app.",
  },
  answer: {
    level: "partly",
    reason:
      "With the Agent Lookout plugin, by Allow, Deny or a permission rule. Allow only if all is shown: never edits, plans or questions.",
  },
};

/**
 * What a Claude Code session can show on Windows, where Agent Lookout reads the
 * same files and runs the same command, but cannot do three things it does
 * elsewhere:
 *
 * - Jump reaches a session in VS Code only, by its link. There is no tmux to
 *   select a pane in, and no Terminal or iTerm2 to bring a tab forward.
 * - Stop needs a process's start time from `ps`, to be sure the process is
 *   still the session's, and a POSIX signal to stop it. Windows has neither,
 *   and Claude Code there records no start time Agent Lookout could compare.
 * - Answer needs the plugin's hook, a POSIX sh script, and the Unix socket it
 *   reaches Agent Lookout through.
 */
export const CLAUDE_CODE_WINDOWS_CAPABILITIES: SourceCapabilities = {
  ...CLAUDE_CODE_CAPABILITIES,
  jump: {
    level: "partly",
    reason:
      "Only in VS Code. On Windows there is no tmux pane or Terminal tab to reach, and the desktop app has no link.",
  },
  stop: {
    level: "no",
    reason:
      "Not on Windows, where there is no ps to confirm a session's process by its start time, and no POSIX signal to stop it.",
  },
  answer: {
    level: "no",
    reason:
      "Not on Windows: the plugin's hook is a POSIX sh script, and it reaches Agent Lookout through a Unix socket.",
  },
};

/** What the adapter declares while `AGENT_LOOKOUT_STOP` is off. */
const STOP_TURNED_OFF = {
  level: "no",
  reason: `${STOP_ENV} is off, so no session is stopped from Agent Lookout.`,
} as const;

/** What the adapter declares while `AGENT_LOOKOUT_ANSWER` is off. */
const ANSWER_TURNED_OFF = {
  level: "no",
  reason: "AGENT_LOOKOUT_ANSWER is off, so no permission prompt is answered from Agent Lookout.",
} as const;

/** What the adapter declares of Tokens while `AGENT_LOOKOUT_WAITING_TEXT` is off. */
const TOKENS_WITHOUT_TRANSCRIPTS = {
  level: "no",
  reason: `${WAITING_TEXT_ENV} is off, so no transcript is read.`,
} as const;

/** What the adapter declares of Tokens while `AGENT_LOOKOUT_LAST_MESSAGE` is off. */
const TOKENS_WITHOUT_LAST_MESSAGES = {
  level: "no",
  reason: `${LAST_MESSAGE_ENV} is off, and the counts are read only with a session's last message.`,
} as const;

/** What is said of a run that ended in a way `runProgram` promises it never will. */
const COULD_NOT_RUN = "The claude agents --json command could not be run";

/** Everything the adapter touches outside itself. Tests replace these. */
export interface ClaudeCodeAdapterOptions {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
  now?: () => number;
  run?: RunCommand;
  isAlive?: (pid: number) => boolean;
  isExecutable?: (candidate: string) => Promise<boolean>;
  registryIo?: RegistryIo;
  /**
   * Reads the end of a waiting session's transcript, to say what it is asking,
   * and of a session whose last message is asked for. Defaults to the file
   * system. Not used at all when `AGENT_LOOKOUT_WAITING_TEXT` is `off`, nor
   * for last messages when `AGENT_LOOKOUT_LAST_MESSAGE` is.
   */
  transcriptIo?: ReadOnlyIo;
  /** Reads when processes started. Defaults to asking `ps`. */
  readProcessStarts?: ReadProcessStarts;
  /**
   * Finds the tmux pane each live session's process runs in, so that Jump can
   * select it. The collector passes an asker of the finder it also acts with,
   * which also says whether it has asked. Left out, no pane is looked for and
   * tmux is never run.
   */
  panes?: PaneAsker;
  /**
   * Finds the Terminal or iTerm2 tab each live session's process runs in, for
   * a session in no tmux pane, and the editor a VS Code session's process runs
   * under. The collector passes an asker of the finder the jump route reads.
   * Left out, no tab or editor is looked for and `ps` is not asked.
   */
  terminals?: TabAsker;
  /**
   * The home folder as it is named and with its links followed, which no
   * editor is handed. Asked once, at the first poll, when there is a
   * `terminals` to find editors with. Defaults to `homeFolders`, which asks
   * `realpath`.
   */
  homeFolders?: (homeDir: string) => Promise<[string, ...string[]]>;
  /**
   * Told, after each poll, which sessions can be stopped and what each is
   * stopped by, and asks for the command to be run again at the next poll
   * once a background job has been stopped. The collector passes the one its
   * routes that stop sessions read, which also says whether a stop has asked
   * `ps` yet. Left out, no session is offered Stop.
   */
  stops?: Pick<StopTargets, "set" | "onAskFeedSoon" | "checked">;
  /**
   * The system the adapter runs on, which says where `claude` is looked for,
   * how paths are written, and what Agent Lookout can do to a session there.
   * Defaults to this machine's. Tests pass another.
   */
  platform?: NodeJS.Platform;
  /**
   * The limits its reader of last messages shares with the other agents'
   * readers. The collector passes one for them all. Left out, it has its own.
   */
  lastMessageLimits?: TailLimits;
  /** How long `claude agents --json` gets. Defaults to 5 seconds. */
  feedTimeoutMs?: number;
  /** How often the command is run. Defaults to 30 seconds. */
  feedIntervalMs?: number;
  /** How often it is run while the registry cannot be relied on. Defaults to 5 seconds. */
  feedFallbackIntervalMs?: number;
  /**
   * How often the poller calls `poll()`, which is how often the registry is
   * read. The adapter keeps no timer of its own: this is only stated in
   * `watching`. Defaults to the poller's interval.
   */
  pollIntervalMs?: number;
}

/** The Claude Code adapter, which reads what its sessions last said when asked. */
export interface ClaudeCodeAdapter extends Adapter {
  lastMessage: NonNullable<Adapter["lastMessage"]>;
  /**
   * How many sessions it keeps a last message for, in memory. For the tests
   * that check none is kept once its session has left the list.
   */
  readonly lastMessagesKept: number;
}

/** What the last run of the command came back with. */
interface FeedRead {
  /** The time of the poll that asked. */
  askedAt: number;
  feed: FeedResult;
  /** False when no binary was found, so nothing was run. */
  binaryFound: boolean;
  /** True when `AGENT_LOOKOUT_CLAUDE_BIN` names something that cannot be run. */
  badVariable: boolean;
  /** True when the binary was read without `--all`. */
  plain: boolean;
}

/** One reading of the registry folder. */
interface Reading {
  registry: RegistryRead;
  /** The registry's sessions that have a live process, in the order of their files. */
  live: RegistryEntry[];
  /** True when one of them has a status the mapping does not know. */
  unknownStatus: boolean;
}

/** Why the registry cannot be relied on for this poll. */
type RegistryProblem = "unreadable" | "unknown-status" | "lacks-a-session";

function capitalise(sentence: string): string {
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** A session's start time, when it is one that could be real and falls after `since`. */
function startedAfter(entry: RegistryEntry, since: number, now: number): boolean {
  const startedAt = plausibleTime(entry.startedAt, now);
  return startedAt !== null && startedAt > since;
}

/**
 * Finds Claude Code sessions on this machine, in two places.
 *
 * The session registry under `<claude home>/sessions` holds one small file per
 * running session, which Claude Code rewrites as the session's status changes.
 * It is read on every poll, so a change shows within one poll. Reading it
 * starts no process and causes no network traffic. It is undocumented, so it is
 * not taken on trust.
 *
 * `claude agents --json --all` is the documented feed. It is run on the first
 * poll and every 30 seconds after that, and its answer outranks the registry:
 *
 * - It supplies the background jobs that have no live process: the finished and
 *   failed ones. The registry holds a file per live process and cannot.
 * - It supplies how a live job that is idle stands, blocked, done or failed,
 *   which the job's registry file does not hold.
 * - A registry session it did not list is left out, unless that session started
 *   too recently for the answer to have known about it.
 * - When it lists a running session the registry lacks, when a registry entry
 *   has a status the mapping does not know, or when the folder cannot be read,
 *   the registry is not relied on. Sessions then come from the command, which is
 *   run every 5 seconds until the registry can be relied on again.
 *
 * The command is run seldom because each run starts another vendor's program,
 * which costs CPU and may contact Anthropic the way Claude Code does for anyone
 * who runs it. Its answer is kept until the next run. When the command cannot
 * be found, or fails, the registry is used alone until it works.
 *
 * `AGENT_LOOKOUT_CLAUDE_FEED=off` stops the command being run at all. Sessions
 * then come from the registry alone, and background jobs whose process has
 * ended are not listed.
 *
 * Claude Code's own `CLAUDE_CONFIG_DIR` moves its whole folder, and the command
 * is handed it as it is, so the registry and the transcripts are read in the
 * folder it names. Only that one folder is read.
 *
 * `AGENT_LOOKOUT_CLAUDE_HOME` replaces either, and it has to replace it for
 * the feed as well as for the registry, or a dashboard pointed at an empty or
 * fixture directory would still list this machine's real sessions. The `claude`
 * command reads the real folder and cannot safely be told otherwise: pointed by
 * Agent Lookout elsewhere with `CLAUDE_CONFIG_DIR`, it writes account details into
 * that directory (seen on 2.1.283). So when the variable is set, a `claude` found on
 * this machine is not run at all and only the named directory's registry is
 * read. The feed runs again when `AGENT_LOOKOUT_CLAUDE_BIN` names a program too,
 * because then the person has said exactly what to run.
 *
 * A live session whose process runs inside a tmux pane is given a `jump` that
 * names the place, when the adapter is handed something to find panes with.
 * The finder keeps its own slow beat, so tmux is not asked on every poll. One
 * in no pane whose process runs in a tab of Terminal or iTerm2 is given a
 * `jump` that names the app, when the adapter is handed something to find
 * tabs with, which asks `ps` once about each new process. A live session of
 * the VS Code extension whose process runs under VS Code is given a `jump`
 * that names the editor, from the same look, ahead of a pane or a tab.
 *
 * A session that needs the person is given what it is asking, `waitingText`,
 * from the last message of its transcript, `<claude home>/projects/<folder>/
 * <sessionId>.jsonl`: only for a session that is waiting, only the end of the
 * file, and only again when the file has changed. Nothing of it is kept once
 * the wait ends. `AGENT_LOOKOUT_WAITING_TEXT=off` stops any transcript being
 * opened. `transcript/` has the rest.
 *
 * What a session last said is read from the end of its transcript too, but
 * only when `lastMessage` is asked for it, which the route does while a page
 * has the session's details open, and only for a session the last poll
 * listed. No poll opens a transcript for it. The token counts of its newest
 * reply come in the same answer, from the same bytes, and are never put on a
 * session. `AGENT_LOOKOUT_LAST_MESSAGE=off` stops both, and so does
 * `AGENT_LOOKOUT_WAITING_TEXT=off`.
 */
export function createClaudeCodeAdapter(options: ClaudeCodeAdapterOptions = {}): ClaudeCodeAdapter {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();
  const now = options.now ?? Date.now;
  const isAlive = options.isAlive ?? isProcessAlive;
  const feedIntervalMs = options.feedIntervalMs ?? FEED_INTERVAL_MS;
  const feedFallbackIntervalMs = options.feedFallbackIntervalMs ?? FEED_FALLBACK_INTERVAL_MS;
  const pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;

  const feedReader = createFeedReader(options.run ?? runProgram);
  const startCheck = createProcessStartCheck(options.readProcessStarts, now);
  const finished = createFinishedTracker();

  const homeOverride = env[CLAUDE_HOME_ENV]?.trim() || undefined;
  const binaryNamed = Boolean(env[CLAUDE_BIN_ENV]?.trim());
  const feedOff = env[CLAUDE_FEED_ENV]?.trim().toLowerCase() === "off";
  const transcriptsOff = waitingTextOff(env);
  const feedWithheld = homeOverride !== undefined && !binaryNamed;
  const neverRun = feedOff || feedWithheld;
  const platform = options.platform ?? process.platform;
  const onWindows = platform === "win32";
  const paths = pathsOf(platform);
  // With AGENT_LOOKOUT_STOP off, or on Windows, nothing is offered Stop,
  // whatever the collector passed.
  const stops = stopOff(env) || onWindows ? undefined : options.stops;
  const answersOff = env.AGENT_LOOKOUT_ANSWER?.trim().toLowerCase() === "off";
  const lastMessagesOff = lastMessageOff(env);
  // On Windows what cannot be done there is said whatever the settings are.
  const declared: SourceCapabilities = onWindows
    ? CLAUDE_CODE_WINDOWS_CAPABILITIES
    : stopOff(env) || answersOff
      ? {
          ...CLAUDE_CODE_CAPABILITIES,
          ...(stopOff(env) && { stop: STOP_TURNED_OFF }),
          ...(answersOff && { answer: ANSWER_TURNED_OFF }),
        }
      : CLAUDE_CODE_CAPABILITIES;
  // Token counts are read with the last message, so the first setting that stops it says why.
  const tokensOff = transcriptsOff
    ? TOKENS_WITHOUT_TRANSCRIPTS
    : lastMessagesOff
      ? TOKENS_WITHOUT_LAST_MESSAGES
      : null;
  const capabilities: SourceCapabilities = tokensOff
    ? { ...declared, tokens: tokensOff }
    : declared;

  const claudeHome = claudeHomeFor(env, homeDir, platform);
  const sessionsDir = paths.join(claudeHome, "sessions");
  const homeName = tildify(claudeHome, homeDir, platform);
  const registryName = tildify(sessionsDir, homeDir, platform);

  // What a waiting session is asking, from the last message of its
  // transcript. With the setting off, no transcript is ever opened.
  const waitingTexts = transcriptsOff
    ? null
    : createWaitingTextReader({ claudeHome, io: options.transcriptIo, now });
  // What a session last said, and the counts of its newest reply, read only
  // when it is asked for. With either setting off, no transcript is opened for it.
  const lastMessages =
    transcriptsOff || lastMessagesOff
      ? null
      : createLastMessageReader({
          claudeHome,
          io: options.transcriptIo,
          now,
          limits: options.lastMessageLimits,
        });

  /** The moment the last run of the command was due. Null until the first run. */
  let lastDue: number | null = null;
  /** What the last run came back with. It stands until the next run. */
  let lastRead: FeedRead | null = null;
  /**
   * The last answer it gave, which a run that fails leaves as it is. Only the
   * states of live background jobs are taken from it, so a job that needs the
   * person does not stop needing them, and need them anew, over one failed run.
   */
  let lastAnswer: FeedAnswer | null = null;
  /** Set once a background job has been stopped, so the command is run at the next poll. */
  let feedSoon = false;
  /** The registry files the last read parsed, for a file read while it was being written. */
  let lastParsed: ReadonlyMap<string, RegistryEntry> | undefined;
  /** The home folder's names, once the first poll that can find an editor has asked. */
  let homeDirs: Promise<[string, ...string[]]> | undefined;
  stops?.onAskFeedSoon(() => {
    feedSoon = true;
  });

  const noRegistry = (missing: boolean) =>
    missing
      ? `there is no session registry at ${registryName}`
      : `the session registry at ${registryName} could not be read`;

  const withheldNote = `The claude command is not run, because it would list the sessions of the usual Claude Code folder. Set ${CLAUDE_BIN_ENV} as well to name a command to run.`;
  const offNote = `${CLAUDE_FEED_ENV} is off, so the claude command is not run`;
  const noEndedJobs = "Background jobs whose process has ended are not listed.";
  const oddStatus = `a session in the registry at ${registryName} has a status Agent Lookout does not know`;

  /**
   * What Sources says of `ps` for a session's start time, its pane, its tab
   * and a stop, and of tmux: what is run, and how often, or "not run" until
   * something has asked. Saying so runs nothing: the start check, the pane
   * finder, the tab finder and the stop targets each say whether they have
   * asked.
   *
   * - The start check runs at a poll, for a session whose file records a start
   *   time. On Windows `ps` is never run, so signal 0 is all there is.
   * - The pane finder asks only where tmux is (`paneFacts`).
   * - The tab finder asks only on a Mac, the one system with Terminal or iTerm2
   *   (`tabFacts`).
   * - A stop asks twice at the moment of acting, from a route, and only where
   *   sessions can be stopped.
   */
  function processFacts(): SourceFact[] {
    if (onWindows) {
      return [{ label: "Process check", value: `signal 0 alone, ${every(pollIntervalMs)}` }];
    }
    return [
      { label: "Process check", value: "ps -o pid=,lstart= -p <pids>" },
      {
        label: "Process check run",
        value: startCheck.asked()
          ? `${every(START_CHECK_TTL_MS)} while a session's process runs, and sooner when another appears`
          : "not run",
      },
      ...paneFacts(options.panes, platform),
      ...tabFacts(options.terminals, platform),
      ...(stops
        ? [
            {
              label: "Stop check",
              value: `ps ${PS_PARENTS_ARGS.join(" ")} and ps -o pid=,lstart= -p <pid>`,
            },
            {
              label: "Stop check run",
              value: stops.checked() ? "when you stop a session" : "not run",
            },
          ]
        : []),
    ];
  }

  function watching(registryRead: string, commandRun: string, plain: boolean): SourceFact[] {
    const args = plain ? FEED_ARGS_WITHOUT_ALL : FEED_ARGS;
    return [
      { label: "Registry folder", value: registryName },
      { label: "Registry read", value: registryRead },
      { label: "Command", value: `claude ${args.join(" ")}` },
      { label: "Command run", value: commandRun },
      ...processFacts(),
      {
        label: "Transcript read",
        value: transcriptsOff
          ? "Off"
          : lastMessagesOff
            ? "last message of a waiting session"
            : "last message of a waiting session, and of one whose details are open",
      },
    ];
  }

  /**
   * Reads the registry and picks out its live sessions.
   *
   * A registry file that outlives its process is a leftover from a crash, so an
   * entry whose process has gone is not a session. An entry with no session id,
   * or of a kind that is not a session, is one of Claude Code's helper processes.
   */
  async function readRegistryNow(at: number): Promise<Reading> {
    const registry = await readRegistry(sessionsDir, options.registryIo, lastParsed);
    lastParsed = registry.readable ? registry.parsed : undefined;
    if (!registry.readable) return { registry, live: [], unknownStatus: false };

    const candidates = [...registry.entries.values()].filter(
      (entry) =>
        entry.sessionId !== undefined && isClaudeCodeSessionKind(entry.kind) && isAlive(entry.pid),
    );
    // A leftover whose pid has since been given to another program looks alive.
    // Its recorded start time gives it away.
    const reused = await startCheck.reused(candidates);
    const live = candidates.filter((entry) => !reused.has(entry.pid));

    // A session writes its registry file first and its status a moment later.
    // One that says nothing about its status yet and has only just started is
    // still starting. Any other status the mapping does not know means the
    // format is not the one this adapter was written for.
    const unknownStatus = live.some((entry) => {
      if (mapClaudeCodeStatus(entry, "registry").status !== "unknown") return false;
      const saysNothing = entry.status === undefined && entry.state === undefined;
      return !(saysNothing && startedAfter(entry, at - NEW_SESSION_GRACE_MS, at));
    });
    return { registry, live, unknownStatus };
  }

  /**
   * Whether the command listed a session, with a process that is alive now,
   * that is not among the registry's. A malformed registry file does this, and
   * so would a registry that had stopped being written the way it is today.
   */
  function lacksOne(entries: readonly FeedEntry[], live: readonly RegistryEntry[]): boolean {
    const pids = new Set(live.map((entry) => entry.pid));
    const sessionIds = new Set(live.map((entry) => entry.sessionId));
    return entries.some(
      (entry) =>
        entry.pid !== undefined &&
        !pids.has(entry.pid) &&
        !(entry.sessionId !== undefined && sessionIds.has(entry.sessionId)) &&
        isAlive(entry.pid),
    );
  }

  /** Why this reading cannot be relied on, or null when it can. */
  function problemWith(reading: Reading, read: FeedRead | null): RegistryProblem | null {
    if (!reading.registry.readable) return "unreadable";
    if (reading.unknownStatus) return "unknown-status";
    if (read?.feed.ok && lacksOne(read.feed.entries, reading.live)) return "lacks-a-session";
    return null;
  }

  /**
   * The moment a run of the command is due, when that moment has come.
   *
   * Runs are due at a steady beat counted from the first one, not from whenever
   * the last one happened to start. A poll comes every two seconds, so a run due
   * every 5 seconds happens at the first poll on or after each fifth second:
   * twelve a minute, not ten. When a whole beat was missed, as after the
   * computer slept, or the clock was set back, the beat starts again from now.
   */
  function dueAt(at: number, intervalMs: number): number | null {
    if (lastDue === null || at < lastDue - DUE_SLACK_MS) return at;
    const due = lastDue + intervalMs;
    if (at < due - DUE_SLACK_MS) return null;
    return at - due < intervalMs ? due : at;
  }

  async function runCommand(askedAt: number): Promise<FeedRead> {
    const binary = await findClaudeBinary({
      env,
      homeDir,
      isExecutable: options.isExecutable,
      platform,
    });
    if (!binary.found) {
      return {
        askedAt,
        feed: { ok: false, problem: binary.looked },
        binaryFound: false,
        badVariable: binaryNamed,
        plain: false,
      };
    }
    const feed = await feedReader.read(binary.path, { timeoutMs: options.feedTimeoutMs, env });
    return {
      askedAt,
      feed,
      binaryFound: true,
      badVariable: false,
      plain: feedReader.readsPlainly(binary.path),
    };
  }

  /** The sessions two processes had open at the last poll. */
  let shared: ReadonlySet<string> = new Set();

  /** One copy of each session, once it is noted which have more than one. */
  function oneOfEach(sessions: Session[]): Session[] {
    shared = openTwice(sessions);
    return uniqueById(sessions);
  }

  /** The sessions of a poll, each waiting one with what it is asking when its transcript says. */
  async function withWaitingText(result: AdapterResult): Promise<AdapterResult> {
    if (waitingTexts === null) return result;
    return { ...result, sessions: await waitingTexts.annotate(result.sessions, shared) };
  }

  async function poll(): Promise<AdapterResult> {
    const checkedAt = now();
    if (options.terminals) homeDirs ??= (options.homeFolders ?? homeFolders)(homeDir);
    const context: SessionContext = {
      now: checkedAt,
      isAlive,
      paneOf: (pid) => options.panes?.paneOf(pid),
      tabOf: (pid) => options.terminals?.tabOf(pid),
      editorOf: (pid) => options.terminals?.editorOf(pid),
      homeDirs: await homeDirs,
    };

    // How often the command is due depends on whether the registry can be relied
    // on, so the registry is read first. On the first poll the command is due
    // whatever the registry says.
    let reading = neverRun || lastDue !== null ? await readRegistryNow(checkedAt) : null;
    if (!neverRun) {
      const reliedOn = reading !== null && problemWith(reading, lastRead) === null;
      // A run asked for since the last poll is due now, and the beat goes on from it.
      const due = feedSoon
        ? checkedAt
        : dueAt(checkedAt, reliedOn ? feedIntervalMs : feedFallbackIntervalMs);
      feedSoon = false;
      if (due !== null) {
        lastDue = due;
        // Should the run break its promise not to throw, this is what is left of
        // it, and the next poll does not run it again ahead of time.
        lastRead = {
          askedAt: checkedAt,
          feed: { ok: false, problem: COULD_NOT_RUN },
          binaryFound: true,
          badVariable: false,
          plain: false,
        };
        lastRead = await runCommand(checkedAt);
        // An answer is newer than a reading made before it. Reading again keeps
        // a session that started in between from being taken for one the
        // registry lacks.
        if (lastRead.feed.ok) {
          reading = null;
          lastAnswer = { askedAt: checkedAt, entries: lastRead.feed.entries };
        }
      }
    }
    reading ??= await readRegistryNow(checkedAt);

    const read = lastRead;
    const answer = read?.feed.ok ? read.feed.entries : null;
    const problem = problemWith(reading, read);
    const { registry, live } = reading;

    /**
     * The sessions as they go to the poller, each one that can be stopped
     * saying so, and what each is stopped by handed to the routes that stop
     * them. A poll that lists no session leaves none to stop.
     */
    const offered = (result: AdapterResult): AdapterResult => {
      if (!stops) return result;
      const found = withStopOffers(result.sessions, live, answer, {
        sessionsDir,
        background: !neverRun,
      });
      stops.set(found.targets);
      return { ...result, sessions: found.sessions };
    };

    if (options.panes || options.terminals) {
      // Every process a session below can have: the registry's, and the ones
      // the command listed, for when sessions come from its answer.
      const pids = new Set(live.map((entry) => entry.pid));
      for (const entry of answer ?? []) {
        if (entry.pid !== undefined && isAlive(entry.pid)) pids.add(entry.pid);
      }
      await Promise.all([options.panes?.look([...pids]), options.terminals?.look([...pids])]);
    }

    const fallbackEvery = every(feedFallbackIntervalMs);
    const facts = watching(
      registry.readable ? every(pollIntervalMs) : registry.missing ? "not found" : "cannot be read",
      neverRun
        ? "not run"
        : read !== null && !read.binaryFound
          ? "not found"
          : every(problem === null ? feedIntervalMs : feedFallbackIntervalMs),
      read?.plain ?? false,
    );
    const health = (state: SourceState, detail: string, advice?: string): SourceHealth => ({
      id: SOURCE_ID,
      label: LABEL,
      state,
      detail,
      watching: facts,
      ...(advice !== undefined && { advice }),
      checkedAt,
    });

    if (answer !== null && read !== null && problem === null) {
      // The registry's sessions, checked against the answer. One the answer did
      // not list is believed only if it started too recently to be in it, and so
      // is another process of one it did list, as a file left by a crash can be.
      const listedPids = new Set(answer.map((entry) => entry.pid));
      const listedSessionIds = new Set(answer.map((entry) => entry.sessionId));
      const tooNewSince = read.askedAt - NEW_SESSION_GRACE_MS;
      const listedLive = new Set(
        live.filter((entry) => listedPids.has(entry.pid)).map((entry) => entry.sessionId),
      );
      const fromRegistry = live.filter(
        (entry) =>
          listedPids.has(entry.pid) ||
          (listedSessionIds.has(entry.sessionId) && !listedLive.has(entry.sessionId)) ||
          startedAfter(entry, tooNewSince, checkedAt),
      );

      // The background jobs only the answer knows: those with no live process.
      const livePids = new Set(live.map((entry) => entry.pid));
      const liveSessionIds = new Set(live.map((entry) => entry.sessionId));
      const jobs = answer
        .filter(
          (entry) =>
            (entry.id !== undefined || entry.state !== undefined) &&
            !(entry.pid !== undefined && livePids.has(entry.pid)) &&
            !(entry.sessionId !== undefined && liveSessionIds.has(entry.sessionId)),
        )
        .map((entry) => {
          // A job whose process has gone since the answer keeps the state the
          // answer gave it until the next one. Its live status went with the
          // process.
          const gone = entry.pid !== undefined && !isAlive(entry.pid);
          return sessionFromFeed(
            gone ? { ...entry, status: undefined } : entry,
            undefined,
            context,
          );
        });

      const sessions = [
        ...fromRegistry.map((entry) => sessionFromRegistry(entry, context, lastAnswer)),
        ...jobs,
      ];
      const detail = `Sessions are read from Claude Code's session registry and checked against its own list of sessions.${
        read.plain
          ? " This version of Claude Code cannot list background jobs whose process has ended."
          : ""
      }`;
      return offered({
        health: health("ok", detail),
        sessions: finished.keepRecent(oneOfEach(sessions), checkedAt),
        basis: "registry+feed",
      });
    }

    if (answer !== null && problem !== null) {
      // The registry is not relied on, so the answer decides what sessions exist
      // and what they are doing. Whatever the registry can still say about one
      // of them adds its app and its status time.
      const entries = registry.readable ? registry.entries : undefined;
      const sessions = answer.map((entry) =>
        sessionFromFeed(
          entry,
          entry.pid !== undefined ? entries?.get(entry.pid) : undefined,
          context,
        ),
      );
      let detail: string;
      if (problem === "unreadable") {
        detail = `${capitalise(noRegistry(!registry.readable && registry.missing))}, so sessions are listed with the claude command ${fallbackEvery} instead. Their apps and status times are unknown.`;
      } else if (problem === "unknown-status") {
        detail = `${capitalise(oddStatus)}, so sessions are listed with the claude command ${fallbackEvery} instead.`;
      } else {
        detail = `The claude command lists a running session that the registry at ${registryName} does not have, so sessions are listed with the claude command ${fallbackEvery} until the two agree.`;
      }
      return offered({
        health: health("ok", detail),
        sessions: finished.keepRecent(oneOfEach(sessions), checkedAt),
        basis: "feed",
      });
    }

    // From here on there is no answer from the command: it is not run, it was
    // not found, or its last run failed. The finished jobs it listed before are
    // not shown, and the record of when each was first seen over is left alone,
    // so their 24 hours do not start again when the command next answers.

    // When both variables keep the command from running, the one that says so
    // outright is the one named.
    const withheld = feedWithheld && !feedOff;
    const whyNoAnswer = feedOff
      ? offNote
      : withheld
        ? `${CLAUDE_HOME_ENV} is set, so the claude command is not run`
        : read !== null && !read.feed.ok
          ? read.feed.problem
          : COULD_NOT_RUN;

    if (registry.readable) {
      const sessions = oneOfEach(
        live.map((entry) => sessionFromRegistry(entry, context, lastAnswer)),
      );
      let detail: string;
      if (problem === "unknown-status") {
        detail = `${whyNoAnswer}, and ${oddStatus}. Sessions are read from the registry alone, and that status is shown as unknown.`;
      } else if (feedOff) {
        detail = `${CLAUDE_FEED_ENV} is off, so sessions are read from the session registry alone. ${noEndedJobs}`;
      } else if (withheld) {
        detail = `${CLAUDE_HOME_ENV} is set, so sessions are read from the registry in that folder alone. ${withheldNote}`;
      } else {
        detail = `${whyNoAnswer}, so sessions are read from the session registry alone. ${noEndedJobs}`;
      }
      return offered({
        health: health("ok", detail),
        sessions,
        basis: "registry",
        missesWaits: true,
      });
    }

    // Someone who names a directory means that directory. If it has no sessions
    // folder it holds no sessions, and that is an answer, not a failure.
    if (registry.missing && homeOverride !== undefined) {
      const emptyNote = `${CLAUDE_HOME_ENV} is set to ${homeName}, which has no sessions folder, so no sessions are listed`;
      const detail = feedOff
        ? `${emptyNote}. ${capitalise(offNote)}.`
        : withheld
          ? `${emptyNote}. ${withheldNote}`
          : `${whyNoAnswer}, and ${emptyNote}.`;
      return offered({
        health: health("ok", detail),
        sessions: [],
        basis: "registry",
        missesWaits: true,
      });
    }

    // Neither way of reading worked.
    const unread = "Claude Code sessions could not be read.";
    const detail = withheld
      ? `${unread} ${CLAUDE_HOME_ENV} is set, and ${noRegistry(registry.missing)}. ${withheldNote}`
      : `${unread} ${whyNoAnswer}, and ${noRegistry(registry.missing)}.`;
    // What to do about it is known in one case: the person named a program that
    // cannot be run. Installing Claude Code would not help them.
    const advice = read?.badVariable ? `Correct ${CLAUDE_BIN_ENV}, or unset it.` : undefined;
    return offered({ health: health("unavailable", detail, advice), sessions: [] });
  }

  return {
    id: SOURCE_ID,
    label: LABEL,
    capabilities,
    lookingIn: neverRun
      ? `Looking for sessions in ${registryName}.`
      : `Looking for sessions in ${registryName} and with claude ${FEED_ARGS.join(" ")}.`,
    async poll() {
      try {
        const result = await withWaitingText(await poll());
        // The sessions whose last message may be asked for until the next poll.
        lastMessages?.keep(result.sessions);
        return result;
      } catch {
        // Nothing above is expected to throw. If it does, the poller still gets an
        // answer, and the person sees a sentence, not a stack trace. It lists no
        // session, so no wait or last message is remembered either, and none can
        // be stopped.
        await waitingTexts?.annotate([]);
        lastMessages?.forget();
        stops?.set(new Map());
        return {
          health: {
            id: SOURCE_ID,
            label: LABEL,
            state: "error",
            detail: "Something unexpected went wrong while reading Claude Code sessions.",
            watching: watching(
              every(pollIntervalMs),
              neverRun ? "not run" : every(feedIntervalMs),
              false,
            ),
            checkedAt: now(),
          },
          sessions: [],
        };
      }
    },
    async lastMessage(sessionId) {
      if (lastMessages === null) {
        return {
          message: null,
          reason: "off",
          setting: transcriptsOff ? WAITING_TEXT_ENV : LAST_MESSAGE_ENV,
        };
      }
      return lastMessages.read(sessionId);
    },
    get lastMessagesKept() {
      return lastMessages?.size ?? 0;
    },
  };
}
