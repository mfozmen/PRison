import { sumBudgets } from "@/lib/github/budget";
import { ghQuery } from "@/lib/github/client";
import { OWN_PR_IDS_QUERY, OWN_PRS_BY_ID_QUERY, searchNodes } from "@/lib/github/queries";

// Measured: 12 PRs with every heavy field take 2-4.4s, against a 10s timeout.
// The search caps at 50, so this is at most four batches, which ghQuery's
// three-wide gate runs as two rounds.
const BATCH = 12;

/** The viewer's open PRs in the search's own shape (`search.nodes`), so the
 * parsers read it unchanged. `rateLimit` is every leg's price added up. */
export async function fetchOwnOpenPrs(
  token: string,
  q: string,
): Promise<{ data: { search: { nodes: unknown[] }; rateLimit: unknown }; partial: boolean }> {
  const found = await ghQuery<unknown>(token, OWN_PR_IDS_QUERY, { q });
  const ids: string[] = searchNodes(found.data).map((n) => n?.id).filter(Boolean);
  const batches = [];
  for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
  const pages = await Promise.all(
    batches.map((b) => ghQuery<{ nodes?: unknown[] }>(token, OWN_PRS_BY_ID_QUERY, { ids: b })),
  );
  return {
    data: {
      // nodes(ids:) answers in the order asked, so search order survives.
      search: { nodes: pages.flatMap((p) => (Array.isArray(p.data?.nodes) ? p.data.nodes : [])) },
      rateLimit: sumBudgets(found.data, ...pages.map((p) => p.data)),
    },
    partial: found.partial || pages.some((p) => p.partial),
  };
}
