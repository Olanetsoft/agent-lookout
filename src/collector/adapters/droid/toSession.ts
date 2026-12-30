import { mapDroidStatus } from "../../../core/mapping/droid/droidMapping.ts";
import { projectOf } from "../../../core/sessions/project.ts";
import type { Session, SourceId } from "../../../core/sessions/session.ts";
import { isStale } from "../../../core/sessions/staleness.ts";
import { sessionName } from "../../../core/text.ts";
import { plausibleTime } from "../../../core/time.ts";
import type { DroidHookState } from "./hookStates.ts";
import type { DroidSessionFile } from "./sessionFile.ts";

export const SOURCE_ID: SourceId = "droid";

export interface DroidSessionInput {
  file: DroidSessionFile;
  /** Whether Droid may have it open: a `droid` program runs, or whether one does is not known. */
  open: boolean;
  /** The file's modified time. */
  writtenAt: number;
  /** State reported by the opt-in Droid hook, applied while `open` is true. */
  hookState?: DroidHookState | null;
  now: number;
}

/**
 * One Droid session in the shared model.
 *
 * - Without the opt-in Droid hook, the status is unknown while Droid may have
 *   it open and finished once it cannot (`mapDroidStatus`). With the opt-in
 *   hook, while Droid may have it open, the status follows the hook's newest
 *   event (`working`, `idle`, `needs-you` or `finished`).
 * - The name is its folder's, else its ID. Droid's own title is made from the
 *   first prompt, or from a rename, and is never kept.
 * - The status time is when the hook state began while reported by the hook,
 *   or the file's last write for a session finished by process check. An
 *   unknown status has no time. Its first line has no time of its own, so when
 *   it started is not known.
 * - The app is not known: the file does not say whether the terminal, an
 *   editor, Factory's app or `droid exec` wrote it. It has no pid, no link, no
 *   Jump and no Stop. `lastWriteAt` is set only while the hook marks the
 *   session as working.
 */
export function droidSession({
  file,
  open,
  writtenAt,
  hookState,
  now,
}: DroidSessionInput): Session {
  const id = `${SOURCE_ID}:${file.id}`;
  const project = projectOf(file.cwd);
  const activeHook = open && hookState != null ? hookState : null;
  const status = activeHook ? activeHook.status : mapDroidStatus(open);
  const statusSince = activeHook
    ? plausibleTime(activeHook.at, now)
    : status === "finished"
      ? plausibleTime(Math.floor(writtenAt), now)
      : null;

  const session: Session = {
    id,
    source: SOURCE_ID,
    surface: "unknown",
    // Cleaned and cut as every other agent's name is.
    name: sessionName(project ?? "") || id,
    cwd: file.cwd,
    project,
    status,
    startedAt: null,
    statusSince,
    links: {},
    stale: isStale({ status, statusSince }, now),
  };
  if (activeHook?.status === "needs-you" && activeHook.waitingReason) {
    session.waitingReason = activeHook.waitingReason;
  }
  if (activeHook?.status === "working") {
    const lastWriteAt = plausibleTime(Math.floor(writtenAt), now);
    if (lastWriteAt !== null) session.lastWriteAt = lastWriteAt;
  }
  return session;
}
