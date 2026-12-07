/**
 * Record alerts by email (owner, Dec 6 2026: "Can I get a text message or email every time new records are broken in my
 * player stats? … questions per day, sign ups per day, talk questions per day, per week, month etc."; then email,
 * because Discord pings don't reach the phone while the desktop app is open).
 *
 * Six counts, each as a best day, best week (Monday to Sunday) and best month, in Central days like /admin/stats: Ask
 * questions, Talk replies, active players (asked or talked), sign-ups, new installs and free trials started. The owner's
 * and test accounts are left out, as everywhere else (ownerStats.ts).
 *
 * When today, this week or this month passes the best of an earlier one, one email says so, at the first check after
 * it happens. It isn't sent again for the same period: from then on the best belongs to the current period and just
 * grows. Checks run after player activity (activityHook.ts), at most every 10 minutes across all server instances
 * (a lease on system/records). Nothing runs without RECORDS_GMAIL.
 *
 * The first check works the bests out from all the history so far, without alerts, and sends one "Record alerts are
 * on" email listing them (the delivery test). If an email can't be sent, nothing is saved, so the next check tries again.
 *
 * Kept: system/records { best: { "day.q": { v, key } … }, checkedAt, since } and recordDays/{Central day} { q, t, ids }
 * for finished days (a check then reads about 40 small documents, not a month of hourly counts).
 *
 * Setting: RECORDS_GMAIL (Secret Manager "records-gmail"): line 1 the Gmail address that sends, line 2 its app
 * password, optional line 3 where to send (comma-separated; the sending address when left out).
 * Look without sending or saving: npx tsx scripts/reports/records.ts
 */
import nodemailer from 'nodemailer';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { dayOf, playerHash, realAccounts, whoToLeaveOut, type Who } from './ownerStats';
import { funnelInstalls } from './funnel';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const GAP = 10 * 60_000;
const STATS_URL = 'https://questcompendium.com/admin/stats';

export const METRICS = [
  { key: 'q', label: 'full answers' },
  { key: 't', label: 'quick answers' },
  { key: 'p', label: 'active players' },
  { key: 's', label: 'sign-ups' },
  { key: 'i', label: 'new installs' },
  { key: 'tr', label: 'free trials started' },
] as const;
export type MetricKey = (typeof METRICS)[number]['key'];
export const PERIODS = ['day', 'week', 'month'] as const;
export type Period = (typeof PERIODS)[number];
export type Counts = Record<MetricKey, number>;
export type DayRow = { q: number; t: number; ids: Set<string>; s: number; i: number; tr: number };
export type Best = { v: number; key: string };
export type Bests = Record<string, Best>; // "day.q" → { v, key }
export type Broken = { period: Period; metric: MetricKey; v: number; key: string; old: Best };

