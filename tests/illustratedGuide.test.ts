import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { illustratedGuide } from '../scripts/guides/illustrated';
import { catalog, checkEdition, sourceIssues, type Step } from '../scripts/guides/illustrated/catalog';
import { controls } from '../scripts/guides/illustrated/labels';
import { limgrave } from '../scripts/guides/illustrated/limgrave';
import { planArea, budget, type Area } from '../scripts/guides/illustrated/planning';
import { renderDesk } from '../scripts/guides/illustrated/desk';
import { activeChapter, actOneGuide, matches, routes } from '../scripts/guides/illustrated/actOne';
import { fingerprint } from '../scripts/guides/illustrated/catalog';
import { lockedEdition } from '../scripts/guides/illustrated/editorial';
import { verifyIllustratedPage } from '../scripts/guides/illustrated/verifyOutput';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-edition-'));
try {
  const fixture=(slug:string):Step[]=>JSON.parse(fs.readFileSync('tests/fixtures/illustrated/'+slug+'.json','utf8'));
  const [linear,branched]=catalog;
  for (const edition of catalog) {
    assert(Object.keys(edition.pickups).length, 'Review important pickups before registering a route');
    for (const [id,names] of Object.entries(edition.pickups)) {
      for (const name of names) {
        const missing=structuredClone(edition);
        const stop=missing.book.stops.find(s=>s.id===id)!;
        stop.copy=stop.copy.replaceAll(name,'item');
        assert(checkEdition(missing).errors.includes(`${id} instructions omit ${name}`));
      }
    }
  }
  const {book:nautiloid}=linear;
  const steps=fixture('nautiloid');
  for(const e of catalog) {
    assert.deepEqual(checkEdition(e).errors,[]);
    assert.deepEqual(sourceIssues(e,fixture(e.book.slug)),[]);
    for(const [i,art] of e.book.art.entries()){
      if(art.sheet!=='object') continue;
      assert.ok(art.creditUrl?.startsWith(e===linear?'https://bg3.wiki/wiki/':'https://eldenring.wiki.gg/wiki/'));
      const uncredited=structuredClone(e);
      delete uncredited.book.art[i].creditUrl;
      assert.ok(checkEdition(uncredited).errors.includes('Missing item credit at '+i));
    }
  }
  const bad=structuredClone(branched);
  bad.book.stops[1].scene=0;
  bad.book.stops[2].pins[0].x=-1;
  bad.book.branches![0].id='lost';
  bad.book.art[0].tile=99;
  assert.ok(checkEdition(bad).errors.length>=4);
  const area:Area={kind:'area',key:'sample',slug:'new-area',name:'A <test> area',
    walkthrough:Array.from({length:7},(_,i)=>({id:'step-'+i,title:'Stop '+i,text:'Follow the path',entries:['x']})),
    items:[{id:'x',name:'One'},{id:'x',name:'Two'}]};
  const plan=planArea(area);
  assert.equal(plan.jobs.length,3); // Hero and two sheets
  assert.equal(plan.conflicts.length,1);
  assert.deepEqual(plan.stops[0].items,[]);
  const unlinked=planArea({...area,items:[{id:'x',name:'Assigned'},{id:'y',name:'<Hidden chest>'}]});
  assert.deepEqual(unlinked.unlinked,[{id:'y',name:'<Hidden chest>'}]);
  assert.match(renderDesk([unlinked]), /&lt;Hidden chest&gt; \(y\)/);
  assert.deepEqual(unlinked.issues,[]);
  assert.ok(renderDesk([plan]).includes('A &lt;test&gt; area'));
  assert.throws(()=>planArea({...area,walkthrough:[area.walkthrough[0],area.walkthrough[0]]}));
  assert.throws(()=>planArea(area,{key:area.key,slug:area.slug,route:'',shots:{}}));
  area.picture={};
  area.walkthrough[0].picture={};
  assert.equal(planArea(area).jobs.length,1);
  assert.deepEqual(budget(2,65,130),{cents:130,over:false});
  assert.ok(budget(2,65,129).over);
  assert.throws(()=>budget(2,-1,100));
  assert.throws(()=>budget(2,0.1,100));
  const pilot=planArea({kind:'area',key:nautiloid.key,slug:nautiloid.slug,name:nautiloid.title,walkthrough:steps});
  assert.equal(pilot.jobs.length,0);
  assert.match(renderDesk([pilot]), /Gold Key · Eldritch Rune/);
  assert.deepEqual(pilot.issues,[]);
  const render = (list = steps, lang = 'en', key = nautiloid.key, slug = nautiloid.slug, on = true) =>
    illustratedGuide(out, lang, key, slug, list, true, on);
  assert.equal(render(steps, 'en', nautiloid.key, nautiloid.slug, false), '');
  assert.equal(render(steps, 'en', 'other'), '');
  assert.equal(render(steps, 'en', nautiloid.key, 'other'), '');
  for (const lang of ['en','es','pt','de','fr','ru','ja','ko','zh']) {
    assert.ok(Object.values(controls(lang)).every(s => s.trim()));
    if (lang !== 'en') assert.equal(render(steps,lang), '');
  }
  for(const field of ['text','tip','warn']) assert.equal(render(steps.map(s=>({...s,[field]:'edited'}))), '');
  assert.equal(render(steps.slice(1)), '');
  assert.equal(render([...steps].reverse()), '');
  assert.equal(render(steps.map(s=>({...s,title:'new'}))), '');
  assert.equal(render(steps.map(s=>({...s,id:'new'}))), '');
  assert.deepEqual(fs.readdirSync(out), []);
  const html = render();
  assert.equal((html.match(/data-stop=/g)||[]).length, 5);
  assert.equal((html.match(/data-page=/g)||[]).length, 19);
  assert.equal((html.match(/data-hint=/g)||[]).length, 15);
  assert.doesNotMatch(html, /<article|<\/article|undefined|NaN/);
  assert.match(html, /Prologue-08.jpg/);
  assert.match(html, /href="#checklist"/);
  assert.doesNotMatch(illustratedGuide(out,'en',nautiloid.key,nautiloid.slug,steps,false,true), /href="#checklist"/);
  const folder = path.join(out, 'assets/illustrated/baldur-s-gate-3/nautiloid');
  const files = fs.readdirSync(folder);
  assert.deepEqual(files.sort(), ['edition.css','edition.js','hero.webp','items.webp','portraits.webp','scenes.webp']);
  assert.ok(files.reduce((n,f)=> n + fs.statSync(path.join(folder,f)).size,0) < 1024*1024);
  const geographic = fixture('limgrave');
  const region = (list=geographic, lang='en', enabled=true) =>
    illustratedGuide(out,lang,'elden-ring','limgrave',list,true,enabled);
  assert.equal(region(geographic,'en',false),'');
  assert.equal(region(geographic,'es'),'');
  assert.equal(region(geographic.slice(0,5)),'');
  assert.equal(region([...geographic].reverse()),'');
  assert.equal(region(geographic.map(s=>({...s,title:'changed'}))),'');
  assert.match(html,/Fan Content Policy/);
  const iconFlag=process.env.QC_ER_ITEM_ICONS;
  process.env.QC_ER_ITEM_ICONS='1';
  const er=region();
  process.env.QC_ER_ITEM_ICONS='0';
  const linked=region();
  assert.equal((linked.match(/data-page=/g)||[]).length,23);
  assert.equal((linked.match(/View item on Eldenpedia/g)||[]).length,11);
  assert.doesNotMatch(linked,/class="print object"/);
  assert(!fs.existsSync(path.join(out,'assets/illustrated/elden-ring/limgrave/items.webp')));
  if (iconFlag === undefined) delete process.env.QC_ER_ITEM_ICONS;
  else process.env.QC_ER_ITEM_ICONS=iconFlag;
  assert.match(er,/data-order="w1 w2 w3 w4 w5 w6"/);
  assert.deepEqual([...er.matchAll(/data-stop="([^"]+)"/g)].map(m=>m[1]),
    ['w1','w3','night','mine','w4','boc','w2','w6','mistwood','fort','hound','w5','margit']);
  const at = (id:string)=>linked.split('data-stop="'+id+'"')[1].split('</section>')[0];
  assert.match(at('night'), /href="#w4"/);
  assert.match(at('w4'), /5,000 runes.*Reduvia.*stop attacking.*Margit’s Shackle/s);
  assert.match(at('w5'), /href="#w4".*href="#margit"/s);
  assert.match(at('margit'), /href="#w4".*two uses per attempt.*Without the Shackle.*hammer.*Talisman Pouch.*stormveil-castle/s);
  for(const id of ['mine','mistwood','fort','hound']) {
    assert.match(at(id), /class="print scene roads"/);
    assert.match(at(id), /href="#side-trips"/);
  }
  for (const stop of limgrave.stops) {
    for (const i of [stop.scene,stop.portrait,...stop.objects,...(stop.compare??[])]) {
      if (i!=null) assert.equal(limgrave.stops[limgrave.art[i].stop].id,stop.id);
    }
  }
  assert.equal((er.match(/data-notes/g)||[]).length,6);
  assert.equal((er.match(/data-page=/g)||[]).length,34);
  assert.equal((er.match(/data-hint=/g)||[]).length,40);
  const gatefront=er.split('data-stop="w3"')[1].split('data-stop="night"')[0];
  assert.match(gatefront, /class="prose">.*<strong>Whetstone Knife<\/strong>.*Storm Stomp.*Ashes of War/);
  assert.match(gatefront, /data-hint="3"><p>[^<]*Whetstone Knife[^<]*Storm Stomp/);
  assert.match(gatefront, /Shacknews · Cellar stairs/);
  assert.match(gatefront, /class="pair".*Whetstone Knife.*wiki.gg\/wiki\/Whetstone_Knife.*Storm Stomp.*wiki.gg\/wiki\/Ash_of_War:_Storm_Stomp/);
  assert.match(html, /wiki\/Eldritch_Rune.*© Larian Studios · bg3.wiki/);
  assert.doesNotMatch(er+html, /AI illustration" class="print object/);
  assert.match(er, /href="\.\.\/stormveil-castle\/"/);
  assert.match(er, /<b>B<\/b>/);
  assert.match(er, /<select data-jump/);
  assert.doesNotMatch(html, /data-jump|side-trips/);
  assert.doesNotMatch(er,/undefined|NaN|bg3\.wiki|<article/);
  for (const [,target] of er.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(['side-trips','checklist',...limgrave.stops.map(s=>s.id)].includes(target));
  }
  const erDir=path.join(out,'assets/illustrated/elden-ring/limgrave');
  assert.ok(fs.existsSync(path.join(erDir,'roads.webp')));
  assert.ok(fs.readdirSync(erDir).reduce((n,f)=>n+fs.statSync(path.join(erDir,f)).size,0)<1024*1024);
  assert.doesNotMatch(fs.readFileSync(path.join(folder,'edition.css'),'utf8'),/detours.webp/);
  for (const dir of [folder,erDir]) {
    const css=fs.readFileSync(path.join(dir,'edition.css'),'utf8');
    // The site's .qc-light .text-white changes the moved title and the sidebar uses site colors.
    assert.doesNotMatch(css,/\bbody[^{}]*\{[^}]*(?:background|color)\s*:/);
    assert.match(css,/html \.qci\.banner>h1\{color:#fff9ef/);
    assert.match(css,/html\.qc-light \.qci:is\(\.journey,\.itinerary\)/);
  }
  const originalFlag = process.env.QC_BG3_ACT1;
  const game='baldur-s-gate-3';
  try {
    delete process.env.QC_BG3_ACT1;
    assert(!activeChapter(game,'ravaged-beach'));
    process.env.QC_BG3_ACT1='1';
    assert(!lockedEdition(game,'unregistered-chapter'));
    assert.equal(!!lockedEdition(game,'house-of-healing'), routes.book.some(c=>c.slug==='house-of-healing'));
    for(const slug of ['shadow-cursed-lands','last-light-inn'])assert(lockedEdition(game,slug));
    for(const slug of ['mountain-pass','rosymorn-monastery'])assert(lockedEdition(game,slug));
    for(const slug of ['risen-road','tollhouse','waukeens-rest'])assert(lockedEdition(game,slug));
    for(const slug of ['underdark','sel-nite-outpost','decrepit-village','arcane-tower','grymforge']) assert(lockedEdition(game,slug));
    assert(!lockedEdition('other','ravaged-beach'));
    // The player can start from either guide. The risk must be visible before the shortcut.
    const stops = new Map(routes.book.flatMap(c=>c.steps.map(s=>[s.id,s] as const)));
    for(const id of ['beach-chapel','ruins-w1']) {
      const approach=stops.get(id)!;
      const prose=approach.text.join(' ');
      assert.match(prose,/Gimblebock/);
      assert.match(prose,/Persuasion 10/);
      assert.match(prose,/Coiled Rope/);
      assert.match(prose,/five looters/);
      for(const next of ['ruins-w2','ruins-drop','ruins-w4']) assert(approach.choices.some(([dest])=>dest===next));
    }
    assert.match(stops.get('ruins-drop')!.text.join(' '),/bedroom.*library/is);
    assert(stops.get('ruins-w2')!.choices.some(([id])=>id==='ruins-w3'));
    for (const c of routes.book) {
      assert.equal(lockedEdition(game,c.slug),c);
      assert.equal(illustratedGuide(out,'es',game,c.slug,[],true),'');
      const reviewed=c.reviewed;
      const sample=Object.keys(reviewed).map(id=>({id,title:id,text:'text',tip:'tip',warn:'warning'}));
      for (const s of c.steps) for(const item of s.stash) assert(s.text.join(' ').includes(item),s.id+' '+item);
      try {
        c.reviewed=Object.fromEntries(sample.map(s=>[s.id,fingerprint(s)]));
        for(const field of ['title','text','tip','warn']) assert(!matches(c,[{...sample[0],[field]:'edited'},...sample.slice(1)]));
        assert(!matches(c,sample.slice(1)));
        assert(!matches(c,sample.slice().reverse()));
        const html=actOneGuide(out,c,sample,true);
        assert(html.includes((c.act===3?'Act III':c.act===2?'Act II':'Act I')+'</small>'));
        if(c.key==='shadow') {
          assert(html.includes('/last-light-inn/'));
          assert(stops.get('shadow-w2')!.choices.some(([id])=>id==='shadow-ambush'));
          assert(stops.get('shadow-ambush')!.text.join(' ').includes('Sanctuary'));
        }
        if(c.key==='inn') {
          const pageDir=path.join(out,'guides',game,c.slug);
          fs.mkdirSync(pageDir,{recursive:true});
          const check=()=>verifyIllustratedPage(out,game,c.slug,steps=>matches(c,steps));
          const write=(body:string,walkthrough:Step[])=>{
            fs.writeFileSync(path.join(pageDir,'index.html'),body);
            fs.writeFileSync(path.join(pageDir,'page.json'),JSON.stringify({walkthrough}));
          };
          write(html,sample);
          assert.equal(check(),'illustrated');
          write('<article>Same URL, standard page</article>',sample);
          assert.throws(check,/missing or incomplete edition/);
          const changed=[{...sample[0],text:'owner edit'},...sample.slice(1)];
          write('<article>Edited walkthrough</article>',changed);
          assert.equal(check(),'fallback');
          write(html,changed);
          assert.throws(check,/outdated illustrated text/);
          write(html.replace('/edition.js','/missing.js'),sample);
          assert.throws(check,/unlinked edition.js/);
          assert(html.includes('/house-of-healing/'));
          assert(!html.split('data-stop="safe"')[1].split('</section>')[0].includes('href="#fallen"'));
          assert.equal(html.match(/<details name="curse">/g)?.length,5);
          assert(stops.get('inn-portal')!.text.join(' ').includes('archers'));
          assert(stops.get('inn-w4')!.text.join(' ').includes('Healing Word'));
          for(const item of ['Armour','Helmet','Gloves']) assert(stops.get('inn-w2')!.stash.includes('Flawed Helldusk '+item));
        }
        if(c.key==='tower') assert(html.includes('Bernard’s replies'));
        if(c.key==='rest') assert(html.includes('/mountain-pass/'));
        if(c.key==='ros'){
          assert(html.includes('/shadow-cursed-lands/'));
          assert.equal(html.match(/data-plaque=/g)?.length,4);
          for(const [name,item,anchor] of [['Stockhold','Mace','cellar'],['Vaseid','Battleaxe','w2'],['Seed','Warhammer','w3']]){
            assert(html.includes('data-plaque="'+name+'"'));
            assert(html.includes('href="#'+anchor+'">'+item+' ↗'));
          }
        }
        if(c.key==='grym') {
          const fight=c.steps.findIndex(s=>s.anchor==='nere');
          assert.equal(c.steps[fight-1]?.anchor,'w4');
          assert.equal(c.steps[fight+1]?.anchor,'free');
          assert(c.jump.some(([id])=>id==='grym-nere'));
          assert(c.steps[fight-1].choices.some(([id])=>id==='grym-nere'));
          assert(c.steps[fight].choices.some(([id])=>id==='grym-free'));
          for(const mechanic of ['Wicked Coercion','Shield of Screams','Psionic Visage']) {
            assert(c.steps[fight].text.join(' ').includes(mechanic));
          }
          assert.equal(html.match(/<select data-plan>/g)?.length,2);
          assert(html.includes('/risen-road/'));
        }
        for (const stop of c.steps.filter(s=>s.bonus)) {
          const file=c.steps.filter(s=>s.bonus).length>1?'bonus-'+stop.anchor:'bonus';
          assert(html.includes('/'+file+'.webp'));
        }
        for (const id of Object.keys(reviewed)) assert(html.includes('data-stop="'+id+'"'));
        assert.equal((html.match(/data-notes/g)||[]).length,sample.length);
        const dir=path.join(out,'assets/illustrated',game,c.slug);
        assert(fs.readdirSync(dir).reduce((n,f)=>n+fs.statSync(path.join(dir,f)).size,0)<1024*1024);
      } finally {c.reviewed=reviewed;}
    }
  } finally {
    if(originalFlag===undefined) delete process.env.QC_BG3_ACT1;
    else process.env.QC_BG3_ACT1=originalFlag;
  }
  console.log('PASS  Illustrated guide scope, fallback, translations, anchors, diagrams and assets');
} finally {
  fs.rmSync(out, {recursive:true, force:true});
}
