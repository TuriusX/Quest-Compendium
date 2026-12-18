import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAreaPicks, type PickItem } from '../questPicks';
import { enrichPick, profileId } from '../itemLibrary';
import { parseWorth } from '../scripts/guides/worthIt';
import { applyWorth } from '../scripts/guides/records';
import { exactIcon } from '../scripts/guides/itemIcons';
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

test('A shared equipment profile never imports the other pickup or its status', () => {
  const g = {id:'here',name:'Hunter’s Bow',where:'Local merchant',lockout:'Buy today',missable:true};
  const profile = {name:"Hunter's Bow",rid:'other.pickup',pic:'abcd',effect:'+1 to hit',fit:'Use on an archer.',where:'Another city'};
  const item = enrichPick(g,'a','market',g.name,[profile]);
  assert.equal(item.card?.pic,'/api/wiki-pic/abcd');
  assert.equal(item.card?.rid,profile.rid);
  assert.equal(item.where,g.where);
  assert.equal(item.lockout,g.lockout);
  assert.equal(item.id,g.id);
  assert.equal(item.why,'+1 to hit Use on an archer.');
  assert.equal(enrichPick(g,'a','b',g.name+' +1',[profile]).card,undefined);
  assert.equal(enrichPick(g,'a','b',g.name,[{...profile,picHidden:true}]).card,undefined);
  assert.equal(enrichPick({...g,card:{rid:'local',picHidden:true}},'a','b',g.name,[profile]).card?.pic,undefined);
  const localized = enrichPick({...g,name:'Arc'},'a','b',g.name,[profile],true);
  assert.equal(localized.card?.rid,profile.rid);
  assert.equal(localized.why,undefined);
});

test('The seven Hollow pickups explain the item before the route and keep their IDs', () => {
  for (const name of ["Hellrider's Pride","Corellon's Grace","Gloves of Missile Snaring","Ring of Flinging","Rain Dancer","Dragon's Grasp","Safeguard Shield"]) {
    const g = {name,id:'x3'};
    const shared = {name,rid:profileId(name),pic:'fedc'};
    const item = enrichPick(g,base.key,'hollow',name,[shared]);
    assert.ok(item.effect && item.fit && item.where && item.how && item.lockout && item.slot,name);
    assert.ok(item.why?.includes(item.fit));
    assert.equal(item.card?.pic,'/api/wiki-pic/fedc');
    assert.equal(enrichPick(g,base.key,'other',name,[shared]).where,undefined);
    assert.equal(enrichPick(g,'other','hollow',name,[]).effect,undefined);
    assert.equal(enrichPick(g,base.key,'hollow',name,[{...shared,picHidden:true},{name,rid:'older',pic:'def'}]).card?.pic,undefined);
  }
});

test('Only exact BG3 equipment articles with game IDs and real icon assets qualify',()=>{
  const html = '<title>Ring of Flinging - bg3.wiki</title><meta property="og:image" content="https://bg3.wiki/w/images/7/70/Ring_C_Silver_A_Unfaded.png"><summary>UUID</summary><code class="bg3wiki-uid-box">687cc55b-77a3-4893-a7d7-cfbafdc2737c</code>';
  assert.ok(exactIcon('Ring of Flinging',html));
  for(const bad of [html.replace('UUID','Category'),html.replace('Ring of Flinging','Ring'),html.replace('https://bg3.wiki','https://example.org'),html.replace('_Unfaded','_Portrait')]) assert.equal(exactIcon('Ring of Flinging',bad),null);
});

test('A supported detail can enrich unranked equipment without changing the route, adding a rank or creating an item',()=>{
  const line = 'DETAIL | Moon Bow | Rare | Deals cold damage. | Give it to an archer.';
  const evidence = [{text:line,sites:['bg3.wiki']}];
  const record:any={key:'game',id:'x',place:'market',name:'Moon Bow',type:'item',fields:{where:'Market'},status:'checked',sources:[],origin:{from:'area',entry:'x'}};
  const results=parseWorth(line,evidence,[record]);
  assert.equal(results.entries.length,1);
  const updated=applyWorth([record],results);
  assert.equal(updated.length,1);
  assert.deepEqual(updated[0].fields,{where:'Market',effect:'Deals cold damage.',fit:'Give it to an archer.',rarity:'Rare'});
  assert.equal(parseWorth(line,[],[record]).entries.length,0);
  assert.equal(parseWorth(line,evidence,[]).entries.length,0);
  assert.equal(applyWorth([],results,{key:'any',place:'market',placeName:'Market'}).length,0);
});
