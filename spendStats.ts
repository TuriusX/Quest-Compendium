/**
 * The stats page's spending (owner, Dec 4 2026: "overall costs of everything and then breaking it down from there"):
 * the spending record (spendLedger.ts, with the days before it rebuilt by scripts/reports/spendBackfill.ts) and Live
 * mode's own count (liveSpend), added up for a window of Central days and grouped by what the money went to.
 *
 * Only AI and search are counted: Google Cloud hosting, the database, the Store's and Stripe's fees aren't in it.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { spendDay } from './spendLedger';
import { SEARCH_DOLLARS } from './usage';

const DAY = 86_400_000;

export const SPEND_GROUPS = [
  { id: 'apps', label: 'Players in the apps' },
  { id: 'live', label: 'Live mode' },
  { id: 'website', label: 'Website' },
  { id: 'guides', label: 'Guides' },
  { id: 'local', label: 'Scripts on a computer' },
  { id: 'other', label: 'Other' },
] as const;
export type GroupId = (typeof SPEND_GROUPS)[number]['id'];

/** What an area's money went to: its group and the line inside it (detail: the area itself, for long lists). */
export function classify(source: string, area: string): { group: GroupId; line: string; detail?: string } {
  if (source === 'pipeline') return { group: 'guides', line: 'Nightly guide pipeline', detail: area };
  if (source === 'flagship') return { group: 'guides', line: 'Core and flagship guides', detail: area };
  if (source === 'local') return { group: 'local', line: area };
  const a = area;
  if (/^live_/.test(a)) return { group: 'live', line: 'Voice and lookups' };
  if (/^site_ask$/.test(a)) return { group: 'website', line: 'Ask box and homepage app' };
  if (/^site_/.test(a)) return { group: 'website', line: a === 'site_visual' ? 'Pictures' : a === 'site_fix' ? 'Suggest a fix' : a.replace(/^site_/, '') };
  if (/^(learn-facts|guide-check)$/.test(a)) return { group: 'guides', line: 'Answers improve the guides', detail: a === 'guide-check' ? 'after-answer guide check' : 'facts learned from answers' };
  if (/^admin_/.test(a)) return { group: 'other', line: 'Owner tools', detail: a.replace(/^admin_/, '') };
  if (/^(chat|card-summary|game-detect|web-search|report-answer|answer-feedback|guides)$/.test(a)) return { group: 'apps', line: 'Answers (Ask)' };
  if (/^(talk|account)$/.test(a)) return { group: 'apps', line: 'Talk' };
  if (/^(locate|locate-me|refind|refine|spot|facts)$/.test(a)) return { group: 'apps', line: 'Locate me and markers' };
  if (/^(visual|drawn|wiki-pic|game-art)$/.test(a)) return { group: 'apps', line: 'Pictures and visuals' };
  if (/^tts$/.test(a)) return { group: 'apps', line: 'Read aloud and voices' };
  if (/^worth$/.test(a)) return { group: 'apps', line: 'Worth getting here' };
  if (/^(achievement-help|achievements)$/.test(a)) return { group: 'apps', line: 'Achievement help' };
  if (/^(save-state|session-note)$/.test(a)) return { group: 'apps', line: 'Save record and session notes' };
  if (/^stream-game$/.test(a)) return { group: 'apps', line: 'Game detection' };
  if (/^discord$/.test(a)) return { group: 'apps', line: 'Discord asks' };
  if (/^chronicle$/.test(a)) return { group: 'apps', line: 'Stories (Previously on…)' };
  if (a === 'failed-calls') return { group: 'other', line: 'Failed calls (counted at their worst case)' };
  if (a === 'background') return { group: 'other', line: 'Server background work' };
  return { group: 'other', line: a };
}

type Line = { label: string; d: number; n: number; s: number; detail: Map<string, number> };

