import { describe, expect, test } from "vitest";

import { checksOf, readGhAnswer, readGhChecksAnswer } from "@collector/github/ghAnswer";
import { MAX_NAME_LENGTH } from "@core/text";

const STOREFRONT = { owner: "example-org", name: "storefront" };

const run = (
  name: string,
  status: string,
  conclusion = "",
  startedAt = "2026-10-06T10:00:00Z",
) => ({
  __typename: "CheckRun",
  name,
  workflowName: "CI",
  status,
  conclusion,
  startedAt,
  completedAt: "",
  detailsUrl: "https://github.com/example-org/storefront/actions/runs/1/job/2",
});

const status = (context: string, state: string) => ({
  __typename: "StatusContext",
  context,
  state,
  startedAt: "2026-10-06T10:00:00Z",
  targetUrl: "https://ci.example.com/build/1",
});

function answer(fields: Record<string, unknown> = {}): string {
  return JSON.stringify({
    number: 51,
    title: "Show the pull request and its checks",
    state: "OPEN",
    isDraft: false,
    statusCheckRollup: [],
    ...fields,
  });
}

describe("what gh printed", () => {
  test("an open pull request, with its page built from the repository and the number", () => {
    expect(readGhAnswer(answer(), STOREFRONT)).toEqual({
      number: 51,
      title: "Show the pull request and its checks",
      state: "open",
      checks: { state: "none", passing: 0, failing: 0, pending: 0 },
      url: "https://github.com/example-org/storefront/pull/51",
    });
  });

  test("a draft, a merged and a closed one", () => {
    expect(readGhAnswer(answer({ isDraft: true }), STOREFRONT)?.state).toBe("draft");
    expect(readGhAnswer(answer({ state: "MERGED" }), STOREFRONT)?.state).toBe("merged");
    expect(readGhAnswer(answer({ state: "CLOSED" }), STOREFRONT)?.state).toBe("closed");
    // A merged pull request that was a draft once is merged.
    expect(readGhAnswer(answer({ state: "MERGED", isDraft: true }), STOREFRONT)?.state).toBe(
      "merged",
    );
  });

  test("the title is cleaned of control characters and of marks that reorder text, and cut", () => {
    const reordering = String.fromCodePoint(0x202e);
    const read = readGhAnswer(
      answer({
        title: `Fix${String.fromCharCode(0x1b)}[2J the ${reordering}build\n${"x".repeat(400)}`,
      }),
      STOREFRONT,
    );
    expect(read?.title.startsWith("Fix [2J the  build")).toBe(true);
    expect(Array.from(read?.title ?? "")).toHaveLength(MAX_NAME_LENGTH);
  });

  test("the address GitHub gives is never used: the page is built from the remote", () => {
    const read = readGhAnswer(answer({ url: "https://example.net/phish", number: 7 }), STOREFRONT);
    expect(read?.url).toBe("https://github.com/example-org/storefront/pull/7");
  });

  test.each([
    ["not JSON", "no pull requests found"],
    ["a list", "[]"],
    ["no number", answer({ number: undefined })],
    ["a number that is not one", answer({ number: 0 })],
    ["a number in words", answer({ number: "51" })],
    ["no title", answer({ title: "   " })],
    ["a state gh does not give", answer({ state: "LOCKED" })],
    ["nothing", ""],
  ])("what is not a pull request is none: %s", (_, printed) => {
    expect(readGhAnswer(printed, STOREFRONT)).toBeNull();
  });
});

