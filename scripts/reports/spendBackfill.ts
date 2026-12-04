/**
 * The days before the spending record began (spendLedger.ts, Dec 4 2026), rebuilt from what was already kept, so
 * /admin/stats can show 30 days of costs at once:
 *
 *   - the server: its "[usage] feature model … ≈ $x" log lines (Cloud Logging keeps 30 days), the website's share from
 *     siteAskDays, Worth getting here and achievement help from their own day counts (their calls weren't logged)
 *   - the guide pipeline: each night's "💰 Costs this run" line, by kind of work
 *   - core and flagship guides: the guide-flagship job's "Usage:" line (the largest per run)
 *
 * Written to spendDays/{day}~backfill-{server|pipeline|flagship} with backfill: true (replaced on every run, so it can
 * run again). Scripts run on a computer were only counted by month (system/localSpend) and aren't in it.
 *
 *   npx tsx scripts/reports/spendBackfill.ts [--until=…] [--live-revision=quest-compendium-00317-jrc] [--from=2026-11-05] [--dry]
 *
 * --until: when the live record began (the deploy), so nothing is counted twice.
 */
import { execSync } from 'child_process';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp({ projectId: 'quest-compendium-1bccf' });
const { spendDay } = await import('../../spendLedger');
const { worthDays } = await import('../../worthOnDemand');
const { achievementHelpDays } = await import('../../achievementHelp');

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=');
const DRY = process.argv.includes('--dry');
const until = arg('until') ? new Date(arg('until')!).getTime() : Date.now();
const fromDay = arg('from') || spendDay(until - 29 * 86_400_000);
const fromTs = new Date(`${fromDay}T06:00:00Z`).getTime(); // Central midnight (CST)
if (!Number.isFinite(until)) throw new Error('--until is not a date');
console.log(`Backfill ${fromDay} → ${new Date(until).toISOString()}${DRY ? ' (dry)' : ''}`);

const token = execSync('gcloud auth print-access-token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
async function logs(filter: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  do {
    const res = await fetch('https://logging.googleapis.com/v2/entries:list', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resourceNames: ['projects/quest-compendium-1bccf'], pageSize: 1000, pageToken, orderBy: 'timestamp asc',
        filter: `${filter} AND timestamp>="${new Date(fromTs).toISOString()}" AND timestamp<"${new Date(until).toISOString()}"`,
      }),
    });
    const j: any = await res.json();
    if (!res.ok) throw new Error(`logging ${res.status}: ${JSON.stringify(j).slice(0, 200)}`);
    out.push(...(j.entries || []));
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

