import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAreaPicks, type PickItem } from '../questPicks';
import { cardProfile, enrichPick, lookupNames, profileId, verifiedIcon } from '../itemLibrary';
import { itemPictures, pickupBox } from '../itemPictures';
import { renderArtwork, saveArtwork } from '../itemArtwork';
import sharp from 'sharp';
import { parseWorth } from '../scripts/guides/worthIt';
import { applyWorth } from '../scripts/guides/records';
import { exactIcon } from '../scripts/guides/itemIcons';
import { partitionPicks, pickText } from '../src/logMarks';

const base = { key: 'baldur-s-gate-3', slug: 'hollow', place: 'The Hollow', guide: [] as PickItem[], ranked: [] as PickItem[] };

test('old inventory icons require exact identity and positive evidence, even in other games',()=>{
  const name='Memory Stone',pic='a'.repeat(24),row={rid:'source',name};
  const old={pic,page:{title:name,url:'https://example.org/stone',site:'Wiki'},what:'The official in-game icon of the Memory Stone item.'};
  assert.ok(lookupNames('memory stone').includes(name));
  assert.ok(lookupNames("HUNTER'S BOW").includes('Hunter’s Bow'));
  assert.ok(!lookupNames('Stone [1]').includes('Stone'));
  const source=cardProfile(row,old);
  assert.equal(verifiedIcon(name,[source])?.pic,'/api/wiki-pic/'+pic);
  const plain={...old,what:'A dark stone.'};
  assert.equal(cardProfile(row,plain,'https://example.org/Icon_item_Memory_Stone.png/revision/latest').icon,true);
  assert.equal(cardProfile(row,plain,'https://example.org/map_icon_Memory_Stone.png').icon,false);
  assert.equal(cardProfile(row,plain,'https://example.org/Icon_item_Memory_Stone_2.png').icon,false);
  for(const card of [{...old,assetKind:'scene'},{...old,what:'A marker icon on a map'},
    {...old,page:{...old.page,title:name+' +1'}},{...old,name:'Tablet'},{...old,picHidden:true}]){
    assert.equal(verifiedIcon(name,[cardProfile(row,card)]),undefined);
  }
  const shared=cardProfile({name,rid:profileId(name)},{name,assetKind:'icon',pic,page:old.page});
  const alias={name:'Checkin Key',rid:profileId('Check-in Key')};
  const original={name:'Check-in Key',assetKind:'icon',pic,page:old.page,aliases:['checkin key']};
  assert.equal(verifiedIcon(alias.name,[cardProfile(alias,original)])?.rid,alias.rid);
  assert.equal(verifiedIcon(alias.name,[cardProfile(alias,{...original,aliases:[]})]),undefined);
  assert.equal(verifiedIcon(alias.name,[cardProfile(alias,{...original,picHidden:true})]),undefined);
  const pick={name,id:'here',kind:'progression'};
  assert.equal(enrichPick(pick,'any','area',name,[shared]).card?.rid,shared.rid);
  assert.equal(enrichPick(pick,'any','area',name,[shared,{...row,disputed:true}]).card,undefined);
  assert.equal(enrichPick({...pick,kind:'gear'},'any','area',name,[{...source,icon:false}]).card,undefined);
});

test('item candidates find small icons and lazy galleries without changing map selection',()=>{
  const root='https://example.org/',html='<img alt="Silver Key" src="/site-icon.png">'+
    '<img alt="Box cutter outside" src="data:image/svg+xml,..." data-src="/029-Boxcutter.webp">'+
    '<img alt="Check-in Key in the freezer" data-src="/028-Checkin-Key.webp">'+
    "<img width='80' data-lazy-src='/silver_key_icon.png' alt='Silver Key'>"+
    '<img src="/other.png"><figcaption>銀の鍵</figcaption><img src="/junk" alt="Badge">';
  assert.equal(itemPictures(html,'Boxcutter',root)[0],root+'029-Boxcutter.webp');
  assert.equal(itemPictures(html,'check-in key',root)[0],root+'028-Checkin-Key.webp');
  assert.deepEqual(itemPictures(html,'Silver Key',root),[root+'silver_key_icon.png']);
  assert.equal(itemPictures(html,'銀の鍵',root)[0],root+'other.png');
  assert.deepEqual(itemPictures(html,'Other Weapon',root),[]);
});