describe("the checks", () => {
  test("count each check run and commit status by how it stands", () => {
    expect(
      checksOf([
        run("lint", "COMPLETED", "SUCCESS"),
        run("unit", "COMPLETED", "FAILURE"),
        run("e2e", "COMPLETED", "TIMED_OUT"),
        run("docs", "COMPLETED", "SKIPPED"),
        run("deploy", "IN_PROGRESS"),
        run("labels", "QUEUED"),
        status("preview", "SUCCESS"),
        status("coverage", "ERROR"),
        status("license", "PENDING"),
      ]),
    ).toEqual({ state: "failing", passing: 3, failing: 3, pending: 3 });
  });

  test("pending when none failed and some have not finished, passing when all passed, none with no checks", () => {
    expect(checksOf([run("lint", "COMPLETED", "SUCCESS"), run("unit", "IN_PROGRESS")])).toEqual({
      state: "pending",
      passing: 1,
      failing: 0,
      pending: 1,
    });
    expect(checksOf([run("lint", "COMPLETED", "NEUTRAL"), status("preview", "SUCCESS")])).toEqual({
      state: "passing",
      passing: 2,
      failing: 0,
      pending: 0,
    });
    expect(checksOf([])).toEqual({ state: "none", passing: 0, failing: 0, pending: 0 });
    expect(checksOf(null)).toEqual({ state: "none", passing: 0, failing: 0, pending: 0 });
  });

  test("a check run again counts once, as its latest run", () => {
    expect(
      checksOf([
        run("unit", "COMPLETED", "FAILURE", "2026-10-06T10:00:00Z"),
        run("unit", "COMPLETED", "SUCCESS", "2026-10-06T10:20:00Z"),
        run("lint", "COMPLETED", "SUCCESS", "2026-10-06T10:30:00Z"),
        run("lint", "COMPLETED", "CANCELLED", "2026-10-06T10:31:00Z"),
      ]),
    ).toEqual({ state: "failing", passing: 1, failing: 1, pending: 0 });
    // Of two that started in the same second, the one listed later, as gh takes it.
    expect(
      checksOf([run("unit", "COMPLETED", "FAILURE"), run("unit", "COMPLETED", "SUCCESS")]).state,
    ).toBe("passing");
  });

  describe("told apart by their workflow run", () => {
    /** A check in workflow run `id`, from and to a minute past 10. */
    const inRun = (
      id: number,
      conclusion: string,
      from: number,
      to: number | null,
      name = "unit",
    ) => ({
      ...run(
        name,
        to === null ? "IN_PROGRESS" : "COMPLETED",
        conclusion,
        `2026-10-06T10:${String(from).padStart(2, "0")}:00Z`,
      ),
      // gh prints a time that is not set this way.
      completedAt:
        to === null ? "0001-01-01T00:00:00Z" : `2026-10-06T10:${String(to).padStart(2, "0")}:00Z`,
      detailsUrl: `https://github.com/example-org/storefront/actions/runs/${id}/job/${id}1`,
    });

    test("a push run and a pull request run side by side are two checks", () => {
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 5),
          inRun(100, "SUCCESS", 0, 5, "lint"),
          inRun(101, "SUCCESS", 1, 4),
          inRun(101, "SUCCESS", 1, 4, "lint"),
        ]),
      ).toEqual({ state: "failing", passing: 3, failing: 1, pending: 0 });
      // Whichever gh lists first, and while the newer has not finished.
      expect(checksOf([inRun(101, "", 1, null), inRun(100, "FAILURE", 0, 5)])).toEqual({
        state: "failing",
        passing: 0,
        failing: 1,
        pending: 1,
      });
    });

    test("a job that started late is in a run that began with its first job", () => {
      // The pull request run's unit job waits for its build.
      const waited = [
        inRun(100, "SUCCESS", 0, 2, "build"),
        inRun(100, "FAILURE", 2, 4),
        inRun(101, "SUCCESS", 0, 5, "build"),
      ];
      const failing = { state: "failing", passing: 3, failing: 1, pending: 0 };
      expect(checksOf([...waited, inRun(101, "SUCCESS", 6, 8)])).toEqual(failing);
      expect(checksOf([inRun(101, "SUCCESS", 6, 8), ...waited.toReversed()])).toEqual(failing);
      // Its failed job is run again, with its first attempt listed or not.
      const again = [
        inRun(100, "FAILURE", 0, 4),
        inRun(100, "SUCCESS", 0, 1, "lint"),
        inRun(101, "SUCCESS", 1, 2, "lint"),
        inRun(101, "SUCCESS", 20, 24),
      ];
      expect(checksOf(again)).toEqual(failing);
      expect(checksOf([inRun(101, "FAILURE", 1, 5), ...again])).toEqual(failing);
    });

    test("a job not started yet does not put back when its run began", () => {
      expect(
        checksOf([
          inRun(200, "FAILURE", 0, 1),
          inRun(201, "SUCCESS", 20, 21, "lint"),
          { ...inRun(201, "", 0, null), status: "QUEUED", startedAt: "0001-01-01T00:00:00Z" },
        ]),
      ).toEqual({ state: "pending", passing: 1, failing: 0, pending: 1 });
    });

    test("an older run that has not finished, or does not say when it did, counts beside a newer one", () => {
      expect(checksOf([inRun(100, "", 0, null), inRun(101, "SUCCESS", 1, 4)])).toEqual({
        state: "pending",
        passing: 1,
        failing: 0,
        pending: 1,
      });
      for (const completedAt of ["0001-01-01T00:00:00Z", "", undefined]) {
        expect(
          checksOf([{ ...inRun(100, "FAILURE", 0, 5), completedAt }, inRun(101, "SUCCESS", 1, 4)])
            .state,
        ).toBe("failing");
      }
      // Finished in the second the newer began is not before it.
      expect(checksOf([inRun(100, "FAILURE", 0, 1), inRun(101, "SUCCESS", 1, 4)]).state).toBe(
        "failing",
      );
    });

    test("a run begun after the older had finished replaces it, as a title check run again does", () => {
      expect(checksOf([inRun(200, "FAILURE", 0, 1), inRun(201, "SUCCESS", 20, 21)])).toEqual({
        state: "passing",
        passing: 1,
        failing: 0,
        pending: 0,
      });
      expect(checksOf([inRun(201, "", 20, null), inRun(200, "FAILURE", 0, 1)]).state).toBe(
        "pending",
      );
    });

    test("a run cancelled for a newer one does not count", () => {
      expect(checksOf([inRun(300, "CANCELLED", 0, 2), inRun(301, "SUCCESS", 1, 6)])).toEqual({
        state: "passing",
        passing: 1,
        failing: 0,
        pending: 0,
      });
      // One that ran out of time was not cancelled for it.
      expect(checksOf([inRun(300, "TIMED_OUT", 0, 2), inRun(301, "SUCCESS", 1, 6)]).state).toBe(
        "failing",
      );
      // Nothing replaces the newest.
      expect(checksOf([inRun(300, "SUCCESS", 0, 1), inRun(301, "CANCELLED", 2, 3)]).state).toBe(
        "failing",
      );
    });

    test("an older run started again replaces no newer run, and counts once", () => {
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 5),
          inRun(101, "FAILURE", 1, 4),
          inRun(100, "SUCCESS", 30, 35),
        ]),
      ).toEqual({ state: "failing", passing: 1, failing: 1, pending: 0 });
    });

    test("a newer run that has not started yet replaces nothing", () => {
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 5),
          { ...inRun(101, "", 0, null), status: "QUEUED", startedAt: "0001-01-01T00:00:00Z" },
        ]),
      ).toEqual({ state: "failing", passing: 0, failing: 1, pending: 1 });
    });

    test("two jobs of one run with one name, as a matrix has, both count when they overlap", () => {
      const failing = { state: "failing", passing: 1, failing: 1, pending: 0 };
      const jobs = [inRun(100, "FAILURE", 0, 4), inRun(100, "SUCCESS", 1, 5)];
      expect(checksOf(jobs)).toEqual(failing);
      expect(checksOf(jobs.toReversed())).toEqual(failing);
      // Begun in one second, or as the other ended.
      expect(checksOf([inRun(100, "FAILURE", 0, 4), inRun(100, "SUCCESS", 0, 5)])).toEqual(failing);
      expect(checksOf([inRun(100, "FAILURE", 0, 4), inRun(100, "SUCCESS", 4, 5)])).toEqual(failing);
      // One that began after the other had finished is taken for it run again.
      const passing = { state: "passing", passing: 1, failing: 0, pending: 0 };
      expect(checksOf([...jobs, inRun(100, "SUCCESS", 20, 24)])).toEqual(passing);
      expect(checksOf([inRun(100, "FAILURE", 0, 4), inRun(100, "SUCCESS", 5, 9)])).toEqual(passing);
      // And one listed twice, as one not run again can be, is one.
      expect(checksOf([inRun(100, "SUCCESS", 1, 5), inRun(100, "SUCCESS", 1, 5)])).toEqual(passing);
    });

    test("one listed twice is one only with the same times and the same end", () => {
      const twice = { state: "passing", passing: 2, failing: 0, pending: 0 };
      const jobs = [inRun(100, "FAILURE", 1, 5), inRun(100, "SUCCESS", 1, 5)];
      for (const listed of [jobs, jobs.toReversed()]) {
        expect(checksOf(listed)).toEqual({ state: "failing", passing: 1, failing: 1, pending: 0 });
      }
      expect(checksOf([inRun(100, "SUCCESS", 0, 5), inRun(100, "SUCCESS", 1, 5)])).toEqual(twice);
      expect(checksOf([inRun(100, "SUCCESS", 1, 5), inRun(100, "SUCCESS", 1, 6)])).toEqual(twice);
    });

    test("a job that began while its run was still under way is not one of it run again", () => {
      // As a matrix on two runners has: the third began as the second went on.
      const jobs = [
        inRun(100, "FAILURE", 0, 2),
        inRun(100, "SUCCESS", 0, 5),
        inRun(100, "SUCCESS", 3, 6),
      ];
      const failing = { state: "failing", passing: 2, failing: 1, pending: 0 };
      expect(checksOf(jobs)).toEqual(failing);
      expect(checksOf(jobs.toReversed())).toEqual(failing);
      // Also one that was skipped as the run ended.
      expect(checksOf([inRun(100, "FAILURE", 0, 4), inRun(100, "SKIPPED", 4, 4)])).toEqual({
        ...failing,
        passing: 1,
      });
      // Whichever jobs went on, one after another, as late as it began.
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 2),
          inRun(100, "SUCCESS", 1, 4, "lint"),
          inRun(100, "SUCCESS", 4, 7, "docs"),
          inRun(100, "SUCCESS", 7, 9),
        ]),
      ).toEqual({ state: "failing", passing: 3, failing: 1, pending: 0 });
      // One of them still under way.
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 2),
          inRun(100, "", 1, null, "lint"),
          inRun(100, "SUCCESS", 3, 6),
        ]),
      ).toEqual({ state: "failing", passing: 1, failing: 1, pending: 1 });
    });

    test("a run with nothing under way between them has been started again", () => {
      const passing = { state: "passing", passing: 2, failing: 0, pending: 0 };
      const lint = inRun(100, "SUCCESS", 1, 4, "lint");
      expect(checksOf([inRun(100, "FAILURE", 0, 2), lint, inRun(100, "SUCCESS", 5, 6)])).toEqual(
        passing,
      );
      // Another run's job does not fill the time between, nor does a job not started yet.
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 2),
          inRun(101, "SUCCESS", 1, 9, "lint"),
          inRun(100, "SUCCESS", 5, 6),
        ]),
      ).toEqual(passing);
      const queued = { ...inRun(100, "", 0, null, "lint"), status: "QUEUED" };
      expect(
        checksOf([
          inRun(100, "FAILURE", 0, 2),
          { ...queued, startedAt: "0001-01-01T00:00:00Z" },
          inRun(100, "SUCCESS", 5, 6),
        ]),
      ).toEqual({ state: "pending", passing: 1, failing: 0, pending: 1 });
    });

    test("one job still under way counts beside another that has finished", () => {
      const pending = { state: "pending", passing: 1, failing: 0, pending: 1 };
      const queued = {
        ...inRun(100, "", 0, null),
        status: "QUEUED",
        startedAt: "0001-01-01T00:00:00Z",
      };
      for (const job of [inRun(100, "", 0, null), inRun(100, "", 2, null), queued]) {
        expect(checksOf([job, inRun(100, "SUCCESS", 1, 5)])).toEqual(pending);
        expect(checksOf([inRun(100, "SUCCESS", 1, 5), job])).toEqual(pending);
      }
      expect(checksOf([inRun(100, "FAILURE", 0, 4), inRun(100, "", 1, null)])).toEqual({
        state: "failing",
        passing: 0,
        failing: 1,
        pending: 1,
      });
    });

    test("checks whose links name no workflow run are one check, the latest", () => {
      for (const page of ["https://ci.example.com/", "https://ci.example.com/a/b/actions/runs/"]) {
        const at = (id: number, conclusion: string, from: number, to: number) => ({
          ...inRun(id, conclusion, from, to),
          detailsUrl: `${page}${id}/job/1`,
        });
        expect(checksOf([at(100, "FAILURE", 0, 5), at(101, "SUCCESS", 1, 4)]), page).toEqual({
          state: "passing",
          passing: 1,
          failing: 0,
          pending: 0,
        });
      }
    });
  });

  test("a check that cannot be read is not counted", () => {
    expect(
      checksOf([
        run("lint", "COMPLETED", "SUCCESS"),
        run("odd", "COMPLETED", "MAYBE"),
        { __typename: "Deployment", state: "FAILURE" },
        "unit",
        null,
      ]),
    ).toEqual({ state: "passing", passing: 1, failing: 0, pending: 0 });
  });
});

