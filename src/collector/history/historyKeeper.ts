import path from "node:path";

import type {
  HistoryBeginning,
  HistoryKept,
  HistoryRestart,
  HistorySince,
} from "../../core/api.ts";
import type { HistoryPoint, SessionEvent } from "../../core/sessions/session.ts";
import { pollRuns, type Span } from "../../core/waits/measured.ts";
import type { WaitSighting } from "../../core/waits/waitSightings.ts";
import { isWaitEvent, type WaitMark } from "../../core/waits/waitTotals.ts";
import type { EventStore } from "../eventStore.ts";
import type { HistoryStore } from "../historyStore.ts";
import { nodeHistoryFs, type HistoryFs } from "./historyFiles.ts";
import {
  byFileOrder,
  DAY_MS,
  dayEnd,
  dayOf,
  encodeRecord,
  HISTORY_FORMAT_VERSION,
  historyFileName,
  MAX_LINE_LENGTH,
  parseHistoryText,
  parseRecord,
  readHistoryFileName,
  recordAt,
  restartsAmong,
  type HistoryFileName,
  type HistoryRecord,
} from "./historyFormat.ts";
import {
  filesToDelete,
  HISTORY_MAX_AGE_MS,
  HISTORY_MAX_BYTES,
  HISTORY_MAX_FILE_BYTES,
  type KeptFile,
} from "./historyLimits.ts";
import { createWriterLock, LOCK_FILE } from "./writerLock.ts";

/** How often what was added is written: every 5 seconds, and once more as Agent Lookout stops. */
export const FLUSH_INTERVAL_MS = 5_000;

/**
 * How long the files get to be read when Agent Lookout starts. They are a few
 * megabytes on this computer's own disk and take a fraction of a second. Past
 * this, something is stuck, such as a home folder on a network drive that has
 * gone away, and this run keeps its history in memory.
 */
export const RESTORE_DEADLINE_MS = 10_000;

/**
 * The most lines held while they cannot be written, about a day of polls. A
 * poll adds one line, and a busy one a few more. The oldest go first.
 */
export const MAX_QUEUED_LINES = 50_000;

/** The highest number a day's file can have. */
const MAX_PART = 9_999;

/**
 * How far ahead of this computer's clock a record may be and still be read
 * back. One written further ahead was written while the clock was wrong, and
 * would sit after everything this run records.
 */
const FUTURE_SLACK_MS = 60_000;

/** The most restarts handed back: far more than eight days of ordinary use. */
const MAX_RESTARTS = 500;

export interface HistoryKeeperOptions {
  /** The folder, as an absolute path. */
  dir: string;
  /** The same, as it is shown: `~/.agent-lookout/history`. */
  folder: string;
  /** Defaults to the real file system. Tests pass a folder held in memory. */
  fs?: HistoryFs;
  now?: () => number;
  /** This process, which the lock names. Defaults to `process.pid`. */
  pid?: number;
  /** Whether a process is running, to tell a lock left behind. Defaults to asking the system. */
  isAlive?: (pid: number) => boolean;
  /**
   * Which folders this copy reads sessions from, as a fingerprint, for the
   * lock: `sourcesFingerprint` in `historySettings.ts`. Null when not known.
   */
  sources?: string | null;
  flushIntervalMs?: number;
  restoreDeadlineMs?: number;
  maxBytes?: number;
  maxFileBytes?: number;
  maxAgeMs?: number;
  /** Where the one line goes that says the history cannot be kept. Defaults to nowhere. */
  warn?: (line: string) => void;
}

/** What the files held, oldest first: as much as the stores in memory take. */
export interface RestoredHistory {
  /** In the order they were added, whatever their times, which go back when the clock is set back. */
  events: SessionEvent[];
  points: HistoryPoint[];
  /** Each time Agent Lookout started again, oldest first: the newest 500, from 8 days at most. */
  restarts: HistoryRestart[];
  /** The newest moment the files hold, or null when they hold nothing. */
  lastAt: number | null;
  /**
   * All that the files hold, compactly, for what reads further back than the
   * stores: every start, every event into or out of needs-you and how the
   * sessions in a wait were seen, as they were added, and the stretches the
   * points cover, broken at each start. `GET /api/waits` is worked out from it.
   */
  whole: { marks: WaitMark[]; measured: Span[] };
}

