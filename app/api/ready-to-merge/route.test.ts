import { describe, it, expect, vi, beforeEach } from "vitest";

const { readTokenMock, queryMock } = vi.hoisted(() => ({
  readTokenMock: vi.fn(),
  queryMock: vi.fn(),
}));

vi.mock("@/lib/session", () => ({
  readToken: readTokenMock,
  readLogin: vi.fn(),
}));
vi.mock("@/lib/github/client", () => ({ ghQuery: queryMock }));

import { GET } from "./route";

function req(url: string) {
  return new Request(url);
}

const READY_RAW = {
  search: {
    nodes: [
      {
        id: "1",
        title: "ready",
        url: "https://github.com/acme/b/pull/1",
        number: 1,
        reviewDecision: "APPROVED",
        mergeStateStatus: "CLEAN",
        isDraft: false,
        repository: { nameWithOwner: "acme/b" },
        commits: {
          nodes: [
            {
              commit: {
                pushedDate: "2026-06-25T00:00:00Z",
                committedDate: "2026-06-24T00:00:00Z",
              },
            },
          ],
        },
      },
    ],
  },
};

beforeEach(() => {
  readTokenMock.mockReset();
  queryMock.mockReset();
});

describe("GET /api/ready-to-merge", () => {
  it("returns 401 when there is no token", async () => {
    readTokenMock.mockResolvedValue(null);
    const res = await GET(req("http://x/api/ready-to-merge"));
    expect(res.status).toBe(401);
  });

  it("returns 400 when org contains invalid characters", async () => {
    readTokenMock.mockResolvedValue("t");
    const res = await GET(req("http://x/api/ready-to-merge?org=acme+repo%3Ax%2Fy"));
    expect(res.status).toBe(400);
  });

  it("returns parsed ready PRs scoped to an org", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: false });
    const res = await GET(req("http://x/api/ready-to-merge?org=acme"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].readySince).toBe("2026-06-25T00:00:00Z");
    expect(queryMock.mock.calls[0][2].q).toBe(
      "is:open is:pr author:@me org:acme",
    );
  });

  it("spans everything (no org scope) when org is omitted", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: false });
    const res = await GET(req("http://x/api/ready-to-merge"));
    expect(res.status).toBe(200);
    expect(queryMock.mock.calls[0][2].q).toBe(
      "is:open is:pr author:@me",
    );
  });

  it("returns 502 when GitHub API throws", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockRejectedValue(new Error("network error"));
    const res = await GET(req("http://x/api/ready-to-merge?org=acme"));
    expect(res.status).toBe(502);
    expect(await res.text()).toBe("Upstream GitHub error");
  });

  it("returns parsed ready PRs scoped to a personal account (?user=mfozmen)", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: false });
    const res = await GET(req("http://x/api/ready-to-merge?user=mfozmen"));
    expect(res.status).toBe(200);
    expect(queryMock.mock.calls[0][2].q).toBe(
      "is:open is:pr author:@me user:mfozmen",
    );
  });

  it("returns 400 when user contains invalid characters", async () => {
    readTokenMock.mockResolvedValue("t");
    const res = await GET(req("http://x/api/ready-to-merge?user=invalid+char"));
    expect(res.status).toBe(400);
  });

  it("sets X-Partial header when ghQuery reports partial data", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: true });
    const res = await GET(req("http://x/api/ready-to-merge?org=acme"));
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Partial")).toBe("1");
  });

  it("omits X-Partial header when data is complete", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: false });
    const res = await GET(req("http://x/api/ready-to-merge?org=acme"));
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Partial")).toBeNull();
  });

  it("user wins over org when both are present", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: READY_RAW, partial: false });
    const res = await GET(req("http://x/api/ready-to-merge?org=acme&user=mfozmen"));
    expect(res.status).toBe(200);
    expect(queryMock.mock.calls[0][2].q).toContain("user:mfozmen");
    expect(queryMock.mock.calls[0][2].q).not.toContain("org:acme");
  });
});

// GitHub answers UNKNOWN while it recomputes mergeability after the base moved;
// the first ask starts that work, so a second one a moment later settles it.
describe("when GitHub has not worked out mergeability yet", () => {
  const withState = (state: string, cost: number) => ({
    search: { nodes: [{ ...READY_RAW.search.nodes[0], mergeStateStatus: state }] },
    rateLimit: { cost, remaining: 4000, resetAt: "2026-08-27T13:00:00.000Z" },
  });

  it("asks once more and lists the PR once it reads CLEAN", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    readTokenMock.mockResolvedValue("t");
    queryMock
      .mockResolvedValueOnce({ data: withState("UNKNOWN", 3), partial: false })
      .mockResolvedValueOnce({ data: withState("CLEAN", 4), partial: false });
    const pending = GET(req("http://x/api/ready-to-merge"));
    await vi.advanceTimersByTimeAsync(2000);
    const res = await pending;
    vi.useRealTimers();
    expect(queryMock).toHaveBeenCalledTimes(2);
    expect(await res.json()).toHaveLength(1);
    // Both asks were paid for, so both are reported.
    expect(res.headers.get("X-Cost")).toBe("7");
  });

  it("asks only once more, and drops a PR still UNKNOWN after it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: withState("UNKNOWN", 3), partial: false });
    const pending = GET(req("http://x/api/ready-to-merge"));
    await vi.advanceTimersByTimeAsync(5000);
    const res = await pending;
    vi.useRealTimers();
    expect(queryMock).toHaveBeenCalledTimes(2);
    expect(await res.json()).toHaveLength(0);
  });

  it("does not ask again when every state is already known", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({ data: withState("CLEAN", 3), partial: false });
    const res = await GET(req("http://x/api/ready-to-merge"));
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(res.headers.get("X-Cost")).toBe("3");
  });
});

// A spent hourly budget reaches every route, and the board can only name it
// if every route says so rather than flattening it into a bare 502.
describe("when GitHub's hourly budget is spent", () => {
  it("answers 429 with the reset time", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockRejectedValue(
      Object.assign(new Error("Request failed"), {
        errors: [{ type: "RATE_LIMITED" }],
        headers: { "x-ratelimit-reset": "1787828206" },
      }),
    );
    const res = await GET(new Request("http://localhost/api/ready-to-merge?user=me"));
    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Reset")).toBe("2026-08-27T10:56:46.000Z");
  });
});

// The price rides on every list, so every list has to be asked whether it
// carries it — the wiring is per route, and a dropped one is invisible.
describe("what it cost", () => {
  it("passes GitHub's own reckoning back to the browser", async () => {
    readTokenMock.mockResolvedValue("t");
    queryMock.mockResolvedValue({
      data: {
        search: { nodes: [] },
        rateLimit: { cost: 9, remaining: 4100, resetAt: "2026-08-27T13:00:00.000Z" },
      },
      partial: false,
    });
    const res = await GET(new Request("http://localhost/api/ready-to-merge?user=me"));
    expect(res.headers.get("X-Cost")).toBe("9");
    expect(res.headers.get("X-Budget-Remaining")).toBe("4100");
  });
});
