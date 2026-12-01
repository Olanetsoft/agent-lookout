// The shapes the API returns, shared by the collector that writes them and the
// dashboard that reads them. `/api/sessions` returns a `SessionsSnapshot`.

import type {
  AnswerDecision,
  HistoryPoint,
  JumpTarget,
  SessionEvent,
  TokenCounts,
} from "./sessions/session.ts";
import {
  DEFAULT_NOTICE_EVENTS,
  readNoticeEvents,
  writeNoticeEvents,
  type NoticeEvent,
} from "./notices/sessionChanges.ts";
import type { PermissionRule, RuleWords } from "./permission-rules/permissionRules.ts";
import type { TimeRules } from "./time-rules/timeRules.ts";

/** `GET /api/health` */
export interface HealthResponse {
  ok: true;
  version: string;
}

/** `GET /api/events?since=<epoch ms>&after=<event id>`: newest first, at most `MAX_EVENTS_PER_RESPONSE`. */
export interface EventsResponse {
  events: SessionEvent[];
}

/** `GET /api/history?windowMs=<n>`: one point per poll, oldest first. */
export interface HistoryResponse {
  points: HistoryPoint[];
  /**
   * When this run of the collector began. A new one means it was started
   * again. Without `since`, time before this was not measured.
   */
  startedAt: number;
  /**
   * How far back the history the collector holds reaches, and what began it.
   * Time before `since.at` was not measured. With history kept on disk it can
   * be before `startedAt`; in memory only it is `startedAt`, or when the
   * history was cleared. Left out, it is `startedAt`, as `historySince` reads it.
   */
  since?: HistorySince;
  /** Where the history is kept, and how much it holds. */
  kept?: HistoryKept;
  /**
   * Each time Agent Lookout started again after `since`, with history kept
   * from before it, oldest first: this run's start among them. Nothing was
   * measured between the two moments each gives, however close they are.
   * Left out, or empty, when there were none.
   */
  restarts?: HistoryRestart[];
}

/** A start of Agent Lookout that followed history kept from an earlier run. */
export interface HistoryRestart {
  /** When it started watching again. */
  at: number;
  /** The newest moment the history from before it holds. */
  lastBefore: number;
}

/**
 * What the history held begins with:
 *
 * started  Agent Lookout started watching
 * cleared  the history was cleared
 * trimmed  the oldest history kept: what came before was let go, for its age or the size
 */
export const HISTORY_BEGINNINGS = ["started", "cleared", "trimmed"] as const;

export type HistoryBeginning = (typeof HISTORY_BEGINNINGS)[number];

/** Where the history held begins. */
export interface HistorySince {
  at: number;
  by: HistoryBeginning;
}

/**
 * Where the history is kept: in files in a folder on this computer, so the
 * Events log and the charts are still there after a restart, or in memory
 * only, with `AGENT_LOOKOUT_HISTORY=off`, and gone when Agent Lookout stops.
 */
export interface HistoryKept {
  where: "disk" | "memory";
  /** The folder the files are in, with the home folder written `~`. Null in memory. */
  folder: string | null;
  /** How many bytes the files hold now. Null in memory. */
  bytes: number | null;
  /** The most the files may hold in all, in bytes. Past it the oldest go. */
  maxBytes: number;
  /** How long after its day a day's history is kept, in milliseconds. */
  maxAgeMs: number;
  /**
   * Whether this copy of Agent Lookout writes the files and can clear them.
   * False in memory, while another copy writes them, and while they cannot be
   * written.
   */
  canClear: boolean;
  /** While this copy is not writing the files: one sentence saying why. Null otherwise. */
  problem: string | null;
}

/** What `ACTION_HEADER` says on a request that clears the history. */
export const CLEAR_HISTORY_ACTION = "clear-history";

/** `POST /api/history/clear`, when the history was cleared. */
export interface ClearHistoryResponse {
  ok: true;
  clearedAt: number;
}

/**
 * Why the history was not cleared:
 *
 * memory-only  409: history is kept in memory only, and nothing is on disk to clear
 * not-writing  409: another copy of Agent Lookout writes the files, or they cannot be written
 * failed       500: the files could not all be deleted
 */