/** How much of what is restored goes into memory: what the stores hold. */
export interface RestoreLimits {
  events: number;
  points: number;
}

export type ClearOutcome =
  { ok: true; at: number } | { ok: false; reason: "not-writing" | "failed"; error: string };

/**
 * Keeps the history on disk, so the Events log and the charts outlast a
 * restart: every event and history point the stores take is written to a file
 * in one folder, and read back when Agent Lookout starts again.
 *
 * - Nothing is written during a poll. What is added waits in memory and is
 *   written every 5 seconds, by another turn of the event loop, and what is
 *   left is written as Agent Lookout stops. What could not be written, as on a
 *   full disk, waits for the next beat.
 * - Only what the stores and the waits hold is written: events, points and
 *   how a session in a wait was seen, and when watching started or the history
 *   was cleared. An event or a sighting holds its session's name as the
 *   dashboard shows it, and never what a waiting session is asking or anything
 *   else a session carries: `historyFormat.ts` writes each field by field.
 * - The folder is made with mode 700 and each file with mode 600. A file that
 *   is a link, is not an ordinary file, or is larger than a file is allowed to
 *   grow is not read. A line that does not parse is passed over. A file of a
 *   later format is not read, written or deleted, not even by clearing.
 * - The files hold 20 MB at most, and a day's file goes 8 days after its day
 *   ends. The oldest go first.
 * - Only one copy of Agent Lookout writes at a time: `writerLock.ts`.
 */
export interface HistoryKeeper {
  /**
   * Reads what the folder holds, making the folder if it is not there. Resolves
   * with the newest events and points that fit in memory, oldest first, and
   * the restarts among them, or with none when there is nothing to read or it
   * could not be read in time. A record dated later than a minute from now
   * was written while the clock was wrong, and is passed over. Never rejects.
   * Called once, before `start`.
   */
  restore(limits: RestoreLimits): Promise<RestoredHistory>;
  /** Begins writing: takes the lock, notes that watching started, and writes on every beat. */
  start(): void;
  /** Holds these events to be written. */
  addEvents(events: readonly SessionEvent[]): void;
  /** Holds this point to be written. */
  addPoint(point: HistoryPoint): void;
  /** Holds these sightings to be written. */
  addSightings(sightings: readonly WaitSighting[]): void;
  /** Writes what is held now. Resolves once it is written, or could not be. */
  flush(): Promise<void>;
  /** Writes what is left, at once, and lets the lock go. */
  stop(): void;
  /**
   * Deletes every history file and starts the history again from now, with a
   * record that it was cleared. `forget` empties the stores in memory, at the
   * moment the files are gone, so nothing from before is written again.
   */
  clear(forget: () => void): Promise<ClearOutcome>;
  /** Where the history kept begins, or null when nothing has been kept yet. */
  since(): HistorySince | null;
  /** Where it is kept and how much it holds, for `/api/history`. */
  status(): HistoryKept;
}

/** A file of this version's format, as the keeper knows it. */
interface Known extends KeptFile {
  /**
   * Its first record, at the earliest time it holds, which is a later one's
   * when the clock was set back. Null when it holds none that could be read.
   */
  first: { at: number; kind: HistoryRecord["kind"] } | null;
}

/** Where a file begins, with one more record in it. */
function withRecord(first: Known["first"], record: HistoryRecord | null): Known["first"] {
  if (!record) return first;
  const at = recordAt(record);
  return first ? { ...first, at: Math.min(first.at, at) } : { at, kind: record.kind };
}

const BEGINNING: Record<HistoryRecord["kind"], HistoryBeginning> = {
  start: "started",
  cleared: "cleared",
  point: "trimmed",
  event: "trimmed",
  sighting: "trimmed",
};

function byteLength(text: string): number {
  return Buffer.byteLength(text, "utf8");
}

function isNotOrdinary(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return (
    code === "ELOOP" ||
    code === "EISDIR" ||
    code === "EMLINK" ||
    code === "ENXIO" ||
    code === "EOPNOTSUPP" ||
    (error instanceof Error && error.message === "Not an ordinary file.")
  );
}

/** The newest `limit` of a list in time order. */
function newest<T>(list: T[], limit: number): T[] {
  return list.length > limit ? list.slice(list.length - Math.max(0, limit)) : list;
}

