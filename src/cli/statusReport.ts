// What `agent-lookout status` prints, worked out from one answer of
// `/api/sessions`. Pure: the clock is passed in and nothing is read or written.
//
// The reasons, the format of a wait's length and what is said of another
// machine that is not read come from the core, as the dashboard's do, so a
// wait reads the same here as there.

import { formatDuration } from "../core/duration.ts";
import { pullRequestSummaryOf, type PullRequestSummary } from "../core/sessions/pullRequest.ts";
import {
  agentName,
  isMachineName,
  isRemoteSource,
  REMOTE_SOURCE_PREFIX,
  SOURCE_STATES,
  WAITING_REASONS,
  type Session,
  type SourceHealth,
  type WaitingReason,
} from "../core/sessions/session.ts";
import {
  nothingNeedsYou,
  stillConnecting,
  unseenMachines,
  unseenNote,
} from "../core/remotes/unseenMachines.ts";
import { sessionTitle, waitingLabel } from "../core/notices/waiting.ts";
import { REORDERING_MARKS } from "../core/text.ts";
import { needsYou } from "../core/waits/answeredWaits.ts";

/** The fields of a session the report reads. The rest of the answer is left alone. */
export type ReportedSession = Pick<
  Session,
  | "id"
  | "source"
  | "agent"
  | "machine"
  | "name"
  | "project"
  | "status"
  | "waitingReason"
  | "statusSince"
  | "stale"
  | "answered"
> & {
  /** Read as the rest of the answer is not: field by field, and only for its pull request. */
  git?: unknown;
};

/** The parts of an answer of `/api/sessions` the report reads. */
export interface ReportedSnapshot {
  sessions: readonly ReportedSession[];
  sources: readonly Pick<SourceHealth, "id" | "label" | "state">[];
}

/** A session that needs the person, as `--json` gives it. */
export interface WaitingSession {
  id: string;
  /** What the dashboard calls it, as the source gave it. Printed as text, it is made safe first. */
  name: string;
  /** The agent's own name, or its source's label: "Claude Code". */
  agent: string;
  /**
   * The other machine it runs on, as `AGENT_LOOKOUT_REMOTES` names it, such as
   * "devbox", or null for a session on this computer.
   */
  machine: string | null;
  reason: WaitingReason;
  /** When the wait began, in epoch milliseconds, or null when the source did not say. */
  waitingSince: number | null;
  /** How long it has waited, or null when the start of the wait is not known. */
  waitedMs: number | null;
  /**
   * Its branch's pull request on GitHub, its number and how its checks stand,
   * only when Agent Lookout is set to show pull requests and the branch has one.
   */
  pullRequest?: PullRequestSummary;
}

/**
 * Each session is counted once, as the dashboard counts it: a stale session is
 * counted as stale and not as idle, and a session whose permission prompt was
 * just answered, while its source still says it waits, is counted as working
 * and not as needing the person (`needsYou` in the core). Finished, failed and
 * unknown sessions are not counted here.
 */
export interface StatusReport {
  /**
   * Whether the numbers are a count. Until an agent has been read, or a session
   * found, nothing was counted, and a zero would claim what was never measured.
   */
  counted: boolean;
  /** Whether an agent is still being looked for, so a count is still to come. */
  searching: boolean;
  /**
   * Whether an agent on this computer is still being looked for. While none
   * is, a count still to come waits only for other machines still connecting.
   */
  searchingHere: boolean;
  needsYou: number;
  working: number;
  idle: number;
  stale: number;
  /**
   * In the order the server sends them, which is the Needs you panel's: longest
   * wait first, and a wait whose start is not known after the others.
   */
  waiting: WaitingSession[];
  /** The other machines read over SSH, by name, with their state. */
  machines: Machine[];
}

/** Another machine, named as `AGENT_LOOKOUT_REMOTES` names it, so it is safe to print as it is. */
export type Machine = Pick<SourceHealth, "id" | "label" | "state">;

/**
 * The other machines in the answer, each by the name in its source's id. A
 * source whose id names no machine is left out, and a state this version does
 * not know is read as not connected, never as read.
 */
export function machinesOf(sources: ReportedSnapshot["sources"]): Machine[] {
  return sources.flatMap((source) => {
    const name = source.id.slice(REMOTE_SOURCE_PREFIX.length);
    if (!isRemoteSource(source.id) || !isMachineName(name)) return [];
    const state = SOURCE_STATES.includes(source.state) ? source.state : "error";
    return [{ id: source.id, label: name, state }];
  });
}

/** Shown in place of a length of time that is not known, as the dashboard shows it. */
export const NOT_KNOWN = "–";

/** The most columns a session's name takes in a line. A longer one is cut. */
export const MAX_NAME_COLUMNS = 40;

function reasonOf(session: ReportedSession): WaitingReason {
  const reason = session.waitingReason;
  return reason !== undefined && WAITING_REASONS.includes(reason) ? reason : "other";
}

/**
 * The other machine a session runs on, or null: only a name as
 * `AGENT_LOOKOUT_REMOTES` allows one, so it is safe to print as it is.
 */
