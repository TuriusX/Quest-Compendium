import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAreaPicks, type PickItem } from '../questPicks';
import { partitionPicks, pickText } from '../src/logMarks';

const base = { key: 'baldur-s-gate-3', slug: 'hollow', place: 'The Hollow', guide: [] as PickItem[], ranked: [] as PickItem[] };

test('With no ranked gear a guide can still supply entries, except disputed ones', () => {
  const guide = [{ id: 'x2', name: "Dragon’s Grasp" }, { id: 'y', name: 'Shield' }];
  assert.deepEqual(buildAreaPicks({ ...base, guide }, new Set(['y'])).map(x => x.id), ['x2']);
  assert.deepEqual(buildAreaPicks({ ...base, guide }, new Set(["name:dragon's grasp"])).map(x => x.id), ['y']);
  assert.deepEqual(buildAreaPicks(base), []);
});

test('Respect existing card, warning and ticks under either ID. Distinct same-name finds stay separate', () => {
  const ranked = [{ id: 'w1', name: "Dragon's Grasp", card: { pic: '/test' }, why: 'benefit' }];
  const guide = [{ id: 'x2', name: 'Dragon’s Grasp', where: 'Arron', missable: true }];
  const rows = buildAreaPicks({ ...base, guide, ranked });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].card, ranked[0].card);
  assert.equal(rows[0].where, 'Arron');
  assert.equal(rows[0].missable, true);
  assert.equal(partitionPicks(rows, new Set(), { x2: 'found' }).found.length, 1);
  for (const id of ['w1', 'x2']) assert.deepEqual(partitionPicks(rows, new Set([id]), {}).featured, []);
  assert.equal(buildAreaPicks({ ...base, guide: [...guide, { ...guide[0], id: 'x3' }] }).length, 2);
  assert.equal(buildAreaPicks({ ...base, guide, ranked, localized: true })[0].why, undefined);
});

test('Gatefront shows both cellar items first, only for that game and in English', () => {
  const area = { ...base, key: 'elden-ring', slug: 'limgrave', place: 'Gatefront Ruins', guide: [{ id: 'z', name: 'Other', where: 'Elsewhere' }] };
  const rows = buildAreaPicks(area);
  assert.deepEqual(rows.slice(0, 2).map(x => x.name), ['Whetstone Knife', 'Ash of War: Storm Stomp']);
  assert.equal(rows.at(-1)?.elsewhere, true);
  assert.equal(buildAreaPicks({ ...area, key: 'other' }).length, 1);
  assert.equal(buildAreaPicks({ ...area, localized: true }).length, 1);
});

test('Grymforge separates the cave-in and forge. Narshe does not send a new arrival into the World of Ruin', () => {
  const ranked = [{ id: 'a', name: 'Armour', where: 'Adamantine Forge' }, { id: 'b', name: 'Boots', how: 'Loot Nere' }];
  const area = { ...base, slug: 'grymforge', ranked };
  assert.equal(buildAreaPicks({ ...area, place: 'Grymforge, cave-in' })[0].id, 'b');
  assert.equal(buildAreaPicks({ ...area, place: 'Ancient Forge' })[1].elsewhere, true);
  const late = { ...base, key: 'final-fantasy-vi', slug: 'narshe', ranked: [{ id: 'a', name: 'Sword', where: 'World of Ruin' }] };
  assert.equal(buildAreaPicks({ ...late, place: 'Narshe' })[0].elsewhere, true);
  assert.ok(!buildAreaPicks({ ...late, place: 'Narshe, World of Ruin' })[0].elsewhere);
});

test('Three picks, pins first, separate reversible lists, no assumption about old removes', () => {
  const rows = Array.from('abcdefghi', id => ({ id, elsewhere: id === 'i' }));
  const result = partitionPicks(rows, new Set(['a']), { f: 'pin', g: 'found', h: 'hide' });
  assert.deepEqual(Object.values(result).map(group => group.map(x => x.id).join('')), ['fbc', 'de', 'i', 'g', 'h']);
  assert.equal(pickText('es').pin, 'Fijar');
});
