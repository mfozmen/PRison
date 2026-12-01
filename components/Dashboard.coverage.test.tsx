import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, fireEvent, waitFor, act } from "@testing-library/react";
import { Dashboard } from "./Dashboard";
import { stuckPr, readyPr, prComment, reviewRequest } from "@/lib/fixtures";
import { POLL_INTERVAL_OPTIONS } from "@/lib/notify";

// The corners of the board the other suites don't reach: odd stored values,
// odd server answers, answers that land after the scope moved on, and the
// snooze and copy controls on the columns that aren't review requests.

const ORGS = [
  { login: "acme", avatarUrl: "a" },
  { login: "beta", avatarUrl: "b" },
];
const H = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * H).toISOString();

const ROUTES = {
  stuck: "stuck-prs",
  reviews: "review-requests",
  ready: "ready-to-merge",
  comments: "pr-comments",
  awaiting: "awaiting-reviewers",
  week: "my-week",
} as const;
type Route = keyof typeof ROUTES;

/** Every list empty unless given; a route in `failing` answers 502 until removed. */
function serve(lists: Partial<Record<Route, unknown>>, failing = new Set<Route>()) {
  return vi.fn((url: string) => {
    if (String(url).includes("/api/poll-interval")) return Promise.reject(new Error("offline"));
    const route = (Object.keys(ROUTES) as Route[]).find((k) => String(url).includes(ROUTES[k]));
    const failed = route !== undefined && failing.has(route);
    return Promise.resolve({
      ok: !failed,
      status: failed ? 502 : 200,
      headers: { get: () => null },
      json: () => Promise.resolve(route ? (lists[route] ?? []) : []),
    });
  }) as unknown as typeof fetch;
}

const calls = (part: string) =>
  (global.fetch as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).includes(part));
