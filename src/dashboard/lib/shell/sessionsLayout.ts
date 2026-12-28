/**
 * How the Sessions card lays out its sessions: as the list, grouped by status,
 * as the list grouped by repository, or as the board, a column for each
 * status. The choice is synced with the URL query parameter (`?layout=`) so
 * views are shareable and survive refresh, and kept in local storage as this
 * browser's default when the URL does not name one.
 */

export const SESSIONS_LAYOUTS = ["list", "repositories", "board"] as const;

export type SessionsLayout = (typeof SESSIONS_LAYOUTS)[number];

export const SESSIONS_LAYOUT_STORAGE_KEY = "agent-lookout-sessions-layout";

export const SESSIONS_LAYOUT_PARAM = "layout";

const DEFAULT_LAYOUT: SessionsLayout = "list";

/**
 * The choice made on this page while storage could not be written. The card
 * is drawn again each time the Overview opens, so without it the choice would
 * be lost on the way to Sources and back.
 */
let chosenHere: SessionsLayout | null = null;

function parseLayout(value: string | null): SessionsLayout | null {
  return SESSIONS_LAYOUTS.find((layout) => layout === value) ?? null;
}

/** The layout named in the URL query string (`?layout=board`), or null when absent or invalid. */
export function readSessionsLayoutFromUrl(search?: string): SessionsLayout | null {
  try {
    const query = search ?? (typeof window === "undefined" ? "" : window.location.search);
    return parseLayout(new URLSearchParams(query).get(SESSIONS_LAYOUT_PARAM));
  } catch {
    return null;
  }
}

/** Syncs the chosen layout into the URL query string without adding a history entry. */
function writeSessionsLayoutToUrl(layout: SessionsLayout): void {
  if (typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    if (layout === DEFAULT_LAYOUT) params.delete(SESSIONS_LAYOUT_PARAM);
    else params.set(SESSIONS_LAYOUT_PARAM, layout);
    const query = params.toString();
    const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(window.history.state, "", next);
  } catch {
    // Opaque or restricted origins may refuse history.replaceState.
  }
}

/** The layout in the URL, or last chosen on this browser, or the list by default. */
export function readSessionsLayout(): SessionsLayout {
  const fromUrl = readSessionsLayoutFromUrl();
  if (fromUrl !== null) return fromUrl;
  if (chosenHere !== null) return chosenHere;
  try {
    return parseLayout(localStorage.getItem(SESSIONS_LAYOUT_STORAGE_KEY)) ?? DEFAULT_LAYOUT;
  } catch {
    // Storage can be blocked. Keep the default.
    return DEFAULT_LAYOUT;
  }
}

/** Keeps the choice in the URL and for the next time the page opens. */
export function keepSessionsLayout(layout: SessionsLayout): void {
  writeSessionsLayoutToUrl(layout);
  try {
    localStorage.setItem(SESSIONS_LAYOUT_STORAGE_KEY, layout);
    chosenHere = null;
  } catch {
    // Storage can be blocked. The choice still holds until the page is closed.
    chosenHere = layout;
  }
}
