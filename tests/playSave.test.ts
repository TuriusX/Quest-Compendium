// Audit fixes B2, B3 and B8 (Dec 14 2026): saving a playthrough per game, an update for the game it was made for, and
// another device's additions kept on the account.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { addEntries, clearPlaythrough, emptyPlaythrough, forgetAnswers, mergeForWrite, type Playthrough } from '../src/utils/playthrough';
import { makePlaySaver, playTarget, unsavedHere, RETRY_MS } from '../src/utils/playSave';

const withEntry = (p: Playthrough, text: string, at: number, msgId?: string) => addEntries(p, [{ kind: 'choice', text, source: 'answer', msgId }], at);
const texts = (p: Playthrough) => p.entries.map((e) => e.text).sort();

test('B3: an answer for game A that comes back after switching to B updates A, not B', () => {
  const stored: Record<string, Playthrough> = {
    'u:A': withEntry(emptyPlaythrough(), 'Sided with the druids', 1),
    'u:B': withEntry(emptyPlaythrough(), 'Spared the goblin', 2),
  };
  // The player is now on B: the record on screen is B's.
  const shownId = 'u:B', shown = stored['u:B'];
  const { base, shown: onScreen } = playTarget('u:A', shownId, shown, () => stored['u:A']);
  const next = withEntry(base, 'Found the Moonlantern', 3);
  assert.equal(onScreen, false);
  assert.deepEqual(texts(next), ['Found the Moonlantern', 'Sided with the druids']);
  assert.ok(!texts(next).includes('Spared the goblin'), "B's notes are never written into A");
  // Still on A: the record on screen.
  const same = playTarget('u:A', 'u:A', stored['u:A'], () => { throw new Error('not read'); });
  assert.equal(same.shown, true);
  assert.equal(same.base, stored['u:A']);
});

test("B8: editing game B doesn't drop game A's waiting account save; two edits to A still make one save", () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const writes: string[] = [];
    const saver = makePlaySaver((_uid, game, p) => { writes.push(`${game}:${p.entries.length}`); }, 800, null);
    const a1 = withEntry(emptyPlaythrough(), 'one', 1), a2 = withEntry(a1, 'two', 2), b = withEntry(emptyPlaythrough(), 'bee', 3);
    saver.schedule('u', 'Game A', a1);
    mock.timers.tick(300);
    saver.schedule('u', 'Game A', a2); // replaces A's first save
    mock.timers.tick(200);
    saver.schedule('u', 'Game B', b); // must not cancel A's
    mock.timers.tick(800);
    assert.deepEqual(writes.sort(), ['Game A:2', 'Game B:1']);
    assert.equal(saver.pending(), 0);
    // A deleted playthrough: its waiting save is dropped, others stay.
    saver.schedule('u', 'Game A', a1);
    saver.schedule('u', 'Game B', b);
    saver.cancel('u', 'game a');
    mock.timers.tick(800);
    assert.deepEqual(writes.slice(2), ['Game B:1']);
  } finally {
    mock.timers.reset();
  }
});

test("B2: another device's additions on the account are kept when this device saves", () => {
  const base = withEntry(emptyPlaythrough(), 'Sided with the druids', 1);
  const desktop = withEntry(base, 'Recruited Karlach', 5);
  const phone = withEntry(base, 'Found the Moonlantern', 6);
  // The desktop saved first; the phone saves its older copy after.
  const account = mergeForWrite(phone, mergeForWrite(desktop, base));
  assert.deepEqual(texts(account), ['Found the Moonlantern', 'Recruited Karlach', 'Sided with the druids']);
  // The same text noted on both devices isn't kept twice.
  const twice = mergeForWrite(withEntry(base, 'Recruited Karlach', 7), desktop);
  assert.equal(twice.entries.filter((e) => e.text === 'Recruited Karlach').length, 1);
  assert.equal(mergeForWrite(desktop, null), desktop);
});

test("B2: an answer brought back with Undo stays back, though the account still has its deletion", () => {
  const p = withEntry(emptyPlaythrough(), 'Spared the goblin', 1, 'm1');
  const deleted = forgetAnswers(p, ['m1'], 2); // saved to the account within the 8 seconds
  const undone: Playthrough = { ...deleted, entries: p.entries, deleted: {}, updatedAt: 3 };
  const out = mergeForWrite(undone, deleted);
  assert.deepEqual(texts(out), ['Spared the goblin']);
  assert.deepEqual(out.deleted, {});
});

