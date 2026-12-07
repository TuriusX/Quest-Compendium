/**
 * A look at the record alerts (records.ts) without sending or saving anything: the bests so far (from all the history
 * when the alerts haven't started yet), today's, this week's and this month's counts, and what would be sent now.
 *
 *   npx tsx scripts/reports/records.ts
 *
 * Prints counts only to this terminal (the repo is public: nothing is written to it).
 * Run locally, ADMIN_EMAILS isn't set, so your own account may be counted in the sign-ups.
 */
import { initializeApp, getApps } from 'firebase-admin/app';

if (!getApps().length) initializeApp({ projectId: 'quest-compendium-1bccf' });
const { checkRecords, totals, bestsOf, welcomeText, alertText, PERIODS, periodKey } = await import('../../records');
const { dayOf } = await import('../../ownerStats');

const now = Date.now();
const r = await checkRecords(now, { dryRun: true });
const today = dayOf(now);
if (r.rows) {
  for (const p of PERIODS) {
    const k = periodKey(p, today);
    console.log(`${p} ${k}:`, JSON.stringify(totals(r.rows, p).get(k) || {}));
  }
}
if (r.welcome) {
  const m = welcomeText(r.welcome);
  console.log(`\nAlerts not started yet: the first check would send\n\nSubject: ${m.subject}\n${m.text}`);
  console.log(`\n(history: ${r.rows?.size} days; a best from history:`, JSON.stringify(bestsOf(r.rows!)['day.q']), ')');
} else if (r.broken?.length) {
  const m = alertText(r.broken);
  console.log(`\nWould send now:\n\nSubject: ${m.subject}\n${m.text}`);
} else console.log('\nNo record broken right now.');
process.exit(0);
