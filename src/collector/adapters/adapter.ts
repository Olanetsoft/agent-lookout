import type { LastMessageResponse } from "../../core/api.ts";
import type {
  Session,
  SourceCapabilities,
  SourceHealth,
  SourceId,
} from "../../core/sessions/session.ts";

/** What one poll of one agent tool found. */
export interface AdapterResult {
  health: SourceHealth;
  sessions: Session[];
  /**
   * Names the way this result was read, for an adapter that has more than one.
   * Two ways of reading do not see exactly the same sessions, so the poller
   * only compares polls that share a basis.
   *
   * The Claude Code adapter has three:
   * - `registry+feed`: the session registry, checked against the last answer of
   *   `claude agents --json --all`, plus the background jobs only that answer
   *   knows. The usual one.
   * - `registry`: the session registry alone, while there is no answer from the
   *   command.
   * - `feed`: the command's answer, while the registry cannot be relied on.
   *
   * The Codex adapter has two:
   * - `files`: Codex's session files, its folder of open-session locks and its
   *   file of session names. The usual one.
   * - `files-without-locks`: the same while the folder of locks is missing or
   *   cannot be listed, when no session can be shown as finished.
   *
   * The Mistral Vibe adapter has two:
   * - `files`: Vibe's session stores and its folder of leases. The usual one.
   * - `files-without-leases`: the same while the folder of leases is missing
   *   or cannot be listed, when no session can be shown as finished.
   *
   * The Gemini CLI adapter has one, `files`: its session files and each
   * project's `.project_root`.
   *
   * The OpenCode adapter has three:
   * - `database`: OpenCode's database, read while `ps` shows an OpenCode
   *   program running. The usual one.
   * - `database-closed`: the same while `ps` shows none, when every session
   *   is finished, unless it failed or cannot be read.
   * - `database-without-processes`: the same while `ps` cannot say, when no
   *   session can be shown as finished.
   *
   * The status-file adapter has one, `files`: the folder of status files.
   *
   * The Qwen Code adapter has one, `files`: Qwen Code's list of running
   * sessions and each one's chat file.
   *
   * The Hermes Agent adapter has one, `database`: each profile's database. It
   * names each profile it read in `health.parts` too, by the start of the ids
   * of that profile's sessions, `hermes-agent:<profile>/`, so a profile that
   * could not be read on one poll leaves its sessions as they were.
   *
   * The Cline adapter has one, `files`: the manifest Cline keeps for each
   * session.
   *
   * The Goose adapter has three:
   * - `database`: Goose's database, read while `ps` shows a Goose program
   *   running. The usual one.
   * - `database-closed`: the same while `ps` shows none, when every session
   *   is finished.
   * - `database-without-processes`: the same while `ps` cannot say, when no
   *   session can be shown as finished.
   *
   * The Pi adapter has three:
   * - `files`: Pi's session files, read while `ps` shows a `pi` program running.
   *   The usual one.
   * - `files-closed`: the same while `ps` shows none, when every session is
   *   finished.
   * - `files-without-processes`: the same while `ps` cannot say, when no session
   *   can be shown as finished.
   *
   * The Kimi Code adapter has one, `files`: its list of sessions, its folder of
   * locks and each session's files.
   *
   * The Continue adapter has one, `files`: its list of sessions and when each
   * session's file was last written.
   *
   * The Crush adapter has three, as the Goose adapter does:
   * - `database`: the database in each project in Crush's list, read while `ps`
   *   shows a Crush program running. The usual one.
   * - `database-closed`: the same while `ps` shows none, when every session is
   *   finished.
   * - `database-without-processes`: the same while `ps` cannot say, when no
   *   session can be shown as finished.
   * It names each project it read in `health.parts` too, with the same way, by
   * the start of the ids of that project's sessions, `crush:<hash of its folder>/`,
   * so a database that could not be read on one poll leaves its sessions as they
   * were.
   *
   * The Kilo Code adapter has the OpenCode adapter's three, since it is that
   * adapter with Kilo Code's names: `database`, while `ps` shows a Kilo Code
   * program running, `database-closed`, while it shows none, and
   * `database-without-processes`, while it cannot say. So does the MiMo Code
   * adapter, with MiMo Code's. The Kimchi adapter has the Pi adapter's three,
   * since it is that adapter with Kimchi's names.
   *
   * The Prime Agent adapter has three:
   * - `files`: Prime Agent's session files, its session leases and its
   *   workers' journals. The usual one.
   * - `files-without-leases`: the same while the folder of leases is missing
   *   or cannot be listed, or a lease in it cannot be read, when no session
   *   can be shown as finished.
   * - `files-without-processes`: the same while `ps` cannot be run to tell a
   *   lease's process, when a session it holds is unknown.
   *
   * The fx adapter has three:
   * - `files`: fx's session logs, read while `ps` shows an fx program
   *   running. The usual one.
   * - `files-closed`: the same while `ps` shows none, when every session is
   *   finished, unless it failed or cannot be read.
   * - `files-without-processes`: the same while `ps` cannot say, when no
   *   session can be shown as working or finished.
   *
   * The Unreal Agent adapter has three:
   * - `files`: Unreal Agent's session files, read while `ps` shows an Unreal
   *   Agent program running. The usual one.
   * - `files-closed`: the same while `ps` shows none, when every session is
   *   finished, unless its last reply failed or its end cannot be told.
   * - `files-without-processes`: the same while `ps` cannot say, when no
   *   session can be shown as idle, nor as finished unless its file says it
   *   ended.
   *
   * The Autohand Code adapter has two:
   * - `files`: Autohand Code's heartbeats and each session's `metadata.json`.
   *   The usual one.
   * - `files-without-heartbeats`: the same while the folder of heartbeats is
   *   missing, a link, another user's or cannot be listed, when no session can
   *   be shown as working, idle or needing you.
   *
   * The DeepSeek Harness adapter has two:
   * - `files`: DeepSeek Harness's session logs, with `ps` able to say which
   *   programs that could write them run. The usual one.
   * - `files-without-processes`: the same while `ps` cannot say, and always on
   *   Windows, when a session is finished only if DeepSeek Harness closed it
   *   mid-turn or it was last written before the computer started.
   *
   * The Droid adapter has three, named as the Pi adapter's are:
   * - `files`: Droid's session files, while `ps` shows a `droid` program
   *   running, or showed none too soon after a session was written to tell.
   *   The usual one.
   * - `files-closed`: the same while `ps` shows none, when every session is
   *   finished.
   * - `files-without-processes`: the same while `ps` cannot say, and always on
   *   Windows, when no session is shown as finished.
   *
   * The Grok Build adapter has one, `files`: Grok Build's list of open
   * sessions and each one's event log.
   *
   * The Oh My Pi adapter has two:
   * - `files`: Oh My Pi's session files, with `ps` able to say which programs
   *   that could write them run. The usual one.
   * - `files-without-processes`: the same while `ps` cannot say, and always on
   *   Windows, when a session is finished only if Oh My Pi wrote that it
   *   stopped or it was last written before the computer started.
   *
   * The Muse Code adapter has two:
   * - `files`: Muse Code's session logs, with `ps` able to say which Muse Code
   *   programs run. The usual one.
   * - `files-without-processes`: the same while `ps` cannot say, and always on
   *   Windows, when a session is finished only if Muse Code wrote that it let
   *   it go or, on macOS and Linux, its newest status record was written more
   *   than a minute before the computer started.
   *
   * The Copilot CLI adapter has one, `files`: Copilot CLI's event logs and the
   * locks beside them, checked with signal 0 and, on a Mac, `ps`.
   *
   * The Kiro CLI adapter has one, `files`: each session's header, lock and
   * log, in Kiro's V3 store and its V2 store. Where `ps` is not asked, or
   * cannot say, a session is read from its log as an open one is.
   */
  basis?: string;
  /**
   * True when this poll's `basis` can miss a wait that another way of reading
   * this source sees, and report the waiting session in another status
   * instead (working, idle or unknown). A way marked so does not end a wait it
   * has not itself seen waiting when it lists the session in one of those
   * statuses.
   */
  missesWaits?: boolean;
}

