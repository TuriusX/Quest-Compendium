// Run: npm run test:sync   (or: npx tsx tests/syncKeeps.test.ts)
// Audit, Dec 21 2026: a sync never loses a question, and one account's games never reach another's on a shared PC.
import assert from 'node:assert/strict';

// (Before there's a window: Firebase looks for one.)
const { withoutTurn } = await import('../src/web/webCloud');

// The PC's storage, as the browser has it.
const data = new Map<string, string>();
const store = {
  getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, String(v)); }, removeItem: (k: string) => { data.delete(k); },
  key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size; }, clear: () => data.clear(),
};
(globalThis as any).window ??= globalThis;
Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });

const M = await import('../src/hooks/tabMerge');
const L = await import('../src/utils/localTabs');
const { mergeTabState, sanitizeTabsForCloud } = M;

let passed = 0;
function test(name: string, fn: () => void) {
  data.clear();
  M.releaseDeletes(M.heldDeletes());
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (e: any) { console.log('FAIL  ' + name + '   -> ' + String(e.message).split('\n').slice(0, 6).join(' ')); process.exitCode = 1; }
}
const msg = (id: string, timestamp: number, role = 'user', o: any = {}) => ({ id, role, text: id, timestamp, ...o });
const tab = (id: string, o: any = {}): any => ({ id, name: 'Game ' + id, messages: [], notes: '', createdAt: 1000, lastActive: 2000, ...o });
const S = (tabs: any[], deleted: Record<string, number> = {}, removing?: string[]) => ({ tabs, deleted, ...(removing ? { removing } : {}) });
const ids = (t: any) => t.messages.map((m: any) => m.id);
const base = [msg('q1', 100), msg('a1', 101, 'assistant', { steps: [{ kind: 'step', text: 'Go' }] })];
const phone = [...base, msg('q2', 5000), msg('a2', 5001, 'assistant')];

test('an answer asked on the phone survives a PC that ticks a step before hearing of it', () => {
  const pc = tab('t', { messages: [base[0], { ...base[1], doneSteps: [0] }], lastActive: 9000 });
  const r = mergeTabState(S([pc]), S([tab('t', { messages: phone, lastActive: 5002 })]));
  assert.deepEqual(ids(r.merged.tabs[0]), ['q1', 'a1', 'q2', 'a2']);
  assert.deepEqual((r.merged.tabs[0].messages[1] as any).doneSteps, [0]); // the PC's newer tick stays
  assert.equal(r.localChanged, true);  // the PC shows the phone's answer now
  assert.equal(r.cloudChanged, true);
});
test('questions asked on both at once are all kept, in order of time, and then nobody writes again', () => {
  const pc = S([tab('t', { messages: [...base, msg('q3', 6000), msg('a3', 6001, 'assistant')], lastActive: 6001 })]);
  const cloud = S([tab('t', { messages: phone, lastActive: 5001 })]);
  const r = mergeTabState(pc, cloud);
  assert.deepEqual(ids(r.merged.tabs[0]), ['q1', 'a1', 'q2', 'a2', 'q3', 'a3']);
  const up = S(sanitizeTabsForCloud(r.merged.tabs), r.merged.deleted);
  const again = mergeTabState(r.merged, up);
  assert.equal(again.localChanged || again.cloudChanged, false);
  // The phone (its old copy) takes the result as it is.
  const other = mergeTabState(cloud, up);
  assert.deepEqual(ids(other.merged.tabs[0]), ['q1', 'a1', 'q2', 'a2', 'q3', 'a3']);
  assert.equal(other.cloudChanged, false);
});
test('a deleted answer stays deleted on the copy that is newer too', () => {
  const r = mergeTabState(S([tab('t', { messages: base, lastActive: 9000 })], { q2: 8000, a2: 8000 }), S([tab('t', { messages: phone, lastActive: 5001 })]));
  assert.deepEqual(ids(r.merged.tabs[0]), ['q1', 'a1']);
});
test('while Undo still shows, a sync does not put the pair back; undone, it is everywhere again', () => {
  const cloud = S([tab('t', { messages: phone, lastActive: 5001 })]);
  M.holdDeletes(['q2', 'a2']);
  const r = mergeTabState(S([tab('t', { messages: base, lastActive: 9000 })], {}, M.heldDeletes()), cloud);
  assert.deepEqual(ids(r.merged.tabs[0]), ['q1', 'a1']);
  assert.deepEqual(r.merged.deleted, {}); // not final yet
  // Even when the account's copy is the newer one.
  const newer = mergeTabState(S([tab('t', { messages: base, lastActive: 9000 })], {}, M.heldDeletes()), S([tab('t', { messages: phone, lastActive: 9500 })]));
  assert.deepEqual(ids(newer.merged.tabs[0]), ['q1', 'a1']);
  M.releaseDeletes(['q2', 'a2']);
  const undone = mergeTabState(S([tab('t', { messages: phone, lastActive: 9900 })], {}, M.heldDeletes()), S(sanitizeTabsForCloud(r.merged.tabs)));
  assert.deepEqual(ids(undone.merged.tabs[0]), ['q1', 'a1', 'q2', 'a2']);
  assert.equal(undone.cloudChanged, true);
});
test('a side question moved to its own game is not put back where it was asked', () => {
  // The question was uploaded in t while its answer was written; then both moved to u.
  const before = [tab('t', { messages: [...base, msg('q9', 7000)], lastActive: 7000 }), tab('u')];
  const after = [tab('t', { messages: [...base, msg('stub', 7100, 'assistant')], lastActive: 7000 }), tab('u', { messages: [msg('q9', 7000), msg('a9', 7001, 'assistant')], lastActive: 7100 })];
  for (const r of [mergeTabState(S(after), S(before)), mergeTabState(S(before), S(after))]) {
    const by = Object.fromEntries(r.merged.tabs.map((t: any) => [t.id, ids(t)]));
    assert.deepEqual(by, { t: ['q1', 'a1', 'stub'], u: ['q9', 'a9'] });
  }
});
test('an answer deleted on the website stays deleted when a PC that has it syncs', () => {
  const tabs = [tab('t', { name: 'Elden Ring', messages: [...base, msg('w7-q', 300), msg('w7-a', 301, 'assistant')] })];
  const r = withoutTurn(tabs, { name: 'Elden Ring' } as any, '7', 50_000);
  assert.deepEqual(r.ids.sort(), ['w7-a', 'w7-q']);
  const cloud = S(r.tabs, M.withDeleted({}, r.ids, 50_000));
  for (const lastActive of [2000, 60_000]) {
    const pc = mergeTabState(S([{ ...tabs[0], lastActive }]), cloud);
    assert.deepEqual(ids(pc.merged.tabs[0]), ['q1', 'a1']);
  }
  assert.deepEqual(withoutTurn(tabs, { name: 'Hades' } as any, '7').ids, []);
});

