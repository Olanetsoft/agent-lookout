import { expect, test } from "vitest";

import { every } from "@collector/adapters/words";

test("every formats polling intervals in plain English", () => {
  expect(every(1_000)).toBe("every second");
  expect(every(2_000)).toBe("every 2 seconds");
  expect(every(5_000)).toBe("every 5 seconds");
  expect(every(60_000)).toBe("every minute");
  expect(every(120_000)).toBe("every 120 seconds");
});