type Cell = { d: number; n: number; s: number };
type Day = { total: number; calls: number; searches: number; areas: Record<string, Cell>; models: Record<string, Cell> };
const days: Record<string, Record<string, Day>> = {}; // source → day → Day
const safeKey = (k: string) => (String(k || 'other').replace(/[.`*~[\]/]+/g, '_').slice(0, 80) || 'other');
function add(source: string, day: string, area: string, model: string | null, d: number, s = 0, n = 1) {
  if (day < fromDay) return;
  const x = ((days[source] ||= {})[day] ||= { total: 0, calls: 0, searches: 0, areas: {}, models: {} });
  const a = (x.areas[safeKey(area)] ||= { d: 0, n: 0, s: 0 });
  a.d += d; a.n += n; a.s += s;
  if (model) { const m = (x.models[safeKey(model)] ||= { d: 0, n: 0, s: 0 }); m.d += d; m.n += n; m.s += s; }
  x.total += d; x.calls += n; x.searches += s;
}

// ---- the server's calls, from their log lines ----
/** A logged feature's area (what spendAreaMiddleware would have named it). */
function areaOf(feature: string): string {
  if (/^chat|^card-summary$|^game-detect$/.test(feature)) return 'chat';
  if (/^talk/.test(feature)) return 'talk';
  if (/^(locate|place-read)/.test(feature)) return 'locate-me';
  if (/^(refind|precision|area-check)/.test(feature)) return 'refind';
  if (/^(narration|narrator)$/.test(feature)) return 'tts';
  if (feature === 'site-ask') return 'site/ask';
  if (feature === 'live-lookup') return 'live/lookup';
  if (feature === 'failed-call') return 'failed-calls';
  if (/^(visual|wiki|find|drawn|marker|screen)/.test(feature)) return 'visual';
  return feature;
}
// --live-revision: the first revision that counts its own calls (its lines are left out).
const liveRev = arg('live-revision');
const server = await logs(`resource.type="cloud_run_revision" AND resource.labels.service_name="quest-compendium" AND textPayload:"[usage]"${liveRev ? ` AND resource.labels.revision_name!="${liveRev}"` : ''}`);
let unread = 0;
for (const e of server) {
  const t = String(e.textPayload || '');
  const m = t.match(/\[usage\] (\S+) (\S+) .*?≈ \$([\d.]+)/);
  if (!m) { unread++; continue; }
  const searches = Number((t.match(/searches=(\d+)/) || [])[1] || 0);
  const perSearch = /^gpt-/i.test(m[2]) ? 0.01 : 0.014;
  add('server', spendDay(Date.parse(e.timestamp)), areaOf(m[1]), m[2], Number(m[3]) + searches * perSearch, searches);
}
console.log(`server: ${server.length} line(s)${unread ? `, ${unread} not read` : ''}`);

// The website's questions run through the chat handler (logged as "chat"): their share, from siteAskDays, moves over.
const site = await getFirestore().collection('siteAskDays').where('__name__', '>=', fromDay).get();
for (const doc of site.docs) {
  const day = doc.id, v: any = doc.data();
  const dollars = (Number(v.dollars) || 0) + (Number(v.premiumDollars) || 0);
  const x = days.server?.[day];
  if (!x || !(dollars > 0)) continue;
  const chat = x.areas.chat, siteLines = x.areas[safeKey('site/ask')]?.d || 0;
  const move = Math.min(chat?.d || 0, Math.max(0, dollars - siteLines));
  if (!chat || !move) continue;
  const qs = Math.min(chat.n, Number(v.questions) || 0);
  chat.d -= move; chat.n -= qs;
  const s = (x.areas[safeKey('site/ask')] ||= { d: 0, n: 0, s: 0 });
  s.d += move; s.n += qs;
}
// Worth getting here and achievement help (the pipeline's client inside the server: not in the log lines).
for (const r of await worthDays(60)) if (r.dollars > 0) add('server', r.day, 'worth', null, r.dollars, 0, Math.max(1, r.areas + r.failed));
for (const r of await achievementHelpDays(60)) if (r.dollars > 0) add('server', r.day, 'achievement-help', null, r.dollars, r.searches || 0, Math.max(1, r.batches + r.failed + r.videos));

// ---- the guide pipeline, from each run's cost line ----
const kindOf = (label: string) => {
  const l = label.trim();
  if (/^translation backfill/.test(l)) return 'translation backfill';
  // "November walkthroughs" → "walkthroughs": the same work from month to month.
  const m = l.match(/^(January|February|March|April|May|June|July|August|September|October|November|December) (.+)$/);
  if (m) return m[2];
  return l.replace(/^(queue (re-gate )?\w+|achievements|translations|translate|build-checked|revisit|upgrade|build|corrections|Search Console weekly).*$/, '$1');
};
const runs = await logs('resource.type="cloud_run_job" AND resource.labels.job_name="guide-pipeline" AND textPayload:"Costs this run"');
for (const e of runs) {
  const seg = String(e.textPayload || '').match(/Costs this run: \$[\d.]+: (.*?)\.(?: Biggest:| Today )/)?.[1];
  if (!seg) continue;
  const day = spendDay(Date.parse(e.timestamp));
  for (const p of seg.matchAll(/(?:^|, )(.+?)(?: ×(\d+))? \$([\d.]+)(?: \((\d+) searches\))?(?=, |$)/g)) {
    const d = Number(p[3]);
    if (d > 0) add('pipeline', day, kindOf(p[1]), null, d, Number(p[4] || 0), 0); // steps, not calls: no call count
  }
}
console.log(`pipeline: ${runs.length} run(s)`);

// ---- core and flagship guides: the largest "Usage:" line of each job run ----
const fl = await logs('resource.type="cloud_run_job" AND resource.labels.job_name="guide-flagship" AND textPayload:"Usage:"');
const perRun = new Map<string, { t: number; d: number; s: number; n: number }>();
for (const e of fl) {
  const m = String(e.textPayload || '').match(/Usage: (\d+) call\(s\).*?searches=(\d+).*?= \$([\d.]+)/);
  if (!m) continue;
  const run = String(e.labels?.['run.googleapis.com/execution_name'] || e.timestamp);
  const cur = perRun.get(run);
  if (!cur || Number(m[3]) > cur.d) perRun.set(run, { t: Date.parse(e.timestamp), d: Number(m[3]), s: Number(m[2]), n: Number(m[1]) });
}
for (const r of perRun.values()) add('flagship', spendDay(r.t), 'core', null, r.d, r.s, r.n);
console.log(`flagship: ${perRun.size} run(s)`);

// ---- written ----
const db = getFirestore();
const old = await db.collection('spendDays').where('backfill', '==', true).get();
let total = 0;
for (const [source, byDay] of Object.entries(days)) for (const [day, x] of Object.entries(byDay)) {
  total += x.total;
  console.log(`${day} ${source.padEnd(8)} $${x.total.toFixed(2).padStart(7)}  ${Object.entries(x.areas).sort((a, b) => b[1].d - a[1].d).slice(0, 5).map(([k, v]) => `${k} $${v.d.toFixed(2)}`).join(', ')}`);
}
console.log(`Total $${total.toFixed(2)}`);
if (DRY) process.exit(0);
const batch = db.batch();
for (const d of old.docs) batch.delete(d.ref);
for (const [source, byDay] of Object.entries(days)) for (const [day, x] of Object.entries(byDay)) {
  batch.set(db.collection('spendDays').doc(`${day}~backfill-${source}`), { day, source, backfill: true, ...x, updatedAt: Date.now() });
}
await batch.commit();
await db.collection('system').doc('spendLedger').set({ startedAt: until, backfillFrom: fromDay }, { merge: true });
console.log('Saved.');
process.exit(0);
