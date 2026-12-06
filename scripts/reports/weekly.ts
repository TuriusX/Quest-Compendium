/**
 * The Monday report (owner, Dec 3 2026: "You can go ahead and do the Monday report thing"): one page with last week's
 * players, platforms, games, money, errors and Google search, against the week before.
 *
 *   npx tsx scripts/reports/weekly.ts            numbers → Firestore weeklyReports/{day} + scratchpad/reports/weekly-{day}.{json,html}
 *   npx tsx scripts/reports/weekly.ts --no-save  the same without writing to Firestore (for a look)
 *
 * The numbers are the ones /admin/stats shows (ownerStatsPage.ts statsData, owner and test accounts left out), plus the
 * month's spend per programme, Live mode's spend, server errors from Cloud Logging (via the gcloud CLI) and the latest
 * Search Console pull. The repo is public: the page and the numbers stay in scratchpad/ (ignored) and Firestore.
 * The scheduled Monday task adds a short "What stands out" note in place of <!--NOTES--> and publishes the page.
 */
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) initializeApp({ projectId: 'quest-compendium-1bccf' });
const { statsData } = await import('../../ownerStatsPage');
const { funnelInstalls, funnelCounts } = await import('../../funnel');

const DAY = 86_400_000;
const PROJECT = 'quest-compendium-1bccf';
const OUT_DIR = path.join(process.cwd(), 'scratchpad', 'reports');
const save = !process.argv.includes('--no-save');
const now = Date.now();
const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

const db = getFirestore();
const num = (v: any) => Number(v) || 0;

/**
 * Server errors for the last 7 days: stderr lines grouped by their shape, and 5xx answers by path. Read from the
 * Cloud Logging API with the gcloud sign-in's token (gcloud logging read's filter quoting breaks under Windows' shell).
 */
async function serverErrors(): Promise<{ lines: { text: string; n: number }[]; http5xx: { path: string; n: number }[]; ok: boolean }> {
  const since = new Date(now - 7 * DAY).toISOString();
  const base = `resource.type="cloud_run_revision" AND resource.labels.service_name="quest-compendium" AND timestamp>="${since}"`;
  try {
    const token = execSync('gcloud auth print-access-token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const read = async (filter: string) => {
      const out: any[] = [];
      let pageToken: string | undefined;
      do {
        const res = await fetch('https://logging.googleapis.com/v2/entries:list', {
          method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ resourceNames: [`projects/${PROJECT}`], filter, pageSize: 1000, pageToken }),
        });
        if (!res.ok) throw new Error(`logging ${res.status}`);
        const j: any = await res.json();
        out.push(...(j.entries || []));
        pageToken = j.nextPageToken;
      } while (pageToken && out.length < 5000);
      return out;
    };
    const shape = (s: string) => s.trim().slice(0, 140).replace(/[0-9a-f]{8,}|\d+/g, 'N');
    const lines = new Map<string, number>();
    for (const e of await read(`${base} AND logName:"stderr"`)) {
      // Only an error's first line is counted (a stack trace's frames arrive as their own lines).
      const l = String(e.textPayload || '').split('\n')[0];
      if (!l.trim() || /^\s+at |^(Line|Column|Char):/.test(l)) continue;
      lines.set(shape(l), (lines.get(shape(l)) || 0) + 1);
    }
    const paths = new Map<string, number>();
    for (const e of await read(`${base} AND httpRequest.status>=500`)) {
      const l = String(e.httpRequest?.requestUrl || '');
      if (!l.trim()) continue;
      const p = l.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '').replace(/\/\d+(?=\/|$)/g, '/N');
      paths.set(p, (paths.get(p) || 0) + 1);
    }
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 10);
    return { lines: top(lines).map(([text, n]) => ({ text, n })), http5xx: top(paths).map(([path, n]) => ({ path, n })), ok: true };
  } catch {
    return { lines: [], http5xx: [], ok: false };
  }
}