export type ClearHistoryFailure = "memory-only" | "not-writing" | "failed";

/** The body of an answer of `POST /api/history/clear` that says why it was not cleared. */
export interface ClearHistoryRefusal extends ErrorResponse {
  reason: ClearHistoryFailure;
}

/**
 * `GET /api/waits`: how long sessions waited on the person today and over the
 * last seven days, worked out from the whole of the history kept, and how much
 * of each Agent Lookout measured. Only time it measured is counted: while it
 * was running and every source it reads answered. It only reads.
 */
export interface WaitsResponse {
  /** When it was worked out, by the collector's clock. Both periods end here. */
  at: number;
  /** From local midnight. */
  today: WaitPeriod;
  /** Today and the six local days before it, from midnight. */
  sevenDays: WaitPeriod;
  /** Where the history held begins. Nothing before it is counted. */
  since: HistorySince;
  /**
   * Where the history is kept. In memory only, with `AGENT_LOOKOUT_HISTORY=off`,
   * it begins when this run of Agent Lookout started.
   */
  where: HistoryKept["where"];
}

/** How long sessions waited in a stretch of time, and how much of it was measured. */
export interface WaitTotal {
  /**
   * How long sessions waited on the person, in milliseconds: each session's
   * waits added up, so two waiting at once for a minute are two minutes. Only
   * time that was measured counts.
   */
  waitedMs: number;
  /** The part of it that is a wait still open: a session that needs the person now. */
  openMs: number;
  /** How many waits had time in it. A wait that runs on across midnight, or across time not measured, is one. */
  waits: number;
  /** How much of the stretch Agent Lookout measured. */
  measuredMs: number;
}

/** One local day of a period. */
export interface WaitDay extends WaitTotal {
  /** The local day, as `2026-10-06`. */
  day: string;
  /** Its local midnight. */
  from: number;
  /** The next midnight, or the present for today. */
  to: number;
}

/** A period: today, or the last seven days. */
export interface WaitPeriod extends WaitTotal {
  from: number;
  /** The present. */
  to: number;
  /** Each local day in it, oldest first: one for today, seven for the last seven days. */
  days: WaitDay[];
  /** The sessions that waited longest in it, longest first: ten at most. */
  sessions: SessionWaitTotal[];
  /** How many sessions waited in it in all. */
  sessionCount: number;
}

/** One session's waits in a period. */
export interface SessionWaitTotal {
  sessionId: string;
  /** Its name, as it was last seen. */
  name: string;
  waitedMs: number;
  /** How many times it waited. */
  waits: number;
  /** Whether one of its waits is still open: it needs the person now. */
  open: boolean;
}

/** The body of every response that is not a 200. */
export interface ErrorResponse {
  error: string;
}

/**
 * `GET /api/sessions/last-message?id=<session id>`: what one session this
 * computer lists last said, read from the end of its transcript when it is
 * asked for, and only then. It only reads.
 */
export const LAST_MESSAGE_PATH = "/api/sessions/last-message";

/**
 * Why there is no last message to show, in an answer of 200:
 *
 * off           a setting turns it off, and `setting` names it
 * not-read      Agent Lookout does not read what this session says: its agent is not read, it was read from
 *               OpenCode 2's `session_v2`, a newer Mistral Vibe than it knows wrote its store, or it is on
 *               another machine
 * not-found     its transcript was not found, or its id names none, as a background job's job id does.
 *               A link or a pipe where it should be is not taken for it
 * unreadable    its transcript could not be read, as when a link or a pipe took its place after it was found
 * nothing-yet   the whole transcript was read, and the session has said nothing yet
 * too-far-back  only the end of the transcript was read, and it said nothing there
 */
export const LAST_MESSAGE_REASONS = [
  "off",
  "not-read",
  "not-found",
  "unreadable",
  "nothing-yet",
  "too-far-back",
] as const;

export type LastMessageReason = (typeof LAST_MESSAGE_REASONS)[number];

/** The settings that turn last messages off: their own, or the one that stops any transcript being read. */
export const LAST_MESSAGE_SETTINGS = [
  "AGENT_LOOKOUT_LAST_MESSAGE",
  "AGENT_LOOKOUT_WAITING_TEXT",
] as const;

