/**
 * What every AI call costs, by day, area and model (owner, Dec 4 2026: "update the stats page … with more of a breakdown
 * of costs. Like overall costs of everything and then breaking it down from there").
 *
 * Every Gemini call passes one of two wrappers: the server's (server.ts getGeminiClient) and the pipeline's
 * (scripts/guides/common.ts gemini(), also used inside the server by Worth getting here and achievement help). Each adds
 * the call's billed cost (usage.ts billedUsage: tokens with thinking, searches at SEARCH_DOLLARS; a failed call that may
 * have run at its worst case) to spendDays/{Central day}~{source}:
 *
 *   { day, source, total, calls, searches, areas: { [area]: { d, n, s } }, models: { [model]: { d, n } }, updatedAt }
 *
 * source: server | pipeline (the guide-pipeline job) | flagship (its job) | local (scripts run on a computer) | backfill
 * (days before Dec 4 2026, rebuilt from the logs by scripts/reports/spendBackfill.ts). One document per source keeps the
 * pipeline's many calls from crowding the server's writes.
 *
 * The area: on the server, the request's (spendArea, set from the path by spendAreaMiddleware; the chat handler names
 * Talk apart from answers, and the after-answer checks name themselves); in a script, the script's own name.
 * Live mode's voice is billed in the player's app and reported to liveSpend/{day}; its lookups (area "live") are part of
 * that total, so the stats page reads Live from liveSpend and leaves the "live" area out of the sum.
 *
 * Owner and test traffic are included: this is what the bill sees.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const spendArea = new AsyncLocalStorage<{ area: string }>();

export const spendDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

/** The area for a server path: the part after /api/ (two parts for site/… and admin/…), e.g. "chat", "site/ask". */
export function areaForPath(path: string): string {
  const parts = String(path || '').replace(/^\/+/, '').split(/[/?#]/).filter(Boolean);
  if (parts[0] !== 'api') return 'other';
  const p = parts.slice(1);
  if (!p.length) return 'other';
  if ((p[0] === 'site' || p[0] === 'admin' || p[0] === 'live') && p[1] && !p[1].startsWith(':')) return `${p[0]}/${p[1]}`;
  return p[0];
}

/** Express middleware: every request's AI calls are counted under its path's area. */
export function spendAreaMiddleware(req: any, _res: any, next: () => void) {
  spendArea.run({ area: areaForPath(req.originalUrl || req.path) }, next);
}

/** Names this request's calls from here on (the chat handler: "talk" for Talk replies). */
export function setSpendArea(area: string) {
  const s = spendArea.getStore();
  if (s) s.area = area;
}

/** Runs work (started from a request, finishing after it) under its own area. */
export function inSpendArea<T>(area: string, fn: () => T): T {
  return spendArea.run({ area }, fn);
}

type Cell = { d: number; n: number; s: number };
type Pending = { total: number; calls: number; searches: number; areas: Map<string, Cell>; models: Map<string, Cell> };
const pending = new Map<string, Pending>(); // by doc id
let timer: NodeJS.Timeout | null = null;

const safeKey = (k: string) => (String(k || 'other').replace(/[.`*~[\]/]+/g, '_').slice(0, 80) || 'other');

function docFor(day: string, source: string, p: Pending) {
  const areas: Record<string, any> = {}, models: Record<string, any> = {};
  for (const [k, c] of p.areas) areas[k] = { d: FieldValue.increment(c.d), n: FieldValue.increment(c.n), s: FieldValue.increment(c.s) };
  for (const [k, c] of p.models) models[k] = { d: FieldValue.increment(c.d), n: FieldValue.increment(c.n) };
  return { day, source, total: FieldValue.increment(p.total), calls: FieldValue.increment(p.calls), searches: FieldValue.increment(p.searches), areas, models, updatedAt: Date.now() };
}

function add(p: Pending, area: string, model: string, dollars: number, searches: number) {
  const a = p.areas.get(area) || { d: 0, n: 0, s: 0 };
  p.areas.set(area, { d: a.d + dollars, n: a.n + 1, s: a.s + searches });
  const m = p.models.get(model) || { d: 0, n: 0, s: 0 };
  p.models.set(model, { d: m.d + dollars, n: m.n + 1, s: m.s + searches });
  p.total += dollars; p.calls += 1; p.searches += searches;
}

/** Writes what's waiting (the server's every 15 seconds, and when it shuts down). */
export async function flushSpend(): Promise<void> {
  if (!pending.size) return;
  const batch = [...pending];
  pending.clear();
  await Promise.all(batch.map(async ([id, p]) => {
    const [day, source] = id.split('~');
    try {
      await getFirestore().collection('spendDays').doc(id).set(docFor(day, source, p), { merge: true });
    } catch (e: any) {
      console.warn('[spend] not saved:', e?.message || e);
    }
  }));
}

/**
 * Counts one call. buffered (the server): kept and written every 15 seconds; otherwise (scripts, which can exit at any
 * moment) written now; await it.
 */
export async function recordSpend(o: { source: string; area: string; model: string; dollars: number; searches?: number; buffered?: boolean }): Promise<void> {
  const dollars = Math.max(0, Number(o.dollars) || 0), searches = Math.max(0, Number(o.searches) || 0);
  if (!dollars && !searches) return;
  if (process.env.SPEND_LEDGER === '0') return;
  const id = `${spendDay()}~${o.source}`;
  const p: Pending = o.buffered ? pending.get(id) || { total: 0, calls: 0, searches: 0, areas: new Map(), models: new Map() } : { total: 0, calls: 0, searches: 0, areas: new Map(), models: new Map() };
  add(p, safeKey(o.area), safeKey(o.model), dollars, searches);
  if (o.buffered) {
    pending.set(id, p);
    if (!timer) {
      timer = setInterval(() => void flushSpend(), 15_000);
      timer.unref?.();
      process.once('SIGTERM', () => void flushSpend());
    }
    return;
  }
  try {
    await getFirestore().collection('spendDays').doc(id).set(docFor(spendDay(), o.source, p), { merge: true });
  } catch {
    /* not counted: never fails the call */
  }
}

/** The source and area of a script's calls: the job it runs in (or "local"), and the script's name. */
export function scriptSpendSource(): { source: string; area: string } {
  const job = process.env.CLOUD_RUN_JOB || '';
  const source = job === 'guide-flagship' ? 'flagship' : job ? 'pipeline' : 'local';
  const script = (process.argv[1] || '').replace(/\\/g, '/').split('/').pop()?.replace(/\.(ts|js|mjs|cjs)$/, '') || 'script';
  return { source, area: script };
}

/** Days' spend documents, Central days from..to (inclusive). */
export async function spendDocs(from: string, to: string): Promise<any[]> {
  const snap = await getFirestore().collection('spendDays').where('day', '>=', from).where('day', '<=', to).get();
  return snap.docs.map((d) => d.data());
}
