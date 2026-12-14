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
const { gameId, legacyGameId, loadGame, saveGame, loadTalk, rememberGame, forgetGame, recentGames } = await import('../src/web/webStore');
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

// The previous version (main before Dec 14 2026, src/web/webStore.ts), as it was: one key for every name in another
// script, the list kept one game per key, and a game's history was saved under its key.
const oldId = (x: { name: string; appId?: number }) => (x.appId ? `a${x.appId}` : `n${x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`);
const oldRemember = (x: { name: string; appId?: number }) => {
  const list = JSON.parse(store.get('qcw_games') || '[]').filter((y: any) => oldId(y) !== oldId(x));
  store.set('qcw_games', JSON.stringify([{ ...x, seenAt: Date.now() }, ...list].slice(0, 12)));
};
const oldSave = (x: { name: string; appId?: number }, turns: unknown[]) => store.set(`qcw_game_${oldId(x)}`, JSON.stringify({ place: null, turns }));

test("B1 (Codex's case): an answer saved under 原神, then 星露谷物语 opened, then the update: neither game gets the other's history", () => {
  oldRemember(g('原神'));
  oldSave(g('原神'), [turn('t1', 1)]);
  oldRemember(g('星露谷物语')); // the old list now has only 星露谷物语 under that key
  assert.deepEqual(JSON.parse(store.get('qcw_games')!).map((x: any) => x.name), ['星露谷物语']);
  // The update.
  rememberGame(g('星露谷物语'));
  assert.equal(loadGame(g('星露谷物语')).turns.length, 0, "原神's answer isn't given to 星露谷物语");
  assert.equal(loadGame(g('原神')).turns.length, 0, 'nor guessed for 原神');
  assert.equal(loadTalk(g('星露谷物语')).length, 0);
  assert.equal(JSON.parse(store.get(`qcw_game_${legacyGameId(g('原神'))}`)!).turns.length, 1, 'the old history is kept, untouched');
});

test('B1: a Latin or Steam game saved by the previous version keeps its history through the update', () => {
  oldRemember(g('Pokémon Legends: Z-A'));
  oldSave(g('Pokémon Legends: Z-A'), [turn('t1', 1)]);
  oldRemember(g('Elden Ring', 1245620));
  oldSave(g('Elden Ring', 1245620), [turn('t2', 2), turn('t3', 3)]);
  assert.equal(loadGame(g('Pokémon Legends: Z-A')).turns.length, 1);
  assert.equal(loadGame(g('Elden Ring', 1245620)).turns.length, 2);
  rememberGame(g('Elden Ring', 1245620));
  assert.deepEqual(recentGames().map((x) => x.name).sort(), ['Elden Ring', 'Pokémon Legends: Z-A']);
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
