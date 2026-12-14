// Audit fixes B2, B3 and B8 (Dec 14 2026): saving a playthrough per game, an update for the game it was made for, and
// another device's additions kept on the account.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { addEntries, clearPlaythrough, emptyPlaythrough, forgetAnswers, mergeForWrite, type Playthrough } from '../src/utils/playthrough';
import { makePlaySaver, playTarget } from '../src/utils/playSave';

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
    const saver = makePlaySaver((_uid, game, p) => writes.push(`${game}:${p.entries.length}`), 800);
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