const column = (id: string) => document.getElementById(id)!;
const awaiting = (over: Record<string, unknown> = {}) => ({
  id: "a1", title: "held by a review", url: "https://github.com/acme/api/pull/1",
  number: 1, repo: "acme/api", isDraft: false, waitingSince: ago(72),
  reviewers: [{ name: "alice", team: false, state: "requested", since: ago(72) }],
  ...over,
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe("Restoring the last session", () => {
  it("scopes the first load to a stored repo", async () => {
    localStorage.setItem("prison.repo", "acme/api");
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/stuck-prs?repo=acme%2Fapi")).toHaveLength(1));
  });

  it("ignores a stored repo that isn't owner/name", async () => {
    localStorage.setItem("prison.repo", "not a repo");
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/stuck-prs")).toHaveLength(1));
    expect(calls("repo=")).toHaveLength(0);
  });

  it("shows comments already marked seen when hiding them was turned off", async () => {
    const c = prComment();
    localStorage.setItem("prison.seenComments", JSON.stringify({ [c.id]: c.commentedAt }));
    localStorage.setItem("prison.hideSeen", "false");
    global.fetch = serve({ stuck: [stuckPr()], comments: [c] });
    render(<Dashboard orgs={ORGS} login="me" />);
    expect(await within(column("comments-awaiting-reply")).findByText(c.preview)).toBeInTheDocument();
  });

  it("leaves every side open when the stored folds aren't a list", async () => {
    localStorage.setItem("prison.foldedSides", '{"others":true}');
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(document.getElementById("side-others")).toBeInTheDocument());
    expect(document.getElementById("side-mine")).toBeInTheDocument();
  });

  it("restores the time budget picked last time", async () => {
    localStorage.setItem("prison.timeBudget", "15");
    global.fetch = serve({ reviews: [reviewRequest()] });
    render(<Dashboard orgs={ORGS} login="me" />);
    const strip = await screen.findByRole("region", { name: "Next move" });
    expect(within(strip).getByRole("button", { name: "15 min" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Odd server answers", () => {
  it("draws nothing waiting on others when that route answers with something not a list", async () => {
    global.fetch = serve({ awaiting: { message: "nope" } });
    render(<Dashboard orgs={ORGS} login="me" />);
    expect(
      await within(column("waiting-on-others")).findByText(/none of your prs is waiting on a reviewer/i),
    ).toBeInTheDocument();
  });

  it("reads a week that isn't a list as an empty week", async () => {
    global.fetch = serve({ week: { message: "nope" } });
    render(<Dashboard orgs={ORGS} login="me" />);
    const card = await screen.findByRole("region", { name: "Your reviewing" });
    expect(await within(card).findByText("No reviews in the last two weeks.")).toBeInTheDocument();
  });

  it("asks again when the cached week is not JSON", async () => {
    localStorage.setItem("prison.week", "{broken");
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/my-week")).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem("prison.week")!)).toMatchObject({ login: "me", facts: [] });
  });

  it("keeps the picked interval when the server can't be told about it", async () => {
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/stuck-prs")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("tab", { name: "Auto refresh" }));
    const option = POLL_INTERVAL_OPTIONS[0];
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: /auto refresh interval/i })).getByRole("radio", { name: option.label }),
    );
    await waitFor(() => expect(calls("/api/poll-interval")).toHaveLength(1));
    expect(localStorage.getItem("prison.pollInterval")).toBe(String(option.ms));
  });
});

describe("A week answer that lands after the scope moved on", () => {
  // The first scope's my-week answer is held back until the second's is in.
  function serveHeld() {
    const held: ((r: unknown) => void)[] = [];
    const base = serve({ week: [] });
    global.fetch = vi.fn((url: string) =>
      String(url).includes("/api/my-week") && held.length === 0
        ? new Promise((resolve) => held.push(resolve))
        : base(url),
    ) as unknown as typeof fetch;
    return held;
  }
  const json = (ok: boolean, body: unknown) => ({ ok, status: ok ? 200 : 502, json: () => Promise.resolve(body) });

  async function switchScope() {
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/my-week")).toHaveLength(1));
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by organization" }), { target: { value: "beta" } });
    await waitFor(() => expect(calls("/api/my-week?org=beta")).toHaveLength(1));
    const card = screen.getByRole("region", { name: "Your reviewing" });
    await within(card).findByText("No reviews in the last two weeks.");
    return card;
  }

  it("does not cache or draw the old scope's week", async () => {
    const held = serveHeld();
    const card = await switchScope();
    const stale = [{ prId: "1", title: "pr 1", url: "https://github.com/acme/api/pull/1", repo: "acme/api",
      number: 1, author: "dave", submittedAt: ago(2), waitedMs: 3 * H }];
    await act(async () => held[0](json(true, stale)));
    expect(within(card).getByText("No reviews in the last two weeks.")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("prison.week")!)).toMatchObject({ qs: "?org=beta", facts: [] });
  });

  it("does not report the old scope's failure", async () => {
    const held = serveHeld();
    const card = await switchScope();
    await act(async () => held[0](json(false, null)));
    expect(within(card).queryByText(/couldn.t load your reviews/i)).toBeNull();
    expect(within(card).getByText("No reviews in the last two weeks.")).toBeInTheDocument();
  });
});

describe("Review size on the row", () => {
  it("counts a missing side of the diff as zero and says line and file in the singular only for one", async () => {
    global.fetch = serve({
      reviews: [
        reviewRequest({ id: "r1", title: "one line", additions: 1 }),
        reviewRequest({ id: "r2", title: "two files", changedFiles: 2 }),
      ],
    });
    render(<Dashboard orgs={ORGS} login="me" />);
    const col = column("waiting-on-your-review");
    expect(await within(col).findByText("~5 min · 1 line · 0 files")).toBeInTheDocument();
    expect(within(col).getByText("~5 min · 0 lines · 2 files")).toBeInTheDocument();
  });
});

describe("Stuck rows", () => {
  it("moves a PR held only by a review and an ignored pending check to Waiting on others", async () => {
    localStorage.setItem("prison.ignoredChecks", JSON.stringify({ orgs: {}, repos: { "acme/api": ["lint"] } }));
    global.fetch = serve({
      stuck: [
        stuckPr({ id: "a1", title: "only lint left", pending: ["lint"], reviewDecision: "REVIEW_REQUIRED" }),
        stuckPr({ id: "a2", title: "still building", pending: ["build"], reviewDecision: "REVIEW_REQUIRED" }),
      ],
      awaiting: [awaiting({ id: "a1", title: "only lint left" }), awaiting({ id: "a2", title: "still building" })],
    });
    render(<Dashboard orgs={ORGS} login="me" />);
    const stuck = column("stuck-on-checks");
    expect(await within(stuck).findByText("still building")).toBeInTheDocument();
    expect(within(stuck).queryByText("only lint left")).toBeNull();
    expect(within(column("waiting-on-others")).getByText("only lint left")).toBeInTheDocument();
  });

  it("counts unnamed checks, and says nothing for a PR with none", async () => {
    global.fetch = serve({
      stuck: [
        stuckPr({ id: "s1", title: "unnamed pending", pendingChecks: 2 }),
        stuckPr({ id: "s2", title: "fresh draft", isDraft: true }),
      ],
    });
    render(<Dashboard orgs={ORGS} login="me" />);
    const stuck = column("stuck-on-checks");
    expect(await within(stuck).findByText("0 failing · 2 pending")).toBeInTheDocument();
    expect(within(stuck).getByText("fresh draft")).toBeInTheDocument();
    expect(within(stuck).getAllByText(/failing ·/)).toHaveLength(1);
  });
});

describe("Snoozing outside the review queue", () => {
  async function snooze(columnId: string, title: string) {
    const col = column(columnId);
    fireEvent.click(await within(col).findByRole("button", { name: `Snooze ${title}` }));
    fireEvent.click(within(col).getByRole("menuitem", { name: "Until it changes" }));
    expect(within(col).queryByRole("link", { name: new RegExp(`^Open ${title}`) })).toBeNull();
    expect(within(col).getByRole("button", { name: `Wake ${title}` })).toBeInTheDocument();
  }

  it("folds a stuck PR", async () => {
    global.fetch = serve({ stuck: [stuckPr({ failing: ["build"] })] });
    render(<Dashboard orgs={ORGS} login="me" />);
    await snooze("stuck-on-checks", "Add pagination to the report list");
  });

  it("folds a PR ready to merge", async () => {
    global.fetch = serve({ ready: [readyPr()] });
    render(<Dashboard orgs={ORGS} login="me" />);
    await snooze("ready-to-merge", "Bump the client timeout");
  });

  it("folds a comment on your PR", async () => {
    const c = prComment();
    global.fetch = serve({ stuck: [stuckPr()], comments: [c] });
    render(<Dashboard orgs={ORGS} login="me" />);
    const col = column("comments-awaiting-reply");
    fireEvent.click(await within(col).findByRole("button", { name: `Snooze ${c.preview}` }));
    fireEvent.click(within(col).getByRole("menuitem", { name: "Until it changes" }));
    expect(within(col).getByRole("button", { name: `Wake ${c.preview}` })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("prison.snoozes")!)).toEqual({
      [c.id]: { kind: "change", mark: c.commentedAt },
    });
  });
});

