import { EARLIEST_PLAUSIBLE_TIME_MS, plausibleTime } from "../../../core/time.ts";
import type { IsZombie } from "../../processes/linuxProcesses.ts";
import {
  processStartTime,
  SAME_START_WITHIN_MS,
  START_CHECK_TTL_MS,
  type ReadProcessStarts,
} from "../../processes/processStart.ts";
import { runPs } from "../../processes/ps.ts";

/**
 * Telling whether a status file's process still runs.
 *
 * An agent that is killed leaves its file behind, and the system later gives
 * its pid to another program. Signal 0 then says the process runs, for as long
 * as that program does.
 *
 * - A process found gone never comes back. So a file whose process was found
 *   gone is left behind, whoever gets its pid, until it is written again: its
 *   modified time or its pid is another.
 * - On a Mac `ps` says when each process that runs started. An agent that names
 *   its own pid started before it wrote its file, so a process that started
 *   more than a minute after the later of the file's modified time and a
 *   `since` that could be right is taken to have been given the pid since.
 *
 * That second rule is not used:
 *
 * - For a process whose start was seen ahead of the clock. A fast clock gave
 *   it, and it says nothing of when, also once the clock has passed it.
 * - For a file seen written, or seen to appear, between two polls that listed
 *   the folder, while the process that ran then has its pid. The times can be
 *   wrong, as of a copy that kept an older time, and the write is not.
 * - For a file whose modified time is before 2020, as of a disk that keeps none.
 *
 * It goes by the clock, so it can still be wrong of a file whose write was not
 * seen: one whose clock was set back by more than a minute between its agent's
 * start and its last write, or one with no `since` whose modified time is that
 * far behind, as of a copy or a network disk with a slow clock. Such a file is
 * taken for one left behind until it is written again.
 *
 * On Linux `ps` works a start out again from the clock each time, and Windows
 * has no `ps`, so there a pid that another program has before its process was
 * found gone is not told from the agent's.
 *
 * A process that has ended and whose parent has not collected it, a zombie,
 * still answers signal 0. On a Mac the same `ps` says its state, and one whose
 * state begins with `Z` is gone. On Linux, on every poll, its `stat` says so,
 * when its `task` folder names no thread but its main one
 * (`createZombieCheck`). A state that cannot be read says nothing.
 */

/** What `ps` printed of one process: when it started, and its state, such as `Ss` or `Z`, when it was asked. */
export interface PsProcess {
  start: string;
  state: string | null;
}

/** When each of the given processes started, and its state, by pid. A pid `ps` says nothing about is left out. */
export type ReadProcessStates = (pids: readonly number[]) => Promise<Map<number, PsProcess>>;

/** The arguments that ask `ps` for these processes' states and when they started, and nothing else. */
export function psStateArgs(pids: readonly number[]): string[] {
  return ["-o", "pid=,stat=,lstart=", "-p", pids.join(",")];
}

/** Reads what `ps -o pid=,stat=,lstart= -p <pids>` printed. A line that is not a pid, a state and a time is left out. */
export function parseProcessStates(stdout: string): Map<number, PsProcess> {
  const found = new Map<number, PsProcess>();
  for (const line of stdout.split("\n")) {
    const match = /^\s*(\d+)\s+(\S+)\s+(\S.*\S)\s*$/.exec(line);
    if (match === null) continue;
    found.set(Number(match[1]), { start: match[3] as string, state: match[2] as string });
  }
  return found;
}

/**
 * Asks `ps` when these processes started and their states, in one run, in the
 * C locale and in UTC, as `readProcessStartsWithPs` asks for the start alone.
 */
export const readProcessStatesWithPs: ReadProcessStates = async (pids) => {
  if (pids.length === 0) return new Map();
  const answer = await runPs(psStateArgs(pids), { utc: true });
  // `ps` reports an error when one of the pids has gone and still prints the others.
  return parseProcessStates(answer.stdout);
};

/** A reader of starts alone, as tests of the whole collector give, with no state. */
export function withNoState(read: ReadProcessStarts): ReadProcessStates {
  return async (pids) => {
    const starts = await read(pids);
    return new Map([...starts].map(([pid, start]) => [pid, { start, state: null }]));
  };
}

/** A status file that names a process, as last read. */
export interface NamedProcess {
  fileName: string;
  pid: number;
  mtimeMs: number;
  since?: number;
}

/** What is known of a file's process while the file stands as it was written. */
interface Seen {
  pid: number;
  mtimeMs: number;
  /** Its process was found gone, or to be another program's. */
  gone: boolean;
  /** Its write was seen: it changed or appeared between two polls. */
  written: boolean;
  /** When the process started that had the pid as the write was seen. */
  writerStart: number | null;
}

