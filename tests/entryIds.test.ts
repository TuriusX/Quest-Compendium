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

// The repair of pages that already share ids (owner, Dec 14 2026: "repair the shared ids on those 30 pages").
test('repair: the first entry keeps its id, later ones get new ids past the page, mentions and translations follow', async () => {
  const { planRenames, renameNth, renameInSteps } = await import('../scripts/guides/repairSharedIds');
  const page = {
    items: [{ id: 'x2', name: 'Map' }, { id: 'fl1', name: 'Spirit Calling Bell' }, { id: 'fl4', name: 'Sewing Needle' }, { id: 'fl1', name: "Erdtree's Favor" }, { id: 'fl4', name: "Bloodhound's Fang" }],
    secrets: [{ id: 'fl2', text: 'A ledge' }],
    walkthrough: [{ id: 'w1', entries: ['fl1'] }, { id: 'w3', entries: ['x2', 'fl1'] }],
  };
  const plan = planRenames(page);
  assert.deepEqual(plan.map((r) => `${r.name}:${r.from}->${r.to}`), ["Erdtree's Favor:fl1->fl5", "Bloodhound's Fang:fl4->fl6"]);
  assert.deepEqual(planRenames({ items: [{ id: 'fl1' }], secrets: [{ id: 'fl1' }] }).map((r) => `${r.section}:${r.to}`), ['secrets:fl2'], 'across lists too');
  assert.deepEqual(planRenames({ items: [{ id: 'x1' }, { id: 'fl1' }] }), [], 'nothing shared, nothing renamed');
  // The second "fl1" in the list, not the first.
  assert.deepEqual(renameNth(page.items, 'fl1', 1, 'fl5')!.map((e) => e.id), ['x2', 'fl1', 'fl4', 'fl5', 'fl4']);
  // Walkthrough: the first mention stays with the entry that keeps the id, the second goes to the renamed one.
  assert.deepEqual(renameInSteps(page.walkthrough, 'fl1', 'fl5', 1)!.map((s: any) => s.entries), [['fl1'], ['x2', 'fl5']]);
  assert.deepEqual(renameInSteps([{ entries: ['fl4'] }], 'fl4', 'fl6', 1)!.map((s: any) => s.entries), [['fl4']], 'one mention: left with the first');
});

test("repair: a walkthrough mention goes to the entry the step's words name", async () => {
  const { renameInSteps } = await import('../scripts/guides/repairSharedIds');
  const steps = [
    { id: 'w1', text: 'Grab the Crusade Insignia from the knight.', entries: ['fl1'] },
    { id: 'w4', text: 'The ash of war Shriek of Sorrow lies by the tree.', entries: ['fl1'] },
  ];
  // The renamed entry (Crusade Insignia) is named in the first step, so that mention moves, not the second.
  assert.deepEqual(renameInSteps(steps, 'fl1', 'fl7', 1, 'Crusade Insignia', 'Ash of War: Shriek of Sorrow')!.map((s: any) => s.entries), [['fl7'], ['fl1']]);
  // Words that don't settle it: by order.
  assert.deepEqual(renameInSteps(steps, 'fl1', 'fl7', 1, 'Golden Seed', 'Rune Arc')!.map((s: any) => s.entries), [['fl1'], ['fl7']]);
});

test('repair: three entries with one id all end up apart (von Everec: fl1 three times)', async () => {
  const { planRenames, renameNth } = await import('../scripts/guides/repairSharedIds');
  const page = { items: [{ id: 'fl1', name: 'Hairbrush' }, { id: 'fl1', name: 'Back key' }, { id: 'fl1', name: 'Ornate Robe' }] };
  let items: any[] = page.items;
  for (const r of planRenames(page)) items = renameNth(items, r.from, r.nth, r.to)!;
  assert.deepEqual(items.map((e) => `${e.id}=${e.name}`), ['fl1=Hairbrush', 'fl2=Back key', 'fl3=Ornate Robe']);
});