export type LastMessageSetting = (typeof LAST_MESSAGE_SETTINGS)[number];

/**
 * `GET /api/sessions/last-message`, for a session the collector lists: the
 * text it last said, at most its last 2,000 characters, with `cut` true when
 * the start of a longer message is left out, or why there is none.
 *
 * `endCut` is there, and true, only when the transcript itself cut the end of
 * the reply, as Antigravity can: the text is then the reply's start, at most
 * its first 2,000 characters, and `cut` is false. Left out otherwise.
 *
 * Either can carry `tokens`, the token counts of the session's newest reply,
 * read from the same end of its transcript: only for a Claude Code session,
 * whose counts are in no other answer, and only when they could be right.
 *
 * Other answers carry an `ErrorResponse`: 400 for a query that is not one
 * `id` and nothing else, 403 for a request a browser did not mark
 * `same-origin`, 404 for a session that is not listed, and 429, with
 * `Retry-After: 1`, while more transcripts are asked for than are read in a second.
 */
export type LastMessageResponse =
  | { message: { text: string; cut: boolean; endCut?: true }; tokens?: TokenCounts }
  | {
      message: null;
      reason: LastMessageReason;
      setting?: LastMessageSetting;
      tokens?: TokenCounts;
    };

/**
 * The body of `POST /api/jump`: the id of the session to go to, and nothing
 * else. The collector looks the session up in its own list and acts on what it
 * found there, so nothing in the request can choose what is run.
 */
export interface JumpRequest {
  sessionId: string;
}

/**
 * `POST /api/jump`, when the place was selected. For a tmux pane, `place` is
 * where, as tmux gives it now. For a terminal tab, it is the app. For an
 * editor's window, it is the editor.
 */
export type JumpResponse = JumpTarget & { ok: true };

/**
 * Why a jump was not made, for the dashboard to say in its own words.
 *
 * no-pane       404: the session is not listed, or no pane, tab or editor is known for it
 * pane-gone     409: tmux says the pane is no longer there
 * tmux-stopped  409: no tmux server answered
 * tab-gone      409: Terminal or iTerm2 has no tab on the session's terminal
 * folder-gone   409: nothing or a file is at the session's folder
 * not-allowed   403: macOS did not allow Agent Lookout to control the app
 * too-soon      429: another jump was made less than a second ago, or one is under way
 * failed        500: tmux, osascript or the editor's command could not be run, or did
 *                    not answer in time, or the session's folder could not be checked,
 *                    is a link, or is not one Jump opens
 */
export type JumpFailure =
  | "no-pane"
  | "pane-gone"
  | "tmux-stopped"
  | "tab-gone"
  | "folder-gone"
  | "not-allowed"
  | "too-soon"
  | "failed";

/**
 * How long the collector waits for Terminal or iTerm2 to bring a tab forward.
 * The first time, macOS asks the person whether it may, and the app does not
 * answer until they have, so this is long enough to read the question.
 */
export const TERMINAL_JUMP_TIMEOUT_MS = 60_000;

/**
 * How long the collector waits for an editor's own command to hand it a
 * session's folder. The command passes it on and ends, and the dashboard's
 * page waits a little longer than this, with the folder's check, for the answer.
 */
export const EDITOR_JUMP_TIMEOUT_MS = 3_000;

/**
 * How long the collector waits to learn what is at a session's folder before
 * an editor is asked to open it, so a folder on a disk that has stopped
 * answering cannot hold every other Jump back.
 */
export const EDITOR_FOLDER_CHECK_TIMEOUT_MS = 500;

/** The body of an answer of `POST /api/jump` that says why no jump was made. */
export interface JumpRefusal extends ErrorResponse {
  reason: JumpFailure;
}

/**
 * The least time between two jumps, since each one starts tmux several times.
 * The collector refuses one that comes sooner, and a dashboard page does not
 * send a press it knows would be refused.
 */
export const JUMP_INTERVAL_MS = 1_000;

/** What `ACTION_HEADER` says on a request that stops one session. */
export const STOP_ACTION = "stop";