test('extract only a verified item illustration, with its source, outside the game world',async()=>{
  const b=[364,461,446,540],box=pickupBox('Check-in Key','CHECKIN KEY',b);
  assert.ok(box);
  for(const bad of [[0,0,1000,1000],[90,50,3,4],[-5,40,80,150],[5,8,9,15],null])
    assert.equal(pickupBox('Key','Key',bad),undefined);
  assert.equal(pickupBox('Key','Key +1',b),undefined);
  assert.equal(pickupBox('Key','Other Key',b),undefined);
  const bytes=await sharp({create:{width:1920,height:1080,channels:3,background:'#123456'}}).png().toBuffer();
  const rendered=await renderArtwork({bytes,box});
  const info=await sharp(Buffer.from(rendered!.data,'base64')).metadata();
  assert.equal(info.format,'webp');
  assert.ok(info.width!<220 && info.height!<150);
  const page={site:'Example',title:'Guide',url:'https://example.org/guide'};
  const card=await saveArtwork('example','Check-in Key','https://example.org/key.png',page,{bytes,box},false);
  assert.equal(card?.pic,rendered?.pic);
  assert.equal(card?.page.site,page.site);
});

test('progression pickups take item slots, carry their purpose and stay specific to the room', () => {
  const lines = [
    'KEY | Underpass Key | Opens the gate | Left shelves | Enter the staff room',
    'DO | Collect the Underpass Key from the shelving | Opens the gate',
    'KEY | Grappling Claw | Cross the ravine | Watchtower | Open the chest',
    'DO | Use the Gate Key | Opens the gate',
    ...Array.from({length:6},(_,i)=>'ITEM | Sword '+i+' | Rare | Strong attack | Shop | Buy'),
  ];
  const {entries} = parseWorth([...lines,'KEY | Unsupported | Opens the door | At home | Loot'].join('\n'), lines.map(text=>({text,sites:['gamespew.com']})));
  assert.deepEqual(entries.filter(e=>e.fields.kind==='progression').map(e=>e.name),['Underpass Key','Grappling Claw']);
  assert.equal(entries[0].fields.where,'Left shelves');
  assert.equal(entries.filter(e=>e.type==='item').length,6);
  assert.deepEqual(entries.filter(e=>e.type==='tip').map(e=>e.name),['Use the Gate Key']);
  const [r] = applyWorth([], {entries:[{type:'tip',name:'Collect the Underpass Key from the shelving',fields:{why:'Opens the gate'},sources:['gamespew.com'],rank:1}]},{key:'example',place:'store',placeName:'Store'});
  assert.equal(r.type,'item');
  assert.equal(r.fields.effect,'Opens the gate');
  const [pick] = buildAreaPicks({...base,key:'example',ranked:[{id:'1',name:'Sword',missable:true},{id:r.id,name:r.name,kind:String(r.fields.kind)}]});
  assert.equal(pick.name,'Underpass Key');
  assert.equal(enrichPick(pick,'example','store',r.name,[{rid:'another',name:r.name,pic:'wrong'}]).card,undefined);
});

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
  const profile = {name:"Hunter's Bow",rid:'other.pickup',pic:'a'.repeat(24),icon:true,page:{site:'Wiki',title:g.name,url:'https://example.org/bow'},effect:'+1 to hit',fit:'Use on an archer.',where:'Another city'};
  const item = enrichPick(g,'a','market',g.name,[profile]);
  assert.equal(item.card?.pic,'/api/wiki-pic/'+profile.pic);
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
    const shared = {name,rid:profileId(name),pic:'b'.repeat(32),icon:true,page:{site:'Wiki',title:name,url:'https://example.org/item'}};
    const item = enrichPick(g,base.key,'hollow',name,[shared]);
    assert.ok(item.effect && item.fit && item.where && item.how && item.lockout && item.slot,name);
    assert.ok(item.why?.includes(item.fit));
    assert.equal(item.card?.pic,'/api/wiki-pic/'+shared.pic);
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