/** Pure: the window's spending from the day documents (for tests). */
export function spendFrom(o: { docs: any[]; live: Record<string, number>; days: string[]; prevDays: string[]; seriesDays: string[]; monthDays: string[]; localMonth: number; startedDay: string | null }) {
  const inWin = new Set(o.days), inPrev = new Set(o.prevDays), inMonth = new Set(o.monthDays);
  const groups = new Map<GroupId, { d: number; lines: Map<string, Line> }>();
  const models = new Map<string, { d: number; n: number }>();
  const series = new Map(o.seriesDays.map((d) => [d, { day: d, total: 0, ...Object.fromEntries(SPEND_GROUPS.map((g) => [g.id, 0])) } as Record<string, any>]));
  let total = 0, prev = 0, month = 0, searches = 0, modelsFrom: string | null = null, ledgerLocalMonth = 0;
  const addLine = (g: GroupId, label: string, d: number, n: number, s: number, detail?: string) => {
    const G = groups.get(g) || { d: 0, lines: new Map() };
    const L = G.lines.get(label) || { label, d: 0, n: 0, s: 0, detail: new Map() };
    L.d += d; L.n += n; L.s += s;
    if (detail) L.detail.set(detail, (L.detail.get(detail) || 0) + d);
    G.lines.set(label, L); G.d += d; groups.set(g, G);
  };
  for (const doc of o.docs) {
    const day = String(doc.day || ''), source = String(doc.source || '');
    for (const [area, c] of Object.entries((doc.areas || {}) as Record<string, any>)) {
      const d = Number(c?.d) || 0, n = Number(c?.n) || 0, s = Number(c?.s) || 0;
      const k = classify(source, area);
      if (k.group === 'live') continue; // Live's own count (liveSpend) includes its lookups
      if (inWin.has(day)) { addLine(k.group, k.line, d, n, s, k.detail); total += d; searches += s; }
      if (inPrev.has(day)) prev += d;
      if (inMonth.has(day)) { month += d; if (k.group === 'local') ledgerLocalMonth += d; }
      const row = series.get(day);
      if (row) { row[k.group] += d; row.total += d; }
    }
    if (inWin.has(day)) for (const [m, c] of Object.entries((doc.models || {}) as Record<string, any>)) {
      const x = models.get(m) || { d: 0, n: 0 };
      models.set(m, { d: x.d + (Number(c?.d) || 0), n: x.n + (Number(c?.n) || 0) });
      if (!modelsFrom || day < modelsFrom) modelsFrom = day;
    }
  }
  for (const [day, usd] of Object.entries(o.live)) {
    if (inWin.has(day)) { addLine('live', 'Voice and lookups', usd, 0, 0); total += usd; }
    if (inPrev.has(day)) prev += usd;
    if (inMonth.has(day)) month += usd;
    const row = series.get(day);
    if (row) { row.live += usd; row.total += usd; }
  }
  // Scripts run on a computer were counted by month only before the record began: the month's rest is added to it.
  const localBefore = Math.max(0, o.localMonth - ledgerLocalMonth);
  const monthWithLocal = month + localBefore;
  const today = o.monthDays[o.monthDays.length - 1] || '';
  const [y, m, dd] = today.split('-').map(Number);
  const daysInMonth = y ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
  return {
    total, prev, searches, searchDollars: searches * SEARCH_DOLLARS,
    groups: SPEND_GROUPS.map((g) => {
      const G = groups.get(g.id);
      return {
        id: g.id, label: g.label, d: G?.d || 0,
        lines: G ? [...G.lines.values()].sort((a, b) => b.d - a.d).map((l) => ({ label: l.label, d: l.d, n: l.n, s: l.s, detail: [...l.detail].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, d]) => ({ label, d })) })) : [],
      };
    }).filter((g) => g.d > 0.00001).sort((a, b) => b.d - a.d),
    models: [...models].map(([model, x]) => ({ model, ...x })).sort((a, b) => b.d - a.d),
    modelsFrom,
    series: [...series.values()],
    month: { total: monthWithLocal, localBefore, projected: dd ? (monthWithLocal / dd) * daysInMonth : 0, day: dd || 0, daysInMonth },
    startedDay: o.startedDay,
    beforeStart: !!o.startedDay && o.days[0] < o.startedDay,
  };
}

/** The spending for the last `n` Central days (today included), with the window before it and 30 days for the chart. */
export async function spendStats(n: number, now = Date.now()) {
  const db = getFirestore();
  const dayList = (count: number, endOffset = 0) => Array.from({ length: count }, (_, i) => spendDay(now - (endOffset + count - 1 - i) * DAY));
  const days = dayList(n), prevDays = dayList(n, n), seriesDays = dayList(30);
  const today = days[days.length - 1];
  const monthDays = Array.from({ length: Number(today.slice(8)) }, (_, i) => `${today.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
  const first = [prevDays[0], seriesDays[0], monthDays[0]].sort()[0];
  const [snap, meta, local, liveDocs] = await Promise.all([
    db.collection('spendDays').where('day', '>=', first).where('day', '<=', today).get(),
    db.collection('system').doc('spendLedger').get(),
    db.collection('system').doc('localSpend').get(),
    // Live's days are UTC days (liveMode.ts liveDay): read by id, close enough for a day's total.
    db.getAll(...[...new Set([...prevDays, ...seriesDays, ...monthDays, ...days])].map((d) => db.collection('liveSpend').doc(d))),
  ]);
  const live: Record<string, number> = {};
  for (const d of liveDocs) if (d.exists) live[d.id] = Number((d.data() as any)?.usd) || 0;
  const startedAt = Number((meta.data() as any)?.startedAt) || 0;
  const localMonth = Number(((local.data() as any)?.months || {})[today.slice(0, 7)]?.dollars) || 0;
  const months = Object.entries(((local.data() as any)?.months || {}) as Record<string, any>).map(([m, v]) => ({ month: m, dollars: Number(v?.dollars) || 0 })).sort((a, b) => a.month.localeCompare(b.month));
  return {
    ...spendFrom({ docs: snap.docs.map((d) => d.data()), live, days, prevDays, seriesDays, monthDays, localMonth: startedAt && spendDay(startedAt) > monthDays[0] ? localMonth : 0, startedDay: startedAt ? spendDay(startedAt) : null }),
    localMonths: months.slice(-3),
  };
}
