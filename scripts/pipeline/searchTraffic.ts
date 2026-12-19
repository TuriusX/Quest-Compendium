/**
 * Google Web traffic. Independent of the weekly, AI-assisted query review.
 * Run searchTraffic.ts without flags for a read-only preview. --save stores the
 * snapshot and flags the next publish. Neither mode runs guide generation.
 */
import { db } from '../guides/common';
import { type PageStatMap } from '../guides/pageStats';
import { scorecard, comparisonLine, recoveryActive } from './recovery';
import { hasTraffic, TRAFFIC_DOC, protectedStats } from '../guides/searchHold';
import { pageRefOf, token } from './searchConsole';

const property = 'sc-domain:questcompendium.com';
const endpoint = 'https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(property) + '/searchAnalytics/query';
type Row = { keys: string[]; clicks: number; impressions: number; position: number };
export type Day = { date: string; clicks: number; impressions: number; position: number };
const offset = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const median = (ns: number[]) => ns.slice().sort((a, b) => a - b)[Math.floor(ns.length / 2)];

// A page-only query includes clicks for which Google withholds the search phrase.
// Group translations before applying the threshold. Never add query and page counts.
export function trafficPages(rows: Row[]): PageStatMap {
  const pages: PageStatMap = {};
  for (const { keys, clicks, impressions, position } of rows) {
    const ref = pageRefOf(keys[0]);
    if (!ref?.slug || !impressions) continue;
    const id = ref.key + '/' + ref.slug;
    const [n, c, p] = pages[id] || [0, 0, 0];
    pages[id] = [n + impressions, c + clicks, (n * p + position * impressions) / (n + impressions)];
  }
  return Object.fromEntries(Object.entries(pages).filter(([, v]) => hasTraffic(v)));
}

type Baseline = { clicks: number; impressions: number };
export function assessTraffic(days: Day[], yesterday: string, incomplete?: string, incident?: Baseline) {
  const final = days.filter(d => d.date <= yesterday && (!incomplete || d.date < incomplete)).sort((a,b) => a.date.localeCompare(b.date));
  const latest = final.at(-1);
  if (!latest || final.length < 8) throw new Error('Insufficient completed days');
  const notes: string[] = [];
  let warning = false;
  let baseline = incident;
  const check = (day: Day, preliminary: boolean) => {
    const prior = final.filter(d => d.date < day.date).slice(-7);
    // Keep comparing a prolonged incident to the healthy week that preceded it.
    const c = baseline?.clicks ?? median(prior.map(d => d.clicks));
    const i = baseline?.impressions ?? median(prior.map(d => d.impressions));
    const drop = (c >= 10 && day.clicks <= c * 0.5) || (i >= 100 && day.impressions <= i * 0.5);
    warning ||= drop;
    if (drop) baseline ??= { clicks: c, impressions: i };
    notes.push(`${day.date}${preliminary ? ' (preliminary)' : ''} · ${day.clicks} clicks, ${day.impressions} impressions, position ${day.position.toFixed(1)} · 7-day baseline ${c} clicks and ${i} impressions${drop ? ' · down at least 50%' : ''}`);
  };
  check(latest, false);
  const fresh = days.find(d => d.date === yesterday && d.date !== latest.date);
  if (fresh) check(fresh, true);
  const stale = latest.date < offset(yesterday, -2) || final.slice(-8)[0].date !== offset(latest.date, -7);
  if (stale) notes.push('Google data delayed or missing. Missing days are not counted as zero.');
  return { warning: warning || stale, latest, line: notes.join(' | '), incident: warning || stale ? baseline ?? null : null };
}

async function read(tok: string, dimension: 'date' | 'page', startDate: string, endDate: string, dataState: 'final' | 'all' = 'all') {
  const res = await fetch(endpoint, {
    method: 'POST', signal: AbortSignal.timeout(25000),
    headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate, endDate, type: 'web', dimensions: [dimension], dataState, rowLimit: 25000 }),
  });
  if (!res.ok) throw new Error('Search Console HTTP ' + res.status);
  const j = await res.json();
  const rows: Row[] = j.rows;
  // Well over the current sitemap size. A truncated or failed pull must never remove protection.
  if (!Array.isArray(rows) || !rows.length || rows.length >= 25000 || rows.some(r => !r.keys?.[0] ||
    ![r.clicks, r.impressions, r.position].every(n => Number.isFinite(n) && n >= 0))) throw new Error('Incomplete traffic report');
  return { rows };
}