/** What `ACTION_HEADER` says on a request that ends the sessions left running. */
export const CLEAN_UP_ACTION = "clean-up";

/**
 * The body of `POST /api/sessions/stop`: the id of the session to stop, the
 * `key` of its `stop` as the page showed it when the person pressed Stop, and
 * nothing else. The collector looks the session up in its own list and acts
 * on the process or the background job it found there, unless the key stands
 * for another, so nothing in the request can choose what is signalled or run.
 */
export interface StopRequest {
  sessionId: string;
  key: string;
}

/** `POST /api/sessions/stop`, when the session's process has ended, or its background job was stopped. */
export interface StopResponse {
  ok: true;
}

/**
 * Why a session was not stopped, or not yet, for the dashboard to say in its
 * own words.
 *
 * gone            404: the session is not listed, or its process has already ended
 * unsupported     409: Agent Lookout does not stop this session: one of Codex, a
 *                 status file, the desktop app, or one whose kind is not known
 * cannot-confirm  409: the collector could not confirm that the process is that
 *                 session: its registry file changed, `ps` did not give the same
 *                 start time, or the session is now listed from another process
 * not-allowed     403: the process is another user's, or one Agent Lookout never
 *                 stops: its own, the one it was started from, or the first process
 * still-running   202: asked to stop, and still running 10 seconds later
 * too-soon        429: another stop was made less than a second ago, or one is under way
 * failed          500: the signal could not be sent, or `claude stop` failed
 */
export type StopFailure =
  | "gone"
  | "unsupported"
  | "cannot-confirm"
  | "not-allowed"
  | "still-running"
  | "too-soon"
  | "failed";

/** The body of an answer of `POST /api/sessions/stop` that says why the session was not stopped. */
export interface StopRefusal extends ErrorResponse {
  reason: StopFailure;
}

/** How long the collector waits for a process it signalled to end, before it says it is still running. */
export const STOP_WAIT_MS = 10_000;

/**
 * The least time between two stops, or two clean-ups, which share one limit.
 * The collector refuses one that comes sooner, and one while another is under way.
 */
export const STOP_INTERVAL_MS = 1_000;

/** The most sessions one clean-up ends. */
export const MAX_CLEAN_UP_SESSIONS = 20;

/**
 * One session to end in a clean-up: its id, and the moment its idle began as
 * the page showed it. A session whose idle began at another moment since has
 * done something in between, and is left running.
 */
export interface CleanUpEntry {
  sessionId: string;
  statusSince: number;
}

/** The body of `POST /api/sessions/clean-up`: the sessions to end, and nothing else. */
export interface CleanUpRequest {
  sessions: CleanUpEntry[];
}

/**
 * What became of one session in a clean-up:
 *
 * ended           its process ended, or its background job was stopped
 * became-active   it has done something since the page listed it, so it was left running
 * not-stale       it has been idle less than a day, so it was left running
 * gone            it is not listed, or its process had already ended
 * unsupported     Agent Lookout does not stop this session
 * cannot-confirm  the collector could not confirm that the process is that session
 * not-allowed     the process is one Agent Lookout may not stop
 * still-running   asked to stop, and still running 10 seconds later
 * failed          the signal could not be sent, or `claude stop` failed
 */
export const CLEAN_UP_OUTCOMES = [
  "ended",
  "became-active",
  "not-stale",
  "gone",
  "unsupported",
  "cannot-confirm",
  "not-allowed",
  "still-running",
  "failed",
] as const;

export type CleanUpOutcome = (typeof CLEAN_UP_OUTCOMES)[number];

/** `POST /api/sessions/clean-up`: what became of each session asked for, in the order asked. */
export interface CleanUpResponse {
  results: { sessionId: string; outcome: CleanUpOutcome }[];
}

/** What `ACTION_HEADER` says on a request that answers a permission prompt. */
export const ANSWER_ACTION = "answer";

/**
 * The body of `POST /api/permission/answer`: the session, the id of the
 * request the page showed, and the answer, and nothing else. Only the request
 * Agent Lookout holds for that session under that id can be answered, so a
 * page showing an older request cannot answer a newer one.
 */