/**
 * One agent tool, seen through a common interface.
 *
 * The contract every adapter keeps:
 * - `poll()` never throws and never rejects. A failure becomes `health.state`
 *   with a plain-language `health.detail`, and `sessions` is empty.
 * - It is read-only on the tool it watches.
 * - Session ids are stable from one poll to the next.
 */
export interface Adapter {
  readonly id: SourceId;
  /** Plain label, for example "Claude Code". */
  readonly label: string;
  /**
   * Where this adapter looks, in plain language. Shown while the first poll is
   * still running, so the dashboard can say what it is searching.
   */
  readonly lookingIn?: string;
  /**
   * What the tool can report at all, and why not where it cannot, taken from
   * what this adapter reads. Fixed: it does not change from one poll to the
   * next. The poller passes it on with every health of this source.
   */
  readonly capabilities?: SourceCapabilities;
  poll(): Promise<AdapterResult>;
  /**
   * What a session this adapter listed on its last poll last said, read when
   * the route asks, by the session's id in the session model. Null when the
   * adapter did not list that id, and `busy` while it reads no more for a
   * moment. It never rejects. Left out by an adapter that does not read what
   * its sessions say, whose sessions are then answered `not-read`. An adapter
   * that reads only some of its sessions answers `not-read` for the others.
   */
  lastMessage?(sessionId: string): Promise<LastMessageResponse | "busy" | null>;
}
