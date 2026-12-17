// Exercise the same renderer sent to the browser, without Firebase or a browser dependency.
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { page } from '../statsDashboard/page';
import { dashboard } from '../statsDashboard/dashboard';
import { spendFrom } from '../spendStats';

const noop = () => {};
const element = { setAttribute: noop, addEventListener: noop, append: noop };
const document = {
  ...element, body: element, querySelectorAll: () => [], querySelector: () => element,
  createElement: () => ({ ...element }), getElementById: () => ({ ...element }),
};
const views = runInNewContext(dashboard + '\nviews', { document, window: element });
const day = '2026-12-17';
const spend = spendFrom({
  days: [day], prevDays: [], monthDays: [day], seriesDays: [day], startedDay: day,
  live: {}, localMonth: 0, docs: [
    { day, source: 'server', areas: { chat: { d: 1, n: 10, s: 2 } } },
    { day, source: 'pipeline', areas: { build: { d: 2, n: 20, s: 4 } } },
  ],
});
const now = { questions: 10, players: 2, guests: 0, apps: { desktop: 10 }, returning: 1, signups: 0 };
const data = {
  window: '24h', at: Date.parse(day+'T18:00:00Z'), now, prev: now,
  games: [{ name: '<img src=x> & friends', q: 10 }], series: [{day, desktop: 10, q: 10}],
  cost: { q: 10, dollars: 1, searched: 2 }, spend, business: { improver: { cap: 5, dollars: 1 } }, site: {},
};
assert(!page({ projectId: '</script><script>bad()' }).includes('</script><script>bad()'));
const summary = views.overview(data);
assert.match(summary, /AI spend today/);
assert.match(summary, /&lt;img src=x&gt; &amp; friends/);
assert.match(summary, /\$3\.00/);
assert.match(summary, /\$0\.1000/); // Only answers in the numerator, not guide costs.
const details = views.spending(data);
assert.match(details, /Nightly guide pipeline/);
assert.match(details, /build/);
assert.match(details, /\$0\.1000/);
assert.match(views.spending({ ...data, spend: null }), /Answer costs/);
assert.match(views.spending({ ...data, spend: null, cost: { q: 0 } }), /Average per question<\/span><b>—/);
for (const render of Object.values(views) as ((data: unknown) => string)[]) {
  const result = render({ ...data, series: [], spend: null, feedback: null, talk: null, trials: null });
  assert.doesNotMatch(result, /NaN|Infinity|undefined|<img src=x>/);
}
console.log('PASS  Stats page, accounting periods, escaped names and missing reports');
