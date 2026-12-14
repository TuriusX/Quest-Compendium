// Audit B1 and B5 (Dec 14 2026): the web app's games keep their own histories (names in any script), what was saved
// under the old keys stays readable, and reopening a game shows each account answer once.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};
const { gameId, legacyGameId, loadGame, saveGame, loadTalk, rememberGame, forgetGame } = await import('../src/web/webStore');
const { mergeTurns } = await import('../src/web/mergeTurns');

const g = (name: string, appId = 0) => ({ name, appId }) as any;
const turn = (id: string, at: number, q = 'q') => ({ id, at, q, answer: 'a' }) as any;
beforeEach(() => store.clear());

test('B1: games named in other scripts no longer share one history; Latin names keep their key', () => {
  const genshin = g('原神'), stardew = g('星露谷物语'), witcher = g('Ведьмак 3'), witcher2 = g('Ведьмак 2');
  assert.equal(legacyGameId(genshin), legacyGameId(stardew)); // the old collision
  assert.notEqual(gameId(genshin), gameId(stardew));
  assert.notEqual(gameId(witcher), gameId(witcher2));
  for (const name of ['Baldur\'s Gate 3', 'Pokémon Legends: Z-A', 'Half-Life 2']) assert.equal(gameId(g(name)), legacyGameId(g(name)));
  assert.equal(gameId(g('Elden Ring', 1245620)), 'a1245620');
  saveGame(genshin, { place: null, turns: [turn('t1', 1)] });
  assert.equal(loadGame(stardew).turns.length, 0);
  rememberGame(genshin);
  rememberGame(stardew);
  forgetGame(stardew);
  assert.equal(loadGame(genshin).turns.length, 1, "forgetting one game doesn't erase the other");
});

test("B1: an old history moves to the one game the list had under its old key, copied, once", () => {
  // Before the update: the list kept one game per key (the last one picked), and its history under the shared key.
  store.set('qcw_games', JSON.stringify([{ name: '原神', appId: 0, seenAt: 1 }]));
  store.set(`qcw_game_${legacyGameId(g('原神'))}`, JSON.stringify({ place: null, turns: [turn('t1', 1)] }));
  store.set(`qcw_talk_${legacyGameId(g('原神'))}`, JSON.stringify([{ id: 'm1', role: 'user', text: 'hi', timestamp: 1 }]));
  rememberGame(g('原神')); // the first run of the new keys
  rememberGame(g('星露谷物语'));
  assert.equal(loadGame(g('星露谷物语')).turns.length, 0, 'never given to another game');
  assert.equal(loadGame(g('原神')).turns.length, 1);
  assert.equal(loadTalk(g('原神')).length, 1);
  assert.ok(store.has(`qcw_game_${legacyGameId(g('原神'))}`), 'the old copy stays');
  forgetGame(g('原神'));
  assert.equal(loadGame(g('原神')).turns.length, 0, "a deleted game doesn't get it back");
});

test("B1: when it isn't sure whose an old history is, it stays where it was", () => {
  store.set('qcw_games', JSON.stringify([{ name: 'Elden Ring', appId: 0, seenAt: 1 }]));
  store.set(`qcw_game_${legacyGameId(g('原神'))}`, JSON.stringify({ place: null, turns: [turn('t1', 1)] }));
  rememberGame(g('原神'));
  assert.equal(loadGame(g('原神')).turns.length, 0);
  assert.ok(store.has(`qcw_game_${legacyGameId(g('原神'))}`));
});

test('B5: reopening a game shows each account answer once, however many times it is merged', () => {
  const cloud = [turn('c-wt1-q', 1), turn('c-m2', 2)];
  let here = [turn('t1', 1), turn('t3', 3)]; // t1 was asked here and is on the account; t3 isn't yet
  for (let visit = 0; visit < 10; visit++) here = mergeTurns(cloud, here);
  assert.deepEqual(here.map((x) => x.id), ['c-wt1-q', 'c-m2', 't3']);
  // Copies the old merge already repeated are dropped.
  assert.deepEqual(mergeTurns(cloud, [turn('c-m2', 2), turn('c-m2', 2), turn('c-old', 0.5), turn('c-old', 0.5)]).map((x) => x.id), ['c-old', 'c-wt1-q', 'c-m2']);
  // "New conversation": what came before it stays off.
  assert.deepEqual(mergeTurns(cloud, here, 1.5).map((x) => x.id), ['c-m2', 't3']);
});