export interface AnswerRequest {
  sessionId: string;
  requestId: string;
  decision: AnswerDecision;
}

/** `POST /api/permission/answer`, when the answer was handed to Claude Code. */
export interface AnswerResponse {
  ok: true;
  decision: AnswerDecision;
}

/**
 * Why a permission prompt was not answered, for the dashboard to say in its
 * own words.
 *
 * no-ask         404: Agent Lookout holds no request of that session under that id
 * not-allowable  409: Allow was asked for a request that offers only Deny
 * gone           409: the session has moved on: it was answered in the session,
 *                the hook gave up, or the session ended
 * too-soon       429: another answer is being given
 * failed         500: the answer could not be handed over
 */
export type AnswerFailure = "no-ask" | "not-allowable" | "gone" | "too-soon" | "failed";

/** The body of an answer of `POST /api/permission/answer` that says why nothing was answered. */
export interface AnswerRefusal extends ErrorResponse {
  reason: AnswerFailure;
}

/** `GET /api/settings`: the settings the collector keeps itself, which the page can change. */
export const SETTINGS_PATH = "/api/settings";

/** `POST /api/settings/time-rules`: changes the time rules. */
export const TIME_RULES_PATH = "/api/settings/time-rules";

/** What `ACTION_HEADER` says on a request that changes the time rules. */
export const TIME_RULES_ACTION = "time-rules";

/** `POST /api/settings/permission-rules`: changes the permission rules. */
export const PERMISSION_RULES_PATH = "/api/settings/permission-rules";

/** What `ACTION_HEADER` says on a request that changes the permission rules. */
export const PERMISSION_RULES_ACTION = "permission-rules";

/**
 * One permission request a permission rule answered, for the list under the
 * rules in Settings: the session, the tool it asked to use, the decision and
 * the rule, in the person's own words, and when. Nothing of what was asked:
 * no command and no input.
 */
export interface RuleAnswer {
  /** The id of its `answered` event in the Events log, which no other answer has. */
  id: string;
  at: number;
  sessionId: string;
  /** The session's name, as it was listed then. */
  sessionName: string;
  /** The tool the request was for, as Claude Code named it. */
  tool: string;
  decision: AnswerDecision;
  /** The rule that answered it, as it read then. */
  rule: RuleWords;
}

/** The most answers by a rule that `GET /api/settings` gives, newest first. */
export const MAX_RULE_ANSWERS = 100;

/**
 * `GET /api/settings`: the settings the collector keeps in its own file, so
 * they hold with no dashboard open: the time rules and the permission rules,
 * and the requests the permission rules answered since it started. It only
 * reads.
 */
export interface SettingsResponse {
  timeRules: TimeRules;
  /** The file they are kept in, with the home folder written `~`. */
  file: string;
  /**
   * While the file could not be read when the collector started, or the last
   * change could not be saved: one sentence that says so and names the file.
   * Null otherwise.
   */
  problem: string | null;
  /** The permission rules in force, in their order. Empty is none, which answers nothing. */
  permissionRules: PermissionRule[];
  /**
   * While the permission rules could not be read, which leaves none in
   * force, or the last change to them could not be saved: one sentence that
   * says so. Null otherwise.
   */
  permissionRulesProblem: string | null;
  /** The requests the permission rules answered since the collector started, newest first: 100 at most. */
  ruleAnswers: RuleAnswer[];
  /** When the collector started, which is where that list begins. Null when the answer does not say. */
  ruleAnswersSince: number | null;
}

/**
 * The body of `POST /api/settings/time-rules` is the three rules, whole, as
 * `TimeRules` has them, and nothing else. It answers with the rules now in
 * force, once they are saved.
 */
export interface TimeRulesResponse {
  ok: true;
  timeRules: TimeRules;
}

/**
 * Why the time rules were not changed:
 *
 * invalid    400: the body is not the three rules, each whole and right
 * not-saved  500: the file could not be written, so nothing changed
 */
export type TimeRulesFailure = "invalid" | "not-saved";

/** The body of an answer of `POST /api/settings/time-rules` that says why nothing changed. */
export interface TimeRulesRefusal extends ErrorResponse {
  reason: TimeRulesFailure;
}