describe("Comment rows", () => {
  it("labels a PR-conversation comment as such", async () => {
    global.fetch = serve({ stuck: [stuckPr()], comments: [prComment({ source: "conversation", path: undefined })] });
    render(<Dashboard orgs={ORGS} login="me" />);
    expect(await within(column("comments-awaiting-reply")).findByText("Conversation")).toBeInTheDocument();
  });
});

describe("Search box", () => {
  it("clears on Escape and only on Escape", async () => {
    global.fetch = serve({});
    render(<Dashboard orgs={ORGS} login="me" />);
    const box = screen.getByRole("searchbox", { name: "Search the board" });
    fireEvent.change(box, { target: { value: "pagination" } });
    fireEvent.keyDown(box, { key: "a" });
    expect(box).toHaveValue("pagination");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).toHaveValue("");
  });
});

describe("A folded side", () => {
  it("still offers Retry for a list that failed, and drops it once the list loads", async () => {
    const failing = new Set<Route>(["reviews"]);
    global.fetch = serve({}, failing);
    render(<Dashboard orgs={ORGS} login="me" />);
    await waitFor(() => expect(calls("/api/review-requests")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "OTHERS' PRS" }));
    const retry = await screen.findByRole("button", { name: "Retry" });
    failing.clear();
    fireEvent.click(retry);
    await waitFor(() => expect(calls("/api/review-requests")).toHaveLength(2));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Retry" })).toBeNull());
  });
});

describe("Waiting on others", () => {
  it("lists the longest wait first", async () => {
    global.fetch = serve({
      awaiting: [awaiting({ id: "a1", title: "newer", waitingSince: ago(5) }), awaiting({ id: "a2", title: "older", waitingSince: ago(50) })],
    });
    render(<Dashboard orgs={ORGS} login="me" />);
    const col = column("waiting-on-others");
    await within(col).findByText("newer");
    const titles = within(col).getAllByText(/^(newer|older)$/).map((el) => el.textContent);
    expect(titles).toEqual(["older", "newer"]);
  });

  it("groups by repo with a link to each repo", async () => {
    localStorage.setItem("prison.groupBy", "repo");
    global.fetch = serve({ awaiting: [awaiting()] });
    render(<Dashboard orgs={ORGS} login="me" />);
    expect(
      await within(column("waiting-on-others")).findByRole("link", { name: "Open acme/api on GitHub" }),
    ).toHaveAttribute("href", "https://github.com/acme/api");
  });

  it("leaves the button as it was when the clipboard refuses", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    global.fetch = serve({ awaiting: [awaiting()] });
    render(<Dashboard orgs={ORGS} login="me" />);
    const col = column("waiting-on-others");
    fireEvent.click(await within(col).findByRole("button", { name: "Copy reminder" }));
    await act(async () => {});
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(within(col).queryByText(/copied/i)).toBeNull();
  });

  it("keeps the newer copy's confirmation when the older one times out", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    global.fetch = serve({
      awaiting: [awaiting({ id: "a1", title: "first" }), awaiting({ id: "a2", title: "second", waitingSince: ago(10) })],
    });
    render(<Dashboard orgs={ORGS} login="me" />);
    const col = column("waiting-on-others");
    await within(col).findByText("first");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const row = (title: string) => within(col).getByText(title).closest("li")!;
    fireEvent.click(within(row("first")).getByRole("button", { name: "Copy reminder" }));
    expect(await within(row("first")).findByText(/copied/i)).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(1000));
    fireEvent.click(within(row("second")).getByRole("button", { name: "Copy reminder" }));
    expect(await within(row("second")).findByText(/copied/i)).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(1100)); // the first copy's timer
    expect(within(row("second")).getByText(/copied/i)).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTime(1000)); // the second's
    expect(within(col).queryByText(/copied/i)).toBeNull();
  });
});
