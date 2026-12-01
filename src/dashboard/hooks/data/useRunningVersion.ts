import { useEffect, useState } from "react";

import { apiRequest } from "@dashboard/lib/api/apiHost";

/** A read is not left waiting on an app that has stopped answering. */
const HEALTH_TIMEOUT_MS = 4_000;

/** How long after a read that got no answer the version is read again, until one does. */
export const RUNNING_VERSION_RETRY_MS = 5_000;

/**
 * A version as a release names it, such as `0.2.32`, and nothing longer. It
 * starts with a digit: Agent Lookout says `unknown` when it cannot read its own.
 */
const VERSION = /^[0-9][0-9A-Za-z.+-]{0,63}$/;

/**
 * The version of the Agent Lookout that answers, as `GET /api/health` says it.
 * Null when it did not answer as Agent Lookout does, or did not know its version.
 */
export async function fetchRunningVersion(): Promise<string | null> {
  try {
    const response = await apiRequest("/api/health", {
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null) return null;
    const { ok, version } = data as Record<string, unknown>;
    return ok === true && typeof version === "string" && VERSION.test(version) ? version : null;
  } catch {
    return null;
  }
}

/**
 * The version of Agent Lookout that is running, which can be newer than the
 * page once it has been updated and started again with the page open. Read
 * when the component mounts and again when `startedAt` changes: the start of
 * the run the page's history is of, which is new when Agent Lookout has been
 * started again. A read that gets no answer keeps the version last read, and
 * is made again a few seconds later, until one gets an answer. Null before the
 * first answer.
 */
export function useRunningVersion(startedAt: number | null): string | null {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      void fetchRunningVersion().then((answer) => {
        if (!current) return;
        if (answer !== null) setVersion(answer);
        else again = setTimeout(read, RUNNING_VERSION_RETRY_MS);
      });
    };
    read();
    return () => {
      current = false;
      clearTimeout(again);
    };
  }, [startedAt]);

  return version;
}