/**
 * The body of `POST /api/settings/permission-rules` is one change, and
 * nothing else: `{"add": rule}`, `{"edit": rule with its "id"}`,
 * `{"move": {"id", "to": "up" or "down"}}` or `{"remove": {"id"}}`, as
 * `rulesChangeIn` in `src/core/permission-rules/rulesChange.ts` reads it. It
 * answers with the rules now in force, once they are saved.
 */
export interface PermissionRulesResponse {
  ok: true;
  permissionRules: PermissionRule[];
}

/**
 * Why the permission rules were not changed:
 *
 * invalid    400: the body is not one change, or the rule it names cannot be one
 * no-rule    404: no rule has that id: it was removed, perhaps in another tab
 * full       409: the list holds 100 rules already
 * duplicate  409: the list holds a rule that says the same already
 * not-saved  500: the file could not be written, so nothing changed
 */
export type PermissionRulesFailure = "invalid" | "no-rule" | "full" | "duplicate" | "not-saved";

/** The body of an answer of `POST /api/settings/permission-rules` that says why nothing changed. */
export interface PermissionRulesRefusal extends ErrorResponse {
  reason: PermissionRulesFailure;
}

/**
 * The request header a dashboard page sends with a request that does something,
 * naming what: `jump`, `clear-history`, `stop`, `clean-up`, `answer`, `time-rules`,
 * `permission-rules` or `phone-test`. A browser sends
 * no header of this kind to another origin without asking first, and the
 * collector never says yes, so a page at another address cannot send it.
 */
export const ACTION_HEADER = "X-Agent-Lookout-Action";

/** The most events one response carries. */
export const MAX_EVENTS_PER_RESPONSE = 200;

/**
 * The request header in which a dashboard page says, on every request, whether
 * its notifications are on, and for which events. The collector keeps the last
 * thing a page said and shows its own notifications only of those events, so
 * the switches in Settings cover both. In the Mac app's window the page shows
 * none of its own, and the app's are all there are.
 */
export const NOTIFICATIONS_HEADER = "X-Agent-Lookout-Notifications";

/**
 * The request header in which a dashboard page says, on every request, when it
 * was opened, in milliseconds. What already waited then is that page's
 * baseline, so a wait held in quiet hours since before then is not the page's
 * to show, and the collector shows it.
 */
export const OPENED_HEADER = "X-Agent-Lookout-Opened";

/**
 * What a page says in `NOTIFICATIONS_HEADER`: the events its notifications are
 * on for, which a page in a browser shows a notification of. None is off.
 */
export type NotificationsSaid = readonly NoticeEvent[];

/**
 * The header's value for these events:
 *
 * - `off` for none.
 * - `on` for a wait alone, which is all `on` meant before the events could be
 *   chosen, so a page from then still says the same.
 * - `on; events=` and the names, such as `on; events=needs-you,finished`, for
 *   any other choice.
 */
export function notificationsHeaderValue(events: NotificationsSaid): string {
  const written = writeNoticeEvents(events);
  if (written === "") return "off";
  if (written === writeNoticeEvents(DEFAULT_NOTICE_EVENTS)) return "on";
  return `on; events=${written}`;
}

const EVENTS_GIVEN = /^on\s*;\s*events\s*=(.*)$/;

/**
 * What a header's value says, as `notificationsHeaderValue` writes it, or null
 * when it is anything else. Spaces and case do not matter. A name that is not
 * an event makes the whole value say nothing, as does a header sent twice,
 * which arrives as the two values joined by a comma.
 */
export function readNotificationsHeader(value: string): NotificationsSaid | null {
  const said = value.trim().toLowerCase();
  if (said === "off") return [];
  if (said === "on") return DEFAULT_NOTICE_EVENTS;
  const list = EVENTS_GIVEN.exec(said)?.[1];
  return list === undefined ? null : readNoticeEvents(list);
}

/**
 * The most the collector sends off this computer in any hour, by each way of
 * sending: emails, posts to the webhook, and pushes through ntfy and through
 * Pushover, each counted on its own, a test push among them. Past it, none go
 * that way until the hour has passed.
 */
export const SENDS_PER_HOUR = 20;