export function machineOf(session: Pick<ReportedSession, "machine">): string | null {
  return isMachineName(session.machine) ? session.machine : null;
}

/** Optional filters for `agent-lookout status`. */
export interface StatusFilter {
  /** Agent display name (such as "Claude Code") or source ID (such as "claude-code"), case-insensitive. */
  agent?: string | null;
  /** Remote machine name (such as "devbox"), or "local" for this computer, case-insensitive. */
  machine?: string | null;
}

export function statusReport(
  snapshot: ReportedSnapshot,
  now: number,
  filter?: StatusFilter,
): StatusReport {
  const agentQuery = filter?.agent?.trim().toLowerCase() || null;
  const machineQuery = filter?.machine?.trim().toLowerCase() || null;
  const allMachines = machinesOf(snapshot.sources);
  const machines =
    machineQuery === null
      ? allMachines
      : machineQuery === "local"
        ? []
        : allMachines.filter((machine) => machine.label.toLowerCase() === machineQuery);
  const relevantSources =
    machineQuery === null
      ? snapshot.sources
      : machineQuery === "local"
        ? snapshot.sources.filter((source) => !isRemoteSource(source.id))
        : snapshot.sources.filter(
            (source) =>
              isRemoteSource(source.id) &&
              source.id.slice(REMOTE_SOURCE_PREFIX.length).toLowerCase() === machineQuery,
          );
  const sessions = snapshot.sessions.filter((session) => {
    if (agentQuery !== null) {
      const label = (agentName(session, snapshot.sources) ?? session.source).toLowerCase();
      if (label !== agentQuery && session.source.toLowerCase() !== agentQuery) return false;
    }
    if (machineQuery !== null) {
      const machine = machineOf(session);
      if (machineQuery === "local") {
        if (machine !== null) return false;
      } else if (machine === null || machine.toLowerCase() !== machineQuery) {
        return false;
      }
    }
    return true;
  });
  const report: StatusReport = {
    counted: sessions.length > 0 || relevantSources.some((source) => source.state === "ok"),
    searching: relevantSources.some((source) => source.state === "searching"),
    searchingHere: relevantSources.some(
      (source) => source.state === "searching" && !isRemoteSource(source.id),
    ),
    needsYou: 0,
    working: 0,
    idle: 0,
    stale: 0,
    waiting: [],
    machines,
  };
  for (const session of sessions) {
    switch (session.status) {
      case "needs-you": {
        if (!needsYou(session)) {
          // Answered, by a press or a rule: it is going on, as the Overview counts it.
          report.working += 1;
          break;
        }
        report.needsYou += 1;
        const since = session.statusSince;
        const git = session.git;
        const pullRequest =
          typeof git === "object" && git !== null
            ? pullRequestSummaryOf((git as { pullRequest?: unknown }).pullRequest)
            : null;
        report.waiting.push({
          id: session.id,
          name: sessionTitle(session),
          agent: agentName(session, snapshot.sources) ?? session.source,
          machine: machineOf(session),
          reason: reasonOf(session),
          waitingSince: since,
          waitedMs: since === null ? null : Math.max(0, now - since),
          ...(pullRequest !== null && { pullRequest }),
        });
        break;
      }
      case "working":
        report.working += 1;
        break;
      case "idle":
        if (session.stale) report.stale += 1;
        else report.idle += 1;
        break;
    }
  }

  return report;
}

/**
 * Terminal escape sequences: a control sequence (ESC [ or its one-byte form),
 * a string sequence such as a window title (ESC ], ESC P and the like, up to
 * its end), and any other ESC with the character after it.
 */
const ESCAPE_SEQUENCE =
  // eslint-disable-next-line no-control-regex
  /(?:\u001b\[|\u009b)[0-?]*[ -/]*[@-~]?|(?:\u001b[\]PX^_]|[\u0090\u0098\u009d-\u009f])[^\u0007\u001b\u009c]*(?:\u0007|\u001b\\|\u009c)?|\u001b[ -/]*[0-~]?/g;

/**
 * Every other control character, line and paragraph separators, and the marks
 * that reorder the text around them.
 */
const NOT_ON_ONE_LINE = new RegExp(
  `[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029${REORDERING_MARKS}]`,
  "g",
);

/** Marks that join the character before them and take no column: accents, joiners, variation selectors. */
const NO_COLUMN = /^[\p{Mn}\p{Me}\p{Cf}]$/u;

/** Characters a terminal draws two columns wide: emoji, and the wide letters of East Asian scripts. */
const TWO_COLUMNS =
  /^[\p{Emoji_Presentation}\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]$/u;

function columnsOf(character: string): number {
  if (NO_COLUMN.test(character)) return 0;
  return TWO_COLUMNS.test(character) ? 2 : 1;
}

/** How many columns a terminal gives a line of text, near enough to line up a table. */
export function columns(text: string): number {
  let total = 0;
  for (const character of text) total += columnsOf(character);
  return total;
}

/**
 * Text from a session, made safe to print: escape sequences are taken out, every
 * other control character becomes a space, runs of spaces become one, and it is
 * cut to `most` columns with an ellipsis. Nothing in a name can then move the
 * cursor, change colours, set a window title or break the line.
 */
