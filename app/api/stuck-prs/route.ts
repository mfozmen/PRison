import { budgetFrom, budgetHeaders } from "@/lib/github/budget";
import { upstreamErrorResponse } from "@/lib/github/errors";
import { fetchOwnOpenPrs } from "@/lib/github/own-prs";
import { searchQuery, parseStuckPrs } from "@/lib/github/queries";
import { resolveScope } from "@/lib/github/scope";
import { readToken } from "@/lib/session";

export async function GET(request: Request) {
  const token = await readToken();
  if (!token) return new Response("Unauthorized", { status: 401 });
  const scoped = resolveScope(request);
  if ("error" in scoped) return new Response(scoped.error, { status: 400 });
  try {
    const { data, partial } = await fetchOwnOpenPrs(token, searchQuery("author", scoped.scope));
    return Response.json(parseStuckPrs(data), {
      headers: budgetHeaders(budgetFrom(data), partial ? { "X-Partial": "1" } : {}),
    });
  } catch (e) {
    return upstreamErrorResponse(e);
  }
}