async function gather() {
  const stats: any = await statsData('7d' as any, now);
  const doc = async (c: string, id: string) => ((await db.collection(c).doc(id).get()).data() as any) || {};
  const [pipeline, core, flagship, sc] = await Promise.all([doc('system', 'pipeline'), doc('system', 'core'), doc('system', 'flagship'), doc('system', 'searchConsole')]);
  const month = new Date(now).toISOString().slice(0, 7);
  const days7 = Array.from({ length: 7 }, (_, i) => new Date(now - i * DAY).toISOString().slice(0, 10));
  const live = (await Promise.all(days7.map((d) => doc('liveSpend', d)))).reduce((n, d) => n + num(d.usd), 0);
  // Games players asked about that have no guide (the after-answer check's tally; empty while that check is off).
  const topics = await db.collection('answerTopics').where('month', '==', month).get();
  const noGuide = topics.docs.map((d) => d.data() as any).filter((d) => d.noGuide)
    .map((d) => ({ game: String(d.game || d.key), n: Object.values(d.topics || {}).reduce((s: number, t: any) => s + num(t?.n), 0) as number }))
    .sort((a, b) => b.n - a.n).slice(0, 8);
  // From install to first question: installs first opened in the last 7 days (counted from Dec 3 2026's apps on).
  const day = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const installs = await funnelInstalls(day(now - 6 * DAY), day(now)).catch(() => []);
  const funnel = funnelCounts(installs, day(now - 6 * DAY), day(now));
  const funnelOld = funnelCounts(installs, day(now - 6 * DAY), day(now), true);
  // The pipeline's search share this month (set per month on the guide-pipeline job) and what it has used.
  const share = (() => {
    try {
      const env = JSON.parse(execSync('gcloud run jobs describe guide-pipeline --region us-east1 --project quest-compendium-1bccf --format=json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
        .spec.template.spec.template.spec.containers[0].env as { name: string; value?: string }[];
      const byMonth = env.find((e) => e.name === 'PIPELINE_MONTHLY_SEARCHES_BY_MONTH')?.value || '';
      const hit = byMonth.split(',').map((x) => x.trim().split(':')).find(([k]) => k === month);
      return hit ? Number(hit[1]) : Number(env.find((e) => e.name === 'PIPELINE_MONTHLY_SEARCHES')?.value) || 4800;
    } catch { return null; }
  })();
  const sm = await doc('searchMonths', month);
  const prevSnap = await db.collection('weeklyReports').where('day', '<', today).orderBy('day', 'desc').limit(1).get();
  const prev = prevSnap.empty ? null : (prevSnap.docs[0].data() as any);
  return {
    day: today, at: now,
    players: { now: stats.now, prev: stats.prev },
    limits: stats.limits, feedback: stats.feedback, games: stats.games, talk: stats.talk, talkPrev: stats.talkPrev,
    site: stats.site, trials: stats.trials, achHelp: stats.achHelp, worth: stats.worth, locate: stats.locate,
    series: (stats.series as any[]).slice(-14).map((r) => ({ day: r.day, desktop: r.desktop, deck: r.deck, web: r.web, site: r.site, dollars: r.dollars })),
    money: {
      answersWeek: stats.cost.dollars, answersQ: stats.cost.q, searchedWeek: stats.cost.searched,
      siteWeek: num(stats.site?.dollars), worthWeek: num(stats.worth?.dollars), achHelpWeek: num(stats.achHelp?.dollars), liveWeek: live,
      month,
      pipelineMonth: pipeline.month === month ? num(pipeline.dollars) : 0,
      coreMonth: core.month === month ? num(core.spentMonth) : 0,
      flagshipTotal: num(flagship.spent),
      improverMonth: num(stats.business?.improver?.dollars),
      searchLine: stats.business?.search || '',
      pipelineSearches: num(sm.pipeline) + num(sm.flagship), pipelineSearchShare: share,
    },
    business: { premium: stats.business.premium, accounts: stats.business.accounts },
    search: sc?.totals ? { range: sc.range, totals: sc.totals, topPages: (sc.topPages || []).slice(0, 8), topQueries: (sc.topQueries || []).slice(0, 8), pulledAt: sc.pulledAt } : null,
    noGuide, funnel, funnelOld,
    errors: await serverErrors(),
    prev: prev ? { day: prev.day, search: prev.search?.totals || null, flagshipTotal: prev.money?.flagshipTotal ?? null, premium: prev.business?.premium ?? null, accounts: prev.business?.accounts ?? null } : null,
  };
}

// ---------- the page ----------
const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const usd = (v: number) => `$${v < 10 ? v.toFixed(2) : Math.round(v).toLocaleString('en-US')}`;
const n = (v: number) => Math.round(v).toLocaleString('en-US');
function delta(cur: number, prev: number | null | undefined) {
  if (prev == null) return '';
  const d = cur - prev;
  if (!d) return '<span class="d same">same as the week before</span>';
  return `<span class="d ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} from ${n(prev)}</span>`;
}

function chart(rows: { day: string; desktop: number; deck: number; web: number }[]) {
  const W = 640, H = 170, pad = { l: 28, r: 8, t: 10, b: 26 };
  const max = Math.max(4, ...rows.map((r) => r.desktop + r.deck + r.web));
  const step = (W - pad.l - pad.r) / rows.length, bw = Math.max(6, step * 0.62);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), max];
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Questions per day by app, last 14 days">`;
  for (const t of ticks) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${pad.l - 6}" y="${y(t) + 3.5}" class="tick" text-anchor="end">${t}</text>`;
  rows.forEach((r, i) => {
    const x = pad.l + i * step + (step - bw) / 2;
    let base = 0;
    for (const k of ['desktop', 'deck', 'web'] as const) {
      const v = r[k];
      if (v > 0) s += `<rect x="${x}" y="${y(base + v)}" width="${bw}" height="${y(base) - y(base + v)}" class="b-${k}"><title>${r.day} ${k}: ${v}</title></rect>`;
      base += v;
    }
    if (i % 2 === rows.length % 2) s += `<text x="${x + bw / 2}" y="${H - 8}" class="tick" text-anchor="middle">${r.day.slice(5).replace('-', '/')}</text>`;
  });
  return s + '</svg>';
}