/** The Monday (a Central day) of the week a Central day is in. */
export function weekOf(day: string): string {
  const d = Date.parse(`${day}T00:00:00Z`);
  return new Date(d - ((new Date(d).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}
export const periodKey = (p: Period, day: string) => (p === 'day' ? day : p === 'week' ? weekOf(day) : day.slice(0, 7));

const emptyRow = (): DayRow => ({ q: 0, t: 0, ids: new Set(), s: 0, i: 0, tr: 0 });
const rowOf = (rows: Map<string, DayRow>, day: string) => { let r = rows.get(day); if (!r) rows.set(day, (r = emptyRow())); return r; };

/** Pure: the counts of each period (of one kind) the day rows touch, by its key. */
export function totals(rows: Map<string, DayRow>, p: Period): Map<string, Counts> {
  const out = new Map<string, Counts & { ids?: Set<string> }>();
  const ids = new Map<string, Set<string>>();
  for (const [day, r] of rows) {
    const k = periodKey(p, day);
    const c = out.get(k) || { q: 0, t: 0, p: 0, s: 0, i: 0, tr: 0 };
    c.q += r.q; c.t += r.t; c.s += r.s; c.i += r.i; c.tr += r.tr;
    const set = ids.get(k) || new Set<string>();
    r.ids.forEach((h) => set.add(h));
    ids.set(k, set);
    c.p = set.size;
    out.set(k, c);
  }
  return out;
}

/** Pure: the best of every count over all the periods in the rows (the earliest when tied; { v: 0, key: '' } for none). */
export function bestsOf(rows: Map<string, DayRow>): Bests {
  const best: Bests = {};
  for (const p of PERIODS) {
    const t = [...totals(rows, p)].sort(([a], [b]) => a.localeCompare(b));
    for (const m of METRICS) {
      let b: Best = { v: 0, key: '' };
      for (const [k, c] of t) if (c[m.key] > b.v) b = { v: c[m.key], key: k };
      best[`${p}.${m.key}`] = b;
    }
  }
  return best;
}

/** Pure: the current periods against the bests: the records broken, and the bests to keep. */
export function compare(bests: Bests, today: string, rows: Map<string, DayRow>): { next: Bests; broken: Broken[] } {
  const next: Bests = { ...bests };
  const broken: Broken[] = [];
  for (const p of PERIODS) {
    const key = periodKey(p, today);
    const counts = totals(rows, p).get(key) || { q: 0, t: 0, p: 0, s: 0, i: 0, tr: 0 };
    for (const m of METRICS) {
      const id = `${p}.${m.key}`, v = counts[m.key], b = bests[id] || { v: 0, key: '' };
      if (v <= b.v) continue;
      if (b.key !== key) broken.push({ period: p, metric: m.key, v, key, old: b });
      next[id] = { v, key };
    }
  }
  return { next, broken };
}

// ---- Reading the counts --------------------------------------------------------------------------------------------

/** The owner's anonymous ids and test accounts' (as /stats and /admin/stats build them). */
async function ownersOf(db: Firestore, w: Who): Promise<Set<string>> {
  const owners = new Set<string>(w.ownerHashes);
  const days = await db.collection('stats').where('owners', '!=', null).get();
  for (const d of days.docs) for (const h of ((d.data() as any).owners || [])) owners.add(h);
  for (const uid of w.testUids) owners.add(playerHash(uid));
  return owners;
}

/** Questions, Talk replies and players from hourly counts, into the rows of the days kept (all when not given). */
function addHours(rows: Map<string, DayRow>, hours: any[], owners: Set<string>, keep?: (day: string) => boolean) {
  for (const h of hours) {
    const day = dayOf(Number(h.at));
    if (keep && !keep(day)) continue;
    const r = rowOf(rows, day);
    for (const [who, p] of Object.entries((h.p || {}) as Record<string, any>)) {
      if (owners.has(who)) continue;
      const q = Number(p?.q) || 0, t = Number(p?.t) || 0;
      r.q += q; r.t += t;
      if (q || t) r.ids.add(who);
    }
  }
}

/** Sign-ups, new installs and trials started, by Central day, from `from` (a day) on. */
async function addEvents(db: Firestore, rows: Map<string, DayRow>, w: Who, from: string, today: string) {
  const [created, installs, trials] = await Promise.all([
    realAccounts(w),
    funnelInstalls(from, today, db),
    db.collection('trials').get(),
  ]);
  for (const t of created) { const d = dayOf(t); if (d >= from) rowOf(rows, d).s++; }
  for (const i of installs) if (!i.owner && !i.existing) rowOf(rows, i.first).i++;
  for (const doc of trials.docs) {
    const t = Number((doc.data() as any).started);
    if (t && dayOf(t) >= from) rowOf(rows, dayOf(t)).tr++;
  }
}

/** All the history: hourly counts where they exist, the daily ones before (Oct 29 2026), plus the events. */
async function historyRows(db: Firestore, w: Who, owners: Set<string>, today: string): Promise<Map<string, DayRow>> {
  const rows = new Map<string, DayRow>();
  const hours = (await db.collection('statsHours').get()).docs.map((d) => d.data() as any).filter((h) => Number(h.at));
  const firstHourDay = hours.length ? dayOf(Math.min(...hours.map((h) => Number(h.at)))) : '9999';
  addHours(rows, hours, owners);
  for (const d of (await db.collection('stats').get()).docs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.id) || d.id >= firstHourDay) continue;
    const st: any = d.data();
    const own = new Set<string>([...owners, ...(st.owners || [])]);
    const r = rowOf(rows, d.id);
    const costs = Object.entries((st.costs || {}) as Record<string, any>);
    r.q += costs.length ? costs.filter(([h]) => !own.has(h)).reduce((n, [, c]) => n + (Number(c.questions) || 0), 0) : Number(st.questions) || 0;
    for (const h of [...(st.players || []), ...(st.guests || [])]) if (!own.has(h)) r.ids.add(h);
  }
  await addEvents(db, rows, w, '2000-01-01', today);
  return rows;
}

/** The days of this week and this month: finished ones from recordDays (worked out and kept the first time), today live. */
async function currentRows(db: Firestore, w: Who, owners: Set<string>, today: string, now: number, save: boolean): Promise<Map<string, DayRow>> {
  const from = [weekOf(today), `${today.slice(0, 7)}-01`].sort()[0];
  const days: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); ; t += DAY) { const d = new Date(t).toISOString().slice(0, 10); if (d >= today) break; days.push(d); }
  const rows = new Map<string, DayRow>();
  const kept = await Promise.all(days.map((d) => db.collection('recordDays').doc(d).get()));
  const missing = new Set<string>();
  kept.forEach((doc, n) => {
    const k: any = doc.data();
    if (!k) { missing.add(days[n]); return; }
    const r = rowOf(rows, days[n]);
    r.q = Number(k.q) || 0; r.t = Number(k.t) || 0; r.ids = new Set(k.ids || []);
  });
  const since = (missing.size ? Date.parse(`${[...missing].sort()[0]}T00:00:00Z`) : now) - 2 * DAY;
  const hours = (await db.collection('statsHours').where('at', '>=', Math.min(since, now - 2 * DAY)).get()).docs.map((d) => d.data() as any);
  addHours(rows, hours, owners, (d) => d === today || missing.has(d));
  if (save) await Promise.all([...missing].map((d) => {
    const r = rows.get(d) || emptyRow();
    return db.collection('recordDays').doc(d).set({ q: r.q, t: r.t, ids: [...r.ids] });
  }));
  await addEvents(db, rows, w, from, today);
  return rows;
}