/** How the last email, post or push went: when it was tried, and whether it was sent or why it was not. */
export type SendResult = { at: number; sent: true } | { at: number; sent: false; reason: string };

/**
 * `GET /api/email`: whether the collector sends emails, to whom, for which
 * events and after how long a wait, whether the email for a wait says what the
 * session is asking, and how the last one went. It is read-only. The settings
 * live in the environment the collector was started with, and this never holds
 * the mail server's address, its user name or its password, nor anything a
 * session was asking.
 */
export interface EmailStatusResponse {
  on: boolean;
  /** The address, with all but the first letter before the @ hidden: `n…@example.com`. Null while off. */
  to: string | null;
  /** The events that are emailed, in the order of `NOTICE_EVENTS`. Null while off. */
  events: NoticeEvent[] | null;
  /** How long a wait lasts before it is emailed, in milliseconds. Null while off. */
  afterMs: number | null;
  /** Whether the email for a wait says what the session is asking, with `AGENT_LOOKOUT_EMAIL_ASKING=on`. Null while off. */
  asking: boolean | null;
  /** While off because a setting is wrong: one sentence naming the setting, never its value. */
  problem: string | null;
  /** The last email that was tried, or null when none has been. */
  last: SendResult | null;
  /** While the hourly limit holds emails back, when the next may go. */
  limitedUntil: number | null;
}

