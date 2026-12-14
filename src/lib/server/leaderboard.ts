import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { toPublicLeaderboard, type PublicLeaderboard } from "@/lib/leaderboard/public";
import { loadLeaderboard, type LeaderboardData } from "./data";

/** Tag for everything read from Google Sheets; revalidate it after admin changes or on "Refresh now". */
export const SHEETS_CACHE_TAG = "google-sheets";

/**
 * Full leaderboard data, shared between visitors for at most a minute so pages don't hit the Google
 * API on every view.
 *
 * The expiry is deliberately under 5 minutes: that keeps the standings out of the prerendered page
 * (a "dynamic hole" behind the page's <Suspense>), so every visit is served data at most 60s old.
 * With a longer lifetime (the "minutes" preset expires after an hour) the standings were baked into
 * the prerender and served stale while revalidating, so a first visit showed old data until a refresh.
 */
export async function getLeaderboard(): Promise<LeaderboardData> {
  "use cache";
  cacheTag(SHEETS_CACHE_TAG);
  cacheLife({ stale: 30, revalidate: 30, expire: 60 });
  return loadLeaderboard();
}

/** The public subset: standings and rules only. */
export async function getPublicLeaderboard(): Promise<PublicLeaderboard> {
  const data = await getLeaderboard();
  return toPublicLeaderboard(data, {
    dataUpdatedAt: data.dataUpdatedAt,
    fetchedAt: data.fetchedAt,
    groups: data.config.groups,
    points: data.config.points,
  });
}
