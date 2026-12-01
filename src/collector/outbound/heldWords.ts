import { overPhrase, sessionTitle } from "../../core/notices/waiting.ts";
import { oneLine } from "../../core/text.ts";
import { namedAndCounted } from "../../core/time-rules/timeRulesWords.ts";
import type { HeldFacts, OverFacts } from "./outboundChannel.ts";

// What the one email, post or push says of the finishes, failures and ends the
// hourly limit held back. Each channel takes its words from here.

/** What it is headed with, and what its line begins with. */
export const HELD_BACK = "Held back by the hourly limit";

/** One of them: "billing-webhooks finished". */
export function heldPhrase(item: Pick<OverFacts, "event" | "session">): string {
  return `${oneLine(sessionTitle(item.session))} ${overPhrase(item.event)}`;
}

/**
 * Them on one line, the first `named` by name and the rest counted:
 * "billing-webhooks finished and search-indexing ended", and with seven,
 * "billing-webhooks finished, search-indexing ended, checkout-flow failed,
 * docs-site finished and 3 more".
 */
export function heldLine(facts: Pick<HeldFacts, "items" | "more">, named = 4): string {
  const shown = facts.items.slice(0, named).map(heldPhrase);
  return namedAndCounted(shown, facts.items.length - shown.length + facts.more);
}
