#!/usr/bin/env node
// Synthetic board for docs/screenshot.png.
//
// PRison is a public repository, so nothing in a screenshot may name a real
// organization, repository, or person. These payloads are the /api/* responses
// the Dashboard fetches, in the domain shapes lib/types.ts defines, built from
// the same allowlisted names lib/generic-fixtures.ts enforces everywhere else.
//
// Ages are relative to the moment you run this, so the badges read "2h", "3d"
// and so on instead of freezing at whatever date the file was written.
//
//   node scripts/screenshot/demo-board.mjs        # the page snippet to run
//   node scripts/screenshot/demo-board.mjs --json # just the payloads
//
// See .claude/skills/refresh-screenshot for the whole procedure.

const now = Date.now();
const ago = (hours) => new Date(now - hours * 3_600_000).toISOString();

const stuck = [
  {
    id: "PR_s1", title: "Retry the payment webhook instead of dropping it",
    url: "https://github.com/acme/api/pull/482", repo: "acme/api", number: 482,
    failingChecks: 1, pendingChecks: 0, failing: ["integration-tests"], pending: [],
    checkNames: ["build", "lint", "integration-tests"],
    isDraft: false, blocked: true, readyViaBlocked: false,
    // DIRTY alongside a red check, which is the pair the board used to get
    // wrong: the conflict is the harder blocker and was the one being hidden.
    reviewDecision: "APPROVED", mergeState: "DIRTY", stuckSince: ago(30), approvedBy: ["carol"],
  },
  {
    id: "PR_s2", title: "Cache the org lookup for the duration of a request",
    url: "https://github.com/globex/backend/pull/97", repo: "globex/backend", number: 97,
    failingChecks: 0, pendingChecks: 2, failing: [], pending: ["e2e", "deploy-preview"],
    checkNames: ["build", "e2e", "deploy-preview"],
    isDraft: false, blocked: false, readyViaBlocked: false,
    reviewDecision: "REVIEW_REQUIRED", mergeState: "", stuckSince: ago(5), approvedBy: [],
  },
  {
    id: "PR_s3", title: "Split the importer into a queue worker",
    url: "https://github.com/acme/api/pull/486", repo: "acme/api", number: 486,
    failingChecks: 0, pendingChecks: 0, failing: [], pending: [],
    checkNames: ["build"],
    isDraft: true, blocked: false, readyViaBlocked: false,
    reviewDecision: "", mergeState: "", stuckSince: ago(2), approvedBy: [],
  },
  {
    id: "PR_s4", title: "Fix the timezone drift in scheduled reports",
    url: "https://github.com/initech/worker/pull/13", repo: "initech/worker", number: 13,
    failingChecks: 2, pendingChecks: 0, failing: ["lint", "typecheck"], pending: [],
    checkNames: ["build", "lint", "typecheck"],
    isDraft: false, blocked: false, readyViaBlocked: false,
    reviewDecision: "CHANGES_REQUESTED", mergeState: "", stuckSince: ago(96), approvedBy: [],
  },
];

const reviews = [
  {
    id: "PR_r1", title: "Add rate limiting to the public search endpoint",
    url: "https://github.com/acme/api/pull/479", repo: "acme/api", number: 479,
    author: "alice", requestedAt: ago(50), isDraft: false, additions: 212, deletions: 48, changedFiles: 7,
  },
  {
    id: "PR_r2", title: "Move the CSV export off the request thread",
    url: "https://github.com/widgets-inc/frontend/pull/204", repo: "widgets-inc/frontend", number: 204,
    author: "bob", requestedAt: ago(7), isDraft: false, additions: 64, deletions: 20, changedFiles: 3,
  },
  {
    id: "PR_r3", title: "Spike: replace the polling loop with webhooks",
    url: "https://github.com/globex/backend/pull/101", repo: "globex/backend", number: 101,
    author: "carol", requestedAt: ago(1), isDraft: true, additions: 6, deletions: 2, changedFiles: 1,
  },
];