/** What `ps` last said of one process. */
interface Start {
  startedAt: number | null;
  /** When `ps` was asked. */
  at: number;
  /** This start was seen ahead of the clock. */
  ahead: boolean;
  /** Its state began with `Z`: it has ended, and its parent has not collected it. */
  zombie: boolean;
}

export interface StatusFileProcesses {
  /**
   * The names of those files whose process still runs. `listed` is every
   * status file in the folder, so one that is not read this time is not forgotten.
   */
  running(
    files: readonly NamedProcess[],
    listed: ReadonlySet<string>,
  ): Promise<ReadonlySet<string>>;
  /** Says the folder could not be listed, so what is in it next may have been there all along. */
  notListed(): void;
}

export function createStatusFileProcesses(options: {
  isAlive: (pid: number) => boolean;
  /** Reads when processes started, and their states, or null where `ps` is not asked. */
  readStarts: ReadProcessStates | null;
  /** Whether a process signal 0 finds is a zombie, on every poll, or null where that is not read so. */
  isZombie?: IsZombie | null;
  now: () => number;
}): StatusFileProcesses {
  const { isAlive, readStarts, now } = options;
  const isZombie = options.isZombie ?? null;
  const seen = new Map<string, Seen>();
  let lastListed: ReadonlySet<string> | null = null;
  const starts = new Map<number, Start>();

  /**
   * Asks when these processes started, all in one run of `ps`, when one was not
   * asked about in the last 30 seconds. It goes by pid, so an agent that writes
   * its file often does not make it run more. A run that says nothing of a
   * process leaves what was known of it, which is kept while a file not found
   * left behind names the process, whether or not it was read this time.
   */
  async function askStarts(read: ReadProcessStates, pids: ReadonlySet<number>): Promise<void> {
    const named = new Set<number>();
    for (const { pid, gone } of seen.values()) if (!gone) named.add(pid);
    for (const pid of starts.keys()) if (!named.has(pid)) starts.delete(pid);
    const due = [...pids].some((pid) => {
      const known = starts.get(pid);
      // A clock set back counts as time enough.
      const age = known === undefined ? -1 : now() - known.at;
      return age < 0 || age >= START_CHECK_TTL_MS;
    });
    if (!due) return;

    const answer = await read([...pids]).catch(() => new Map<number, PsProcess>());
    const at = now();
    for (const pid of pids) {
      const known = starts.get(pid);
      const said = answer.get(pid);
      const startedAt = processStartTime(said?.start ?? "") ?? known?.startedAt ?? null;
      const wasAhead = known !== undefined && known.ahead && known.startedAt === startedAt;
      starts.set(pid, {
        startedAt,
        at,
        ahead: wasAhead || (startedAt !== null && startedAt > at),
        zombie: said?.state?.startsWith("Z") === true,
      });
    }
  }

  /** Whether the process with a file's pid started after the file was last written. */
  function startedSince(file: NamedProcess, entry: Seen): boolean {
    const start = starts.get(file.pid);
    if (start === undefined || start.startedAt === null || start.ahead) return false;
    if (entry.written) {
      entry.writerStart ??= start.startedAt;
      if (entry.writerStart === start.startedAt) return false;
    }
    if (file.mtimeMs < EARLIEST_PLAUSIBLE_TIME_MS) return false;
    const lastSaid = Math.max(file.mtimeMs, plausibleTime(file.since, now()) ?? 0);
    return start.startedAt > lastSaid + SAME_START_WITHIN_MS;
  }

  return {
    async running(files, listed) {
      for (const name of seen.keys()) if (!listed.has(name)) seen.delete(name);
      const held: { file: NamedProcess; entry: Seen }[] = [];
      for (const file of files) {
        const { fileName, pid, mtimeMs } = file;
        const before = seen.get(fileName);
        const entry =
          before?.pid === pid && before.mtimeMs === mtimeMs
            ? before
            : {
                pid,
                mtimeMs,
                gone: false,
                written: lastListed !== null && (before !== undefined || !lastListed.has(fileName)),
                writerStart: null,
              };
        seen.set(fileName, entry);
        if (!entry.gone && !isAlive(pid)) entry.gone = true;
        if (!entry.gone) held.push({ file, entry });
      }
      lastListed = listed;

      if (isZombie !== null) {
        const zombies = await Promise.all(held.map(({ file }) => isZombie(file.pid)));
        held.forEach(({ entry }, index) => {
          if (zombies[index] === true) entry.gone = true;
        });
      }
      if (readStarts !== null) {
        const asked = held.filter(({ entry }) => !entry.gone);
        await askStarts(readStarts, new Set(asked.map(({ file }) => file.pid)));
        for (const { file, entry } of asked) {
          entry.gone = startedSince(file, entry) || starts.get(file.pid)?.zombie === true;
        }
      }
      return new Set(held.filter(({ entry }) => !entry.gone).map(({ file }) => file.fileName));
    },
    notListed() {
      lastListed = null;
    },
  };
}