/** A host name of letters, digits, dashes and underscores separated by dots, perhaps ending in one, or an address in brackets. */
const WEBHOOK_HOST = /^(?:[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.?|\[[0-9A-Fa-f:.]+\])$/;

/** The longest host name DNS allows. */
const MAX_HOST_LENGTH = 253;

/**
 * Whether a host is one the collector posts to and the page shows. The
 * collector takes no other at start, and the page counts the webhook as on
 * only with one, so the page never says off while posts go out.
 */
export function isWebhookHost(host: string): boolean {
  return host.length <= MAX_HOST_LENGTH && WEBHOOK_HOST.test(host);
}

/**
 * `GET /api/webhook`: whether the collector posts to a webhook, to which host,
 * for which events and after how long a wait, whether the post for a wait says
 * what the session is asking, and how the last post went. It is read-only. The
 * address lives in the environment the collector was started with, and this
 * never holds more of it than the host: whoever has the whole address can post
 * to the channel behind it.
 */
export interface WebhookStatusResponse {
  on: boolean;
  /** The host the posts go to, such as `hooks.slack.com`, and never the path. Null while off. */
  host: string | null;
  /** The events that are posted, in the order of `NOTICE_EVENTS`. Null while off. */
  events: NoticeEvent[] | null;
  /** How long a wait lasts before it is posted, in milliseconds. Null while off. */
  afterMs: number | null;
  /** Whether the post for a wait says what the session is asking, with `AGENT_LOOKOUT_WEBHOOK_ASKING=on`. Null while off. */
  asking: boolean | null;
  /** While off because a setting is wrong: one sentence naming the setting, never its value. */
  problem: string | null;
  /** The last post that was tried, or null when none has been. */
  last: SendResult | null;
  /** While the hourly limit holds posts back, when the next may go. */
  limitedUntil: number | null;
}

/**
 * `GET /api/ntfy`: whether the collector sends pushes through ntfy, to which
 * server, whether an access token is set, for which events and after how long
 * a wait, whether the push for a wait says what the session is asking, and
 * how the last push went. It is read-only. The settings live in the
 * environment the collector was started with, and this never holds the topic,
 * which is the secret anyone could read the pushes with, nor the token, nor
 * anything a session was asking.
 */
export interface NtfyStatusResponse {
  on: boolean;
  /** The host of the ntfy server, such as `ntfy.sh`, and never the topic. Null while off. */
  host: string | null;
  /** Whether `AGENT_LOOKOUT_NTFY_TOKEN` is set. Never the token itself. Null while off. */
  tokenSet: boolean | null;
  /** The events that are pushed, in the order of `NOTICE_EVENTS`. Null while off. */
  events: NoticeEvent[] | null;
  /** How long a wait lasts before it is pushed, in milliseconds. Null while off. */
  afterMs: number | null;
  /** Whether the push for a wait says what the session is asking, with `AGENT_LOOKOUT_NTFY_ASKING=on`. Null while off. */
  asking: boolean | null;
  /** While off because a setting is wrong: one sentence naming the setting, never its value. */
  problem: string | null;
  /** The last push of a notice that was tried, or null when none has been. A test push is not one. */
  last: SendResult | null;
  /** While the hourly limit holds pushes back, when the next may go. */
  limitedUntil: number | null;
}

/**
 * `GET /api/pushover`: whether the collector sends pushes through Pushover,
 * for which events and after how long a wait, whether the push for a wait
 * says what the session is asking, and how the last push went. It is
 * read-only, and never holds the app's token or the user key.
 */
export interface PushoverStatusResponse {
  on: boolean;
  /** The events that are pushed, in the order of `NOTICE_EVENTS`. Null while off. */
  events: NoticeEvent[] | null;
  /** How long a wait lasts before it is pushed, in milliseconds. Null while off. */
  afterMs: number | null;
  /** Whether the push for a wait says what the session is asking, with `AGENT_LOOKOUT_PUSHOVER_ASKING=on`. Null while off. */
  asking: boolean | null;
  /** While off because a setting is wrong: one sentence naming the setting, never its value. */
  problem: string | null;
  /** The last push of a notice that was tried, or null when none has been. A test push is not one. */
  last: SendResult | null;
  /** While the hourly limit holds pushes back, when the next may go. */
  limitedUntil: number | null;
}

/** The two ways a push goes to a phone. */
export const PHONE_CHANNELS = ["ntfy", "pushover"] as const;

export type PhoneChannel = (typeof PHONE_CHANNELS)[number];

/** The route that sends one test push, when the person presses Send a test in Settings. */
export const PHONE_TEST_PATH = "/api/phone/test";

/** What `ACTION_HEADER` says on a request that sends a test push. */
export const PHONE_TEST_ACTION = "phone-test";

/** The body of `POST /api/phone/test`: which channel the test goes through, and nothing else. */
export interface PhoneTestRequest {
  channel: PhoneChannel;
}

/** `POST /api/phone/test`, when the service took the test push. */
export interface PhoneTestResponse {
  ok: true;
  channel: PhoneChannel;
  sentAt: number;
}

/**
 * Why no test push went, or why it did not arrive:
 *
 * off       409: the channel is not set up
 * too-soon  429: a test is under way, or one began less than a second ago
 * limited   429: the hourly limit is full, with `limitedUntil`
 * not-sent  502: it was tried, and the service did not take it
 */
export type PhoneTestFailure = "off" | "too-soon" | "limited" | "not-sent";

/** The body of an answer of `POST /api/phone/test` that says why no test push went. */
export interface PhoneTestRefusal extends ErrorResponse {
  reason: PhoneTestFailure;
  /** With `limited`: when the next may go. */
  limitedUntil?: number;
}

/**
 * What the GitHub CLI, gh, was last found to be:
 *
 * unknown     it has not been needed yet: no session is on a branch to ask about
 * ready       it ran, signed in
 * not-found   there is no gh on `PATH` or in the places it is usually installed
 * signed-out  it is not signed in to github.com
 */
export const GH_STATES = ["unknown", "ready", "not-found", "signed-out"] as const;

export type GhState = (typeof GH_STATES)[number];

/** How the last question to gh went: when it was asked, and whether it answered or why not. */
export type CheckResult = { at: number; ok: true } | { at: number; ok: false; reason: string };

/**
 * `GET /api/pull-requests`: whether the collector asks the person's own gh for
 * each session's pull request, with `AGENT_LOOKOUT_PULL_REQUESTS=on`, what gh
 * was last found to be, and how the last question went. It is read-only. It
 * holds no token: gh signs in with its own login, which Agent Lookout never
 * reads.
 */
export interface PullRequestsStatusResponse {
  on: boolean;
  /** While off because the setting is wrong: one sentence naming the setting. */
  problem: string | null;
  /** What gh was last found to be. Null while off. */
  gh: GhState | null;
  /** The last question to gh, or null while off and before the first. */
  last: CheckResult | null;
}