const ready = [
  {
    id: "PR_m1", title: "Document the deploy rollback steps",
    url: "https://github.com/acme/web/pull/58", repo: "acme/web", number: 58,
    readySince: ago(20), needsUpdate: false, checkNames: ["build"], viaBlocked: false, approvedBy: ["alice", "dave"],
  },
  {
    id: "PR_m2", title: "Bump the client library to 3.2",
    url: "https://github.com/initech/worker/pull/15", repo: "initech/worker", number: 15,
    readySince: ago(4), needsUpdate: true, checkNames: ["build", "lint"], viaBlocked: false,
    // Green and mergeable where no review is required: the case the approver
    // line exists for.
    approvedBy: [],
  },
];

const comments = [
  {
    id: "RT_1", prId: "PR_s1",
    url: "https://github.com/acme/api/pull/482#discussion_r1",
    repo: "acme/api", number: 482, author: "dave", isBot: false,
    path: "src/webhooks/payment.ts", source: "thread",
    preview: "Does this retry on a 5xx only, or on any non-2xx? A 402 coming back twice would charge the customer twice.",
    commentedAt: ago(6), viewerReacted: false, viewerStarted: false,
  },
  {
    id: "RV_1", prId: "PR_m1",
    url: "https://github.com/acme/web/pull/58#pullrequestreview-1",
    repo: "acme/web", number: 58, author: "carol", isBot: false,
    path: "", source: "review",
    preview: "Approving, but the rollback section should say who is allowed to run it — that is the part people get wrong at 3am.",
    commentedAt: ago(3), viewerReacted: false, viewerStarted: false,
  },
  {
    id: "RT_2", prId: "PR_r2",
    url: "https://github.com/widgets-inc/frontend/pull/204#discussion_r2",
    repo: "widgets-inc/frontend", number: 204, author: "bob", isBot: false,
    path: "app/exports/csv.ts", source: "thread",
    preview: "Moved it to the worker as you suggested — the streaming version is in the second commit.",
    commentedAt: ago(2), viewerReacted: false, viewerStarted: true,
  },
];

const closed = [
  { id: "PR_c1", title: "Drop the legacy exporter", url: "https://github.com/acme/api/pull/470", repo: "acme/api", number: 470, merged: true, endedAt: ago(28) },
  { id: "PR_c2", title: "Try a shared cache for the report builder", url: "https://github.com/initech/worker/pull/11", repo: "initech/worker", number: 11, merged: false, endedAt: ago(52) },
  { id: "PR_c3", title: "Pin the CI runner image", url: "https://github.com/acme/web/pull/55", repo: "acme/web", number: 55, merged: true, endedAt: ago(76) },
];

const reviewed = [
  {
    id: "PR_v1", title: "Normalise the webhook signature check",
    url: "https://github.com/globex/backend/pull/94", repo: "globex/backend", number: 94,
    author: "alice", state: "CHANGES_REQUESTED", reviewedAt: ago(26), updatedSince: true, isDraft: false,
  },
  {
    id: "PR_v2", title: "Add a health endpoint to the worker",
    url: "https://github.com/widgets-inc/frontend/pull/198", repo: "widgets-inc/frontend", number: 198,
    author: "dave", state: "APPROVED", reviewedAt: ago(70), updatedSince: false, isDraft: false,
  },
];