/**
 * An answer read back, under an id no event read before it has: its own, else
 * its own with a count after it. Up to 0.2.32, two answers given to one
 * session in the same millisecond had one id.
 */
function withIdOfItsOwn(event: SessionEvent, taken: ReadonlyMap<string, unknown>): SessionEvent {
  if (!taken.has(event.id)) return event;
  let count = 2;
  while (taken.has(`${event.id}:${count}`)) count += 1;
  return { ...event, id: `${event.id}:${count}` };
}

export function createHistoryKeeper(options: HistoryKeeperOptions): HistoryKeeper {
  const { dir, folder } = options;
  const fs = options.fs ?? nodeHistoryFs;
  const now = options.now ?? Date.now;
  const flushIntervalMs = options.flushIntervalMs ?? FLUSH_INTERVAL_MS;
  const restoreDeadlineMs = options.restoreDeadlineMs ?? RESTORE_DEADLINE_MS;
  const maxBytes = options.maxBytes ?? HISTORY_MAX_BYTES;
  const maxFileBytes = options.maxFileBytes ?? HISTORY_MAX_FILE_BYTES;
  // A file is read a little past what one may grow to: the last write as
  // Agent Lookout stops can land beside one still under way. Past this, it is
  // not a file this version wrote.
  const readLimit = Math.floor(maxFileBytes * 1.05);
  const maxAgeMs = options.maxAgeMs ?? HISTORY_MAX_AGE_MS;
  const warn = options.warn ?? (() => {});
  const lock = createWriterLock({
    fs,
    file: path.join(dir, LOCK_FILE),
    pid: options.pid,
    now,
    isAlive: options.isAlive,
    sources: options.sources ?? null,
  });

  /** The files of this format, by name. */
  const files = new Map<string, Known>();
  /** Names where something other than an ordinary file is, which are never written to. */
  const blocked = new Set<string>();
  /**
   * The files this copy has written to since it last began writing. The first
   * write to any other that already holds something starts on a line of its
   * own: a copy that crashed may have left half a line at its end.
   */
  const touched = new Set<string>();
  /** Lines waiting to be written, in the order they were added. */
  let queue: string[] = [];
  /**
   * The write under way, with the lines it has taken that are not written
   * yet, so that a stop meanwhile writes them at once instead of leaving them
   * to a write the process may end before.
   */
  let writing: { lines: string[] } | null = null;
  /**
   * When watching started, or the history was cleared since: the line the copy
   * that writes writes first. It is held apart from the queue, whose oldest
   * lines go, since waits end by it.
   */
  let opening: string | null = null;
  /** The day and part being written to. */
  let target: { day: string; part: number } | null = null;

  let restored = false;
  /** Set when the folder cannot be used at all this run: nothing is written. */
  let unusable: string | null = null;
  /** Set while writing fails. */
  let failing: string | null = null;
  /** When the history was last cleared by this copy, for as long as its record could not be written. */
  let clearedAt: number | null = null;
  /** Whether this copy holds the lock or another does, once asked. Null while the lock cannot be made. */
  let writer: boolean | null = null;
  let running = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  /** Every change to the folder, one after another. */
  let chain: Promise<unknown> = Promise.resolve();

  function serially<T>(work: () => Promise<T>): Promise<T> {
    const next = chain.then(work, work);
    chain = next.catch(() => {});
    return next;
  }

  const full = (name: string) => path.join(dir, name);

  function hold(record: HistoryRecord): void {
    if (unusable !== null || !running) return;
    const line = encodeRecord(record);
    if (line.length > MAX_LINE_LENGTH || byteLength(line) > maxFileBytes) return;
    queue.push(line);
    queue = newest(queue, MAX_QUEUED_LINES);
  }

  /** What reading the folder found: what goes into memory, and the files as they are. */
  interface Reading {
    history: RestoredHistory;
    found: Map<string, Known>;
    notFiles: Set<string>;
  }

  /**
   * The records of a file's text this run can take: none written further
   * ahead of the clock than a little, since those would sit after everything
   * this run records.
   */
  function recordsIn(text: string, at: number): HistoryRecord[] {
    return parseHistoryText(text).records.filter(
      (record) => recordAt(record) <= at + FUTURE_SLACK_MS,
    );
  }

  async function readAll(limits: RestoreLimits): Promise<Reading | string> {
    try {
      await fs.makeFolder(dir);
    } catch {
      return `Agent Lookout could not make its history folder, ${folder}, so this run keeps history in memory only.`;
    }
    let names: string[];
    try {
      names = await fs.list(dir);
    } catch {
      return `Agent Lookout could not read its history folder, ${folder}, so this run keeps history in memory only.`;
    }

    const ours = names
      .map(readHistoryFileName)
      .filter((file): file is HistoryFileName => file?.version === HISTORY_FORMAT_VERSION)
      .sort(byFileOrder);
    const found = new Map<string, Known>();
    const notFiles = new Set<string>();
    const events = new Map<string, SessionEvent>();
    /** Each answer's line: one written twice is one answer, and two that share an id are two. */
    const answerLines = new Set<string>();
    const points: HistoryPoint[] = [];
    const marks = new Map<string, WaitMark>();
    const starts: number[] = [];
    const times: number[] = [];
    let lastAt: number | null = null;
    const at = now();
    for (const file of ours) {
      let info: Awaited<ReturnType<HistoryFs["lstat"]>>;
      try {
        info = await fs.lstat(full(file.name));
      } catch {
        continue;
      }
      if (info.kind !== "file") {
        notFiles.add(file.name);
        continue;
      }
      const known: Known = { ...file, size: info.size, first: null };
      found.set(file.name, known);
      // Too old to keep, or too large to be one of ours: not read, and deleted
      // by age as any other.
      if (dayEnd(file) + maxAgeMs < at || info.size > readLimit) continue;
      let text: string;
      try {
        text = await fs.readRegular(full(file.name), readLimit);
      } catch {
        continue;
      }
      const records = recordsIn(text, at);
      known.first = records.reduce(withRecord, null);
      for (const record of records) {
        const recorded = recordAt(record);
        times.push(recorded);
        if (lastAt === null || recorded > lastAt) lastAt = recorded;
        // A line written twice is one mark, where it was first.
        const mark = (held: WaitMark) => marks.set(encodeRecord(record), held);
        if (record.kind === "event") {
          const { event } = record;
          const line = event.kind === "answered" ? encodeRecord(record) : null;
          if (line === null) events.set(event.id, event);
          else if (!answerLines.has(line)) {
            answerLines.add(line);
            const own = withIdOfItsOwn(event, events);
            events.set(own.id, own);
          }
          if (isWaitEvent(event)) mark(event);
        } else if (record.kind === "point") points.push(record.point);
        else if (record.kind === "sighting") mark(record.sighting);
        else if (record.kind === "start") {
          starts.push(record.at);
          mark(record);
        }
      }
    }

    points.sort((a, b) => a.at - b.at);
    const allPoints = points.filter((point, index) => point.at !== points[index - 1]?.at);
    return {
      history: {
        events: newest([...events.values()], limits.events),
        points: newest(allPoints, limits.points),
        restarts: newest(restartsAmong(starts, times), MAX_RESTARTS),
        lastAt,
        whole: {
          marks: [...marks.values()],
          measured: pollRuns(
            allPoints.map((point) => point.at),
            starts,
          ),
        },
      },
      found,
      notFiles,
    };
  }

  /** The first record a file holds, when it can be read: where it begins the history. */
  async function firstRecordOf(name: string, size: number): Promise<Known["first"]> {
    if (size === 0 || size > readLimit) return null;
    try {
      const records = recordsIn(await fs.readRegular(full(name), readLimit), now());
      return records.reduce(withRecord, null);
    } catch {
      return null;
    }
  }

  /**
   * Looks at the folder again and takes the files as they are now: those
   * another copy has made, grown or deleted since this one last looked. A
   * file this copy has not read is read for its first record.
   */
  async function rescan(): Promise<void> {
    let names: string[];
    try {
      names = await fs.list(dir);
    } catch {
      return;
    }
    const there = new Set<string>();
    for (const name of names) {
      const file = readHistoryFileName(name);
      if (file?.version !== HISTORY_FORMAT_VERSION) continue;
      let info: Awaited<ReturnType<HistoryFs["lstat"]>>;
      try {
        info = await fs.lstat(full(name));
      } catch {
        continue;
      }
      if (info.kind !== "file") {
        blocked.add(name);
        continue;
      }
      there.add(name);
      blocked.delete(name);
      const known = files.get(name);
      if (known?.size === info.size) continue;
      // A file that shrank was deleted and made again.
      const fresh = known === undefined || known.first === null || info.size < known.size;
      const first = fresh ? await firstRecordOf(name, info.size) : known.first;
      files.set(name, { ...file, size: info.size, first });
    }
    for (const name of [...files.keys()]) {
      if (!there.has(name)) files.delete(name);
    }
  }

  /**
   * Goes on in the newest file, so what is written follows what the files hold:
   * today's, or tomorrow's once the clock has been set back past midnight.
   */
  function aimAtNewest(): void {
    const days = [dayOf(now()), dayOf(now() + DAY_MS)];
    target =
      [...files.values()].sort(byFileOrder).findLast(({ day }) => days.includes(day)) ?? null;
  }

  /** Deletes what the age and the cap say must go before `incoming` bytes go to `writingTo`. */
  async function prune(writingTo: string | null, incoming: number): Promise<void> {
    const doomed = filesToDelete([...files.values()], writingTo, incoming, {
      now: now(),
      maxBytes,
      maxAgeMs,
    });
    for (const name of doomed) {
      try {
        await fs.remove(full(name));
      } catch {
        // It stays on disk, but is not counted again: it would only ever be
        // tried again, and the newest history would be let go in its place.
      }
      files.delete(name);
    }
  }

  /**
   * Writes lines to the day's file, going on in the next file of the day when
   * one is full. Said in two ways, for the beat and for the last write as
   * Agent Lookout stops, which cannot wait.
   */
  function* chunks(
    lines: readonly string[],
  ): Generator<{ name: string; text: string; count: number }, void, "written" | "blocked"> {
    // A clock set back past midnight goes on in the newest file, so that the
    // files hold what was written in order.
    const day = target?.day === dayOf(now() + DAY_MS) ? target.day : dayOf(now());
    let part = target?.day === day ? target.part : 1;
    let index = 0;
    while (index < lines.length && part <= MAX_PART) {
      const name = historyFileName(day, part);
      const known = files.get(name);
      const size = known?.size ?? 0;
      const lead = size > 0 && !touched.has(name) ? "\n" : "";
      const room = maxFileBytes - size - lead.length;
      const firstBytes = byteLength(lines[index] as string);
      if (blocked.has(name) || firstBytes > room) {
        part += 1;
        continue;
      }
      let text = lead;
      let bytes = lead.length;
      let first = known?.first ?? null;
      let end = index;
      while (end < lines.length) {
        const line = lines[end] as string;
        const lineBytes = byteLength(line);
        if (bytes - lead.length + lineBytes > room) break;
        text += line;
        bytes += lineBytes;
        first = withRecord(first, parseRecord(line.trim()));
        end += 1;
      }
      const outcome = yield { name, text, count: end - index };
      if (outcome === "blocked") {
        blocked.add(name);
        part += 1;
        continue;
      }
      const parsed = readHistoryFileName(name) as HistoryFileName;
      files.set(name, { ...parsed, size: size + bytes, first });
      touched.add(name);
      target = { day, part };
      index = end;
    }
  }

  function wrote(): void {
    failing = null;
  }

  function writeFailed(): void {
    // A write that failed may have left part of a line behind.
    touched.clear();
    if (failing === null) {
      failing = `Agent Lookout could not write to its history folder, ${folder}, so new history is kept in memory until it can.`;
      warn(failing);
    }
  }

  async function writeQueued(): Promise<void> {
    const first = opening;
    const lines = takeQueued();
    if (lines.length === 0) return;
    const job = { lines };
    writing = job;
    const steps = chunks(lines);
    let step = steps.next("written");
    while (!step.done) {
      // Stopped meanwhile: the stop wrote what was left.
      if (writing !== job) return;
      const { name, text, count } = step.value;
      await prune(name, byteLength(text));
      if (writing !== job) return;
      try {
        await fs.append(full(name), text);
      } catch (error) {
        if (isNotOrdinary(error)) {
          step = steps.next("blocked");
          continue;
        }
        const before = files.get(name)?.size ?? 0;
        await rescan();
        // Stopped meanwhile: the stop wrote what was left.
        if (writing !== job) return;
        writing = null;
        // What it still holds is written first once it can be, but not the
        // lines that reached the file whole before the write failed.
        const reached = (files.get(name)?.size ?? 0) - before;
        const landed = Buffer.from(text).toString("utf8", 0, reached).trimStart().split("\n");
        const left = job.lines.slice(landed.length - 1);
        if (left[0] === first) opening = left.shift() ?? null;
        queue = [...left, ...queue];
        writeFailed();
        return;
      }
      job.lines = job.lines.slice(count);
      step = steps.next("written");
    }
    writing = null;
    wrote();
  }

  function writeLinesNow(lines: readonly string[]): void {
    if (lines.length === 0) return;
    const steps = chunks(lines);
    let step = steps.next("written");
    while (!step.done) {
      const { name, text } = step.value;
      try {
        fs.appendNow(full(name), text);
      } catch (error) {
        if (isNotOrdinary(error)) {
          step = steps.next("blocked");
          continue;
        }
        return;
      }
      step = steps.next("written");
    }
  }

  /** What is waiting, with what is written first before it when this copy has not written it yet. */
  function takeQueued(): string[] {
    const lines = opening === null ? queue : [opening, ...queue];
    queue = [];
    opening = null;
    return lines;
  }

  /** Whether the files have been pruned since this copy began writing. */
  let pruned = false;
  /** The beat under way, so a slow one is never joined by the next. */
  let beating: Promise<void> | null = null;

  function beat(): Promise<void> {
    beating ??= writeBeat().finally(() => {
      beating = null;
    });
    return beating;
  }

  function writeBeat(): Promise<void> {
    return serially(async () => {
      if (!running || unusable !== null) return;
      const kept = lock.held && (await lock.keep());
      // A lock that is gone, or not held yet, is taken when nobody else holds it.
      const holds = kept || (running && (await lock.take()));
      if (!running) {
        // Stopped meanwhile. What was left has been written, and a lock taken
        // since goes with it.
        lock.releaseNow();
        return;
      }
      if (!holds && !lock.heldByAnother) {
        // The lock could not be made, as on a full disk.
        writer = null;
        writeFailed();
        return;
      }
      if (!holds) {
        // Another copy writes what it sees, which is what this one sees too.
        writer = false;
        failing = null;
        queue = [];
        opening = null;
        // What that copy writes and deletes changes what the folder holds,
        // and where the history begins.
        await rescan();
        return;
      }
      if (!kept) {
        // Just taken: another copy may have made, grown or deleted files
        // since this one last looked, so it looks again before it writes.
        await rescan();
        touched.clear();
        aimAtNewest();
        pruned = false;
      }
      writer = true;
      if (!pruned) {
        pruned = true;
        // Whatever has aged out while nobody was writing goes now.
        await prune(null, 0);
      }
      await writeQueued();
    }).catch(() => {});
  }

  return {
    async restore(limits) {
      const none: RestoredHistory = {
        events: [],
        points: [],
        restarts: [],
        lastAt: null,
        whole: { marks: [], measured: [] },
      };
      if (restored) return none;
      restored = true;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<"late">((resolve) => {
        deadline = setTimeout(() => resolve("late"), restoreDeadlineMs);
        deadline.unref?.();
      });
      const reading = serially(() => readAll(limits)).catch(
        () =>
          `Agent Lookout could not read its history folder, ${folder}, so this run keeps history in memory only.`,
      );
      const outcome = await Promise.race([reading, late]);
      clearTimeout(deadline);
      if (outcome === "late") {
        unusable = `Agent Lookout could not read its history folder, ${folder}, in time, so this run keeps history in memory only.`;
        warn(unusable);
        return none;
      }
      if (typeof outcome === "string") {
        unusable = outcome;
        warn(unusable);
        return none;
      }
      for (const [name, file] of outcome.found) files.set(name, file);
      for (const name of outcome.notFiles) blocked.add(name);
      aimAtNewest();
      return outcome.history;
    },
    start() {
      if (running) return;
      running = true;
      if (unusable !== null) return;
      // Decided at once, so that a stop that comes before the first beat still
      // writes what was added.
      writer = lock.takeNow() || (lock.heldByAnother ? false : null);
      pruned = false;
      // Only the copy that writes says that watching started: another copy's
      // start is not one the files saw.
      opening = writer === false ? null : encodeRecord({ kind: "start", at: now() });
      void beat();
      timer = setInterval(() => void beat(), flushIntervalMs);
      // The keeper alone should not keep a process alive.
      timer.unref?.();
    },
    addEvents(events) {
      for (const event of events) hold({ kind: "event", event });
    },
    addPoint(point) {
      hold({ kind: "point", point });
    },
    addSightings(sightings) {
      for (const sighting of sightings) hold({ kind: "sighting", sighting });
    },
    async flush() {
      // A beat under way may have taken what it writes before the last was
      // added, so this one follows it.
      if (beating) await beating;
      await beat();
    },
    stop() {
      if (!running) return;
      running = false;
      if (timer) clearInterval(timer);
      timer = null;
      // What a write under way has not written yet goes now as well, before
      // what waits. Should that write land after all, its lines are in the
      // files twice, and are read back once.
      const left = [...(writing?.lines ?? []), ...takeQueued()];
      writing = null;
      // Written only while the lock is still this copy's: another copy that
      // took it over meanwhile writes what it sees itself.
      if (writer === true && unusable === null && lock.stillHeldNow()) {
        writeLinesNow(left);
      }
      queue = [];
      opening = null;
      writer = null;
      lock.releaseNow();
    },
    clear(forget) {
      return serially(async (): Promise<ClearOutcome> => {
        if (unusable !== null || writer !== true || !lock.held) {
          return {
            ok: false,
            reason: "not-writing",
            error: "Another copy of Agent Lookout keeps the history, or it cannot be written here.",
          };
        }
        let names: string[];
        try {
          names = await fs.list(dir);
        } catch {
          return { ok: false, reason: "failed", error: "The history folder could not be read." };
        }
        let left = 0;
        // Every history file of this format goes. One of a later format is
        // left alone, as everything else is: this version cannot know what
        // it holds.
        for (const name of names) {
          if (readHistoryFileName(name)?.version !== HISTORY_FORMAT_VERSION) continue;
          try {
            const info = await fs.lstat(full(name));
            if (info.kind !== "file") continue;
            await fs.remove(full(name));
            files.delete(name);
          } catch {
            left += 1;
          }
        }
        // What the folder no longer holds is not counted, and what could not
        // be deleted still is, towards the cap and what the card says.
        const listed = new Set(names);
        for (const name of [...files.keys()]) {
          if (!listed.has(name)) files.delete(name);
        }
        touched.clear();
        aimAtNewest();
        if (left > 0) {
          return {
            ok: false,
            reason: "failed",
            error: `${left === 1 ? "One history file" : `${left} history files`} could not be deleted.`,
          };
        }
        const at = now();
        queue = [];
        opening = encodeRecord({ kind: "cleared", at });
        clearedAt = at;
        forget();
        await writeQueued();
        return { ok: true, at };
      });
    },
    since() {
      const oldest = [...files.values()].sort(byFileOrder).find((file) => file.first !== null);
      if (!oldest?.first) return clearedAt === null ? null : { at: clearedAt, by: "cleared" };
      return { at: oldest.first.at, by: BEGINNING[oldest.first.kind] };
    },
    status() {
      let bytes = 0;
      for (const file of files.values()) bytes += file.size;
      let problem = unusable ?? failing;
      if (problem === null && writer === false) {
        problem = lock.heldByOtherSources
          ? "Another copy of Agent Lookout on this computer is writing the history, and it reads sessions from other folders than this one. This one keeps what it sees in memory, and takes over when that one stops."
          : "Another copy of Agent Lookout on this computer is writing the history. This one keeps what it sees in memory, and takes over when that one stops.";
      }
      return {
        where: "disk",
        folder,
        bytes,
        maxBytes,
        maxAgeMs,
        canClear: unusable === null && writer === true && lock.held,
        problem,
      };
    },
  };
}

/**
 * The stores in memory, with everything added to them also held to be
 * written. What is read is the store's own.
 */
export function keptEventStore(store: EventStore, keeper: HistoryKeeper): EventStore {
  return {
    add(events) {
      store.add(events);
      keeper.addEvents(events);
    },
    list: (options) => store.list(options),
    clear: () => store.clear(),
    get size() {
      return store.size;
    },
  };
}

export function keptHistoryStore(store: HistoryStore, keeper: HistoryKeeper): HistoryStore {
  return {
    add(point) {
      store.add(point);
      keeper.addPoint(point);
    },
    list: (windowMs, at) => store.list(windowMs, at),
    clear: () => store.clear(),
    get size() {
      return store.size;
    },
  };
}
