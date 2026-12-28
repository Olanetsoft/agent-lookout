// What another machine's Agent Lookout sent, as this machine shows it: its
// sessions, marked with the machine's name, and what its agents can report.
// Pure: the clock is passed in.
//
// The other machine is the person's own, but its answer is read as any answer
// from outside is. Each field is read on its own and cleaned again, a field
// that cannot be read is left out, and nothing in it can act here: a session
// on another machine has no Jump, no Stop, no request to answer and no link
// to open.

import { canBeScheduledTitle } from "../../core/mapping/hermes-agent/scheduledRuns.ts";
import {
  CAPABILITIES,
  isRemoteSource,
  remoteSourceId,
  SESSION_STATUSES,
  SOURCE_STATES,
  SURFACES,
  WAITING_REASONS,
  checkedOut,
  MAX_REMOTE_SESSIONS,
  type AgentCapabilities,
  type Capability,
  type CapabilityCell,
  type GitHead,
  type Session,
  type SourceCapabilities,
  type SourceState,
} from "../../core/sessions/session.ts";
import { cut, MAX_NAME_LENGTH, sessionName, waitingText } from "../../core/text.ts";
import { plausibleTime } from "../../core/time.ts";
import { tokenCountsOf } from "../../core/tokens/tokenCounts.ts";
import { REFTABLE_BRANCH } from "../git/gitHead.ts";
import { repositoryId } from "../git/repository.ts";

/**
 * The most sessions taken from one machine: as many as an answer that can be
 * read holds (`MAX_REMOTE_SESSIONS` in `src/core/sessions/session.ts`).
 */
export { MAX_REMOTE_SESSIONS };

/**
 * The most of the other machine's sources taken, and so the most agents whose
 * capabilities are shown: more than Agent Lookout has of its own, with room
 * for those to come, and a machine that sends many more is not read for them.
 * The page reads as many agents for one machine (`MAX_AGENTS` in
 * `src/dashboard/lib/api/readApi.ts`). A test fails when Agent Lookout's own
 * sources no longer fit.
 */
export const MAX_REMOTE_SOURCES = 40;

/** The longest session id taken. The other machine's own are far shorter. */
const MAX_ID_LENGTH = 512;

/** The longest folder taken. */
const MAX_PATH_LENGTH = 4_096;

/** The longest source id, agent name or reason taken. */
const MAX_WORD_LENGTH = 200;

/**
 * The ways of reading this version's own sources name, by source: the only
 * ones taken from the other machine. A source there read a way not listed
 * here, as a newer Agent Lookout's can be, is compared with the rest of that
 * machine's under `api` alone. So a machine that sends a new way, or a new
 * source, each poll cannot make this one keep an answer for each. While such a
 * source does not answer there, `notRead` keeps its sessions as they were.
 */
export const KNOWN_WAYS: ReadonlyMap<string, readonly string[]> = new Map([
  ["claude-code", ["registry+feed", "registry", "feed"]],
  ["codex", ["files", "files-without-locks"]],
  ["antigravity-cli", ["files", "files-without-processes", "files-unmatched"]],
  ["antigravity-app", ["files", "files-without-processes", "files-app-closed"]],
  ["mistral-vibe", ["files", "files-without-leases"]],
  ["gemini-cli", ["files"]],
  ["opencode", ["database", "database-closed", "database-without-processes"]],
  ["qwen-code", ["files"]],
  ["hermes-agent", ["database"]],
  ["cline", ["files"]],
  ["goose", ["database", "database-closed", "database-without-processes"]],
  ["pi", ["files", "files-closed", "files-without-processes"]],
  ["kimi-code", ["files"]],
  ["continue", ["files"]],
  ["crush", ["database", "database-closed", "database-without-processes"]],
  ["kilo-code", ["database", "database-closed", "database-without-processes"]],
  ["mimo-code", ["database", "database-closed", "database-without-processes"]],
  ["kimchi", ["files", "files-closed", "files-without-processes"]],
  ["prime-agent", ["files", "files-without-leases", "files-without-processes"]],
  ["fx", ["files", "files-closed", "files-without-processes"]],
  ["unreal-agent", ["files", "files-closed", "files-without-processes"]],
  ["autohand-code", ["files", "files-without-heartbeats"]],
  ["deepseek-harness", ["files", "files-without-processes"]],
  ["droid", ["files", "files-closed", "files-without-processes"]],
  ["grok-build", ["files"]],
  ["oh-my-pi", ["files", "files-without-processes"]],
  ["muse-code", ["files", "files-without-processes"]],
  ["copilot-cli", ["files"]],
  ["kiro-cli", ["files"]],
  ["status-files", ["files"]],
]);