// The viewer's own PRs that wait on somebody else. None of them is in another
// list, so the column shows every reviewer state it can draw.
const awaiting = [
  {
    id: "PR_a1", title: "Add an audit log for token changes",
    url: "https://github.com/acme/api/pull/491", repo: "acme/api", number: 491, isDraft: false,
    waitingSince: ago(74),
    reviewers: [
      { name: "alice", team: false, state: "requested", since: ago(74) },
      { name: "bob", team: false, state: "commented", since: ago(50) },
    ],
  },
  {
    id: "PR_a2", title: "Drop the legacy CSV importer",
    url: "https://github.com/acme/web/pull/61", repo: "acme/web", number: 61, isDraft: false,
    waitingSince: ago(22),
    reviewers: [{ name: "carol", team: false, state: "changes", since: ago(22), pushedSince: true }],
  },
  {
    id: "PR_a3", title: "Bump the client library to 3.2",
    url: "https://github.com/initech/worker/pull/16", repo: "initech/worker", number: 16, isDraft: false,
    waitingSince: ago(6),
    reviewers: [
      { name: "dave", team: false, state: "approved", since: ago(4) },
      { name: "acme/backend", team: true, state: "requested", since: ago(6) },
      { name: "alice", team: false, state: "requested", since: ago(6) },
    ],
  },
];

// Two weeks of the viewer's reviews for the weekly look back.
const review = (n, title, repo, author, hoursAgo, waitedHours) => ({
  prId: `PR_w${n}`, title, url: `https://github.com/${repo}/pull/${n}`, repo, number: n, author,
  submittedAt: ago(hoursAgo), waitedMs: waitedHours === null ? null : waitedHours * 3_600_000,
});
const week = [
  review(94, "Normalise the webhook signature check", "globex/backend", "alice", 26, 4),
  review(198, "Add a health endpoint to the worker", "widgets-inc/frontend", "dave", 70, 30),
  review(88, "Retry uploads with backoff", "acme/web", "bob", 5, 2),
  review(301, "Rename the billing tables", "acme/api", "carol", 98, 52),
  review(77, "Cache tenant settings", "initech/worker", "bob", 122, 6),
  review(64, "Split the importer", "acme/api", "alice", 140, null),
  review(52, "Pin the CI image", "acme/web", "dave", 200, 9),
  review(49, "Drop the old cron", "globex/backend", "carol", 230, 14),
];

// Two weeks of the viewer's own merged PRs, one of them merged unreviewed.
const mergedPr = (n, repo, openedHours, mergedHours, reviewedHours) => ({
  prId: `PR_m${n}`, title: `merged ${n}`, url: `https://github.com/${repo}/pull/${n}`, repo, number: n,
  createdAt: ago(openedHours), mergedAt: ago(mergedHours), firstReviewAt: reviewedHours === null ? null : ago(reviewedHours),
});
const merged = [
  mergedPr(470, "acme/api", 40, 8, 30),
  mergedPr(55, "acme/web", 30, 20, 26),
  mergedPr(14, "initech/worker", 80, 50, 70),
  mergedPr(203, "widgets-inc/frontend", 12, 3, null),
  mergedPr(466, "acme/api", 260, 190, 230),
];

// Keyed by the fragment of the route path that identifies it, longest first so
// "pr-comments" is never matched by a shorter sibling.
export const BOARD = {
  "awaiting-reviewers": awaiting,
  "my-week": week,
  "my-merged": merged,
  "review-requests": reviews,
  "ready-to-merge": ready,
  "reviewed-prs": reviewed,
  "pr-comments": comments,
  "closed-prs": closed,
  "stuck-prs": stuck,
};

// Run this in the page, then press Refresh: every list refetches and lands on
// the synthetic board. Deliberately a patch over window.fetch rather than a
// server-side stub — it needs nothing running but the dev server, and it cannot
// leave a bypass behind in shipped code.
export function pageSnippet() {
  return `(() => {
  const board = ${JSON.stringify(BOARD)};
  const real = window.fetch;
  window.fetch = (input, init) => {
    const url = String(input && input.url ? input.url : input);
    const hit = Object.keys(board).find((k) => url.includes("/api/" + k));
    if (!hit) return real(input, init);
    return Promise.resolve(new Response(JSON.stringify(board[hit]), {
      status: 200, headers: { "content-type": "application/json" },
    }));
  };
  return "patched: " + Object.keys(board).join(", ");
})()`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(process.argv.includes("--json") ? JSON.stringify(BOARD, null, 2) : pageSnippet());
}