test("B2: an older copy can't bring back what another device cleared, but what's new after the clear stays", () => {
  const old = withEntry(emptyPlaythrough(), 'Old choice', 1);
  const cleared = clearPlaythrough(old, 10);
  const stale = withEntry(old, 'New after clear', 20);
  const out = mergeForWrite(stale, cleared);
  assert.deepEqual(texts(out), ['New after clear']);
  assert.equal(out.clearedAt, 10);
});

// Audit B2, second part (Codex's reproduction, Dec 14 2026): a desktop save whose merge fails, then a phone save. The
// old fallback wrote the desktop's whole copy over the account and the phone's entry was lost.
test("B2: a failed merge is never written over the account; it's tried again and keeps the other device's entry", async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const base = withEntry(emptyPlaythrough(), 'Sided with the druids', 1);
    let account: Playthrough | null = base;
    let online = false;
    const marks = new Map<string, string>();
    const store = { getItem: (k: string) => marks.get(k) ?? null, setItem: (k: string, v: string) => void marks.set(k, v), removeItem: (k: string) => void marks.delete(k) };
    // The account write as playthroughCloud.ts does it: a merge (transaction) or nothing.
    const desktopWrites: string[] = [];
    const desktop = makePlaySaver(async (_u, _g, p) => { desktopWrites.push(online ? 'merge' : 'failed'); if (!online) return false; account = mergeForWrite(p, account); return true; }, 800, store);
    const flush = async (ms: number) => { mock.timers.tick(ms); for (let i = 0; i < 5; i++) await Promise.resolve(); };

    desktop.schedule('u', 'BG3', withEntry(base, 'Recruited Karlach', 5));
    await flush(800);
    assert.deepEqual(desktopWrites, ['failed']);
    assert.ok(unsavedHere('u', 'BG3', store), 'kept waiting on this device');
    assert.deepEqual(texts(account!), ['Sided with the druids'], 'nothing written over the account');

    // Meanwhile the phone saves its own entry (its merge goes through).
    account = mergeForWrite(withEntry(base, 'Found the Moonlantern', 6), account);

    // Back online: the desktop tries again and merges.
    online = true;
    await flush(RETRY_MS[0]);
    assert.deepEqual(desktopWrites, ['failed', 'merge']);
    assert.deepEqual(texts(account!), ['Found the Moonlantern', 'Recruited Karlach', 'Sided with the druids']);
    assert.equal(unsavedHere('u', 'BG3', store), false, 'no longer waiting');
    assert.equal(desktop.pending(), 0);
  } finally {
    mock.timers.reset();
  }
});

test('B2: retries wait longer each time, a newer copy replaces the waiting one, and a deleted playthrough stops them', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const sent: number[] = [];
    const marks = new Map<string, string>();
    const store = { getItem: (k: string) => marks.get(k) ?? null, setItem: (k: string, v: string) => void marks.set(k, v), removeItem: (k: string) => void marks.delete(k) };
    const saver = makePlaySaver(async (_u, _g, p) => { sent.push(p.entries.length); return false; }, 800, store);
    const flush = async (ms: number) => { mock.timers.tick(ms); for (let i = 0; i < 5; i++) await Promise.resolve(); };
    const one = withEntry(emptyPlaythrough(), 'one', 1);
    saver.schedule('u', 'G', one);
    await flush(800);
    await flush(RETRY_MS[0]);
    assert.deepEqual(sent, [1, 1]);
    await flush(RETRY_MS[1] - 1);
    assert.deepEqual(sent, [1, 1], 'the second retry waits longer');
    saver.schedule('u', 'G', withEntry(one, 'two', 2));
    await flush(800);
    assert.deepEqual(sent, [1, 1, 2], 'the newest copy is what is retried');
    saver.cancel('u', 'G');
    await flush(RETRY_MS[RETRY_MS.length - 1] * 2);
    assert.deepEqual(sent, [1, 1, 2]);
    assert.equal(unsavedHere('u', 'G', store), false);
  } finally {
    mock.timers.reset();
  }
});
