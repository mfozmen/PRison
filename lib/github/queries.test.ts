import { describe, it, expect } from "vitest";
import { searchQuery, parseStuckPrs, parseReviewRequests, parseOrgs, parseReadyPrs, parseRepoSearch, parsePrComments, parseMentions, parseClosedPrs, parseReviewedPrs, PR_COMMENTS_QUERY, REVIEWED_PRS_QUERY, OWN_PRS_BY_ID_QUERY } from "./queries";

describe("searchQuery", () => {
  it("scopes author search to the org", () => {
    expect(searchQuery("author", "org:acme")).toBe("is:open is:pr author:@me org:acme");
  });
  it("scopes review search to the org", () => {
    expect(searchQuery("review", "org:acme")).toBe("is:open is:pr review-requested:@me org:acme");
  });
  it("omits the org scope when no org is given (spans everything)", () => {
    expect(searchQuery("author")).toBe("is:open is:pr author:@me");
    expect(searchQuery("review", "")).toBe("is:open is:pr review-requested:@me");
  });
  it("ready kind emits author:@me (parseReadyPrs filters to CLEAN)", () => {
    expect(searchQuery("ready")).toBe("is:open is:pr author:@me");
  });
  it("ready kind with org appends org scope", () => {
    expect(searchQuery("ready", "org:acme")).toBe("is:open is:pr author:@me org:acme");
  });
  it("scopes author search to a personal user account", () => {
    expect(searchQuery("author", "user:mfozmen")).toBe("is:open is:pr author:@me user:mfozmen");
  });
  it("ready kind with user scope appends user qualifier", () => {
    expect(searchQuery("ready", "user:mfozmen")).toBe("is:open is:pr author:@me user:mfozmen");
  });
  it("closed kind emits is:closed author:@me sorted by recent update, scoped", () => {
    expect(searchQuery("closed", "org:acme")).toBe(
      "is:closed is:pr author:@me org:acme sort:updated-desc",
    );
  });
  it("closed kind without scope spans everything, still sorted", () => {
    expect(searchQuery("closed")).toBe("is:closed is:pr author:@me sort:updated-desc");
  });
});