// The "all" response can include a provisional day without a first_incomplete_date.
// Use the final series as the authority and include only newer dates from "all".
export function trafficTimeline(complete: Day[], all: Day[]) {
  const last = complete.map(day => day.date).sort().at(-1);
  if (!last) throw new Error('No final traffic data');
  const fresh = all.filter(day => day.date > last).sort((a,b) => a.date.localeCompare(b.date));
  return { days: [...complete, ...fresh].sort((a,b) => a.date.localeCompare(b.date)), incomplete: fresh[0]?.date };
}

export async function refreshSearchTraffic(save: boolean) {
  const tok = await token(AbortSignal.timeout(8000));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const end = offset(today, -1), start = offset(end, -27);
  const toDays = (data: {rows: Row[]}) => data.rows.map(({ keys, clicks, impressions, position }) => ({ date: keys[0], clicks, impressions, position }));
  const final = toDays(await read(tok, 'date', start, end, 'final'));
  const daily = trafficTimeline(final, toDays(await read(tok, 'date', start, end)));
  const {days} = daily;
  const doc = db().collection('system').doc(TRAFFIC_DOC);
  const previous = (await doc.get()).data();
  const result = assessTraffic(days, end, daily.incomplete, previous?.incident || undefined);
  let line = (result.warning ? '⚠️ Google Web · ' : 'Google Web · ') + result.line;
  const old: PageStatMap = previous?.pages || {};
  let pages = trafficPages((await read(tok, 'page', start, end)).rows);
  if (!Object.keys(pages).length) throw new Error('No eligible pages in report');
  // A traffic crash or reporting gap must not cause another round of exclusions.
  if (result.warning) pages = protectedStats(old,pages);
  // A separate, bounded document holds aggregate page measurements only. Never use
  // incident carry-forwards, provisional days or the thresholded protection map here.
  if (recoveryActive()) {
    try {
      const last = final.map(d=>d.date).sort().at(-1)!;
      const ref = db().collection('system').doc('missablesReview');
      const prev = (await ref.get()).data() || {};
      const ranges = [
        ['healthy','2026-12-10','2026-12-16'],
        ['launch','2026-12-19','2026-12-25'],
        ['fourWeeks','2026-12-26','2027-01-22'],
        ['week_'+last, offset(last,-6),last],
      ];
      const changes:Record<string,ReturnType<typeof scorecard>>={};
      for(const [id,from,to] of ranges) {
        if(to>last || prev[id])continue;
        const duplicate = Object.values(changes).find(c=>c.start===from && c.end===to);
        changes[id] = duplicate || scorecard((await read(tok,'page',from,to,'final')).rows,from,to);
      }
      if(save && Object.keys(changes).length)await ref.set(changes,{merge:true});
      const reports={...prev,...changes};
      line+=' | '+comparisonLine(reports['week_'+last]);
      if(changes.fourWeeks) line+=' | '+comparisonLine(changes.fourWeeks);
    } catch { line+=' | Missables comparison unavailable. Retrying on the next run.'; }
  }
  const added = Object.keys(pages).filter(id => !old[id]).length;
  const removed = Object.keys(old).filter(id => !pages[id]).length;
  const changed = added + removed > 0;
  if (previous?.warning && !result.warning) line = 'Google traffic alert cleared. ' + line;
  if (save) {
    const pulledAt = Date.now();
    const batch = db().batch();
    batch.set(doc, { pulledAt, changedAt: changed ? pulledAt : previous?.changedAt || pulledAt, incident: result.incident,
      range: { start, end }, pages, days, firstIncomplete: daily.incomplete || null, warning: result.warning, line });
    // Commit with sitePending's dirty marker so a failed write can never lose a republish.
    if (changed) batch.set(db().collection('system').doc('editor'), { dirtyAt: pulledAt, dirtyBy: 'searchTraffic' }, { merge: true });
    await batch.commit();
  }
  console.log(line, 'Protected guide pages', Object.keys(pages).length, 'added', added, 'removed', removed);
  return line;
}

if (/searchTraffic\.ts$/.test(process.argv[1] || '')) {
  refreshSearchTraffic(process.argv.includes('--save')).then(() => process.exit(0)).catch(e => {
    console.error('Search traffic check failed', e.name, String(e.message).slice(0, 120));
    process.exit(1);
  });
}
