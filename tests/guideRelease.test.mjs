import {tsImport} from 'tsx/esm/api';
import {games} from '../scripts/guides/illustrated/games.mjs';
import {progress,areaLinks} from '../scripts/guides/illustrated/queue.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {root,marker,validate,pictures,sha,sync} from '../scripts/guides/illustrated/release.mjs';

const current=JSON.parse(fs.readFileSync(root+'/act1.json'));
const next={...current,book:current.book.slice(0,25)};
const old={...next,book:next.book.slice(0,24)};
assert.equal(next.book.at(-1).slug,'last-light-inn');
validate(old,next);
for (const change of [
  c=>c.book.splice(0,1),
  c=>c.book[0].name='Unexpected edit',
  c=>c.book.at(-1).steps[0].text.push('<b>unreviewed markup</b>'),
  c=>c.book.at(-1).steps[0].source='%3Ctag%3E',
  c=>c.book.at(-1).steps[0].choices.push(['unknown','Bad destination']),
  c=>c.book.at(-1).slug='../other',
  c=>c.book.at(-1).steps[0].anchor='no',
]) {
  const bad=structuredClone(next);
  change(bad);
  assert.throws(()=>validate(old,bad));
}
const json=Buffer.from(JSON.stringify(next)),commit='a'.repeat(40);
const plan={version:1,commit,catalog:sha(json),files:{}};
for (const file of pictures(next.book)) plan.files[file]=sha(fs.readFileSync(root+'/'+file));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'guide-release-'));
try {
  const file=path.join(tmp,'act1.json');
  fs.writeFileSync(file,JSON.stringify(old));
  for(const name of pictures(old.book)){
    fs.mkdirSync(path.dirname(path.join(tmp,name)),{recursive:true});
    fs.copyFileSync(root+'/'+name,path.join(tmp,name));
  }
  let tamper=true;
  async function read(url) {
    if(url==='audit-fixes/'+root+'/'+marker)return Buffer.from(JSON.stringify(plan));
    assert(url.startsWith(commit+'/'+root+'/'));
    const name=url.slice(commit.length+root.length+2);
    if(name==='act1.json')return json;
    assert(name.startsWith('assets/act1/last-light-inn/'));
    return tamper && name.endsWith('/hero.webp') ? Buffer.from('truncated') : fs.readFileSync(root+'/'+name);
  }
  await assert.rejects(sync(tmp,read));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),old);
  tamper=false;
  assert.deepEqual(await sync(tmp,read),{commit,chapters:25,images:124});
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),next);
  await sync(tmp,read);
  // Same keys and stop IDs deliberately exercise isolation between both games.
  const empty={book:[],aliases:{}}, extra=games.slice(1), fixture=new Map();
  const {fingerprint}=await tsImport('../scripts/guides/illustrated/catalog.ts',import.meta.url);
  const sample=[1,2,3].map(n=>({id:'w'+n,title:'Stop '+n,text:'Original '+n}));
  plan.editions={};
  for(const def of extra) {
    const slug=def.game==='elden-ring'?'stormveil-castle':'narshe';
    const ref=[def.title,'https://'+def.hosts[0]+'/'+slug];
    const c={key:'tower',slug,name:def.title,intro:'Walk the route',jump:[['tower-w1','Begin']],refs:[ref],
      reviewed:Object.fromEntries(sample.map(s=>[s.id,fingerprint(s)])),
      steps:sample.map((s,i)=>({id:'tower-'+s.id,anchor:s.id,title:s.title,area:'Stop',text:['Take the Key.'],
        stash:['Key'],choices:[],source:ref,image:i+1,caption:'Scene',exit:'Continue'}))};
    const candidate={book:[c],aliases:{}};
    validate(empty,candidate,def);
    const bad=structuredClone(candidate);
    bad.book[0].refs[0][1]='https://bg3.wiki/wiki/Example';
    assert.throws(()=>validate(empty,bad,def));
    assert.throws(()=>validate(empty,{...candidate,book:[{...c,slug:'limgrave'}]},extra[0]));
    const name=def.folder+'.json', data=Buffer.from(JSON.stringify(candidate));
    fs.writeFileSync(path.join(tmp,name),JSON.stringify(empty));
    fixture.set(name,data);
    const files={};
    for (const f of pictures(candidate.book,def)) {
      const bytes=fs.readFileSync(root+'/assets/act1/last-light-inn/'+path.basename(f));
      fixture.set(f,bytes);
      files[f]=sha(bytes);
    }
    plan.editions[def.game]={catalog:sha(data),files};
  }
  const source=async url=>fixture.get(url.slice(commit.length+root.length+2))??read(url);
  const broken=[...fixture.keys()].at(-1);
  await assert.rejects(sync(tmp,url=>url.endsWith(broken)?Buffer.from('bad'):source(url)));
  for(const def of extra) assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp,def.folder+'.json'))),empty);
  assert.deepEqual(await sync(tmp,source),{commit,chapters:27,images:132});
  await sync(tmp,source);
  const cwd=process.cwd(), sandbox=path.join(tmp,'site');
  const local=path.join(sandbox,root);
  fs.mkdirSync(local,{recursive:true});
  for(const def of games) fs.copyFileSync(path.join(tmp,def.folder+'.json'),path.join(local,def.folder+'.json'));
  for(const def of extra) fs.cpSync(path.join(tmp,'assets',def.folder),path.join(local,'assets',def.folder),{recursive:true});
  for(const asset of ['act1.css','act1.js','edition.css','edition.js'])
    fs.copyFileSync(root+'/assets/'+asset,path.join(local,'assets',asset));
  try {
    process.chdir(sandbox);
    const {illustratedGuide}=await tsImport('../scripts/guides/illustrated/index.ts',import.meta.url);
    const {lockedEdition}=await tsImport('../scripts/guides/illustrated/editorial.ts',import.meta.url);
    const {verifyIllustratedOutput}=await tsImport('../scripts/guides/illustrated/verifyOutput.ts',import.meta.url);
    for(const flag of ['QC_ILLUSTRATED_GUIDES','QC_ILLUSTRATED_LIMGRAVE',...games.map(g=>g.flag)]) delete process.env[flag];
    for(const def of extra) {
      const game=def.game,slug=game==='elden-ring'?'stormveil-castle':'narshe';
      const render=(steps=sample,language='en')=>illustratedGuide(sandbox,language,game,slug,steps,true);
      assert.equal(render(),'');
      process.env[def.flag]='1';
      assert(lockedEdition(game,slug));
      assert.equal(render(sample,'fr'),'');
      assert.equal(render([{...sample[0],warn:'Owner edit'},...sample.slice(1)]),'');
      const html=render();
      assert(html.includes(def.title) && html.includes('/assets/illustrated/'+game+'/'+slug+'/'));
      assert(!/Wizards|bg3\.wiki|Bernard|in-game coordinates|Act II|Baldur/.test(html));
      assert(!html.includes(extra.find(d=>d!==def).title));
      const js=fs.readFileSync(path.join(sandbox,'assets/illustrated',game,slug,'edition.js'),'utf8');
      assert(js.includes('qc.'+game+'.pick.'));
      const dir=path.join(sandbox,'guides',game,slug);
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(path.join(dir,'index.html'),html);
      fs.writeFileSync(path.join(dir,'page.json'),JSON.stringify({walkthrough:sample}));
    }
    verifyIllustratedOutput(sandbox);
  } finally {process.chdir(cwd);}
  const areas={}, books={};
  assert.deepEqual(areaLinks(`<a data-area-link="first"><a data-area-link="first"><script>data-area-link="'+s+'"</script>`),['first']);
  for(const def of games) {
    areas[def.game]=Array.from({length:def.minimum},(_,i)=>!i&&def.pilot?def.pilot:'area-'+i);
    books[def.game]=[];
  }
  for(const def of games) {
    const {next}=progress(areas,books);
    assert.equal(next.game,def.game);
    assert.equal(next.next,def.pilot?'area-1':'area-0');
    books[def.game]=areas[def.game].filter(s=>s!==def.pilot).map(slug=>({slug}));
  }
  assert.equal(progress(areas,books).next,null);
  assert.throws(()=>progress({...areas,'elden-ring':[]},books));
  console.log('PASS all three game releases, isolated renders, source fallback, handoffs and completion');
  plan.commit='../other';
  await assert.rejects(sync(tmp,read));
  console.log('PASS release from 24 to 25 chapters, repeat run, rejected invalid data and incomplete art');
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