/**
 * The most parts taken from one machine: as many as the page reads for one
 * source (`MAX_PARTS` in `src/dashboard/lib/api/readApi.ts`), so the page
 * compares that machine's sessions as this one does.
 *
 * A machine's sources can name 65: 20 Crush projects, 17 Hermes Agent profiles,
 * its default one and 16 named, and one for each of the other 28 sources. It
 * was 64 until Kiro CLI came, and none is left for a source to come: the
 * next one must raise this and `MAX_PARTS` in
 * `src/dashboard/lib/api/readApi.ts` together, or a machine past this goes
 * back to one part for each source. A test fails when the limits of Crush and
 * Hermes Agent, with the count of sources, no longer fit. A new source that names
 * parts of its own must be added to `everySourceThere`, in
 * `tests/fixtures/remote.ts`, or no test counts them.
 */
export const MAX_REMOTE_PARTS = 65;

/** One of the other machine's sources, as its card says it: its name and its state. */
export interface RemoteSource {
  label: string;
  state: SourceState;
}

/** The other machine's answer of `/api/sessions`, as this machine shows it. */
export interface RemoteSnapshot {
  sessions: Session[];
  /** Its own sources, in its order. */
  sources: RemoteSource[];
  /**
   * The way that machine read each of its sources that answered there and
   * whose way is one of `KNOWN_WAYS`, by the start of the ids their sessions
   * have here, `remote:<name>:<source id>:`. Each such source is compared
   * apart here, as it is there (`readWays`), so one that switches, as
   * OpenCode's does when OpenCode quits there, starts a fresh comparison of
   * its own sessions alone.
   *
   * A source there read in parts of its own, as Hermes Agent's is, one for
   * each profile, has each of those parts here instead, such as
   * `remote:<name>:hermes-agent:coder/`, so a profile that could not be read
   * there leaves its sessions here as they were. When those parts would come
   * to more than `MAX_REMOTE_PARTS`, each source is one part again.
   */
  parts: Record<string, string>;
  /**
   * What that machine's answer says nothing of, by the start of the ids those
   * sessions have here: each of its sources that did not answer there, or
   * that has a session past the most taken, as `remote:<name>:<source id>:`,
   * and each part a source there names as not read, such as
   * `remote:<name>:hermes-agent:coder/`. So the first good poll
   * here after a restart leaves them out of its compare with the history, as
   * that machine itself would, and a later one ends none of them, whatever
   * their agent. When those parts would come to more than
   * `MAX_REMOTE_PARTS`, each source with any is named whole instead.
   */
  notRead: string[];
  /**
   * The start of the ids of the sessions of each source or part on that
   * machine whose current way of reading can miss a wait (`missesWaits`).
   */
  partsMissWaits: string[];
  /** What each agent there can report, for each source it found. */
  agents: AgentCapabilities[];
  /** How many sessions the answer lists past the most taken, which are left out. */
  leftOut: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The parts a source on the other machine was read in, each by the start of
 * its sessions' ids there, such as Hermes Agent's `hermes-agent:coder/` for
 * a profile: only those that are clean text, start with that source's own
 * id, and name a way `KNOWN_WAYS` lists for it. Empty when it names none.
 */
function ownParts(value: unknown, sourceId: string): [string, string][] {
  if (!isRecord(value)) return [];
  const known = KNOWN_WAYS.get(sourceId) ?? [];
  const parts: [string, string][] = [];
  for (const [start, way] of Object.entries(value)) {
    if (parts.length >= MAX_REMOTE_PARTS) break;
    if (exact(start, MAX_ID_LENGTH) === null || !start.startsWith(`${sourceId}:`)) continue;
    if (typeof way !== "string" || !known.includes(way)) continue;
    parts.push([start, way]);
  }
  return parts;
}

/**
 * The parts a source on the other machine did not read, each by the start of
 * its sessions' ids there, such as Hermes Agent's `hermes-agent:coder/`: only
 * those that are clean text and start with that source's own id, each once.
 * More than `MAX_REMOTE_PARTS` is that whole source.
 */
function notReadThere(value: unknown, sourceId: string): string[] {
  if (!Array.isArray(value)) return [];
  const starts = new Set<string>();
  for (const start of value) {
    if (exact(start, MAX_ID_LENGTH) === null || !start.startsWith(`${sourceId}:`)) continue;
    starts.add(start);
    if (starts.size > MAX_REMOTE_PARTS) return [`${sourceId}:`];
  }
  return [...starts];
}

function oneOf<T extends string>(allowed: readonly T[], value: unknown): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

/** Text that is already clean and short, as an id must be, or null. Never changed. */
function exact(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = cut(value, max);
  return cleaned === value ? value : null;
}

const COMMIT_ID = /^[0-9a-f]{7,64}$/;
const REPOSITORY_ID = /^[0-9a-f]{16,64}$/;

/**
 * The branch or commit the other machine read, with its repository given an
 * id of this machine's own: a hash of the machine's name and the id it sent,
 * so a repository there is never grouped with one here that happens to have
 * the same path. Or the repository alone, when it read neither.
 */
function readGit(value: unknown, machine: string): GitHead | undefined {
  if (!isRecord(value)) return undefined;
  let head: GitHead;
  if (value.commit !== undefined) {
    if (value.branch !== undefined || typeof value.commit !== "string") return undefined;
    if (!COMMIT_ID.test(value.commit)) return undefined;
    head = { commit: value.commit };
  } else if (value.branch !== undefined) {
    const branch = cut(value.branch, MAX_NAME_LENGTH);
    if (branch === undefined) return undefined;
    // What an Agent Lookout of 0.2.31 or before sends of a repository in git's reftable format.
    head = branch === REFTABLE_BRANCH ? {} : { branch };
  } else {
    head = {};
  }
  const repository = value.repository;
  if (isRecord(repository) && typeof repository.id === "string") {
    const name = sessionName(typeof repository.name === "string" ? repository.name : "");
    if (name !== undefined && REPOSITORY_ID.test(repository.id)) {
      head.repository = { id: repositoryId(`${machine}\n${repository.id}`), name };
    }
  }
  return head.repository || checkedOut(head) ? head : undefined;
}

/**
 * A session's id and source there, or null for one that cannot be told apart,
 * or that the other machine itself read from yet another.
 */
function ownSession(value: unknown): { id: string; source: string } | null {
  if (!isRecord(value)) return null;
  const id = exact(value.id, MAX_ID_LENGTH);
  const source = exact(value.source, MAX_WORD_LENGTH);
  if (id === null || source === null) return null;
  if (isRemoteSource(source) || value.machine !== undefined) return null;
  return { id, source };
}

/**
 * One of the other machine's sessions, as one of this machine's: its id after
 * the machine's own source, `remote:devbox:claude-code:…`, its source the
 * machine's, its agent named in words as the other machine names it, and the
 * machine's name on it. What it is doing, where and since when are taken as
 * they were sent, cleaned again, and so is the other machine's word that its
 * wait was answered there, and its newest reply's token counts, through the
 * same check this machine's own make. Its process, its Jump, its Stop, the permission
 * request held for it there and its link are left behind: each would act on
 * this machine.
 *
 * A Hermes Agent session's name that can be the title of a scheduled run is not
 * taken, since it can be the start of a prompt, and an Agent Lookout there from
 * before those titles were left out sends it. The session takes its folder's
 * name instead, or its id there, as it would with no title.
 *
 * Null for one that cannot be told apart, and for one the other machine
 * itself read from yet another: only its own sessions are shown.
 */
function readSession(
  value: unknown,
  machine: string,
  sources: ReadonlyMap<string, string>,
  now: number,
  keepWaitingText: boolean,
): Session | null {
  const own = ownSession(value);
  if (own === null || !isRecord(value)) return null;
  const { id, source } = own;

  const project = sessionName(typeof value.project === "string" ? value.project : "") ?? null;
  const name = sessionName(typeof value.name === "string" ? value.name : "");
  const named = name !== undefined && !canBeScheduledTitle(id, name);
  const status = oneOf(SESSION_STATUSES, value.status) ?? "unknown";
  // The agent as the other machine names it, by the rule `agentName` keeps:
  // the session's own, or else its source's label there.
  const agent = cut(value.agent, MAX_WORD_LENGTH) ?? sources.get(source) ?? source;
  const session: Session = {
    id: `${remoteSourceId(machine)}:${id}`,
    source: remoteSourceId(machine),
    agent,
    machine,
    surface: oneOf(SURFACES, value.surface) ?? "unknown",
    name: named ? name : (project ?? id),
    cwd: cut(value.cwd, MAX_PATH_LENGTH) ?? null,
    project,
    status,
    startedAt: plausibleTime(value.startedAt, now),
    statusSince: plausibleTime(value.statusSince, now),
    links: {},
    stale: value.stale === true,
  };

  if (status === "needs-you") {
    const reason = oneOf(WAITING_REASONS, value.waitingReason);
    if (reason) session.waitingReason = reason;
    const detail = cut(value.waitingDetail, MAX_WORD_LENGTH);
    if (detail !== undefined) session.waitingDetail = detail;
    // With what a session asks turned off on this computer, it is not shown
    // for a session there either.
    const asking = keepWaitingText ? waitingText(value.waitingText) : undefined;
    if (asking !== undefined) session.waitingText = asking;
    // Agent Lookout there answered this wait, by a press or a rule, and Claude
    // Code has not yet said what it does next. The wait is over here too. The
    // mark acts on nothing: it only keeps the wait from being told of again.
    if (value.answered === true) session.answered = true;
  }
  const lastWriteAt = plausibleTime(value.lastWriteAt, now);
  if (lastWriteAt !== null) session.lastWriteAt = lastWriteAt;
  const tokens = tokenCountsOf(value.tokens);
  if (tokens) session.tokens = tokens;
  if (typeof value.alive === "boolean") session.alive = value.alive;
  const git = readGit(value.git, machine);
  if (git) session.git = git;
  return session;
}

/** One cell of what a source can report, or null. */
function readCell(value: unknown): CapabilityCell | null {
  if (!isRecord(value)) return null;
  if (value.level === "yes") return { level: "yes" };
  const level = oneOf(["no", "partly"] as const, value.level);
  const reason = cut(value.reason, MAX_WORD_LENGTH);
  return level && reason !== undefined ? { level, reason } : null;
}

/** What acts on this computer only, and so is never offered for a session on another. */
const ACTS_HERE = ["jump", "stop", "answer"] as const satisfies readonly Capability[];

/**
 * The source there whose token counts are read only while a session's details
 * are open on that machine, with what it last said, which is never asked of
 * another machine. So none of its counts come here.
 */
const COUNTS_READ_THERE_ONLY = "claude-code";

/**
 * What an agent on the other machine can report, as seen from here: what that
 * machine says, every cell of it, with Jump, Stop and Answer as no, since each
 * acts on this machine only. Those three are not read, so an older Agent
 * Lookout there that has not heard of one still has its row. For the same
 * reason Tokens, which an Agent Lookout from before token counts does not
 * send, is no when it is not sent. Claude Code's Tokens is no too, since its
 * counts are read only on that machine: with that machine's reason when it
 * says no itself, and otherwise with that one, even when its cell cannot be
 * read. Null unless every other cell can be read.
 */
function readCapabilities(
  value: unknown,
  machine: string,
  sourceId: string,
): SourceCapabilities | null {
  if (!isRecord(value)) return null;
  const read: Partial<Record<Capability, CapabilityCell>> = {};
  for (const capability of CAPABILITIES) {
    if ((ACTS_HERE as readonly Capability[]).includes(capability)) continue;
    if (capability === "tokens" && value.tokens === undefined) {
      read.tokens = {
        level: "no",
        reason: `The Agent Lookout on ${machine} does not send token counts.`,
      };
      continue;
    }
    const cell = readCell(value[capability]);
    if (capability === "tokens" && sourceId === COUNTS_READ_THERE_ONLY && cell?.level !== "no") {
      read.tokens = {
        level: "no",
        reason: `Read only on ${machine}, while a session's details are open there.`,
      };
      continue;
    }
    if (!cell) return null;
    read[capability] = cell;
  }
  return {
    ...(read as Omit<SourceCapabilities, (typeof ACTS_HERE)[number]>),
    jump: { level: "no", reason: `Jump acts on this computer only, not on ${machine}.` },
    stop: { level: "no", reason: `Stop acts on this computer only, not on ${machine}.` },
    answer: { level: "no", reason: `Answer acts on this computer only, not on ${machine}.` },
  };
}

export interface RemoteSnapshotOptions {
  /**
   * Whether what a waiting session there is asking is kept. False when
   * `AGENT_LOOKOUT_WAITING_TEXT=off` is set on this computer, so a waiting
   * session there shows its reason alone, as one here does. Defaults to true.
   */
  waitingText?: boolean;
  /** The most sessions taken. Defaults to `MAX_REMOTE_SESSIONS`. */
  maxSessions?: number;
}

/**
 * The other machine's answer of `/api/sessions`, as this machine shows it, or
 * null when it is not one: no list of sessions, or no list of sources.
 *
 * Its sources are kept as their names and states, the first 40, and, for each
 * that is there, neither not found nor not set up, what its agent can report.
 * A source the other machine itself reads from yet another machine is left
 * out with that machine's sessions. Its sessions are taken in its order, at
 * most `MAX_REMOTE_SESSIONS`, and each source it lists with a session past
 * them is named whole in `notRead`, so the order moving there tells of none
 * of them as ended.
 */
export function readRemoteSnapshot(
  value: unknown,
  machine: string,
  now: number,
  options: RemoteSnapshotOptions = {},
): RemoteSnapshot | null {
  if (!isRecord(value) || !Array.isArray(value.sessions) || !Array.isArray(value.sources)) {
    return null;
  }

  const named = new Map<string, string>();
  const sources: RemoteSource[] = [];
  const agents: AgentCapabilities[] = [];
  /** Each source compared apart: as one part, and as its own parts when it names any. */
  const compared: { whole: [string, string]; own: [string, string][] }[] = [];
  /** Each source there, by its id, with what of it was not read: its parts, or all of it. */
  const unread: { id: string; whole: string; own: string[] }[] = [];
  /** Each source or part there whose current way of reading can miss a wait. */
  const missWaits: string[] = [];
  const here = remoteSourceId(machine);
  for (const item of value.sources) {
    if (sources.length >= MAX_REMOTE_SOURCES) break;
    if (!isRecord(item)) continue;
    const id = exact(item.id, MAX_WORD_LENGTH);
    if (id === null || isRemoteSource(id) || item.machine !== undefined) continue;
    const label = cut(item.label, MAX_WORD_LENGTH) ?? id;
    const state = oneOf(SOURCE_STATES, item.state) ?? "error";
    if (named.has(id)) continue;
    named.set(id, label);
    sources.push({ label, state });
    // Only a source there that answered is compared, as only one that answers
    // there names a way.
    const answered = state === "ok" || state === "not-set-up";
    // One that did not answer says nothing of its sessions, as a part not read does.
    const whole = `${here}:${id}:`;
    const own = answered ? notReadThere(item.notRead, id).map((start) => `${here}:${start}`) : [];
    unread.push({ id, whole, own: answered ? own : [whole] });
    if (answered && typeof item.basis === "string" && KNOWN_WAYS.get(id)?.includes(item.basis)) {
      compared.push({
        whole: [`${here}:${id}:`, item.basis],
        own: ownParts(item.parts, id).map(([start, way]) => [`${here}:${start}`, way]),
      });
    }
    if (answered) {
      if (item.missesWaits === true) missWaits.push(whole);
      else {
        for (const start of notReadThere(item.partsMissWaits, id))
          missWaits.push(`${here}:${start}`);
      }
    }
    if (state === "unavailable" || state === "not-set-up") continue;
    const capabilities = readCapabilities(item.capabilities, machine, id);
    if (capabilities) agents.push({ label, capabilities });
  }

  // Each source's own parts, unless together they are more than the page
  // reads: then each source is one part, as there are never more of those.
  const count = compared.reduce((total, each) => total + Math.max(each.own.length, 1), 0);
  const parts: Record<string, string> = {};
  for (const { whole, own } of compared) {
    for (const [start, way] of count <= MAX_REMOTE_PARTS && own.length > 0 ? own : [whole]) {
      parts[start] = way;
    }
  }

  const maxSessions = options.maxSessions ?? MAX_REMOTE_SESSIONS;
  const sessions: Session[] = [];
  const seen = new Set<string>();
  /** The sources the answer lists that have a session past the most taken. */
  const cutFrom = new Set<string>();
  let leftOut = 0;
  for (const item of value.sessions) {
    if (sessions.length >= maxSessions) {
      // Past the cut, only what tells one session from another is read.
      const own = ownSession(item);
      if (own === null || seen.has(`${here}:${own.id}`)) continue;
      seen.add(`${here}:${own.id}`);
      leftOut += 1;
      if (named.has(own.source)) cutFrom.add(own.source);
      continue;
    }
    const session = readSession(item, machine, named, now, options.waitingText !== false);
    if (!session || seen.has(session.id)) continue;
    seen.add(session.id);
    sessions.push(session);
  }

  // A source with a session the cut left out says nothing of that one, so it
  // is not read, whole. The same for what was not read: each source whole,
  // once they are more.
  for (const each of unread) if (cutFrom.has(each.id)) each.own = [each.whole];
  const many = unread.reduce((total, each) => total + each.own.length, 0) > MAX_REMOTE_PARTS;
  const notRead = unread.flatMap(({ whole, own }) => (many && own.length > 0 ? [whole] : own));
  const partsMissWaits = missWaits.slice(0, MAX_REMOTE_PARTS);
  return { sessions, sources, agents, parts, notRead, partsMissWaits, leftOut };
}