const STEP_NAMES: [string, string][] = [['open', 'Opened the app (Deck: the menu)'], ['signin', 'Signed in'], ['game', 'A game was detected'], ['question', 'Asked a first question'], ['returned', 'Came back another day']];
const APP_NAMES: Record<string, string> = { desktop: 'Desktop', companion: 'Deck companion', deck: 'Deck plugin', web: 'Web app' };
function funnelTable(f: Record<string, Record<string, number>>, old = false) {
  const apps = Object.keys(f).filter((a) => f[a].open > 0 || f[a].question > 0);
  if (!apps.length && old) return '';
  if (!apps.length) return '<p class="muted">No new installs counted yet (counting starts with the apps released after Dec 3 2026).</p>';
  const pct = (v: number, of: number) => (of ? ` <span class="muted">${Math.round((100 * v) / of)}%</span>` : '');
  return `<div style="overflow-x:auto"><table><thead><tr><th></th>${apps.map((a) => `<th>${esc(APP_NAMES[a] || a)}</th>`).join('')}</tr></thead><tbody>${STEP_NAMES.map(([k, label]) => `<tr><td>${label}</td>${apps.map((a) => `<td>${n(f[a][k] || 0)}${k === 'open' ? '' : pct(f[a][k] || 0, f[a].open)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
${old ? '' : `<p class="muted">New installs first opened in these 7 days (your own and test accounts, and installs from before the counting began, left out). Signing in is optional: guests can ask too.</p>`}`;
}

function render(r: Awaited<ReturnType<typeof gather>>) {
  const p = r.players, a = p.now.apps || {}, ap = p.prev.apps || {};
  const people = p.now.players + p.now.guests, peoplePrev = p.prev.players + p.prev.guests;
  const m = r.money;
  // Talk replies (counted apart from Dec 1 2026) are players' AI too.
  const talk = r.talk || { replies: 0, dollars: 0 };
  const talkWeek = Number(talk.dollars) || 0;
  const weekAI = m.answersWeek + talkWeek + m.siteWeek + m.worthWeek + m.achHelpWeek;
  const perQ = m.answersQ ? m.answersWeek / m.answersQ : 0, perT = talk.replies ? talkWeek / talk.replies : 0;
  const sc = r.search, scPrev = r.prev?.search;
  // statsData's window is the 7 × 24 hours up to now.
  const range = `${new Date(now - 7 * DAY).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })} – ${new Date(now).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })}`;
  const row = (label: string, value: string, note = '') => `<div class="row"><span class="k">${label}</span><span class="v">${value}</span>${note ? `<span class="note">${note}</span>` : ''}</div>`;
  return `<title>QC Monday Report</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
<style>
:root{--bg:#f6f5fa;--card:#ffffff;--fg:#1d1b26;--muted:#6b6880;--line:#e3e0ee;--accent:#7a4fe0;--up:#1f8a5b;--down:#c2413b;--desktop:#7a4fe0;--deck:#1f9e8a;--web:#c98a1b}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#121119;--card:#1b1a25;--fg:#ecebf3;--muted:#9a97ad;--line:#2c2a3a;--accent:#a887fb;--up:#4cc58f;--down:#f07a73;--desktop:#a887fb;--deck:#43c6b0;--web:#e3a940;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#121119;--card:#1b1a25;--fg:#ecebf3;--muted:#9a97ad;--line:#2c2a3a;--accent:#a887fb;--up:#4cc58f;--down:#f07a73;--desktop:#a887fb;--deck:#43c6b0;--web:#e3a940;color-scheme:dark}
body{background:var(--bg);color:var(--fg);font:15px/1.55 "IBM Plex Sans",system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:28px 16px 48px;display:flex;flex-direction:column;gap:18px}
header h1{font-size:26px;margin:0;letter-spacing:-.01em;text-wrap:balance}
header p{margin:4px 0 0;color:var(--muted)}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:10px;min-width:0}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.09em;color:var(--muted);margin:0;font-weight:600}
.notes{border-color:var(--accent)}
.notes ul{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px}
.big{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px}
.big div{display:flex;flex-direction:column;gap:2px}
.big b{font:500 26px/1.1 "IBM Plex Mono",monospace;font-variant-numeric:tabular-nums}
.big span{color:var(--muted);font-size:13px}
.d{font-size:12.5px}.d.up{color:var(--up)}.d.down{color:var(--down)}.d.same{color:var(--muted)}
.row{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;padding:6px 0;border-top:1px solid var(--line)}
.row:first-of-type{border-top:0}
.k{flex:1 1 220px;min-width:0}.v{font-family:"IBM Plex Mono",monospace;font-variant-numeric:tabular-nums}
.note{flex-basis:100%;color:var(--muted);font-size:13px}
svg{width:100%;height:auto;display:block}
.grid{stroke:var(--line)}.tick{fill:var(--muted);font:10.5px "IBM Plex Mono",monospace}
.b-desktop{fill:var(--desktop)}.b-deck{fill:var(--deck)}.b-web{fill:var(--web)}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--muted)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:3px}
code{font:12.5px "IBM Plex Mono",monospace;word-break:break-word}
.muted{color:var(--muted)}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:6px 10px 6px 0;border-top:1px solid var(--line)}
th{font-weight:500;color:var(--muted);font-size:13px;border-top:0}
td+td,th+th{text-align:right}
</style>
<main>
<header><h1>Monday report · ${esc(r.day)}</h1><p>Last 7 days (${range}), against the 7 days before. Your own and test accounts are left out.</p></header>

<section class="notes"><h2>What stands out</h2><!--NOTES--></section>

<section><h2>Players</h2>
<div class="big">
<div><b>${n(people)}</b><span>people asked</span>${delta(people, peoplePrev)}</div>
<div><b>${n(p.now.questions)}</b><span>questions</span>${delta(p.now.questions, p.prev.questions)}</div>
<div><b>${n(p.now.returning)}</b><span>came back from earlier</span></div>
<div><b>${n(p.now.signups)}</b><span>new accounts</span>${delta(p.now.signups, p.prev.signups)}</div>
</div>
${row('Signed in · guests', `${n(p.now.players)} · ${n(p.now.guests)}`)}
${row('Talk replies', n(r.talk?.replies || 0), r.talkPrev ? `${n(r.talkPrev.replies || 0)} the week before` : '')}
${row('Premium subscribers · accounts in total', `${n(r.business.premium)} · ${n(r.business.accounts)}`)}
${row('Trials started · converted · cancelled', `${n(r.trials?.started || 0)} · ${n(r.trials?.converted || 0)} · ${n(r.trials?.cancelled || 0)}`)}
${row('Hit a daily limit (free · guest · premium)', `${n(r.limits.free.players)} · ${n(r.limits.guest.players)} · ${n(r.limits.premium.players)}`)}
${row('Answer feedback 👍 · 👎 · reports', `${n(r.feedback?.up || 0)} · ${n(r.feedback?.down || 0)} · ${n(r.feedback?.reports || 0)}`)}
</section>

<section><h2>Where they asked from</h2>
${chart(r.series)}
<div class="legend"><span><i style="background:var(--desktop)"></i>Desktop ${n(a.desktop || 0)} ${delta(a.desktop || 0, ap.desktop || 0)}</span><span><i style="background:var(--deck)"></i>Deck ${n(a.deck || 0)} ${delta(a.deck || 0, ap.deck || 0)}</span><span><i style="background:var(--web)"></i>Web app ${n(a.web || 0)} ${delta(a.web || 0, ap.web || 0)}</span></div>
${row('Website ask box', `${n(r.site?.questions || 0)} questions`, r.site?.uncovered ? `${n(r.site.uncovered)} were about games with no guide` : '')}
</section>

<section><h2>From install to first question</h2>
${funnelTable(r.funnel)}
${Object.keys(r.funnelOld || {}).length ? `<p class="muted">Installs from before the counting, seen for the first time this week (they updated):</p>${funnelTable(r.funnelOld, true)}` : ''}
</section>

<section><h2>Games</h2>
${r.games.length ? `<ol>${r.games.map((g: any) => `<li>${esc(g.name)} <span class="muted">· ${n(g.q)}</span></li>`).join('')}</ol>` : '<p class="muted">No questions this week.</p>'}
${r.noGuide.length ? `<p class="muted">Asked about with no guide: ${r.noGuide.map((g) => `${esc(g.game)} (${n(g.n)})`).join(', ')}</p>` : ''}
</section>

<section><h2>Money</h2>
${row('AI for players this week', usd(weekAI), `answers ${usd(m.answersWeek)} · Talk ${usd(talkWeek)} · website asks ${usd(m.siteWeek)} · worth lists ${usd(m.worthWeek)} · achievement help ${usd(m.achHelpWeek)}`)}
${row('Cost per question · per Talk reply', `${perQ ? '$' + perQ.toFixed(3) : '–'} · ${perT ? '$' + perT.toFixed(3) : '–'}`, perQ && perT ? `A Talk reply costs about ${perQ >= perT ? Math.round(perQ / perT) + '× less' : 'the same or more'} than a question.` : '')}
${m.liveWeek > 0 ? row('Live mode this week (your alpha)', usd(m.liveWeek)) : ''}
${row(`Guide pipeline, ${esc(m.month)} so far`, usd(m.pipelineMonth))}
${row(`Core programme, ${esc(m.month)} so far`, usd(m.coreMonth))}
${row(`Auto-improve, ${esc(m.month)} so far`, usd(m.improverMonth))}
${row('Flagship builds, all time', usd(m.flagshipTotal), r.prev?.flagshipTotal != null ? `${usd(m.flagshipTotal - r.prev.flagshipTotal)} since last report` : '')}
${m.pipelineSearchShare != null ? row(`Guide pipeline searches, ${esc(m.month)}`, `${n(m.pipelineSearches)} of ${n(m.pipelineSearchShare)}`, 'The pipeline stops searching when it reaches its share for the month (set on the guide-pipeline job).') : ''}
${m.searchLine ? row('Google searches', '', esc(m.searchLine)) : ''}
</section>

<section><h2>Server errors</h2>
${!r.errors.ok ? '<p class="muted">Couldn’t read the logs this time.</p>' : !r.errors.lines.length && !r.errors.http5xx.length ? '<p>None in the last 7 days.</p>' : `
${r.errors.http5xx.length ? `<p class="muted">Failed requests (5xx)</p><ol>${r.errors.http5xx.map((e) => `<li><code>${esc(e.path)}</code> <span class="muted">× ${n(e.n)}</span></li>`).join('')}</ol>` : ''}
${r.errors.lines.length ? `<p class="muted">Error lines</p><ol>${r.errors.lines.map((e) => `<li><code>${esc(e.text)}</code> <span class="muted">× ${n(e.n)}</span></li>`).join('')}</ol>` : ''}`}
</section>

<section><h2>Google search</h2>
${sc ? `
<div class="big">
<div><b>${n(sc.totals.impressions)}</b><span>times shown</span>${delta(sc.totals.impressions, scPrev?.impressions)}</div>
<div><b>${n(sc.totals.clicks)}</b><span>clicks</span>${delta(sc.totals.clicks, scPrev?.clicks)}</div>
<div><b>${(sc.totals.ctr * 100).toFixed(2)}%</b><span>click rate</span></div>
</div>
<p class="muted">Search Console, ${esc(sc.range?.start)} to ${esc(sc.range?.end)} (28 days, pulled weekly by the pipeline).</p>
<p class="muted">Most shown pages</p>
<ol>${sc.topPages.map((pg: any) => `<li>${esc(pg.key)} / ${esc(pg.slug)} <span class="muted">· ${n(pg.impressions)} shown, ${n(pg.clicks)} clicks, position ${esc(pg.position)}</span></li>`).join('')}</ol>` : '<p class="muted">No Search Console pull found.</p>'}
</section>
</main>`;
}

const report = await gather();
fs.mkdirSync(OUT_DIR, { recursive: true });
const base = path.join(OUT_DIR, `weekly-${report.day}`);
fs.writeFileSync(`${base}.json`, JSON.stringify(report, null, 1));
fs.writeFileSync(`${base}.html`, render(report));
if (save) await db.collection('weeklyReports').doc(report.day).set(report);
console.log(`weekly report ${report.day}: ${base}.html${save ? ' (saved to weeklyReports)' : ''}`);
process.exit(0);
