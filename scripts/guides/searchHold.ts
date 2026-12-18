/**
 * Weak pages kept out of Google until they're verified (owner, Nov 7 2026, roadmap item 27). A live area page is held
 * (served with "noindex, follow" and left out of the sitemap; still on the site, in its guide's lists, search and the
 * apps) while all of these hold:
 *
 *   - it is unchecked: written without sources (verified === false);
 *   - neither the weekly query report nor the daily page totals show a click or 10+ impressions
 *     (28 days, all languages together). Google omits anonymous queries from query-level reports.
 *   - it was live for that whole window (first seen no later than HOLD_WINDOW_SLACK days after the window starts);
 *   - it has been live at least HOLD_MIN_DAYS (42): a new guide (a remake, a launch-day guide) is never held.
 *
 * Verification or positive traffic evidence restores sitemap eligibility. Eligible unchecked pages
 * go to the front of the re-verification queue (novemberWork.ts --front-traffic).
 * The publisher skips automatic holds when the weekly data is unavailable.
 *
 * When each page was first live: system/searchHold.firstSeen ("key/slug" -> ms). Seeded Nov 7 2026 from the site's git
 * history (pages committed from Sep 29 to Oct 6) and the seeding day for the rest; publish.ts adds new pages the
 * first night they are live. publish.ts also saves the night's count (system/searchHold.held) for Monday's summary.
 */
import { db } from './common';
import type { PageStatMap } from './pageStats';

export const HOLD_IMPRESSIONS = 10;
export const HOLD_MIN_DAYS = 42;
export const HOLD_WINDOW_SLACK = 3;
const DAY = 86_400_000;
export const HOLD_DOC = () => db().collection('system').doc('searchHold');
export const TRAFFIC_DOC = 'searchTraffic';

export function hasTraffic(v?: number[]) {
  return (v?.[1] ?? 0) > 0 || (v?.[0] ?? 0) >= HOLD_IMPRESSIONS;
}

// Overlapping windows. Preserve evidence from either source without counting a click twice.
export function protectedStats(weekly: PageStatMap, daily: PageStatMap): PageStatMap {
  const result = { ...weekly };
  for (const [id, v] of Object.entries(daily)) {
    const old = weekly[id];
    result[id] = old ? [Math.max(v[0], old[0]), Math.max(v[1], old[1]), v[2]] : v;
  }
  return result;
}

export type HoldState = { firstSeen: Record<string, number>; windowStart: number; stats: Record<string, [number, number, number]> };

/** What the rule needs: when pages were first live, and the latest Search Console window and numbers. */
export async function loadHoldState(): Promise<HoldState> {
  const [h, sc, daily] = await Promise.all([HOLD_DOC().get(), db().collection('system').doc('searchConsolePages').get(),
    db().collection('system').doc(TRAFFIC_DOC).get()]);
  const range: any = (sc.data() as any)?.range || {};
  const windowStart = range.start ? Date.parse(`${range.start}T00:00:00Z`) : 0;
  const weekly = sc.data()?.pages;
  if (!windowStart || !weekly || !Object.keys(weekly).length) throw new Error('Missing weekly Search Console page totals');
  return { firstSeen: h.data()?.firstSeen || {}, windowStart, stats: protectedStats(weekly, daily.data()?.pages || {}) };
}

/** Is this live area page held out of the index tonight? */
export function isHeld(s: HoldState, key: string, slug: string, verified: unknown, now = Date.now()): boolean {
  if (verified !== false || !s.windowStart) return false;
  const first = Number(s.firstSeen[`${key}/${slug}`] || 0);
  if (!first || first > s.windowStart + HOLD_WINDOW_SLACK * DAY || now - first < HOLD_MIN_DAYS * DAY) return false;
  return !hasTraffic(s.stats[`${key}/${slug}`]);
}
