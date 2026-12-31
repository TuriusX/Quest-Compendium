// Run: npx tsx tests/funnel.test.ts
// From install to first question: the request check, the install key, the counts, and the app side's state.
import assert from 'node:assert/strict';
import { parseFunnel, installKey, funnelCounts, type FunnelInstall } from '../funnel';
import { hasAccount, loadFunnel, stepsOnOpen } from '../src/utils/funnel';

const ID = '3f2b8c1e-9a4d-4c7e-8b1a-0d2e3f4a5b6c';
// A good request; anything else is refused.
assert.deepEqual(parseFunnel({ id: ID, step: 'open', app: 'desktop', v: '0.9.37', first: '2026-12-03', existing: false }, '2026-12-03'),
  { id: ID, step: 'open', app: 'desktop', v: '0.9.37', first: '2026-12-03', existing: false });
assert.equal(parseFunnel({ id: 'nope', step: 'open', app: 'desktop' }, '2026-12-03'), null);
assert.equal(parseFunnel({ id: ID, step: 'hack', app: 'desktop' }, '2026-12-03'), null);
assert.equal(parseFunnel({ id: ID, step: 'open', app: 'phone' }, '2026-12-03'), null);
assert.equal(parseFunnel(null, '2026-12-03'), null);
// A first day in the future or before the counts began becomes today.
assert.equal(parseFunnel({ id: ID, step: 'open', app: 'web', first: '2027-01-01' }, '2026-12-03')!.first, '2026-12-03');
assert.equal(parseFunnel({ id: ID, step: 'open', app: 'web', first: '2025-01-01' }, '2026-12-03')!.first, '2026-12-03');
// The key is the same for the same id, any case, and doesn't show the id.
assert.equal(installKey(ID), installKey(ID.toUpperCase()));
assert.ok(!installKey(ID).includes(ID.slice(0, 8)));

// Counts: installs first opened in the week, not the owner's, not from before this existed.
const at = 1;
const rows: FunnelInstall[] = [
  { app: 'desktop', first: '2026-12-01', existing: false, steps: { open: at, game: at } },
  { app: 'desktop', first: '2026-12-02', existing: false, steps: { open: at, signin: at, game: at, question: at, returned: at } },
  { app: 'desktop', first: '2026-12-02', existing: false, owner: true, steps: { open: at, question: at } },
  { app: 'desktop', first: '2026-12-02', existing: true, steps: { open: at, question: at } },
  { app: 'web', first: '2026-12-03', existing: false, steps: { open: at } },
  { app: 'desktop', first: '2026-11-20', existing: false, steps: { open: at } },
];
assert.deepEqual(funnelCounts(rows, '2026-12-01', '2026-12-07'), {
  desktop: { open: 2, signin: 1, game: 2, question: 1, returned: 1 },
  web: { open: 1, signin: 0, game: 0, question: 0, returned: 0 },
});

// Installs from before, apart.
assert.deepEqual(funnelCounts(rows, '2026-12-01', '2026-12-07', true), { desktop: { open: 1, signin: 0, game: 0, question: 1, returned: 0 } });

// The app side: a new install gets an id, and knows whether the app was in use before.
{
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const a = loadFunnel(store, '2026-12-03');
  assert.equal(a.fresh, true);
  assert.equal(a.state.existing, false);
  assert.match(a.state.id, /^[0-9a-f-]{36}$/);
  const b = loadFunnel(store, '2026-12-04');
  assert.equal(b.fresh, false);
  assert.equal(b.state.id, a.state.id);
  assert.deepEqual(stepsOnOpen(a.state, '2026-12-03'), ['open']);
  assert.deepEqual(stepsOnOpen({ ...a.state, steps: { open: 1 } }, '2026-12-03'), []);
  assert.deepEqual(stepsOnOpen({ ...a.state, steps: { open: 1 } }, '2026-12-05'), ['returned']);
  const old = new Map<string, string>([['quest_compendium_settings', '{}']]);
  assert.equal(loadFunnel({ getItem: (k) => old.get(k) ?? null, setItem: (k, v) => void old.set(k, v) }).state.existing, true);
}
// A guest (the desktop app's, or an anonymous one) isn't a sign-in.
assert.equal(hasAccount({ uid: 'u1' } as any), true);
for (const who of [null, undefined, { isGuest: true }, { isAnonymous: true }]) assert.equal(hasAccount(who), false);
console.log('funnel: all passed');
