// Guide entry ids (Dec 14 2026, Limgrave): two flagship runs each numbered new entries "fl1", "fl2", so two items shared
// an id and Erdtree's Favor showed the Spirit Calling Bell's lockout. 30 published pages had a shared id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshNewIds, recordFits } from '../scripts/guides/entryIds';

const news = (...ids: string[]) => ids.map((id, i) => ({ kind: 'item', step: 1, entry: { id, name: `n${i}` } }));

test("a later run's new entries are numbered past the page's ids", () => {
  const out = freshNewIds(news('fl1', 'fl2'), ['x2', 'fl1', 'fl4', 'x8']);
  assert.deepEqual(out.map((x) => x.entry.id), ['fl5', 'fl2']);
  assert.equal(new Set([...out.map((x) => x.entry.id), 'x2', 'fl1', 'fl4', 'x8']).size, 6, 'no id shared');
  assert.deepEqual(freshNewIds(news('fl1', 'fl2'), ['x1']).map((x) => x.entry.id), ['fl1', 'fl2'], 'a first run keeps its numbers');
  assert.deepEqual(freshNewIds(news('fl1', 'fl1'), []).map((x) => x.entry.id), ['fl1', 'fl2'], 'nor do two new ones share');
});

test("an item only shows its own record (Limgrave: Erdtree's Favor and the Spirit Calling Bell shared fl1)", () => {
  assert.equal(recordFits('Spirit Calling Bell & Lone Wolf Ashes', "Erdtree's Favor"), false);
  assert.equal(recordFits('Sewing Needle', "Bloodhound's Fang"), false);
  assert.equal(recordFits('Spirit Calling Bell & Lone Wolf Ashes', 'Spirit Calling Bell & Lone Wolf Ashes'), true);
  assert.equal(recordFits('Spirit Calling Bell', 'Spirit Calling Bell & Lone Wolf Ashes'), true, 'a shorter name of the same thing');
  assert.equal(recordFits("Erdtree’s Favor", "Erdtree's Favor"), true, 'quote marks aside');
  assert.equal(recordFits('Altar Hidden Pouch', undefined), true, 'an entry without a name (a secret) keeps its record');
});
