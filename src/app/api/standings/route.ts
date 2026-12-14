import { getPublicLeaderboard } from "@/lib/server/leaderboard";

/**
 * Public standings for the page's once-a-minute refresh. Same server-side cache as the page itself
 * (at most 60s old), so no browser or CDN copy is allowed on top of it: that only made data older.
 */
export async function GET() {
  const data = await getPublicLeaderboard();
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