export function terminalText(text: string, most = MAX_NAME_COLUMNS): string {
  const flat = text
    .replace(ESCAPE_SEQUENCE, "")
    .replace(NOT_ON_ONE_LINE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (columns(flat) <= most) return flat;
  let cut = "";
  let width = 0;
  for (const character of flat) {
    const next = columnsOf(character);
    if (width + next > most - 1) break;
    cut += character;
    width += next;
  }
  return `${cut.trimEnd()}…`;
}

function padded(text: string, width: number): string {
  return text + " ".repeat(Math.max(0, width - columns(text)));
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Before anything is counted, what the count still waits for, as the hero
 * says it: "Agent Lookout is still connecting to gpu over SSH" while only
 * other machines are still being reached, and otherwise "Agent Lookout is
 * still looking for agents on this computer". Null when nothing is still
 * looked for.
 */
export function stillToCome(
  report: Pick<StatusReport, "searching" | "searchingHere" | "machines">,
): string | null {
  if (!report.searching) return null;
  const { connecting } = unseenMachines(report.machines);
  return !report.searchingHere && connecting.length > 0
    ? stillConnecting(connecting)
    : "Agent Lookout is still looking for agents on this computer";
}

/**
 * The first line: "2 need you · 3 working · 2 idle", with stale only when
 * there are any. While another machine is not read, its sessions are not
 * known, so it is named at the end by `unseenNote`: "devbox not connected",
 * as the dashboard's header says it, or "gpu still connecting". With nothing
 * waiting the line says so of the computers that are read, as the hero does:
 * "Nothing on this computer needs you · 1 working · 0 idle · devbox not
 * connected".
 */
export function countsLine(report: StatusReport): string {
  if (!report.counted) {
    return stillToCome(report) ?? "No agent tool could be read, so nothing could be counted";
  }
  const parts = [
    report.needsYou === 0
      ? nothingNeedsYou(report.machines)
      : plural(report.needsYou, "needs you", "need you"),
    `${report.working} working`,
    `${report.idle} idle`,
  ];
  if (report.stale > 0) parts.push(`${report.stale} stale`);
  const unseen = unseenNote(unseenMachines(report.machines));
  if (unseen !== null) parts.push(unseen);
  return parts.join(" · ");
}

/**
 * What a person reads: the counts, then a line for each session that needs
 * them with its name, the other machine it runs on after "on" when it runs on
 * one, the reason and how long it has waited, in columns.
 *
 * tmux shows the last line a status-line command prints, and reads `#` in it
 * as the start of its own formatting, such as `#[fg=red]` or `#{pane_title}`.
 * With `forTmux`, each `#` in a name is doubled, which tmux shows as one.
 */
export function statusText(report: StatusReport, forTmux = false): string {
  const rows = report.waiting.map((session) => {
    // A name made only of escape sequences leaves nothing, so the id stands in.
    const cut = terminalText(session.name) || terminalText(session.id);
    // A machine's name is letters, digits and dashes, so it needs no cleaning.
    const name = session.machine === null ? cut : `${cut} on ${session.machine}`;
    return {
      name: forTmux ? name.replaceAll("#", "##") : name,
      reason: waitingLabel({ waitingReason: session.reason }),
      waited: session.waitedMs === null ? NOT_KNOWN : formatDuration(session.waitedMs),
    };
  });
  const nameWidth = Math.max(0, ...rows.map((row) => columns(row.name)));
  const reasonWidth = Math.max(0, ...rows.map((row) => columns(row.reason)));
  const lines = rows.map(
    (row) => `${padded(row.name, nameWidth)}  ${padded(row.reason, reasonWidth)}  ${row.waited}`,
  );
  return `${[countsLine(report), ...lines].join("\n")}\n`;
}

/** What `--count` prints: the number that need you, or a dash when nothing was counted. */
export function statusCount(report: StatusReport): string {
  return `${report.counted ? report.needsYou : NOT_KNOWN}\n`;
}

/**
 * Characters that JSON leaves as they are and a terminal may act on: DEL, the
 * one-byte control characters, line and paragraph separators and the marks
 * that reorder text. JSON already escapes the rest.
 */
const ESCAPED_IN_JSON = new RegExp(`[\\u007f-\\u009f\\u2028\\u2029${REORDERING_MARKS}]`, "g");

/**
 * What `--json` prints. Names are given exactly as the source gave them, with
 * any character a terminal could act on written as a `\u` escape, so the JSON
 * reads back the same and printing it changes nothing on screen. The other
 * machines whose sessions are not known are listed by name, as not connected
 * or still connecting.
 */
export function statusJson(report: StatusReport): string {
  const { counted, needsYou, working, idle, stale, waiting } = report;
  const unseen = unseenMachines(report.machines);
  const notConnected = unseen.away.map((machine) => machine.label);
  const connecting = unseen.connecting.map((machine) => machine.label);
  const json = JSON.stringify(
    { counted, needsYou, working, idle, stale, waiting, notConnected, connecting },
    null,
    2,
  );
  return `${json.replace(
    ESCAPED_IN_JSON,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  )}\n`;
}