describe("the checks from gh pr checks, told apart by event", () => {
  const entry = (
    name: string,
    event: string,
    bucket: string,
    startedAt = "2026-10-06T10:00:00Z",
    workflow = "CI",
    state = "",
  ) => ({ name, workflow, event, state, bucket, startedAt });

  test("maps each bucket to passing, failing or pending", () => {
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          entry("lint", "pull_request", "pass"),
          entry("docs", "pull_request", "skipping"),
          entry("unit", "pull_request", "fail"),
          entry("e2e", "pull_request", "cancel"),
          entry("deploy", "pull_request", "pending"),
          entry("preview", "", "pass", "2026-10-06T10:00:00Z", ""),
        ]),
      ),
    ).toEqual({ state: "failing", passing: 3, failing: 2, pending: 1 });
  });

  test("a failing push run that finished before the pull request run began still counts as failing", () => {
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          entry("unit", "push", "fail", "2026-10-06T10:00:00Z"),
          entry("unit", "pull_request", "pass", "2026-10-06T10:20:00Z"),
        ]),
      ),
    ).toEqual({ state: "failing", passing: 1, failing: 1, pending: 0 });
  });

  test("two overlapping runs of one event count once, as the latest by startedAt", () => {
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          entry("unit", "pull_request", "fail", "2026-10-06T10:00:00Z"),
          entry("unit", "pull_request", "pass", "2026-10-06T10:01:00Z"),
        ]),
      ),
    ).toEqual({ state: "passing", passing: 1, failing: 0, pending: 0 });
    // Newer listed first still wins.
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          entry("unit", "pull_request", "pass", "2026-10-06T10:01:00Z"),
          entry("unit", "pull_request", "fail", "2026-10-06T10:00:00Z"),
        ]),
      ),
    ).toEqual({ state: "passing", passing: 1, failing: 0, pending: 0 });
    // Same second: listed later wins.
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          entry("unit", "pull_request", "fail", "2026-10-06T10:00:00Z"),
          entry("unit", "pull_request", "pass", "2026-10-06T10:00:00Z"),
        ]),
      ),
    ).toEqual({ state: "passing", passing: 1, failing: 0, pending: 0 });
  });

  test("falls back to state when bucket is absent, skips unreadable entries, and returns null for non-array JSON", () => {
    expect(
      readGhChecksAnswer(
        JSON.stringify([
          { name: "lint", workflow: "CI", event: "pull_request", state: "SUCCESS" },
          { name: "odd", workflow: "CI", event: "pull_request", bucket: "mystery" },
          "not an object",
        ]),
      ),
    ).toEqual({ state: "passing", passing: 1, failing: 0, pending: 0 });
    expect(readGhChecksAnswer("[]")).toEqual({ state: "none", passing: 0, failing: 0, pending: 0 });
    expect(readGhChecksAnswer("{}")).toBeNull();
    expect(readGhChecksAnswer("not json")).toBeNull();
  });
});
