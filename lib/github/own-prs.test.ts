import { describe, it, expect, vi, beforeEach } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));
vi.mock("@/lib/github/client", () => ({ ghQuery: queryMock }));

import { fetchOwnOpenPrs } from "./own-prs";
import { OWN_PR_IDS_QUERY, OWN_PRS_BY_ID_QUERY } from "./queries";

const price = (cost: number, remaining: number) => ({ cost, remaining, resetAt: "r" });

beforeEach(() => {
  queryMock.mockReset();
});

describe("fetchOwnOpenPrs", () => {
  it("finds the ids, fetches them in batches of 12, and keeps search order", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `id${i}`);
    queryMock.mockImplementation(async (_t: string, query: string, vars: { ids: string[] }) =>
      query === OWN_PR_IDS_QUERY
        ? { data: { search: { nodes: [...ids.map((id) => ({ id })), {}] }, rateLimit: price(1, 99) }, partial: false }
        : { data: { nodes: vars.ids.map((id: string) => ({ id })), rateLimit: price(1, 90) }, partial: false },
    );

    const { data, partial } = await fetchOwnOpenPrs("t", "is:open");

    expect(queryMock.mock.calls[0]).toEqual(["t", OWN_PR_IDS_QUERY, { q: "is:open" }]);
    const batches = queryMock.mock.calls.slice(1).map((c) => c[2].ids.length);
    expect(batches).toEqual([12, 12, 6]);
    expect(queryMock.mock.calls[1][1]).toBe(OWN_PRS_BY_ID_QUERY);
    expect(data.search.nodes.map((n) => (n as { id: string }).id)).toEqual(ids);
    expect(data.rateLimit).toEqual({ cost: 4, remaining: 90, resetAt: "r" });
    expect(partial).toBe(false);
  });

  it("is partial when any leg is", async () => {
    queryMock
      .mockResolvedValueOnce({ data: { search: { nodes: [{ id: "a" }] } }, partial: false })
      .mockResolvedValueOnce({ data: { nodes: [null] }, partial: true });
    const { data, partial } = await fetchOwnOpenPrs("t", "q");
    expect(partial).toBe(true);
    expect(data.search.nodes).toEqual([null]);
  });

  it("reads a batch without a nodes list as empty", async () => {
    queryMock
      .mockResolvedValueOnce({ data: { search: { nodes: [{ id: "a" }] } }, partial: false })
      .mockResolvedValueOnce({ data: null, partial: false });
    const { data } = await fetchOwnOpenPrs("t", "q");
    expect(data.search.nodes).toEqual([]);
  });

  it("asks nothing more when there are no open PRs", async () => {
    queryMock.mockResolvedValueOnce({ data: { search: { nodes: [] }, rateLimit: price(1, 5) }, partial: false });
    const { data } = await fetchOwnOpenPrs("t", "q");
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(data).toEqual({ search: { nodes: [] }, rateLimit: price(1, 5) });
  });
});
