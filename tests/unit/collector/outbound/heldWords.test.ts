import { describe, expect, test } from "vitest";

import { HELD_BACK, heldLine, heldPhrase } from "@collector/outbound/heldWords";
import { makeSession } from "@tests/fixtures/session";

const item = (name: string, event: "finished" | "failed" | "ended") => ({
  event,
  agent: "Claude Code",
  seenAt: 1_700_000_000_000,
  session: makeSession({ name, project: null }),
});

describe("heldWords", () => {
  test("heldPhrase pairs a one-line session title with the event's verb", () => {
    expect(HELD_BACK).toBe("Held back by the hourly limit");
    expect(heldPhrase(item("billing-webhooks", "finished"))).toBe("billing-webhooks finished");
    expect(heldPhrase(item("checkout-flow", "failed"))).toBe("checkout-flow failed");
    expect(heldPhrase(item("search-indexing", "ended"))).toBe("search-indexing ended");
    expect(heldPhrase(item("first line\nsecond line", "finished"))).toBe(
      "first line second line finished",
    );
  });

  test("heldLine lists up to the named limit and counts overflow plus unkept items", () => {
    expect(heldLine({ items: [item("billing-webhooks", "finished")], more: 0 })).toBe(
      "billing-webhooks finished",
    );
    expect(
      heldLine({
        items: [item("billing-webhooks", "finished"), item("search-indexing", "ended")],
        more: 0,
      }),
    ).toBe("billing-webhooks finished and search-indexing ended");
    expect(
      heldLine({
        items: [
          item("billing-webhooks", "finished"),
          item("search-indexing", "ended"),
          item("checkout-flow", "failed"),
          item("docs-site", "finished"),
          item("api-gateway", "ended"),
        ],
        more: 2,
      }),
    ).toBe(
      "billing-webhooks finished, search-indexing ended, checkout-flow failed, docs-site finished and 3 more",
    );
    expect(
      heldLine(
        {
          items: [item("a", "finished"), item("b", "failed"), item("c", "ended")],
          more: 1,
        },
        2,
      ),
    ).toBe("a finished, b failed and 2 more");
  });
});
