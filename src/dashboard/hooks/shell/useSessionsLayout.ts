import { useCallback, useEffect, useState } from "react";

import {
  keepSessionsLayout,
  readSessionsLayout,
  type SessionsLayout,
} from "@dashboard/lib/shell/sessionsLayout";

/**
 * The Sessions card's layout, read from the URL or local storage when the
 * card first draws, synced with the URL and local storage on change.
 */
export function useSessionsLayout(): [SessionsLayout, (layout: SessionsLayout) => void] {
  const [layout, setLayout] = useState(readSessionsLayout);

  useEffect(() => {
    const sync = () => setLayout(readSessionsLayout());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const choose = useCallback((next: SessionsLayout) => {
    keepSessionsLayout(next);
    setLayout(next);
  }, []);
  return [layout, choose];
}