describe("parseClosedPrs", () => {
  it("maps merged and closed-unmerged PRs, preferring mergedAt for endedAt", () => {
    const raw = {
      search: {
        nodes: [
          {
            id: "1",
            title: "merged one",
            url: "https://github.com/acme/b/pull/1",
            number: 1,
            merged: true,
            mergedAt: "2026-06-25T00:00:00Z",
            closedAt: "2026-06-25T00:00:01Z",
            repository: { nameWithOwner: "acme/b" },
          },
          {
            id: "2",
            title: "closed unmerged",
            url: "https://github.com/acme/b/pull/2",
            number: 2,
            merged: false,
            mergedAt: null,
            closedAt: "2026-06-20T00:00:00Z",
            repository: { nameWithOwner: "acme/b" },
          },
        ],
      },
    };
    expect(parseClosedPrs(raw)).toEqual([
      {
        id: "1",
        title: "merged one",
        url: "https://github.com/acme/b/pull/1",
        number: 1,
        repo: "acme/b",
        merged: true,
        endedAt: "2026-06-25T00:00:00Z",
      },
      {
        id: "2",
        title: "closed unmerged",
        url: "https://github.com/acme/b/pull/2",
        number: 2,
        repo: "acme/b",
        merged: false,
        endedAt: "2026-06-20T00:00:00Z",
      },
    ]);
  });
  it("drops nodes without an id (non-PR search hits)", () => {
    const raw = { search: { nodes: [{}, { title: "no id" }, { id: "3", number: 3 }] } };
    const parsed = parseClosedPrs(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe("3");
  });
  it("returns an empty array when search is missing", () => {
    expect(parseClosedPrs({})).toEqual([]);
  });
});

describe("parseStuckPrs", () => {
  const raw = {
    search: { nodes: [
      { __typename: "PullRequest", id: "1", title: "green", url: "u1", number: 1,
        repository: { nameWithOwner: "acme/a" },
        commits: { nodes: [{ commit: { pushedDate: "2026-06-25T00:00:00Z",
          statusCheckRollup: { contexts: { nodes: [{ conclusion: "SUCCESS" }] } } } }] } },
      { __typename: "PullRequest", id: "2", title: "stuck", url: "u2", number: 2,
        repository: { nameWithOwner: "acme/b" },
        commits: { nodes: [{ commit: { pushedDate: "2026-06-20T00:00:00Z",
          statusCheckRollup: { contexts: { nodes: [
            { conclusion: "FAILURE" }, { conclusion: "FAILURE" }, { status: "IN_PROGRESS" },
          ] } } } }] } },
    ] },
  };
  it("keeps only PRs with failing or pending checks", () => {
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0]).toMatchObject({
      id: "2", title: "stuck", url: "u2", repo: "acme/b", number: 2,
      failingChecks: 2, pendingChecks: 1, stuckSince: "2026-06-20T00:00:00Z",
      failing: [], pending: [], isDraft: false,
    });
  });

  it("falls back to committedDate when pushedDate is absent", () => {
    const rawFallback = {
      search: { nodes: [
        { id: "3", title: "fallback", url: "u3", number: 3,
          repository: { nameWithOwner: "acme/c" },
          commits: { nodes: [{ commit: {
            committedDate: "2026-06-18T00:00:00Z",
            // no pushedDate
            statusCheckRollup: { contexts: { nodes: [{ conclusion: "FAILURE" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawFallback);
    expect(prs).toHaveLength(1);
    expect(prs[0].stuckSince).toBe("2026-06-18T00:00:00Z");
  });

  it("filters out nodes missing an id", () => {
    const rawNoId = {
      search: { nodes: [
        { title: "no-id", url: "u99", number: 99 }, // no id
        { id: "4", title: "with-id", url: "u4", number: 4,
          repository: { nameWithOwner: "acme/d" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-15T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ conclusion: "ERROR" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawNoId);
    expect(prs.every((p) => p.id !== undefined)).toBe(true);
    expect(prs[0].id).toBe("4");
  });

  it("returns [] when search.nodes is absent", () => {
    expect(parseStuckPrs({})).toEqual([]);
    expect(parseStuckPrs({ search: {} })).toEqual([]);
    expect(parseStuckPrs(null)).toEqual([]);
  });

  it("does not count checks with unrecognized status as failing or pending", () => {
    const rawOk = {
      search: { nodes: [
        { id: "5", title: "ok-checks", url: "u5", number: 5,
          repository: { nameWithOwner: "acme/e" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            // All checks are "ok" (SUCCESS, NEUTRAL, SKIPPED, STALE, etc.)
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
              { conclusion: "NEUTRAL" },
              { conclusion: "SKIPPED" },
              { state: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    // parseStuckPrs filters out PRs with 0 failing + 0 pending
    const prs = parseStuckPrs(rawOk);
    expect(prs).toHaveLength(0);
  });

  it("handles missing statusCheckRollup (no checks)", () => {
    const rawNoChecks = {
      search: { nodes: [
        { id: "6", title: "no-checks", url: "u6", number: 6,
          repository: { nameWithOwner: "acme/f" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            // no statusCheckRollup
          } }] } },
      ] },
    };
    // zero checks → both counts 0 → filtered out
    const prs = parseStuckPrs(rawNoChecks);
    expect(prs).toHaveLength(0);
  });

  it("counts ERROR and TIMED_OUT as failing; treats CANCELLED as ok", () => {
    const rawMultiFail = {
      search: { nodes: [
        { id: "7", title: "multi-fail", url: "u7", number: 7,
          repository: { nameWithOwner: "acme/g" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "ERROR" },
              { conclusion: "TIMED_OUT" },
              { conclusion: "CANCELLED" },
              { status: "QUEUED" },
              { status: "EXPECTED" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawMultiFail);
    expect(prs).toHaveLength(1);
    expect(prs[0].failingChecks).toBe(2);
    expect(prs[0].pendingChecks).toBe(2);
  });

  it("classify treats a context with no known field as ok (covers ?? '' fallback)", () => {
    // A context object with none of conclusion/status/state defined → v="" → classify returns "ok"
    // Include one failing check so the PR isn't filtered out; the empty-context check should be ok.
    const rawEmptyCtx = {
      search: { nodes: [
        { id: "8", title: "empty-ctx", url: "u8", number: 8,
          repository: { nameWithOwner: "acme/h" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-09T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "FAILURE" }, // one failing so PR appears
              {},                        // empty context → v="" → "ok" (covers ?? "" branch)
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawEmptyCtx);
    expect(prs).toHaveLength(1);
    expect(prs[0].failingChecks).toBe(1);
    expect(prs[0].pendingChecks).toBe(0);
  });

  it("uses '' for stuckSince when both pushedDate and committedDate are absent", () => {
    const rawNoDates = {
      search: { nodes: [
        { id: "13", title: "no-dates", url: "u13", number: 13,
          repository: { nameWithOwner: "acme/i" },
          commits: { nodes: [{ commit: {
            // no pushedDate, no committedDate
            statusCheckRollup: { contexts: { nodes: [{ conclusion: "FAILURE" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawNoDates);
    expect(prs).toHaveLength(1);
    expect(prs[0].stuckSince).toBe("");
  });

  it("uses '' for stuckSince when commits is absent (covers ?? {} fallback on commit)", () => {
    // No commits → commit = {} → ctxs = [] → failingChecks=0 → filtered out
    // But the ?? {} branch on line 61 is evaluated during map before the final filter.
    const rawNoCommits = {
      search: { nodes: [
        { id: "14", title: "no-commits", url: "u14", number: 14,
          repository: { nameWithOwner: "acme/j" },
          // no commits field at all
        },
        // Need at least one PR to appear so the test is meaningful
        { id: "15", title: "fail", url: "u15", number: 15,
          repository: { nameWithOwner: "acme/k" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-08T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ conclusion: "FAILURE" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawNoCommits);
    // node 14 has no commits → no checks → filtered; node 15 appears
    expect(prs).toHaveLength(1);
    expect(prs[0].id).toBe("15");
  });

  it("uses '' for repo when repository is null (transferred/deleted repo)", () => {
    const rawNullRepo = {
      search: { nodes: [
        { id: "16", title: "null-repo", url: "u16", number: 16,
          repository: null,
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-09T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ conclusion: "FAILURE" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawNullRepo);
    expect(prs).toHaveLength(1);
    expect(prs[0].repo).toBe("");
  });

  it("isDraft is true for a draft PR, false for a non-draft, and false when absent", () => {
    const rawDraft = {
      search: { nodes: [
        { id: "20", title: "draft-pr", url: "u20", number: 20, isDraft: true,
          repository: { nameWithOwner: "acme/z" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ name: "lint", status: "IN_PROGRESS", conclusion: null }] } },
          } }] } },
        { id: "21", title: "non-draft-pr", url: "u21", number: 21, isDraft: false,
          repository: { nameWithOwner: "acme/z" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ name: "lint", conclusion: "FAILURE" }] } },
          } }] } },
        { id: "22", title: "absent-draft", url: "u22", number: 22,
          // no isDraft field
          repository: { nameWithOwner: "acme/z" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [{ name: "lint", conclusion: "FAILURE" }] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawDraft);
    expect(prs).toHaveLength(3);
    const draft = prs.find((p) => p.id === "20")!;
    const nonDraft = prs.find((p) => p.id === "21")!;
    const absentDraft = prs.find((p) => p.id === "22")!;
    expect(draft.isDraft).toBe(true);
    expect(nonDraft.isDraft).toBe(false);
    expect(absentDraft.isDraft).toBe(false);
  });

  it("collects CheckRun names into failing/pending arrays, skips unnamed", () => {
    const rawNames = {
      search: { nodes: [
        { id: "30", title: "named-checks", url: "u30", number: 30,
          repository: { nameWithOwner: "acme/n" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "build", conclusion: "FAILURE" },       // CheckRun: failing, named
              { name: "lint", conclusion: "FAILURE" },        // CheckRun: failing, named
              { name: "deploy", status: "IN_PROGRESS" },      // CheckRun: pending, named
              { conclusion: "FAILURE" },                       // CheckRun: no name → counted but not named
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawNames);
    expect(prs).toHaveLength(1);
    expect(prs[0].failing).toEqual(["build", "lint"]);
    expect(prs[0].pending).toEqual(["deploy"]);
    // failingChecks counts ALL failing (including unnamed), pending counts ALL pending
    expect(prs[0].failingChecks).toBe(3); // build + lint + unnamed
    expect(prs[0].pendingChecks).toBe(1); // deploy
  });

  it("all-named fixture: correct failing and pending arrays", () => {
    const rawAllNamed = {
      search: { nodes: [
        { id: "32", title: "all-named", url: "u32", number: 32,
          repository: { nameWithOwner: "acme/n" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "build", conclusion: "FAILURE" },
              { name: "ci/test", conclusion: "FAILURE" },
              { name: "deploy", status: "QUEUED" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawAllNamed);
    expect(prs).toHaveLength(1);
    expect(prs[0].failing).toEqual(["build", "ci/test"]);
    expect(prs[0].pending).toEqual(["deploy"]);
  });

  it("collects StatusContext names via context field into pending array", () => {
    const rawStatus = {
      search: { nodes: [
        { id: "31", title: "status-ctx", url: "u31", number: 31,
          repository: { nameWithOwner: "acme/s" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-10T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { context: "ci/checks", state: "PENDING" },       // StatusContext: pending, named
              { context: "ci/lint", state: "FAILURE" },         // StatusContext: failing, named
              { state: "PENDING" },                              // StatusContext: no context → counted but not named
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawStatus);
    expect(prs).toHaveLength(1);
    expect(prs[0].pending).toContain("ci/checks");
    expect(prs[0].failing).toContain("ci/lint");
    // failingChecks and pendingChecks count ALL (including unnamed)
    expect(prs[0].failingChecks).toBe(1); // ci/lint only
    expect(prs[0].pendingChecks).toBe(2); // ci/checks + unnamed
  });

  it("dedup: CANCELLED + SUCCESS on same name → not failing, not pending", () => {
    const raw = {
      search: { nodes: [
        { id: "50", title: "relinted", url: "u50", number: 50,
          repository: { nameWithOwner: "acme/x" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "pr-linter", conclusion: "CANCELLED" },
              { name: "pr-linter", conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(0); // PR filtered out: 0 failing + 0 pending
  });

  it("dedup: single FAILURE run → failing", () => {
    const raw = {
      search: { nodes: [
        { id: "51", title: "smoke-fail", url: "u51", number: 51,
          repository: { nameWithOwner: "acme/x" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "qa/smoke", conclusion: "FAILURE" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0].failing).toContain("qa/smoke");
    expect(prs[0].failingChecks).toBe(1);
  });

  it("dedup: FAILURE + SUCCESS on same name → still failing (real failure wins)", () => {
    const raw = {
      search: { nodes: [
        { id: "52", title: "flaky", url: "u52", number: 52,
          repository: { nameWithOwner: "acme/x" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "build", conclusion: "FAILURE" },
              { name: "build", conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0].failing).toContain("build");
    expect(prs[0].failingChecks).toBe(1);
  });

  it("dedup: PENDING + SUCCESS on same name → pending", () => {
    const raw = {
      search: { nodes: [
        { id: "53", title: "running", url: "u53", number: 53,
          repository: { nameWithOwner: "acme/x" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "ci/test", status: "IN_PROGRESS" },
              { name: "ci/test", conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0].pending).toContain("ci/test");
    expect(prs[0].pendingChecks).toBe(1);
    expect(prs[0].failingChecks).toBe(0);
  });

  // A re-run leaves the failed attempt in the rollup next to the green one.
  // Same name AND same workflow is what makes them the same check.
  const rerun = (
    runs: { conclusion?: string; status?: string; completedAt?: string; workflow?: string }[],
  ) => ({
    search: { nodes: [
      { id: "60", title: "re-run", url: "u60", number: 60,
        repository: { nameWithOwner: "acme/x" },
        commits: { nodes: [{ commit: {
          pushedDate: "2026-06-25T00:00:00Z",
          statusCheckRollup: { contexts: { nodes: runs.map((r) => ({
            name: "build",
            conclusion: r.conclusion,
            status: r.status,
            completedAt: r.completedAt,
            checkSuite: r.workflow ? { workflowRun: { workflow: { name: r.workflow } } } : undefined,
          })) } },
        } }] } },
    ] },
  });

  it("re-run to green clears the check instead of staying red forever", () => {
    const prs = parseStuckPrs(rerun([
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:33Z", workflow: "CI" },
    ]));
    // Nothing failing and nothing pending, so the PR leaves the stuck list —
    // which is the half of this bug that kept it out of Ready to merge.
    expect(prs).toHaveLength(0);
  });

  it("survives two failed attempts sharing one completedAt", () => {
    // The shape this bug was reported from: a workflow triggered twice, both
    // attempts failing in the same second, then a re-run four seconds later.
    const prs = parseStuckPrs(rerun([
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:33Z", workflow: "CI" },
    ]));
    expect(prs).toHaveLength(0);
  });

  it("a re-run that goes red reports the failure", () => {
    const prs = parseStuckPrs(rerun([
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:33Z", workflow: "CI" },
    ]));
    expect(prs[0].failing).toContain("build");
  });

  it("an older failed attempt listed after the green one still loses", () => {
    // Rollup order is not chronological order; completedAt decides.
    const prs = parseStuckPrs(rerun([
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:33Z", workflow: "CI" },
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
    ]));
    expect(prs).toHaveLength(0);
  });

  it("two workflows sharing a name are not re-runs — the failure still wins", () => {
    // Both are required; collapsing them to the newest would hide a red check.
    const prs = parseStuckPrs(rerun([
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:33Z", workflow: "Release" },
    ]));
    expect(prs[0].failing).toContain("build");
  });

  it("a run still in flight outranks a finished one, listed either way", () => {
    // No completedAt means it is the current attempt.
    const after = parseStuckPrs(rerun([
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
      { status: "IN_PROGRESS", workflow: "CI" },
    ]));
    expect(after[0].pending).toContain("build");

    const before = parseStuckPrs(rerun([
      { status: "IN_PROGRESS", workflow: "CI" },
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:29Z", workflow: "CI" },
    ]));
    expect(before[0].pending).toContain("build");
  });

  it("keeps worst-wins when the runs report no workflow to group them by", () => {
    // A status context, or a check from an app that reports no workflow: we
    // cannot prove these are the same check, so nothing is discarded.
    const prs = parseStuckPrs(rerun([
      { conclusion: "FAILURE", completedAt: "2026-06-25T12:01:29Z" },
      { conclusion: "SUCCESS", completedAt: "2026-06-25T12:01:33Z" },
    ]));
    expect(prs[0].failing).toContain("build");
  });

  it("dedup: counts match the deduped arrays for all-named fixture", () => {
    const raw = {
      search: { nodes: [
        { id: "54", title: "mixed", url: "u54", number: 54,
          repository: { nameWithOwner: "acme/x" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "pr-linter", conclusion: "CANCELLED" },
              { name: "pr-linter", conclusion: "SUCCESS" }, // deduped to ok
              { name: "build", conclusion: "FAILURE" },     // failing
              { name: "ci/test", status: "QUEUED" },       // pending
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0].failing).toEqual(["build"]);
    expect(prs[0].pending).toEqual(["ci/test"]);
    expect(prs[0].failingChecks).toBe(prs[0].failing.length); // 1
    expect(prs[0].pendingChecks).toBe(prs[0].pending.length); // 1
  });

  it("BLOCKED mergeStateStatus with no failing/pending → included with blocked:true", () => {
    const rawBlocked = {
      search: { nodes: [
        { id: "60", title: "blocked-pr", url: "u60", number: 60,
          mergeStateStatus: "BLOCKED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlocked);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].mergeState).toBe("BLOCKED");
    expect(prs[0].failingChecks).toBe(0);
    expect(prs[0].pendingChecks).toBe(0);
  });

  it("CLEAN mergeStateStatus with no failing/pending → excluded (not blocked)", () => {
    const rawClean = {
      search: { nodes: [
        { id: "61", title: "clean-pr", url: "u61", number: 61,
          mergeStateStatus: "CLEAN",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawClean);
    expect(prs).toHaveLength(0);
  });

  it("a green CLEAN draft is kept — the ready list drops drafts, so nothing else would show it", () => {
    const rawCleanDraft = {
      search: { nodes: [
        { id: "63", title: "clean-draft", url: "u63", number: 63, isDraft: true,
          mergeStateStatus: "CLEAN",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawCleanDraft);
    expect(prs.map((p) => p.id)).toEqual(["63"]);
    expect(prs[0].isDraft).toBe(true);
  });

  it("BEHIND mergeStateStatus with no failing/pending → NOT in stuck (BEHIND moved to ready)", () => {
    const rawBehind = {
      search: { nodes: [
        { id: "62", title: "behind-pr", url: "u62", number: 62,
          mergeStateStatus: "BEHIND",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBehind);
    expect(prs).toHaveLength(0);
  });

  it("DIRTY mergeStateStatus with no failing/pending → included with blocked:true, mergeState DIRTY", () => {
    const rawDirty = {
      search: { nodes: [
        { id: "64", title: "dirty-pr", url: "u64", number: 64,
          mergeStateStatus: "DIRTY",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawDirty);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].mergeState).toBe("DIRTY");
  });

  it("BEHIND PR with all-green checks is NOT in stuck (BEHIND moved to ready)", () => {
    const rawBehindGreen = {
      search: { nodes: [
        { id: "65", title: "behind-all-green", url: "u65", number: 65,
          mergeStateStatus: "BEHIND",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "build", conclusion: "SUCCESS" },
              { name: "ci/test", conclusion: "SUCCESS" },
              { name: "lint", conclusion: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBehindGreen);
    expect(prs).toHaveLength(0);
  });

  it("failing checks + BLOCKED mergeStateStatus → included with blocked:true", () => {
    const rawFailingBlocked = {
      search: { nodes: [
        { id: "63", title: "failing-blocked", url: "u63", number: 63,
          mergeStateStatus: "BLOCKED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "ci/test", conclusion: "FAILURE" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawFailingBlocked);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].failingChecks).toBe(1);
  });

  it("checkNames includes all named checks regardless of state; excludes unnamed", () => {
    const rawCheckNames = {
      search: { nodes: [
        { id: "70", title: "check-names", url: "u70", number: 70,
          repository: { nameWithOwner: "acme/cn" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { contexts: { nodes: [
              { name: "build", conclusion: "SUCCESS" },    // passing
              { name: "qa/smoke", conclusion: "FAILURE" }, // failing
              { name: "deploy", status: "IN_PROGRESS" },   // pending
              { conclusion: "FAILURE" },                   // unnamed → NOT in checkNames
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawCheckNames);
    expect(prs).toHaveLength(1);
    const { checkNames } = prs[0];
    expect(checkNames).toContain("build");
    expect(checkNames).toContain("qa/smoke");
    expect(checkNames).toContain("deploy");
    // unnamed checks (no name/context field) must not appear
    expect(checkNames.every((n) => n !== undefined && n !== null && n !== "")).toBe(true);
    expect(checkNames).toHaveLength(3);
  });

  it("BLOCKED + SUCCESS rollupState + APPROVED → in stuck with readyViaBlocked:true (client-side arbitration)", () => {
    // parseStuckPrs keeps ALL BLOCKED PRs; the Dashboard filters by awaitingChecks.
    const rawBlockedReady = {
      search: { nodes: [
        { id: "80", title: "blocked-ready", url: "u80", number: 80,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlockedReady);
    expect(prs).toHaveLength(1);
    expect(prs[0].readyViaBlocked).toBe(true);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].failingChecks).toBe(0);
    expect(prs[0].pendingChecks).toBe(0);
  });

  // The case that made the board lie: a PR approved, every required check
  // green, and BLOCKED purely because two conversations were still open under
  // "require conversation resolution". Without counting the threads the only
  // story left was "a required check we cannot see", which was wrong and sent
  // the reader to a checks tab where everything passed.
  it("BLOCKED + SUCCESS + APPROVED but conversations open → not ready, and counted", () => {
    const raw = {
      search: { nodes: [
        { id: "85", title: "threads-open", url: "u85", number: 85,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          reviewThreads: { nodes: [{ isResolved: false }, { isResolved: true }, { isResolved: false }] },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs).toHaveLength(1);
    expect(prs[0].unresolvedThreads).toBe(2);
    expect(prs[0].readyViaBlocked).toBe(false);
    expect(prs[0].blocked).toBe(true);
  });

  it("every thread resolved leaves the PR ready, and the count at zero", () => {
    const raw = {
      search: { nodes: [
        { id: "86", title: "threads-closed", url: "u86", number: 86,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          reviewThreads: { nodes: [{ isResolved: true }] },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs[0].unresolvedThreads).toBe(0);
    expect(prs[0].readyViaBlocked).toBe(true);
  });

  // A PR from before this field existed, or one GitHub answers without it.
  it("treats a missing reviewThreads connection as no open conversations", () => {
    const raw = {
      search: { nodes: [
        { id: "87", title: "no-threads-field", url: "u87", number: 87,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(raw);
    expect(prs[0].unresolvedThreads).toBe(0);
    expect(prs[0].readyViaBlocked).toBe(true);
  });

  it("BLOCKED + FAILURE rollupState + APPROVED → in stuck (failing check)", () => {
    const rawBlockedFail = {
      search: { nodes: [
        { id: "81", title: "blocked-fail", url: "u81", number: 81,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "FAILURE", contexts: { nodes: [
              { name: "ci/test", conclusion: "FAILURE" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlockedFail);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].failingChecks).toBe(1);
  });

  it("BLOCKED + PENDING rollupState + CHANGES_REQUESTED → in stuck (pending check)", () => {
    const rawBlockedPending = {
      search: { nodes: [
        { id: "82", title: "blocked-pending", url: "u82", number: 82,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "CHANGES_REQUESTED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "PENDING", contexts: { nodes: [
              { name: "ci/build", status: "IN_PROGRESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlockedPending);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].pendingChecks).toBe(1);
  });

  it("BLOCKED + SUCCESS rollupState + CHANGES_REQUESTED → in stuck (review gate: not approved)", () => {
    // Isolates the reviewDecision half of isReadyViaBlocked: SUCCESS rollup with
    // no failing/pending checks, but review is NOT approved → stays blocked/stuck.
    const rawBlockedUnapproved = {
      search: { nodes: [
        { id: "83", title: "blocked-unapproved", url: "u83", number: 83,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "CHANGES_REQUESTED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlockedUnapproved);
    expect(prs).toHaveLength(1);
    expect(prs[0].blocked).toBe(true);
  });

  it("BLOCKED+APPROVED+SUCCESS with rollup contexts → readyViaBlocked:true, blocked:true, checkNames populated", () => {
    // This is the "genuinely awaiting" case: tracked checks qa/smoke and Automation Result
    // are present in the rollup, so awaitingChecks returns [] → Dashboard routes to ready.
    // parseStuckPrs keeps it regardless; the Dashboard performs client-side arbitration.
    const rawBlockedWithContexts = {
      search: { nodes: [
        { id: "90", title: "blocked-with-contexts", url: "u90", number: 90,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/b" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [
              { name: "qa/smoke", conclusion: "SUCCESS" },
              { context: "Automation Result", state: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawBlockedWithContexts);
    expect(prs).toHaveLength(1);
    expect(prs[0].readyViaBlocked).toBe(true);
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].failingChecks).toBe(0);
    expect(prs[0].pendingChecks).toBe(0);
    expect(prs[0].checkNames).toContain("qa/smoke");
    expect(prs[0].checkNames).toContain("Automation Result");
  });

  it("BLOCKED + APPROVED + FAILURE rollupState from a stale superseded run → readyViaBlocked:true", () => {
    // Real-world case: pr-linter ran, was CANCELLED (superseded), then re-ran twice
    // to SUCCESS under the same name. GitHub's UI groups by name and shows "all
    // checks passed", but statusCheckRollup.state is FAILURE because it counts the
    // stale CANCELLED run. Our per-name grouping ignores the superseded run, so the
    // PR is genuinely ready-via-blocked, not stuck.
    const rawStaleRun = {
      search: { nodes: [
        { id: "91", title: "blocked-stale-run", url: "u91", number: 91,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "APPROVED",
          repository: { nameWithOwner: "acme/api" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "FAILURE", contexts: { nodes: [
              { name: "pr-linter", conclusion: "CANCELLED" },
              { name: "pr-linter", conclusion: "SUCCESS" },
              { name: "pr-linter", conclusion: "SUCCESS" },
              { name: "build", conclusion: "SUCCESS" },
              { context: "qa/smoke", state: "SUCCESS" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawStaleRun);
    expect(prs).toHaveLength(1);
    expect(prs[0].readyViaBlocked).toBe(true);
    expect(prs[0].failingChecks).toBe(0);
    expect(prs[0].pendingChecks).toBe(0);
  });

  it("BLOCKED + REVIEW_REQUIRED + all-green rollup → carries reviewDecision", () => {
    // Real-world case: every check is SUCCESS/SKIPPED and the rollup state is
    // SUCCESS, but the PR is BLOCKED waiting on a code-owner review. Without
    // reviewDecision the card mislabels this as "pending CI"; parse must keep it
    // so the UI can say "Review required".
    const rawReviewRequired = {
      search: { nodes: [
        { id: "92", title: "blocked-review-required", url: "u92", number: 92,
          mergeStateStatus: "BLOCKED",
          reviewDecision: "REVIEW_REQUIRED",
          repository: { nameWithOwner: "acme/api" },
          commits: { nodes: [{ commit: {
            pushedDate: "2026-06-25T00:00:00Z",
            statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [
              { name: "build", conclusion: "SUCCESS" },
              { name: "pr-linter", conclusion: "SUCCESS" },
              { name: "call-security-review / security-review", conclusion: "SKIPPED" },
            ] } },
          } }] } },
      ] },
    };
    const prs = parseStuckPrs(rawReviewRequired);
    expect(prs).toHaveLength(1);
    expect(prs[0].reviewDecision).toBe("REVIEW_REQUIRED");
    expect(prs[0].blocked).toBe(true);
    expect(prs[0].readyViaBlocked).toBe(false);
    expect(prs[0].failingChecks).toBe(0);
    expect(prs[0].pendingChecks).toBe(0);
  });
});

describe("parseReviewRequests", () => {
  const raw = {
    search: { nodes: [
      { id: "9", title: "needs me", url: "u9", number: 9,
        updatedAt: "2026-06-24T00:00:00Z",
        repository: { nameWithOwner: "acme/c" },
        author: { login: "alice" },
        timelineItems: { nodes: [
          { requestedReviewer: { login: "me" }, createdAt: "2026-06-22T00:00:00Z" },
          { requestedReviewer: { login: "bob" }, createdAt: "2026-06-23T00:00:00Z" },
        ] } },
    ] },
  };
  it("uses the createdAt of my review request", () => {
    const reqs = parseReviewRequests(raw, "me");
    expect(reqs[0]).toMatchObject({
      id: "9", author: "alice", repo: "acme/c", requestedAt: "2026-06-22T00:00:00Z",
    });
  });

  it("uses the LATEST review request when I was re-requested", () => {
    const reRequested = {
      search: { nodes: [
        { id: "11", title: "re-requested", url: "u11", number: 11,
          updatedAt: "2026-07-06T00:00:00Z",
          repository: { nameWithOwner: "acme/e" },
          author: { login: "bob" },
          timelineItems: { nodes: [
            { requestedReviewer: { login: "me" }, createdAt: "2026-06-30T00:00:00Z" },
            { requestedReviewer: { login: "me" }, createdAt: "2026-07-06T13:04:00Z" },
          ] } },
      ] },
    };
    expect(parseReviewRequests(reRequested, "me")[0].requestedAt).toBe("2026-07-06T13:04:00Z");
    expect(parseReviewRequests(reRequested, "me")[0].requestedDirectly).toBe(true);
  });

  it("falls back to updatedAt when viewerLogin has no matching timeline event", () => {
    const rawNoMatch = {
      search: { nodes: [
        { id: "10", title: "no-match", url: "u10", number: 10,
          updatedAt: "2026-06-21T00:00:00Z",
          repository: { nameWithOwner: "acme/d" },
          author: { login: "carol" },
          timelineItems: { nodes: [
            { requestedReviewer: { login: "bob" }, createdAt: "2026-06-20T00:00:00Z" },
          ] } },
      ] },
    };
    const reqs = parseReviewRequests(rawNoMatch, "me");
    expect(reqs[0].requestedAt).toBe("2026-06-21T00:00:00Z");
    // And says so: updatedAt dates the PR, not the request.
    expect(reqs[0].requestedDirectly).toBe(false);
  });

  it("returns [] when search.nodes is absent", () => {
    expect(parseReviewRequests({}, "me")).toEqual([]);
    expect(parseReviewRequests({ search: {} }, "me")).toEqual([]);
    expect(parseReviewRequests(null, "me")).toEqual([]);
  });

  it("falls back to 'unknown' when author is missing", () => {
    const rawNoAuthor = {
      search: { nodes: [
        { id: "11", title: "anon", url: "u11", number: 11,
          updatedAt: "2026-06-19T00:00:00Z",
          repository: { nameWithOwner: "acme/e" },
          // no author
          timelineItems: { nodes: [] } },
      ] },
    };
    const reqs = parseReviewRequests(rawNoAuthor, "me");
    expect(reqs[0].author).toBe("unknown");
  });

  it("handles missing timelineItems (no nodes)", () => {
    const rawNoTimeline = {
      search: { nodes: [
        { id: "12", title: "no-timeline", url: "u12", number: 12,
          updatedAt: "2026-06-18T00:00:00Z",
          repository: { nameWithOwner: "acme/f" },
          author: { login: "dave" },
          // no timelineItems
        },
      ] },
    };
    const reqs = parseReviewRequests(rawNoTimeline, "me");
    expect(reqs[0].author).toBe("dave");
    expect(reqs[0].requestedAt).toBe("2026-06-18T00:00:00Z");
  });

  it("uses '' for requestedAt when both mine.createdAt and updatedAt are absent", () => {
    // No matching timeline event AND no updatedAt → requestedAt = "" (covers ?? "" on line 91)
    const rawNoDates = {
      search: { nodes: [
        { id: "16", title: "no-dates", url: "u16", number: 16,
          // no updatedAt
          repository: { nameWithOwner: "acme/g" },
          author: { login: "eve" },
          timelineItems: { nodes: [
            { requestedReviewer: { login: "bob" }, createdAt: "2026-06-17T00:00:00Z" },
          ] },
        },
      ] },
    };
    const reqs = parseReviewRequests(rawNoDates, "me"); // "me" not in timeline
    expect(reqs[0].requestedAt).toBe(""); // mine=undefined, updatedAt=undefined → ""
  });

  it("uses '' for repo when repository is null (transferred/deleted repo)", () => {
    const rawNullRepo = {
      search: { nodes: [
        { id: "17", title: "null-repo", url: "u17", number: 17,
          updatedAt: "2026-06-19T00:00:00Z",
          repository: null,
          author: { login: "carol" },
          timelineItems: { nodes: [] },
        },
      ] },
    };
    const reqs = parseReviewRequests(rawNullRepo, "me");
    expect(reqs).toHaveLength(1);
    expect(reqs[0].repo).toBe("");
  });

  it("isDraft is true for a draft PR, false for a non-draft, and false when absent", () => {
    const rawDraft = {
      search: { nodes: [
        { id: "40", title: "draft-rr", url: "u40", number: 40, isDraft: true,
          updatedAt: "2026-06-24T00:00:00Z",
          repository: { nameWithOwner: "acme/r" },
          author: { login: "alice" },
          timelineItems: { nodes: [] } },
        { id: "41", title: "non-draft-rr", url: "u41", number: 41, isDraft: false,
          updatedAt: "2026-06-24T00:00:00Z",
          repository: { nameWithOwner: "acme/r" },
          author: { login: "alice" },
          timelineItems: { nodes: [] } },
        { id: "42", title: "absent-draft-rr", url: "u42", number: 42,
          // no isDraft field
          updatedAt: "2026-06-24T00:00:00Z",
          repository: { nameWithOwner: "acme/r" },
          author: { login: "alice" },
          timelineItems: { nodes: [] } },
      ] },
    };
    const reqs = parseReviewRequests(rawDraft, "me");
    expect(reqs).toHaveLength(3);
    const draft = reqs.find((r) => r.id === "40")!;
    const nonDraft = reqs.find((r) => r.id === "41")!;
    const absentDraft = reqs.find((r) => r.id === "42")!;
    expect(draft.isDraft).toBe(true);
    expect(nonDraft.isDraft).toBe(false);
    expect(absentDraft.isDraft).toBe(false);
  });

  it("carries the diff size when GitHub sent it, and leaves it out when not", () => {
    const sized = {
      search: { nodes: [
        { id: "50", title: "sized", url: "u50", number: 50, updatedAt: "2026-06-24T00:00:00Z",
          repository: { nameWithOwner: "acme/r" }, author: { login: "alice" }, timelineItems: { nodes: [] },
          additions: 12, deletions: 3, changedFiles: 2 },
      ] },
    };
    expect(parseReviewRequests(sized, "me")[0]).toMatchObject({ additions: 12, deletions: 3, changedFiles: 2 });
    expect(parseReviewRequests(raw, "me")[0]).not.toHaveProperty("additions");
  });
});

describe("parseReadyPrs", () => {
  function makePr(overrides: Record<string, unknown> = {}) {
    return {
      id: "pr1",
      title: "My PR",
      url: "https://github.com/acme/repo/pull/1",
      number: 1,
      isDraft: false,
      updatedAt: "2026-06-20T00:00:00Z",
      reviewDecision: "APPROVED",
      mergeStateStatus: "CLEAN",
      repository: { nameWithOwner: "acme/repo" },
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
      } }] },
      ...overrides,
    };
  }

  it("keeps APPROVED + CLEAN + not-draft; readySince comes from pushedDate", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr()] } });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "pr1", title: "My PR", number: 1, repo: "acme/repo",
      readySince: "2026-06-25T00:00:00Z",
    });
  });

  it("lists who approves now, from each reviewer's latest review", () => {
    const [pr] = parseReadyPrs({ search: { nodes: [makePr({
      latestReviews: { nodes: [
        { state: "APPROVED", author: { login: "alice" } },
        { state: "COMMENTED", author: { login: "bob" } },
        { state: "APPROVED", author: null },
      ] },
    })] } });
    expect(pr.approvedBy).toEqual(["alice"]);
  });

  it("has an empty approver list when nobody approved", () => {
    expect(parseReadyPrs({ search: { nodes: [makePr()] } })[0].approvedBy).toEqual([]);
  });

  it("skips null review nodes, as a partial GraphQL response can carry", () => {
    const [pr] = parseReadyPrs({ search: { nodes: [makePr({
      latestReviews: { nodes: [null, { state: "APPROVED", author: { login: "bob" } }] },
    })] } });
    expect(pr.approvedBy).toEqual(["bob"]);
  });

  // An approval later dismissed, or followed by a change request, is no
  // longer an approval: latestReviews holds each reviewer's newest review.
  it("does not count a dismissed approval", () => {
    const [pr] = parseReadyPrs({ search: { nodes: [makePr({
      latestReviews: { nodes: [{ state: "DISMISSED", author: { login: "carol" } }] },
    })] } });
    expect(pr.approvedBy).toEqual([]);
  });

  it("CLEAN PR has needsUpdate: false", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr()] } });
    expect(result).toHaveLength(1);
    expect(result[0].needsUpdate).toBe(false);
  });

  it("BEHIND PR is included as ready with needsUpdate: true", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr({ mergeStateStatus: "BEHIND" })] } });
    expect(result).toHaveLength(1);
    expect(result[0].needsUpdate).toBe(true);
  });

  // mergeStateStatus is one value with a priority order, and BEHIND outranks
  // UNSTABLE: an out-of-date PR reports BEHIND even while a check is red or
  // still running. Reading BEHIND on its own as "mergeable once updated" put
  // those in ready while the rollup also put them in stuck — the same PR in
  // both lists at once.
  const behindWithChecks = (checkState: string) => ({
    mergeStateStatus: "BEHIND",
    commits: { nodes: [{ commit: {
      pushedDate: "2026-06-25T00:00:00Z",
      committedDate: "2026-06-24T00:00:00Z",
      statusCheckRollup: { contexts: { nodes: [{ name: "ci", status: checkState }] } },
    } }] },
  });

  it.each([
    ["a check still running", "IN_PROGRESS"],
    ["a queued check", "QUEUED"],
  ])("excludes a BEHIND PR with %s — it is stuck, not ready", (_label, state) => {
    const result = parseReadyPrs({ search: { nodes: [makePr(behindWithChecks(state))] } });
    expect(result).toHaveLength(0);
  });

  it("excludes a BEHIND PR with a failing check", () => {
    const pr = makePr({
      mergeStateStatus: "BEHIND",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { contexts: { nodes: [{ name: "ci", conclusion: "FAILURE" }] } },
      } }] },
    });
    expect(parseReadyPrs({ search: { nodes: [pr] } })).toHaveLength(0);
  });

  it("keeps a BEHIND PR whose checks are all green", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr(behindWithChecks("SUCCESS"))] } });
    expect(result).toHaveLength(1);
    expect(result[0].needsUpdate).toBe(true);
  });

  it("puts a BEHIND PR with a pending check in exactly one list", () => {
    // The bug as it was seen: one PR, both lists, at the same time.
    const raw = { search: { nodes: [makePr(behindWithChecks("IN_PROGRESS"))] } };
    const inReady = parseReadyPrs(raw).map((pr) => pr.id);
    const inStuck = parseStuckPrs(raw).map((pr) => pr.id);
    expect(inReady.filter((id) => inStuck.includes(id))).toEqual([]);
    expect(inStuck).toEqual(["pr1"]);
  });

  it("BLOCKED + no rollupState + APPROVED → excluded from ready (rollupState must be SUCCESS)", () => {
    // Without statusCheckRollup.state === "SUCCESS", a BLOCKED PR does not qualify
    // as ready-via-blocked even when approved. This covers the absent-rollup case.
    const pr = makePr({ mergeStateStatus: "BLOCKED" });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(0);
  });

  it("BLOCKED + SUCCESS rollupState + APPROVED → included as ready with needsUpdate:true", () => {
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS" },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(1);
    expect(result[0].needsUpdate).toBe(true);
  });

  it("BLOCKED + FAILURE rollupState + APPROVED → excluded from ready", () => {
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "FAILURE" },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(0);
  });

  it("BLOCKED + APPROVED + FAILURE rollupState from a stale superseded run → included as ready", () => {
    // FAILURE rollup state, but the only non-success run (pr-linter CANCELLED) is
    // superseded by later SUCCESS runs under the same name. Per-name grouping is
    // all-clear, so the PR is ready-via-blocked (needsUpdate) — not stuck.
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "FAILURE", contexts: { nodes: [
          { name: "pr-linter", conclusion: "CANCELLED" },
          { name: "pr-linter", conclusion: "SUCCESS" },
          { name: "pr-linter", conclusion: "SUCCESS" },
          { name: "build", conclusion: "SUCCESS" },
        ] } },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(1);
    expect(result[0].needsUpdate).toBe(true);
    expect(result[0].viaBlocked).toBe(true);
  });

  it("tolerates a CLEAN PR with no commits/repository: empty repo, empty readySince from updatedAt fallback chain", () => {
    const pr = makePr({ commits: undefined, repository: undefined, updatedAt: undefined });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(1);
    expect(result[0].repo).toBe("");
    expect(result[0].readySince).toBe("");
    expect(result[0].checkNames).toEqual([]);
  });

  it("falls back to updatedAt for readySince when the commit has no pushedDate/committedDate", () => {
    const pr = makePr({ commits: { nodes: [{ commit: {} }] } });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result[0].readySince).toBe("2026-06-20T00:00:00Z");
  });

  it("treats a CheckRun with an empty-string name as unnamed (excluded from checkNames)", () => {
    const pr = makePr({
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [
          { name: "", status: "COMPLETED", conclusion: "SUCCESS" },
          { name: "build", status: "COMPLETED", conclusion: "SUCCESS" },
        ] } },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result[0].checkNames).toEqual(["build"]);
  });

  it("BLOCKED + PENDING rollupState + CHANGES_REQUESTED → excluded from ready", () => {
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      reviewDecision: "CHANGES_REQUESTED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "PENDING" },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(0);
  });

  it("BLOCKED + SUCCESS rollupState + CHANGES_REQUESTED → excluded from ready (review gate: not approved)", () => {
    // Isolates the reviewDecision half of isReadyViaBlocked: green rollup but the
    // review is NOT approved → must not slip into ready via the BLOCKED path.
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      reviewDecision: "CHANGES_REQUESTED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS" },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(0);
  });

  it("BLOCKED + SUCCESS rollupState + APPROVED + draft → excluded (drafts always excluded)", () => {
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      isDraft: true,
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS" },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(0);
  });

  it.each(["UNSTABLE", "DIRTY", "UNKNOWN"])(
    "drops APPROVED + %s mergeStateStatus",
    (mergeStateStatus) => {
      const result = parseReadyPrs({ search: { nodes: [makePr({ mergeStateStatus })] } });
      expect(result).toHaveLength(0);
    },
  );

  // When review is required but not yet given, GitHub reports BLOCKED (not CLEAN).
  // REVIEW_REQUIRED + CLEAN is an impossible combo in practice, so we test the
  // realistic scenario: REVIEW_REQUIRED + BLOCKED → excluded because it's BLOCKED.
  it("drops REVIEW_REQUIRED + BLOCKED mergeStateStatus (realistic: GitHub reports BLOCKED when review is missing)", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr({ reviewDecision: "REVIEW_REQUIRED", mergeStateStatus: "BLOCKED" })] } });
    expect(result).toHaveLength(0);
  });

  // Same reasoning: CHANGES_REQUESTED causes BLOCKED in GitHub's API, not CLEAN.
  it("drops CHANGES_REQUESTED + BLOCKED mergeStateStatus (realistic: GitHub reports BLOCKED when changes are requested)", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr({ reviewDecision: "CHANGES_REQUESTED", mergeStateStatus: "BLOCKED" })] } });
    expect(result).toHaveLength(0);
  });

  it("keeps CLEAN + not-draft when reviewDecision is null (review not required) — the personal-PR case", () => {
    // Personal-account repos often have no required reviewers; reviewDecision is null
    // and mergeStateStatus is CLEAN, meaning GitHub has already confirmed it's mergeable.
    const result = parseReadyPrs({ search: { nodes: [makePr({ reviewDecision: null })] } });
    expect(result).toHaveLength(1);
  });

  it("drops draft PRs even when APPROVED + CLEAN", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr({ isDraft: true })] } });
    expect(result).toHaveLength(0);
  });

  it("readySince falls back to committedDate when pushedDate absent", () => {
    const pr = makePr({ commits: { nodes: [{ commit: {
      pushedDate: null,
      committedDate: "2026-06-24T00:00:00Z",
    } }] } });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result[0].readySince).toBe("2026-06-24T00:00:00Z");
  });

  it("readySince falls back to updatedAt when both dates absent", () => {
    const pr = makePr({ commits: { nodes: [{ commit: {
      pushedDate: null,
      committedDate: null,
    } }] } });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result[0].readySince).toBe("2026-06-20T00:00:00Z");
  });

  it("drops nodes missing an id", () => {
    const noId = { ...makePr(), id: undefined };
    const withId = makePr({ id: "pr2" });
    const result = parseReadyPrs({ search: { nodes: [noId, withId] } });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("pr2");
  });

  it("returns [] on null/missing input", () => {
    expect(parseReadyPrs(null)).toEqual([]);
    expect(parseReadyPrs({})).toEqual([]);
  });

  it("BLOCKED+APPROVED+SUCCESS with rollup contexts → viaBlocked:true, checkNames populated", () => {
    const pr = makePr({
      mergeStateStatus: "BLOCKED",
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [
          { name: "qa/smoke", conclusion: "SUCCESS" },
          { context: "Automation Result", state: "SUCCESS" },
        ] } },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(1);
    expect(result[0].viaBlocked).toBe(true);
    expect(result[0].checkNames).toContain("qa/smoke");
    expect(result[0].checkNames).toContain("Automation Result");
  });

  it("CLEAN PR has viaBlocked:false and checkNames derived from rollup", () => {
    const pr = makePr({
      commits: { nodes: [{ commit: {
        pushedDate: "2026-06-25T00:00:00Z",
        committedDate: "2026-06-24T00:00:00Z",
        statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [
          { name: "build", conclusion: "SUCCESS" },
        ] } },
      } }] },
    });
    const result = parseReadyPrs({ search: { nodes: [pr] } });
    expect(result).toHaveLength(1);
    expect(result[0].viaBlocked).toBe(false);
    expect(result[0].checkNames).toContain("build");
  });

  it("CLEAN PR with no rollup contexts has viaBlocked:false and checkNames:[]", () => {
    const result = parseReadyPrs({ search: { nodes: [makePr()] } });
    expect(result).toHaveLength(1);
    expect(result[0].viaBlocked).toBe(false);
    expect(result[0].checkNames).toEqual([]);
  });
});

describe("parseOrgs", () => {
  it("maps login and avatar", () => {
    const raw = { viewer: { organizations: { nodes: [{ login: "acme", avatarUrl: "a" }] } } };
    expect(parseOrgs(raw)).toEqual([{ login: "acme", avatarUrl: "a" }]);
  });

  it("returns [] when organizations nodes is absent", () => {
    expect(parseOrgs({})).toEqual([]);
    expect(parseOrgs({ viewer: {} })).toEqual([]);
    expect(parseOrgs({ viewer: { organizations: {} } })).toEqual([]);
    expect(parseOrgs(null)).toEqual([]);
  });

  it("returns [] for empty organizations list", () => {
    const raw = { viewer: { organizations: { nodes: [] } } };
    expect(parseOrgs(raw)).toEqual([]);
  });
});

describe("parseRepoSearch", () => {
  it("maps nameWithOwner to a string array in order", () => {
    const raw = { search: { nodes: [{ nameWithOwner: "acme/web" }, { nameWithOwner: "beta/api" }] } };
    expect(parseRepoSearch(raw)).toEqual(["acme/web", "beta/api"]);
  });

  it("de-duplicates repeated names, keeping first occurrence", () => {
    const raw = {
      search: {
        nodes: [
          { nameWithOwner: "acme/web" },
          { nameWithOwner: "acme/web" },
          { nameWithOwner: "beta/api" },
        ],
      },
    };
    expect(parseRepoSearch(raw)).toEqual(["acme/web", "beta/api"]);
  });

  it("skips nodes with missing or empty nameWithOwner", () => {
    const raw = {
      search: {
        nodes: [
          { nameWithOwner: "acme/web" },
          {},
          null,
          { nameWithOwner: "" },
          { nameWithOwner: "beta/api" },
        ],
      },
    };
    expect(parseRepoSearch(raw)).toEqual(["acme/web", "beta/api"]);
  });

  it("returns [] when search nodes are absent", () => {
    expect(parseRepoSearch({})).toEqual([]);
    expect(parseRepoSearch({ search: {} })).toEqual([]);
    expect(parseRepoSearch(null)).toEqual([]);
  });

  it("returns [] for empty nodes list", () => {
    expect(parseRepoSearch({ search: { nodes: [] } })).toEqual([]);
  });
});

describe("parsePrComments", () => {
  it("reads a non-array nodes field as an empty list", () => {
    // This route has no try/catch — the throw a ?? [] default would let through
    // escapes as a 500 and takes the other search's results with it.
    expect(parsePrComments({ search: { nodes: {} } }, "mfozmen")).toEqual([]);
    expect(parsePrComments({}, "mfozmen")).toEqual([]);
  });

  const thread = (over: Record<string, unknown> = {}, comment: Record<string, unknown> | null = {}) => ({
    id: "t1",
    isResolved: false,
    path: "src/app.ts",
    comments: { nodes: comment ? [{ author: { login: "alice", __typename: "User" }, bodyText: "please fix", createdAt: "2026-07-01T00:00:00Z", url: "https://gh/acme/b/pull/2#discussion_r1", ...comment }] : [] },
    ...over,
  });

  const raw = (threads: unknown[]) => ({
    search: {
      nodes: [
        {
          id: "PR_1",
          number: 2,
          url: "https://gh/acme/b/pull/2",
          repository: { nameWithOwner: "acme/b" },
          reviewThreads: { nodes: threads },
        },
      ],
    },
  });

  it("keeps an unresolved thread whose last comment is not the viewer's, anchored to the comment URL", () => {
    const [c] = parsePrComments(raw([thread()]), "mfozmen");
    expect(c).toEqual({
      id: "t1",
      prId: "PR_1",
      url: "https://gh/acme/b/pull/2#discussion_r1",
      repo: "acme/b",
      number: 2,
      author: "alice",
      isBot: false,
      path: "src/app.ts",
      source: "thread",
      preview: "please fix",
      commentedAt: "2026-07-01T00:00:00Z",
      viewerReacted: false,
      viewerStarted: false,
    });
  });

  it("drops a resolved thread", () => {
    expect(parsePrComments(raw([thread({ isResolved: true })]), "mfozmen")).toEqual([]);
  });

  it("drops an unresolved thread whose last comment is the viewer's (already replied)", () => {
    expect(parsePrComments(raw([thread({}, { author: { login: "mfozmen", __typename: "User" } })]), "mfozmen")).toEqual([]);
  });

  it("keeps bot comments but marks them isBot so the client can filter them", () => {
    const [c] = parsePrComments(raw([thread({}, { author: { login: "github-actions", __typename: "Bot" } })]), "mfozmen");
    expect(c.isBot).toBe(true);
    expect(c.author).toBe("github-actions");
  });

  it("drops a thread with no comments without crashing", () => {
    expect(parsePrComments(raw([thread({}, null)]), "mfozmen")).toEqual([]);
  });

  it("drops a thread whose last comment has no author (ghost user)", () => {
    expect(parsePrComments(raw([thread({}, { author: null })]), "mfozmen")).toEqual([]);
  });

  it("collapses newlines and runs of whitespace in the preview", () => {
    const [c] = parsePrComments(raw([thread({}, { bodyText: "  line one\n\n  line   two\t\n" })]), "mfozmen");
    expect(c.preview).toBe("line one line two");
  });

  it("leaves a body of exactly 140 characters untouched", () => {
    const body = "a".repeat(140);
    const [c] = parsePrComments(raw([thread({}, { bodyText: body })]), "mfozmen");
    expect(c.preview).toBe(body);
  });

  it("truncates a longer body to 140 characters plus an ellipsis", () => {
    const [c] = parsePrComments(raw([thread({}, { bodyText: "b".repeat(200) })]), "mfozmen");
    expect(c.preview).toBe("b".repeat(140) + "…");
  });

  it("returns [] when search nodes are absent", () => {
    expect(parsePrComments({}, "mfozmen")).toEqual([]);
    expect(parsePrComments(null, "mfozmen")).toEqual([]);
  });

  it("skips a PR with no reviewThreads key without crashing", () => {
    const noThreads = { search: { nodes: [{ id: "PR_1", number: 2, url: "u" }] } };
    expect(parsePrComments(noThreads, "mfozmen")).toEqual([]);
  });

  it("falls back for every nullable field: comment url → PR url, missing repo/path/body/createdAt → empty", () => {
    const sparse = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 2,
            url: "https://gh/acme/b/pull/2",
            reviewThreads: {
              nodes: [
                {
                  id: "t1",
                  isResolved: false,
                  comments: { nodes: [{ author: { login: "alice", __typename: "User" } }] },
                },
              ],
            },
          },
        ],
      },
    };
    const [c] = parsePrComments(sparse, "mfozmen");
    expect(c).toEqual({
      id: "t1",
      prId: "PR_1",
      url: "https://gh/acme/b/pull/2",
      repo: "",
      number: 2,
      author: "alice",
      isBot: false,
      path: "",
      source: "thread",
      preview: "",
      commentedAt: "",
      viewerReacted: false,
      viewerStarted: false,
    });
  });

  it("marks viewerReacted when the viewer has an emoji reaction on the last comment", () => {
    const [c] = parsePrComments(
      raw([thread({}, { reactionGroups: [{ viewerHasReacted: true }] })]),
      "mfozmen",
    );
    expect(c.viewerReacted).toBe(true);
  });

  it("leaves viewerReacted false when a reaction group exists but the viewer hasn't reacted", () => {
    const [c] = parsePrComments(
      raw([thread({}, { reactionGroups: [{ viewerHasReacted: false }] })]),
      "mfozmen",
    );
    expect(c.viewerReacted).toBe(false);
  });

  it("leaves viewerReacted false when reactionGroups is absent", () => {
    const [c] = parsePrComments(raw([thread()]), "mfozmen");
    expect(c.viewerReacted).toBe(false);
  });

  describe("review bodies", () => {
    const review = (over: Record<string, unknown> = {}) => ({
      id: "rv1",
      url: "https://gh/acme/b/pull/2#pullrequestreview-1",
      bodyText: "Does this handle the empty case?",
      submittedAt: "2026-07-02T00:00:00Z",
      author: { login: "alice", __typename: "User" },
      ...over,
    });

    // The PR from issue #28: no inline thread exists at all, and the question
    // was typed into the review box alongside an approval.
    const withReviews = (
      reviews: unknown[],
      conversation: unknown[] = [],
      threads: unknown[] = [],
    ) => {
      const r = raw(threads);
      Object.assign(r.search.nodes[0], {
        reviews: { nodes: reviews },
        comments: { nodes: conversation },
      });
      return r;
    };

    it("surfaces a question left in a review body on a PR with no inline threads", () => {
      expect(parsePrComments(withReviews([review()]), "mfozmen")).toEqual([
        {
          id: "rv1",
          prId: "PR_1",
          url: "https://gh/acme/b/pull/2#pullrequestreview-1",
          repo: "acme/b",
          number: 2,
          author: "alice",
          isBot: false,
          path: "",
          source: "review",
          preview: "Does this handle the empty case?",
          commentedAt: "2026-07-02T00:00:00Z",
          viewerReacted: false,
          viewerStarted: false,
        },
      ]);
    });

    it("surfaces a conversation comment left after the viewer last spoke", () => {
      const said = (login: string, createdAt: string, over: Record<string, unknown> = {}) => ({
        id: `IC_${login}_${createdAt}`,
        url: `https://gh/acme/b/pull/2#issuecomment-${createdAt}`,
        bodyText: "Every push redeploys every service?",
        createdAt,
        author: { login, __typename: "User" },
        ...over,
      });
      const rows = parsePrComments(
        withReviews([], [
          said("alice", "2026-07-01T00:00:00Z"),
          said("mfozmen", "2026-07-02T00:00:00Z"),
          said("alice", "2026-07-03T00:00:00Z"),
          said("github-actions", "2026-07-04T00:00:00Z", { author: { login: "github-actions", __typename: "Bot" } }),
          said("bob", "2026-07-05T00:00:00Z", { bodyText: " " }),
        ]),
        "mfozmen",
      );
      // github-actions is dropped: a bot's conversation comment is a notification.
      expect(rows.map((r) => [r.source, r.author, r.isBot, r.commentedAt])).toEqual([
        ["conversation", "alice", false, "2026-07-03T00:00:00Z"],
      ]);
    });

    it("links a conversation comment with no url to its PR, and drops one with no text", () => {
      const r = withReviews([], [
        { id: "IC_1", bodyText: "Ship it?", createdAt: "2026-07-03T00:00:00Z",
          author: { login: "alice", __typename: "User" },
          reactionGroups: [null, { viewerHasReacted: true }] },
        { id: "IC_2", createdAt: "2026-07-04T00:00:00Z", author: { login: "bob", __typename: "User" } },
      ]);
      r.search.nodes[0].repository = null as never;
      expect(parsePrComments(r, "mfozmen")).toEqual([
        expect.objectContaining({
          id: "IC_1", url: "https://gh/acme/b/pull/2", repo: "", source: "conversation", viewerReacted: true,
        }),
      ]);
    });

    it("drops an approval that carries no text", () => {
      expect(parsePrComments(withReviews([review({ bodyText: "" })]), "mfozmen")).toEqual([]);
      expect(parsePrComments(withReviews([review({ bodyText: "  \n " })]), "mfozmen")).toEqual([]);
      expect(parsePrComments(withReviews([review({ bodyText: undefined })]), "mfozmen")).toEqual([]);
    });

    it("drops the viewer's own review body — it waits on the author, not on them", () => {
      const mine = review({ author: { login: "mfozmen", __typename: "User" } });
      expect(parsePrComments(withReviews([mine]), "mfozmen")).toEqual([]);
    });

    it("drops a review with no id or no author", () => {
      expect(parsePrComments(withReviews([review({ id: undefined })]), "mfozmen")).toEqual([]);
      expect(parsePrComments(withReviews([review({ author: null })]), "mfozmen")).toEqual([]);
    });

    it("does not let a thread reply answer a human's review body or a conversation comment", () => {
      // A reply in bob's inline thread is filed as a review, but it answers
      // that thread, not alice's question in the review box or the conversation.
      const reply = review({ id: "rv2", bodyText: "", submittedAt: "2026-07-03T00:00:00Z", author: { login: "mfozmen", __typename: "User" } });
      const asked = { id: "IC_1", bodyText: "Why?", createdAt: "2026-07-01T00:00:00Z", author: { login: "alice", __typename: "User" } };
      expect(parsePrComments(withReviews([review(), reply], [asked]), "mfozmen").map((c) => c.id)).toEqual(["rv1", "IC_1"]);
    });

    it("drops a dismissed review body — it no longer asks anything", () => {
      expect(parsePrComments(withReviews([review({ state: "DISMISSED" })]), "mfozmen")).toEqual([]);
      expect(parsePrComments(withReviews([review({ state: "COMMENTED" })]), "mfozmen")).toHaveLength(1);
    });

    it("skips null and author-less entries when reading the viewer's last word", () => {
      const ghost = review({ id: "rv3", author: null });
      const said = { author: { login: "mfozmen" }, createdAt: "2026-07-03T00:00:00Z" };
      const rows = parsePrComments(withReviews([null, ghost, review()], [null, { author: null, createdAt: "2026-07-09T00:00:00Z" }, said]), "mfozmen");
      expect(rows).toEqual([]);
    });

    it("treats a conversation comment from the viewer after the review as the answer", () => {
      const answered = withReviews(
        [review()],
        [{ author: { login: "mfozmen" }, createdAt: "2026-07-03T00:00:00Z" }],
      );
      expect(parsePrComments(answered, "mfozmen")).toEqual([]);
    });

    it("keeps waiting when the viewer only spoke before the review", () => {
      const stale = withReviews(
        [review()],
        [{ author: { login: "mfozmen" }, createdAt: "2026-07-01T00:00:00Z" }],
      );
      expect(parsePrComments(stale, "mfozmen")).toHaveLength(1);
    });

    it("reads the viewer's latest word, not whichever comment came last in the list", () => {
      const conversation = [
        { author: { login: "mfozmen" }, createdAt: "2026-07-03T00:00:00Z" },
        { author: { login: "mfozmen" }, createdAt: "2026-07-01T00:00:00Z" },
      ];
      expect(parsePrComments(withReviews([review()], conversation), "mfozmen")).toEqual([]);
    });

    it("does not let someone else's later comment answer for the viewer", () => {
      const others = [{ author: { login: "alice" }, createdAt: "2026-07-09T00:00:00Z" }];
      expect(parsePrComments(withReviews([review()], others), "mfozmen")).toHaveLength(1);
    });

    it("marks a bot's review body so the existing toggle can hide it", () => {
      const bot = review({ author: { login: "github-actions", __typename: "Bot" } });
      const [c] = parsePrComments(withReviews([bot]), "mfozmen");
      expect(c.isBot).toBe(true);
    });

    it("carries a viewer reaction, which is how a review body gets dismissed", () => {
      const reacted = review({ reactionGroups: [{ viewerHasReacted: true }] });
      const [c] = parsePrComments(withReviews([reacted]), "mfozmen");
      expect(c.viewerReacted).toBe(true);
    });

    it("falls back to the PR url when the review carries none", () => {
      const [c] = parsePrComments(withReviews([review({ url: undefined })]), "mfozmen");
      expect(c.url).toBe("https://gh/acme/b/pull/2");
      expect(c.commentedAt).toBe("2026-07-02T00:00:00Z");
    });

    it("still surfaces a review body when the conversation came back without nodes", () => {
      const r = withReviews([review()]);
      Object.assign(r.search.nodes[0], { comments: {} });
      expect(parsePrComments(r, "mfozmen").map((c) => c.id)).toEqual(["rv1"]);
    });

    it("fills in what a sparse PR node leaves out", () => {
      // The conversation connection can come back absent while reviews do not,
      // and a review carries no reactionGroups until someone reacts.
      const sparse = {
        search: {
          nodes: [
            {
              id: "PR_1",
              number: 2,
              url: "https://gh/acme/b/pull/2",
              reviews: { nodes: [null, review()] },
            },
          ],
        },
      };
      expect(parsePrComments(sparse, "mfozmen")).toEqual([
        {
          id: "rv1",
          prId: "PR_1",
          url: "https://gh/acme/b/pull/2#pullrequestreview-1",
          repo: "",
          number: 2,
          author: "alice",
          isBot: false,
          path: "",
          source: "review",
          preview: "Does this handle the empty case?",
          commentedAt: "2026-07-02T00:00:00Z",
          viewerReacted: false,
          viewerStarted: false,
        },
      ]);
    });

    it("ignores a null entry in the conversation", () => {
      const withNull = withReviews([review()], [null]);
      expect(parsePrComments(withNull, "mfozmen")).toHaveLength(1);
    });

    it("returns nothing for the reviewed leg, which never asks for reviews", () => {
      // The @include(if:) leaves the field absent rather than empty, and an
      // absent field must not be read as "no reviews on this PR" by accident.
      expect(parsePrComments(raw([]), "mfozmen", true)).toEqual([]);
    });

    it("drops a bot review body once every thread it opened is resolved or answered", () => {
      const copilot = review({ author: { login: "github-actions", __typename: "Bot" } });
      const from = (reviewId: string, isResolved: unknown) => ({
        ...thread({ isResolved }),
        origin: { nodes: [{ pullRequestReview: { id: reviewId } }] },
      });
      const ids = (threads: unknown[], rv = copilot) =>
        parsePrComments(withReviews([rv], [], threads), "mfozmen")
          .filter((c) => c.source === "review").map((c) => c.id);
      expect(ids([from("rv1", true), from("rv1", true)])).toEqual([]);
      expect(ids([from("rv1", true), from("rv1", false)])).toEqual(["rv1"]);
      expect(ids([from("rv1", true), from("rv1", null)])).toEqual(["rv1"]);
      // A thread whose last word is the viewer's is answered, resolved or not.
      const mine = { author: { login: "mfozmen", __typename: "User" } };
      const replied = { ...from("rv1", false), comments: { nodes: [mine] } };
      expect(ids([from("rv1", true), replied])).toEqual([]);
      // Unless a later bot review came in: it opened no thread to answer.
      expect(ids([replied], review({ id: "rv9", author: { login: "github-actions", __typename: "Bot" } }))).toEqual(["rv9"]);
      // Threads from another review say nothing about this one.
      expect(ids([from("rv2", true)])).toEqual(["rv1"]);
      expect(ids([thread({ isResolved: true }), null])).toEqual(["rv1"]);
      // A human's question in the review box outlives the nits they left inline.
      expect(ids([from("rv1", true)], review())).toEqual(["rv1"]);
      expect(ids([{ ...from("rv1", false), comments: { nodes: [mine] } }], review())).toEqual(["rv1"]);
      // More threads than one page: an open one may be unseen, so it stays.
      const paged = withReviews([copilot], [], [from("rv1", true)]);
      Object.assign(paged.search.nodes[0].reviewThreads, { pageInfo: { hasNextPage: true } });
      expect(parsePrComments(paged, "mfozmen").filter((c) => c.source === "review")).toHaveLength(1);
    });

    it("lists both surfaces when a PR has each", () => {
      const both = withReviews([review()], [], [thread()]);
      expect(parsePrComments(both, "mfozmen").map((c) => [c.source, c.id])).toEqual([
        ["review", "rv1"],
        ["thread", "t1"],
      ]);
    });
  });
});

describe("searchQuery — reviewed", () => {
  it("asks for open PRs the viewer has already reviewed", () => {
    expect(searchQuery("reviewed")).toBe("is:open is:pr reviewed-by:@me -author:@me sort:updated-desc");
  });
  it("scopes the reviewed search to the org", () => {
    expect(searchQuery("reviewed", "org:acme")).toBe("is:open is:pr reviewed-by:@me -author:@me org:acme sort:updated-desc");
  });
});

describe("parseReviewedPrs", () => {
  const raw = (over: Record<string, unknown> = {}) => ({
    search: {
      nodes: [
        {
          id: "PR_1",
          title: "add retry backoff",
          url: "https://gh/acme/b/pull/9",
          number: 9,
          isDraft: false,
          repository: { nameWithOwner: "acme/b" },
          author: { login: "alice" },
          reviews: { nodes: [{ state: "CHANGES_REQUESTED", submittedAt: "2026-07-01T00:00:00Z" }] },
          commits: { nodes: [{ commit: { pushedDate: "2026-06-30T00:00:00Z" } }] },
          ...over,
        },
      ],
    },
  });

  it("carries the viewer's own verdict and when they gave it", () => {
    expect(parseReviewedPrs(raw())).toEqual([
      {
        id: "PR_1",
        title: "add retry backoff",
        url: "https://gh/acme/b/pull/9",
        number: 9,
        repo: "acme/b",
        author: "alice",
        state: "CHANGES_REQUESTED",
        reviewedAt: "2026-07-01T00:00:00Z",
        updatedSince: false,
        isDraft: false,
      },
    ]);
  });

  it("flags a PR pushed to after the review — the reason to come back", () => {
    const [pr] = parseReviewedPrs(
      raw({ commits: { nodes: [{ commit: { pushedDate: "2026-07-02T00:00:00Z" } }] } }),
    );
    expect(pr.updatedSince).toBe(true);
  });

  it("falls back to committedDate when pushedDate is absent", () => {
    // GitHub omits pushedDate on commits it did not receive over the wire.
    const [pr] = parseReviewedPrs(
      raw({ commits: { nodes: [{ commit: { committedDate: "2026-07-03T00:00:00Z" } }] } }),
    );
    expect(pr.updatedSince).toBe(true);
  });

  it.each([
    ["no commit at all", { commits: { nodes: [] } }],
    ["no dated commit", { commits: { nodes: [{ commit: {} }] } }],
  ])("reads %s as no news rather than as newer", (_label, over) => {
    const [pr] = parseReviewedPrs(raw(over));
    expect(pr.updatedSince).toBe(false);
  });

  it("drops a match with no submitted review from the viewer", () => {
    // Without a review time the row has nothing to say, and it would sort to
    // the bottom of a list ordered by exactly that field.
    expect(parseReviewedPrs(raw({ reviews: { nodes: [] } }))).toEqual([]);
  });

  it("survives a missing author, repository, draft flag and review state", () => {
    const [pr] = parseReviewedPrs(
      raw({
        author: null,
        repository: null,
        isDraft: undefined,
        reviews: { nodes: [{ submittedAt: "2026-07-01T00:00:00Z" }] },
      }),
    );
    expect(pr.author).toBe("unknown");
    expect(pr.repo).toBe("");
    expect(pr.isDraft).toBe(false);
    // A review with no state reads as the weakest one — it says nothing about
    // the code, which is exactly what "Commented" means.
    expect(pr.state).toBe("COMMENTED");
  });

  it("reads a state the UI has no badge for as Commented", () => {
    // PENDING never reaches a submitted review, but the response is untyped and
    // an unmapped state would render a blank badge.
    const [pr] = parseReviewedPrs(
      raw({ reviews: { nodes: [{ state: "PENDING", submittedAt: "2026-07-01T00:00:00Z" }] } }),
    );
    expect(pr.state).toBe("COMMENTED");
  });

  it("keeps a dismissed review as its own verdict", () => {
    // The author cleared it, so it is not an opinion any more — but it is still
    // the last thing the viewer said, and falling through to an older review
    // would badge a verdict that has been superseded twice over.
    const [pr] = parseReviewedPrs(
      raw({ reviews: { nodes: [{ state: "DISMISSED", submittedAt: "2026-07-01T00:00:00Z" }] } }),
    );
    expect(pr.state).toBe("DISMISSED");
  });

  it("reads a nodeless response as an empty list", () => {
    expect(parseReviewedPrs({})).toEqual([]);
    expect(parseReviewedPrs({ search: { nodes: [null] } })).toEqual([]);
    // Not an array: ?? [] would let it through and the next .filter would throw.
    expect(parseReviewedPrs({ search: { nodes: {} } })).toEqual([]);
  });
});

describe("parsePrComments — threads on a PR the viewer reviewed", () => {
  const thread = (starter: string, over: Record<string, unknown> = {}) => ({
    id: "t1",
    isResolved: false,
    path: "src/app.ts",
    starter: { nodes: [{ author: { login: starter } }] },
    comments: {
      nodes: [
        {
          author: { login: "alice", __typename: "User" },
          bodyText: "done, took the fixed delay out",
          createdAt: "2026-07-01T00:00:00Z",
          url: "https://gh/acme/b/pull/9#discussion_r1",
        },
      ],
    },
    ...over,
  });

  const raw = (threads: unknown[]) => ({
    search: {
      nodes: [
        {
          id: "PR_9",
          number: 9,
          url: "https://gh/acme/b/pull/9",
          repository: { nameWithOwner: "acme/b" },
          reviewThreads: { nodes: threads },
        },
      ],
    },
  });

  it("keeps a reply to a thread the viewer raised", () => {
    // The reported gap: you review someone's PR, they answer your comment, and
    // nothing on the board ever says so.
    const kept = parsePrComments(raw([thread("octocat")]), "octocat", true);
    expect(kept.map((c) => c.id)).toEqual(["t1"]);
    expect(kept[0].url).toBe("https://gh/acme/b/pull/9#discussion_r1");
    // Marked so the Dashboard keeps it whether or not that PR is on the board.
    expect(kept[0].viewerStarted).toBe(true);
  });

  it("drops a thread someone else raised on that PR", () => {
    // Every unresolved thread on a PR is waiting on somebody; only the ones the
    // viewer raised are waiting on the viewer.
    expect(parsePrComments(raw([thread("bob")]), "octocat", true)).toEqual([]);
  });

  it("drops a thread the viewer raised once the viewer has replied last", () => {
    const own = thread("octocat", {
      comments: { nodes: [{ author: { login: "octocat", __typename: "User" }, bodyText: "thanks", createdAt: "2026-07-02T00:00:00Z", url: "u" }] },
    });
    expect(parsePrComments(raw([own]), "octocat", true)).toEqual([]);
  });

  it("ignores who raised the thread on the viewer's own PRs", () => {
    // The PR is theirs, so every unanswered thread is theirs to answer.
    expect(parsePrComments(raw([thread("bob")]), "octocat").map((c) => c.id)).toEqual(["t1"]);
  });

  it("drops a viewer-raised thread with no starter recorded", () => {
    const headless = thread("octocat", { starter: { nodes: [] } });
    expect(parsePrComments(raw([headless]), "octocat", true)).toEqual([]);
  });
});

describe("parsePrComments — conversation on a PR the viewer reviewed", () => {
  const said = (id: string, login: string, createdAt: string, bodyText = "Addressed in 7d177a8") => ({
    id,
    url: `https://gh/acme/u/pull/210#${id}`,
    bodyText,
    createdAt,
    author: { login, __typename: "User" },
  });
  const myReview = { id: "rv", bodyText: "a few points", submittedAt: "2026-12-29T00:00:00Z", author: { login: "octocat", __typename: "User" } };
  const raw = (comments: unknown[], reviews: unknown[] = [myReview]) => ({
    search: {
      nodes: [
        {
          id: "PR_210",
          number: 210,
          url: "https://gh/acme/u/pull/210",
          repository: { nameWithOwner: "acme/u" },
          author: { login: "alice" },
          reviews: { nodes: reviews },
          comments: { nodes: comments },
          reviewThreads: { nodes: [] },
        },
      ],
    },
  });

  it("keeps the author's top-level reply posted after the viewer's review", () => {
    // The reported gap: the author answers your review in the conversation,
    // not in a thread, and the board never said so.
    const rows = parsePrComments(raw([said("IC_1", "alice", "2026-12-30T00:00:00Z")]), "octocat", true);
    expect(rows).toEqual([
      {
        id: "IC_1",
        prId: "PR_210",
        url: "https://gh/acme/u/pull/210#IC_1",
        repo: "acme/u",
        number: 210,
        author: "alice",
        isBot: false,
        path: "",
        source: "conversation",
        preview: "Addressed in 7d177a8",
        commentedAt: "2026-12-30T00:00:00Z",
        viewerReacted: false,
        viewerStarted: true,
      },
    ]);
  });

  it("drops another reviewer's comment, which is not the viewer's turn", () => {
    expect(parsePrComments(raw([said("IC_2", "bob", "2026-12-30T00:00:00Z")]), "octocat", true)).toEqual([]);
  });

  it("drops the author's comment from before the viewer last spoke", () => {
    expect(parsePrComments(raw([said("IC_3", "alice", "2026-12-28T00:00:00Z")]), "octocat", true)).toEqual([]);
  });

  it("drops the author's comment once the viewer has answered it", () => {
    const thread = [said("IC_1", "alice", "2026-12-30T00:00:00Z"), said("IC_4", "octocat", "2026-12-31T00:00:00Z", "thanks")];
    expect(parsePrComments(raw(thread), "octocat", true)).toEqual([]);
  });

  it("drops the author's comment when the viewer never said anything", () => {
    expect(parsePrComments(raw([said("IC_1", "alice", "2026-12-30T00:00:00Z")], []), "octocat", true)).toEqual([]);
  });

  it("does not surface another reviewer's review body", () => {
    const other = { ...myReview, id: "rv2", submittedAt: "2026-12-30T00:00:00Z", author: { login: "bob", __typename: "User" } };
    expect(parsePrComments(raw([], [myReview, other]), "octocat", true)).toEqual([]);
  });

  it("drops the reply when the PR author is unknown", () => {
    const r = raw([said("IC_1", "alice", "2026-12-30T00:00:00Z")]);
    delete (r.search.nodes[0] as { author?: unknown }).author;
    expect(parsePrComments(r, "octocat", true)).toEqual([]);
  });
});

describe("REVIEWED_PRS_QUERY", () => {
  it("asks GitHub for dismissed reviews", () => {
    // parseReviewedPrs knows what to do with a DISMISSED review, but that
    // branch is unreachable in production unless the query requests the state.
    expect(REVIEWED_PRS_QUERY).toContain(
      "states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]",
    );
  });
});

describe("the check rollup the own-PR query reads", () => {
  it("asks for what tells a re-run from a second check of the same name", () => {
    // Without these two, groupStatus silently falls back to worst-wins and a
    // re-run to green goes red again — with every test still passing, because
    // the fixtures supply the fields the query would have stopped requesting.
    expect(OWN_PRS_BY_ID_QUERY).toContain("completedAt");
    expect(OWN_PRS_BY_ID_QUERY).toContain("checkSuite { workflowRun { workflow { name } } }");
  });
});

describe("PR_COMMENTS_QUERY — conditional starter field", () => {
  it("declares $withStarter as a required Boolean", () => {
    expect(PR_COMMENTS_QUERY).toContain("$withStarter: Boolean!");
  });
  it("gates the starter comments field on $withStarter", () => {
    expect(PR_COMMENTS_QUERY).toContain(
      "starter: comments(first: 1) @include(if: $withStarter)",
    );
  });
});

describe("a changes-requested verdict that has been superseded", () => {
  // A raw GraphQL node, which is untyped by nature — the parser's whole job is
  // to make one of these safe.
  const node = (over: Record<string, unknown> = {}) => ({
    id: "1", title: "t", url: "u", number: 1,
    repository: { nameWithOwner: "acme/api" },
    mergeStateStatus: "BLOCKED",
    reviewDecision: "CHANGES_REQUESTED",
    commits: { nodes: [{ commit: { pushedDate: "2026-08-01T00:00:00Z", statusCheckRollup: null } }] },
    ...over,
  });
  const parse = (over: Record<string, unknown> = {}) =>
    parseStuckPrs({ search: { nodes: [node(over)] } })[0];

  // GitHub keeps CHANGES_REQUESTED alive until the reviewer approves or their
  // review is dismissed — a later comment-only review does not clear it, even
  // though the PR page's own reviewer list stops showing the red mark. Reading
  // the verdict alone told people to address feedback that had been answered.
  it("is dropped when the reviewer's latest review is only a comment", () => {
    const pr = parse({ latestReviews: { nodes: [{ state: "COMMENTED" }] } });
    expect(pr.reviewDecision).toBe("REVIEW_REQUIRED");
  });

  it("carries who approves, even under a standing change request", () => {
    const pr = parse({ latestReviews: { nodes: [
      { state: "APPROVED", author: { login: "carol" } },
      { state: "CHANGES_REQUESTED", author: { login: "dave" } },
    ] } });
    expect(pr.approvedBy).toEqual(["carol"]);
  });

  it("stands while any reviewer's latest review still asks for changes", () => {
    const pr = parse({
      latestReviews: { nodes: [{ state: "COMMENTED" }, { state: "CHANGES_REQUESTED" }] },
    });
    expect(pr.reviewDecision).toBe("CHANGES_REQUESTED");
  });

  it("is dropped when the reviewer came back and approved", () => {
    const pr = parse({ latestReviews: { nodes: [{ state: "APPROVED" }] } });
    expect(pr.reviewDecision).toBe("REVIEW_REQUIRED");
  });

  // No reviews at all under a CHANGES_REQUESTED verdict is not a state GitHub
  // produces; trusting the verdict is the safe reading of an impossible one.
  it("stands when there is nothing to read it against", () => {
    expect(parse({}).reviewDecision).toBe("CHANGES_REQUESTED");
    expect(parse({ latestReviews: { nodes: [] } }).reviewDecision).toBe("CHANGES_REQUESTED");
  });

  it("is dropped when the reviewer's review was dismissed", () => {
    expect(parse({ latestReviews: { nodes: [{ state: "DISMISSED" }] } }).reviewDecision).toBe(
      "REVIEW_REQUIRED",
    );
  });

  it("survives a null in the review list", () => {
    const pr = parse({ latestReviews: { nodes: [null, { state: "CHANGES_REQUESTED" }] } });
    expect(pr.reviewDecision).toBe("CHANGES_REQUESTED");
  });

  it("reads a missing verdict as no verdict", () => {
    expect(parse({ reviewDecision: null, mergeStateStatus: "DIRTY" }).reviewDecision).toBe("");
  });

  it("leaves every other verdict exactly as GitHub reported it", () => {
    for (const decision of ["APPROVED", "REVIEW_REQUIRED", ""]) {
      const pr = parse({
        reviewDecision: decision,
        latestReviews: { nodes: [{ state: "CHANGES_REQUESTED" }] },
      });
      expect(pr.reviewDecision).toBe(decision);
    }
  });
});

describe("parseMentions", () => {
  it("survives a sparse or malformed payload without inventing rows", () => {
    const raw = {
      search: {
        nodes: [
          null,
          { id: "PR_1" },
          { id: "PR_2", reviews: {}, comments: {}, reviewThreads: {} },
          {
            id: "PR_3",
            reviews: { nodes: [null, { id: "r1" }] },
            comments: { nodes: [null, { id: "c1", author: null }] },
            reviewThreads: { nodes: [null, { id: "t1", isResolved: false }] },
          },
        ],
      },
    };
    expect(parseMentions(raw, "octocat")).toEqual([]);
  });

  it("drops a tag the viewer already answered, keeps one after their reply", () => {
    const comment = (id: string, login: string, bodyText: string, createdAt: string) => ({
      id, bodyText, createdAt, author: { login, __typename: "User" },
    });
    const raw = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 1,
            url: "https://gh/acme/a/pull/1",
            repository: { nameWithOwner: "acme/a" },
            reviews: { nodes: [{ id: "r1", bodyText: "@octocat thoughts?", submittedAt: "2026-07-01T00:00:00Z", state: "COMMENTED", author: { login: "bob", __typename: "User" } }] },
            comments: {
              nodes: [
                comment("c1", "bob", "@octocat ping", "2026-07-01T00:00:00Z"),
                comment("c2", "octocat", "looking", "2026-07-02T00:00:00Z"),
                comment("c3", "bob", "@octocat one more", "2026-07-03T00:00:00Z"),
              ],
            },
            reviewThreads: { nodes: [] },
          },
        ],
      },
    };
    expect(parseMentions(raw, "octocat").map((c) => c.id)).toEqual(["c3"]);
  });

  it("counts a review the viewer submitted as their reply", () => {
    // Answering a tag in the review box is as much a reply as a comment is; a
    // pending draft or a body-less one (an inline reply) is not.
    const raw = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 1,
            url: "https://gh/acme/a/pull/1",
            repository: { nameWithOwner: "acme/a" },
            reviews: {
              nodes: [
                { id: "r1", bodyText: "re-checked, all good", submittedAt: "2026-07-02T00:00:00Z", state: "COMMENTED", author: { login: "octocat", __typename: "User" } },
                { id: "r2", bodyText: "draft", submittedAt: null, state: "PENDING", author: { login: "octocat", __typename: "User" } },
                { id: "r3", bodyText: "  ", submittedAt: "2026-07-04T00:00:00Z", state: "COMMENTED", author: { login: "octocat", __typename: "User" } },
                { id: "r4", submittedAt: "2026-07-05T00:00:00Z", state: "COMMENTED", author: { login: "octocat", __typename: "User" } },
              ],
            },
            comments: {
              nodes: [
                { id: "c1", bodyText: "@octocat fixed", createdAt: "2026-07-01T00:00:00Z", author: { login: "bob", __typename: "User" } },
                { id: "c2", bodyText: "@octocat one more", createdAt: "2026-07-03T00:00:00Z", author: { login: "bob", __typename: "User" } },
              ],
            },
            reviewThreads: { nodes: [] },
          },
        ],
      },
    };
    expect(parseMentions(raw, "octocat").map((c) => c.id)).toEqual(["c2"]);
  });

  it("ignores someone else's review that does not tag the viewer", () => {
    const raw = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 1,
            url: "https://gh/acme/a/pull/1",
            repository: { nameWithOwner: "acme/a" },
            reviews: { nodes: [{ id: "r1", bodyText: "LGTM", submittedAt: "2026-07-01T00:00:00Z", state: "COMMENTED", author: { login: "bob", __typename: "User" } }] },
            comments: { nodes: [] },
            reviewThreads: { nodes: [] },
          },
        ],
      },
    };
    expect(parseMentions(raw, "octocat")).toEqual([]);
  });

  it("reads the viewer's last word from comments alone when reviews were not fetched", () => {
    const raw = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 1,
            url: "https://gh/acme/a/pull/1",
            repository: { nameWithOwner: "acme/a" },
            comments: {
              nodes: [
                { id: "c1", bodyText: "@octocat ping", createdAt: "2026-07-01T00:00:00Z", author: { login: "bob", __typename: "User" } },
                { id: "c2", bodyText: "on it", createdAt: "2026-07-02T00:00:00Z", author: { login: "octocat", __typename: "User" } },
                { id: "c3", bodyText: "@octocat again", createdAt: "2026-07-03T00:00:00Z", author: { login: "bob", __typename: "User" } },
              ],
            },
          },
        ],
      },
    };
    expect(parseMentions(raw, "octocat").map((c) => c.id)).toEqual(["c3"]);
  });

  it("keeps a thread whose last comment tags the viewer, and drops one that does not", () => {
    const thread = (id: string, bodyText: string) => ({
      id,
      isResolved: false,
      path: "a.ts",
      comments: { nodes: [{ author: { login: "bob", __typename: "User" }, bodyText, createdAt: "2026-07-01T00:00:00Z" }] },
    });
    const raw = {
      search: {
        nodes: [
          {
            id: "PR_1",
            number: 1,
            url: "https://gh/acme/a/pull/1",
            repository: { nameWithOwner: "acme/a" },
            reviews: { nodes: [] },
            comments: { nodes: [] },
            reviewThreads: { nodes: [thread("t1", "what do you think, @octocat?"), thread("t2", "nope")] },
          },
        ],
      },
    };
    const rows = parseMentions(raw, "octocat");
    expect(rows.map((c) => c.id)).toEqual(["t1"]);
    expect(rows[0].viewerStarted).toBe(true);
  });
});
