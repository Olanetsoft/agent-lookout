import { expect, test } from "vitest";

import type { SourceHealth } from "@core/sessions/session";
import {
  nothingNeedsYou,
  stillConnecting,
  unseenMachines,
  unseenNote,
  unseenSentence,
} from "@core/sessions/unseenMachines";

const NOW = 1_700_000_000_000;

const claude = (state: SourceHealth["state"]): SourceHealth => ({
  id: "claude-code",
  label: "Claude Code",
  state,
  checkedAt: NOW,
});

const machine = (label: string, state: SourceHealth["state"]): SourceHealth => ({
  id: `remote:${label}`,
  label,
  machine: label,
  state,
  checkedAt: NOW,
});

/** The card that says why no machine is read, which is not set up. */
const setting: SourceHealth = {
  id: "remote:",
  label: "Other machines",
  state: "not-set-up",
  checkedAt: NOW,
};

test("a machine not connected, or still connecting, is one whose sessions are not known", () => {
  const unseen = unseenMachines([
    claude("unavailable"),
    machine("devbox", "unavailable"),
    machine("gpu", "error"),
    machine("build", "searching"),
    machine("lab", "ok"),
    setting,
  ]);
  expect(unseen.away.map((source) => source.label)).toEqual(["devbox", "gpu"]);
  expect(unseen.connecting.map((source) => source.label)).toEqual(["build"]);
  expect(unseenSentence(unseen)).toBe(
    "devbox and gpu are not connected, so their sessions are not known. build is still connecting, so its sessions are not known yet.",
  );
  expect(unseenNote(unseen)).toBe("devbox and gpu not connected · build still connecting");
  expect(unseenSentence({ away: [machine("devbox", "unavailable")], connecting: [] })).toBe(
    "devbox is not connected, so its sessions are not known.",
  );
  expect(unseenNote({ away: [], connecting: [machine("gpu", "searching")] })).toBe(
    "gpu still connecting",
  );

  const allRead = unseenMachines([claude("ok"), machine("lab", "ok"), setting]);
  expect(unseenSentence(allRead)).toBeNull();
  expect(unseenNote(allRead)).toBeNull();
});

test("nothing needs you is said of the computers that are read, and of all only when every one is", () => {
  expect(nothingNeedsYou([claude("ok")])).toBe("Nothing needs you");
  expect(nothingNeedsYou([claude("ok"), machine("lab", "ok"), setting])).toBe("Nothing needs you");
  expect(nothingNeedsYou([claude("ok"), machine("devbox", "unavailable")])).toBe(
    "Nothing on this computer needs you",
  );
  expect(nothingNeedsYou([claude("ok"), machine("devbox", "searching")])).toBe(
    "Nothing on this computer needs you",
  );
  expect(
    nothingNeedsYou([
      claude("ok"),
      machine("gpu", "ok"),
      machine("lab", "ok"),
      machine("devbox", "error"),
    ]),
  ).toBe("Nothing on this computer, gpu or lab needs you");
});

test("before anything is counted, the machines still connecting are named in the hero's words", () => {
  expect(stillConnecting([machine("gpu", "searching")])).toBe(
    "Agent Lookout is still connecting to gpu over SSH",
  );
  expect(stillConnecting([machine("gpu", "searching"), machine("lab", "searching")])).toBe(
    "Agent Lookout is still connecting to gpu and lab over SSH",
  );
});
