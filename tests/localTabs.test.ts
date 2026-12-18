import assert from 'node:assert/strict';
import type { GameTab } from '../src/types';
import { compactLocalJson, localTabKeys, saveLocalTabs } from '../src/utils/localTabs';
import { sanitizeTabsForCloud } from '../src/hooks/tabMerge';

const image = 'data:image/jpeg;base64,' + 'X'.repeat(600000);
const tabs = [{ id: '1', name: '夜 — 🏰 ü \\u2345', messages: [
  {id: '2', text: 'Привет\n"\\🎮\u2028', imageUrl: image, audioBase64: 'abc'}
]}] as unknown as GameTab[];
const raw = JSON.stringify(tabs);
const compact = compactLocalJson(raw);
assert.match(compact, /^[\x00-\x7f]+$/);
assert.deepEqual(JSON.parse(compact), tabs);
assert.equal(compactLocalJson(compact), compact);
assert.equal(compactLocalJson('"夜"'), '"夜"');
const dense = JSON.stringify('日'.repeat(600000));
assert.equal(compactLocalJson(dense) === dense, true);
assert.equal(sanitizeTabsForCloud(tabs)[0].messages[0].imageUrl, undefined);

const account = localTabKeys({uid:'player'});
const all = [...account,'quest_compendium_tabs_backup'];
const guest = localTabKeys({uid:'g',isGuest:true});
assert.deepEqual(account, ['quest_compendium_tabs_player','quest_compendium_tabs']);
assert.deepEqual(localTabKeys(null), ['quest_compendium_tabs']);
assert.deepEqual(guest, ['quest_guest_tabs']);
assert.deepEqual(localTabKeys(null, true), guest);
assert.deepEqual(localTabKeys({uid:'player'}, true), account);
const data = new Map<string,string>([[account[0],raw],[account[1],compact]]);
const writes: string[] = [];
const store = {
  getItem: (k:string) => data.get(k) ?? null,
  setItem: (k:string,v:string) => { writes.push(k); data.set(k,v); }
};
saveLocalTabs(store, tabs, account);
saveLocalTabs(store, JSON.parse(raw), account);
assert.deepEqual(writes, []);
saveLocalTabs(store, tabs, all);
assert.deepEqual(writes, [all[2]]);
assert.equal(data.get(all[2]) === compact, true);
saveLocalTabs(store, tabs, guest);
data.delete(account[0]);
saveLocalTabs(store, tabs, account);
assert.deepEqual(writes, [all[2],guest[0],account[0]]);
const edited = [{...tabs[0],name:'新しい'}];
saveLocalTabs(store, edited, account);
for (const k of account) assert.deepEqual(JSON.parse(data.get(k)!), edited);
saveLocalTabs(store, [], account);
assert.equal(data.get(account[0]), '[]');
assert.equal(data.get(account[1]), '[]');
for (const k of [guest[0],all[2]]) assert.deepEqual(JSON.parse(data.get(k)!),tabs);

const limited = {
  getItem: () => { throw new Error('unreadable'); },
  setItem: (k:string,v:string) => {
    if (k === account[0] || v.length > raw.length) throw new Error('full');
    store.setItem(k,v);
  }
};
saveLocalTabs(limited, tabs, account);
assert.equal(data.get(account[0]), '[]');
assert.equal(data.get(account[1]) === raw, true);
console.log('PASS local tab saves, unchanged restores, Unicode, account isolation, quota fallback and cloud filtering');