// ---- one PC, two accounts ----
const signIn = (uid: string, shown: { tabs: any[]; of: string | null }) => {
  const tabs = L.tabsAtSignIn(store as any, uid, shown);
  if (tabs) L.claimLocalTabs(store as any, uid, tabs);
  return tabs ?? shown.tabs;
};
test('the next account on this PC starts from its own games, and its deletions stay its own', () => {
  const gamesA = [tab('hades'), tab('celeste')], cloudA = S(gamesA);
  // A plays and signs out; B has never been here.
  let shown = { tabs: signIn('A', { tabs: gamesA, of: null }), of: 'A' as string | null };
  L.saveLocalTabs(store as any, gamesA, L.localTabKeys({ uid: 'A' }));
  const b = signIn('B', { tabs: gamesA, of: 'A' }); // even straight from A to B
  assert.deepEqual(b, []);
  const upB = mergeTabState(S(b, M.readTombstones('B')), S([tab('elden')]));
  assert.deepEqual(upB.merged.tabs.map((t) => t.id), ['elden']);
  assert.equal(upB.cloudChanged, false); // nothing of A's goes to B's account
  // B deletes a game (and, on an older version, had deleted A's).
  M.recordTombstone('elden', 99_000, 'B');
  M.recordTombstone('hades', 99_000, 'B');
  shown = { tabs: signIn('A', { tabs: [], of: null }), of: 'A' };
  assert.deepEqual(shown.tabs.map((t: any) => t.id), ['hades', 'celeste']);
  const backA = mergeTabState(S(shown.tabs, M.readTombstones('A')), cloudA);
  assert.deepEqual(backA.merged.tabs.map((t) => t.id).sort(), ['celeste', 'hades']);
  assert.equal(backA.cloudChanged, false);
  assert.deepEqual(M.readTombstones('B'), { elden: 99_000, hades: 99_000 });
});
test('an update keeps the one account on this PC as it was: its games and its deletions', () => {
  data.set('quest_compendium_tabs', JSON.stringify([tab('hades')]));
  data.set('quest_compendium_tabs_backup', '[]');
  data.set('quest_tab_tombstones', JSON.stringify({ old: 5 }));
  assert.deepEqual(M.readTombstones('A'), { old: 5 });
  assert.deepEqual(signIn('A', { tabs: [tab('hades')], of: L.sharedOwner(store) }).map((t: any) => t.id), ['hades']);
  assert.equal(L.sharedOwner(store), 'A');
  // Restarted: the shared copy says whose it is, so what's on screen is left alone.
  assert.equal(L.tabsAtSignIn(store as any, 'A', { tabs: [tab('hades')], of: L.sharedOwner(store) }), null);
  // The list from before is nobody's once a second account is here.
  assert.deepEqual(M.readTombstones('B'), {});
});
test('the shared copy is not taken over when another account has been on this PC (older versions)', () => {
  data.set('quest_compendium_tabs', JSON.stringify([tab('hades')]));
  data.set('quest_compendium_tabs_A', JSON.stringify([tab('hades')]));
  assert.deepEqual(signIn('B', { tabs: [tab('hades')], of: null }), []);
  assert.deepEqual(signIn('A', { tabs: [], of: 'B' }).map((t: any) => t.id), ['hades']);
});
test('a guest who signs in brings their own games along', () => {
  data.set('quest_compendium_tabs_A', JSON.stringify([tab('hades')]));
  assert.deepEqual(signIn('A', { tabs: [tab('hades'), tab('new')], of: 'guest' }).map((t: any) => t.id), ['hades', 'new']);
});

console.log(`\n${passed} tests passed` + (process.exitCode ? ' (WITH FAILURES)' : ''));
process.exit(process.exitCode || 0);