// ---- The emails ----------------------------------------------------------------------------------------------------

const num = (n: number) => n.toLocaleString('en-US');
const label = (m: MetricKey) => METRICS.find((x) => x.key === m)!.label;
const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthName = (k: string) => new Date(`${k}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export function when(p: Period, key: string): string {
  return p === 'day' ? short(key) : p === 'week' ? `the week of ${short(key).replace(/^\w+, /, '')}` : monthName(key);
}
const NOW_WORD: Record<Period, string> = { day: 'today', week: 'this week', month: 'this month' };

/** Pure: the alert's subject and text. */
export function alertText(broken: Broken[]): { subject: string; text: string } {
  const first = broken[0];
  const subject = `🏆 New record: ${num(first.v)} ${label(first.metric)} ${NOW_WORD[first.period]}${broken.length > 1 ? ` (+${broken.length - 1} more)` : ''}`;
  const lines = broken.map((b) => `• ${label(b.metric)}: ${num(b.v)} ${NOW_WORD[b.period]}, ` +
    (b.old.v ? `old best ${num(b.old.v)} (${when(b.period, b.old.key)})` : 'the first ever'));
  const text = [
    `New record${broken.length > 1 ? 's' : ''} for Quest Compendium:`, '', ...lines, '',
    'Counts so far: they keep going up until the day, week or month is over. Your own and test accounts are left out, as in /admin/stats.',
    STATS_URL,
  ].join('\n');
  return { subject, text };
}

/** Pure: the "alerts are on" email: every best so far. */
export function welcomeText(bests: Bests): { subject: string; text: string } {
  const lines = METRICS.map((m) => `• ${m.label}: ` + PERIODS.map((p) => {
    const b = bests[`${p}.${m.key}`];
    return `best ${p} ${b?.v ? `${num(b.v)} (${when(p, b.key)})` : '–'}`;
  }).join(' · '));
  return {
    subject: '🏆 Record alerts are on',
    text: [
      'You\'ll get an email like this whenever a day, week or month beats the best so far. The bests right now:', '', ...lines, '',
      'Counted from: full answers and players since launch, quick answers since Dec 1, installs since Dec 1, sign-ups and trials since launch. Your own and test accounts are left out.',
      STATS_URL,
    ].join('\n'),
  };
}

function mailConfig(): { user: string; pass: string; to: string } | null {
  const lines = String(process.env.RECORDS_GMAIL || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  return { user: lines[0], pass: lines[1].replace(/\s+/g, ''), to: lines[2] || lines[0] };
}

async function send(mail: { subject: string; text: string }): Promise<void> {
  const c = mailConfig();
  if (!c) throw new Error('RECORDS_GMAIL is not set');
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: c.user, pass: c.pass } });
  await t.sendMail({ from: `Quest Compendium <${c.user}>`, to: c.to, subject: mail.subject, text: mail.text });
}

// ---- The check -----------------------------------------------------------------------------------------------------

/**
 * One check. With dryRun: no lease, nothing saved, nothing sent; returns what would happen (for the script).
 */
export async function checkRecords(now = Date.now(), o: { dryRun?: boolean } = {}): Promise<{ welcome?: Bests; broken?: Broken[]; skipped?: true; rows?: Map<string, DayRow> }> {
  const db = getFirestore();
  const ref = db.collection('system').doc('records');
  let state: any;
  if (o.dryRun) state = (await ref.get()).data() || {};
  else {
    state = await db.runTransaction(async (tx) => {
      const cur: any = (await tx.get(ref)).data() || {};
      if (Number(cur.checkedAt) > now - GAP) return null;
      tx.set(ref, { checkedAt: now }, { merge: true });
      return cur;
    });
    if (!state) return { skipped: true };
  }
  const today = dayOf(now);
  const w = await whoToLeaveOut();
  const owners = await ownersOf(db, w);
  if (!state.best) {
    const rows = await historyRows(db, w, owners, today);
    const best = bestsOf(rows);
    if (!o.dryRun) {
      await send(welcomeText(best));
      await ref.set({ best, since: now }, { merge: true });
      console.log('[records] alerts on: bests worked out from the history, welcome email sent');
    }
    return { welcome: best, rows };
  }
  const rows = await currentRows(db, w, owners, today, now, !o.dryRun);
  const { next, broken } = compare(state.best, today, rows);
  if (!o.dryRun) {
    if (broken.length) {
      await send(alertText(broken));
      console.log(`[records] ${broken.length} record(s) broken, email sent`);
    }
    await ref.set({ best: next }, { merge: true });
  }
  return { broken, rows };
}

let last = 0, running = false;
/** After player activity: a check, unless one ran in the last 10 minutes (here or, through the lease, anywhere). */
export function nudgeRecords(): void {
  if (!mailConfig()) return;
  const now = Date.now();
  if (running || now - last < GAP) return;
  last = now;
  running = true;
  checkRecords(now)
    .catch((e: any) => console.warn('[records]', e?.message || e))
    .finally(() => { running = false; });
}
