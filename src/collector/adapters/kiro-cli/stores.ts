import path from "node:path";

import { isMissing, type FileInfo, type ReadOnlyIo } from "../../files/readOnlyIo.ts";

/**
 * Finding Kiro CLI's sessions, in its two stores, without opening a file.
 * Built from Kiro's documentation and open-source readers of its files, and
 * not yet checked on a computer running Kiro CLI.
 *
 * Both stores are in `<Kiro's folder>/sessions/`, and they are read side by
 * side and never merged: a V2 session resumed in V3 is a copy of its own.
 *
 * - V3, the default for interactive chat from Kiro CLI 3.0.0:
 *   `sessions/<bucket>/sess_<uuid>/`, for every bucket but `cli`, with
 *   `session.json`, `messages.jsonl` and, while it is open, `.lock`. The Kiro
 *   IDE writes this store too. Nothing else in a session's folder is looked
 *   at, `sub-executions/` among it: a subagent is not a session of its own.
 * - V2: `sessions/cli/`, with `<uuid>.json`, `<uuid>.jsonl` and, while it is
 *   open, `<uuid>.lock`. A session is found by its `<uuid>.json`. A
 *   `.history` file and a `<uuid>/` folder are passed over.
 *
 * Every folder from `sessions/` down is looked up with `lstat` and must be a
 * real folder, not a link: `sessions/` and each bucket on every poll, and a V3
 * session's own folder before its files are read. Kiro's documentation asks readers not to depend on
 * the V3 layout, so a folder or a name that is not one of these is passed over.
 *
 * `sessions/` and each bucket are listed again only when their modified time
 * or identity moved, as it does when a session's folder or a V2 file is made
 * or removed in them, and every one at each sweep, for a disk whose clock is
 * coarse.
 */

export const SESSIONS_DIR = "sessions";

/** The bucket that holds the V2 store. */
export const V2_BUCKET = "cli";

export const V3_HEADER = "session.json";
export const V3_LOG = "messages.jsonl";
export const V3_LOCK = ".lock";

const UUID = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";

/** A V3 session's folder: `sess_<uuid>`. */
const V3_FOLDER = new RegExp(`^sess_${UUID}$`);

/** A V2 header's name: `<uuid>.json`. */
const V2_HEADER = new RegExp(`^(${UUID})\\.json$`);

/** A V2 lock's name: `<uuid>.lock`. */
const V2_LOCK = new RegExp(`^(${UUID})\\.lock$`);

/** A bucket's name: one folder, never `.` or `..`. */
const BUCKET = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

/** One session's place in its store, with the three files it may have. */
export interface SessionPlace {
  store: "v3" | "v2";
  /** `sess_<uuid>` for V3, the folder's name, and `<uuid>` for V2, the files' stem. */
  id: string;
  /** A V3 session's own folder, which `folderInfo` must find a real folder before its files are read. */
  folder?: string;
  header: string;
  log: string;
  lock: string;
  /** In the V2 store, whether a `<uuid>.lock` name was in the folder's listing. */
  lockListed?: boolean;
}

export type StoresRead =
  /** No `sessions/` folder. */
  | { state: "missing" }
  /** Something other than a real folder at `sessions/`, or a listing of it that failed. */
  | { state: "unreadable" }
  | {
      state: "ok";
      places: SessionPlace[];
      /** True when a bucket or the V2 folder could not be listed, so some sessions may be missing. */
      partial: boolean;
    };

/** A real folder's `lstat`, or null when a link or anything else is at its name, or the look fails. */
export async function folderInfo(target: string, io: ReadOnlyIo): Promise<FileInfo | null> {
  try {
    const info = await io.lstat(target);
    return info.kind === "directory" ? info : null;
  } catch {
    return null;
  }
}

/** Whether a folder's modified time and identity are as they were. */
export function sameFolder(a: FileInfo, b: FileInfo): boolean {
  return a.mtimeMs === b.mtimeMs && a.ino === b.ino;
}

/** Lists a folder, or null when it cannot be listed. One that has gone since it was looked up lists nothing. */
async function list(dir: string, io: ReadOnlyIo): Promise<string[] | null> {
  try {
    return await io.readdir(dir);
  } catch (error) {
    return isMissing(error) ? [] : null;
  }
}

/** The sessions in one bucket's listing, sorted by name. */
function placesIn(dir: string, bucket: string, names: string[]): SessionPlace[] {
  names.sort();
  if (bucket === V2_BUCKET) {
    const locks = new Set(names.flatMap((name) => V2_LOCK.exec(name)?.[1] ?? []));
    return names.flatMap((name): SessionPlace[] => {
      const id = V2_HEADER.exec(name)?.[1];
      if (id === undefined) return [];
      return [
        {
          store: "v2",
          id,
          header: path.join(dir, name),
          log: path.join(dir, `${id}.jsonl`),
          lock: path.join(dir, `${id}.lock`),
          lockListed: locks.has(id),
        },
      ];
    });
  }
  return names.flatMap((name): SessionPlace[] => {
    if (!V3_FOLDER.test(name)) return [];
    const folder = path.join(dir, name);
    return [
      {
        store: "v3",
        id: name,
        folder,
        header: path.join(folder, V3_HEADER),
        log: path.join(folder, V3_LOG),
        lock: path.join(folder, V3_LOCK),
      },
    ];
  });
}

/** A folder's listing, kept with what `lstat` said of the folder when it was listed. */
interface Listed<T> {
  info: FileInfo;
  value: T;
}

export interface StoreReader {
  /**
   * Every V3 and V2 session's place under `sessions/`, sorted by name within
   * each folder. A folder is listed again only when its modified time or
   * identity moved, and every one when `fresh`.
   */
  read(fresh: boolean): Promise<StoresRead>;
  /** Forgets every listing. */
  forget(): void;
}

export function createStoreReader(sessionsDir: string, io: ReadOnlyIo): StoreReader {
  let root: Listed<string[]> | null = null;
  let buckets = new Map<string, Listed<SessionPlace[]>>();

  return {
    async read(fresh) {
      let info: FileInfo;
      try {
        info = await io.lstat(sessionsDir);
      } catch (error) {
        root = null;
        return isMissing(error) ? { state: "missing" } : { state: "unreadable" };
      }
      if (info.kind !== "directory") {
        root = null;
        return { state: "unreadable" };
      }
      if (fresh || root === null || !sameFolder(root.info, info)) {
        const names = await list(sessionsDir, io);
        if (names === null) {
          root = null;
          return { state: "unreadable" };
        }
        root = { info, value: names.filter((name) => BUCKET.test(name)).sort() };
      }

      const places: SessionPlace[] = [];
      const seen = new Set<string>();
      const kept = new Map<string, Listed<SessionPlace[]>>();
      let partial = false;
      for (const bucket of root.value) {
        const dir = path.join(sessionsDir, bucket);
        const folder = await folderInfo(dir, io);
        if (folder === null) continue;
        let listed = buckets.get(dir);
        if (fresh || listed === undefined || !sameFolder(listed.info, folder)) {
          const names = await list(dir, io);
          if (names === null) {
            partial = true;
            continue;
          }
          listed = { info: folder, value: placesIn(dir, bucket, names) };
        }
        kept.set(dir, listed);
        for (const place of listed.value) {
          if (seen.has(place.id)) continue;
          seen.add(place.id);
          places.push(place);
        }
      }
      buckets = kept;
      return { state: "ok", places, partial };
    },
    forget() {
      root = null;
      buckets = new Map();
    },
  };
}
