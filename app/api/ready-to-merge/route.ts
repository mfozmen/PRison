import { budgetHeaders, sumBudgets } from "@/lib/github/budget";
import { upstreamErrorResponse } from "@/lib/github/errors";
import { ghQuery } from "@/lib/github/client";
import { READY_PRS_QUERY, searchQuery, searchNodes, parseReadyPrs } from "@/lib/github/queries";
import { resolveScope } from "@/lib/github/scope";
import { readToken } from "@/lib/session";

// GitHub works out mergeability lazily: after the base branch moves, a PR reads
// UNKNOWN until the first request sets the computation off. Taking that answer
// at face value dropped an approved, green PR out of this list for one refresh
// — and, with a review still requested, into "Waiting on others" — before the
// next refresh put it back. Asking once more after the nudge settles it.
const UNKNOWN_RETRY_MS = 1500;

const hasUnknown = (data: unknown): boolean =>
  searchNodes(data).some((n) => n?.mergeStateStatus === "UNKNOWN");

export async function GET(request: Request) {
  const token = await readToken();
  if (!token) return new Response("Unauthorized", { status: 401 });
  const scoped = resolveScope(request);
  if ("error" in scoped) return new Response(scoped.error, { status: 400 });
  try {
    const vars = { q: searchQuery("ready", scoped.scope) };
    const answers = [await ghQuery(token, READY_PRS_QUERY, vars)];
    if (hasUnknown(answers[0].data)) {
      await new Promise((r) => setTimeout(r, UNKNOWN_RETRY_MS));
      answers.push(await ghQuery(token, READY_PRS_QUERY, vars));
    }
    // The list and its X-Partial come from the last answer alone; every answer was paid for.
    const { data, partial } = answers[answers.length - 1];
    return Response.json(parseReadyPrs(data), {
      headers: budgetHeaders(
        sumBudgets(...answers.map((a) => a.data)),
        partial ? { "X-Partial": "1" } : {},
      ),
    });
  } catch (e) {
    return upstreamErrorResponse(e);
  }
}
