import { isRemoteSource, type SourceHealth } from "../sessions/session.ts";

// What is said while another machine's sessions are not known: by the
// dashboard's hero and Sessions card, `agent-lookout status`, the MCP
// summary and the menu bar alike, so each says it in the same words.

type Machine = Pick<SourceHealth, "label">;

/**
 * The other machines whose sessions are not known now, by why: `away`, not
 * connected for whatever reason, and `connecting`, while ssh signs in the
 * first time. A machine is never news for being read, but it is for not
 * being read: its sessions are missing from every count, so nothing may say
 * that nothing needs the person while one is.
 */
export function unseenMachines<T extends Pick<SourceHealth, "id" | "state">>(
  sources: readonly T[],
): { away: T[]; connecting: T[] } {
  // The card that says why no machine is read is not set up, so it is neither.
  const machines = sources.filter((source) => isRemoteSource(source.id));
  return {
    away: machines.filter((source) => source.state === "unavailable" || source.state === "error"),
    connecting: machines.filter((source) => source.state === "searching"),
  };
}

/** "devbox", "devbox and gpu", "devbox, gpu and lab". */
function inWords(machines: readonly Machine[]): string {
  const names = machines.map((machine) => machine.label);
  const last = names.at(-1) ?? "";
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${last}` : last;
}

/**
 * "devbox is not connected, so its sessions are not known.", and the same for
 * a machine still connecting, "gpu is still connecting, so its sessions are
 * not known yet.", for each that is so, or null when every machine is read.
 */
export function unseenSentence(unseen: {
  away: readonly Machine[];
  connecting: readonly Machine[];
}): string | null {
  const parts: string[] = [];
  if (unseen.away.length > 0) {
    const one = unseen.away.length === 1;
    parts.push(
      `${inWords(unseen.away)} ${one ? "is" : "are"} not connected, so ${one ? "its" : "their"} sessions are not known.`,
    );
  }
  if (unseen.connecting.length > 0) {
    const one = unseen.connecting.length === 1;
    parts.push(
      `${inWords(unseen.connecting)} ${one ? "is" : "are"} still connecting, so ${one ? "its" : "their"} sessions are not known yet.`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * The same, short, to go beside a count: "devbox not connected", the note the
 * dashboard's header puts there, and "gpu still connecting", this module's
 * own short form. The header puts no note for a machine still connecting.
 * Only while it lists no session does its sentence name one, as "Connecting
 * to gpu over SSH". The two are joined by " · ", and it is null when every
 * machine is read.
 */
export function unseenNote(unseen: {
  away: readonly Machine[];
  connecting: readonly Machine[];
}): string | null {
  const parts = [
    unseen.away.length > 0 ? `${inWords(unseen.away)} not connected` : "",
    unseen.connecting.length > 0 ? `${inWords(unseen.connecting)} still connecting` : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * "Agent Lookout is still connecting to gpu over SSH", in the hero's words:
 * said before anything is counted while only other machines are still being
 * reached, so nothing says that agents on this computer are still looked for.
 */
export function stillConnecting(connecting: readonly Machine[]): string {
  return `Agent Lookout is still connecting to ${inWords(connecting)} over SSH`;
}

/**
 * "Nothing needs you", once every other machine is read. While one is not,
 * nothing is known of its sessions, so it says "Nothing on this computer
 * needs you", with each other machine that is read named too: "Nothing on
 * this computer or gpu needs you".
 */
export function nothingNeedsYou(
  sources: readonly Pick<SourceHealth, "id" | "label" | "state">[],
): string {
  const { away, connecting } = unseenMachines(sources);
  if (away.length === 0 && connecting.length === 0) return "Nothing needs you";
  const read = sources.filter((source) => isRemoteSource(source.id) && source.state === "ok");
  const places = ["this computer", ...read.map((source) => source.label)];
  const where =
    places.length > 1 ? `${places.slice(0, -1).join(", ")} or ${places.at(-1)}` : places[0];
  return `Nothing on ${where} needs you`;
}
