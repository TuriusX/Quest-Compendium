import { games, bg3, sourceLink } from './games.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fingerprint, type Step } from './catalog';

// Reviewed local content only. Source data from the publisher is used strictly for comparison.
type Pair = [string,string];
type Stop = { id:string; anchor:string; title:string; area:string; source:string|Pair; text:string[]; exit:string;
  image?:number; caption?:string; bonus?:[number,string]; choices:Pair[]; stash:string[]; branchOnly?:boolean };
type Chapter = {key:string; name:string; slug:string; act?:1|2|3; intro:string; jump:Pair[]; steps:Stop[]; refs:(string|Pair)[];
  chart?:[string,...[number,number,string,string][]]; reviewed:Record<string,string>};
const base = path.resolve('scripts/guides/illustrated');
type Routes = {book:Chapter[];aliases:Record<string,string>};
export const editions = games.map(def=>({
  def, routes:JSON.parse(fs.readFileSync(path.join(base,def.folder+'.json'),'utf8')) as Routes
}));
export const routes = editions[0].routes;
function edition(c:Chapter) {
  const found=editions.find(e=>e.routes.book.includes(c));
  if(!found) throw Error('Chapter outside registered guide');
  return found;
}
export function activeChapter(key:string,slug:string) {
  return editions.find(e=>e.def.game===key && process.env[e.def.flag]==='1')?.routes.book.find(c=>c.slug===slug);
}
export function matches(c:Chapter,steps:readonly Step[]) {
  const ids=Object.keys(c.reviewed);
  return steps.length===ids.length && steps.every((s,i)=>s.id===ids[i] && fingerprint(s)===c.reviewed[s.id]);
}

function href(c:Chapter,target:string) {
  const {def, routes:{book,aliases}}=edition(c);
  const [key,id]=(aliases[target]||target).split('-');
  const other=book.find(a=>a.key===key);
  if (!other || (id && !other.steps.some(s=>s.anchor===id))) throw Error('Unknown destination '+target);
  return (key===c.key?'':'/guides/'+def.game+'/'+other.slug+'/')+(id?'#'+id:'');
}
const wiki=(k:string)=>`<a href="https://bg3.wiki/wiki/${k}" target="_blank" rel="noopener noreferrer">${decodeURIComponent(k).replaceAll('_',' ').replace('#',' · ')} ↗</a>`;
const bold=(p:string)=>p.replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>');
function chart(c:Chapter) {
  const [title,...pts]=c.chart!;
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  const pos=(v:number,vs:number[])=>82*(v-Math.min(...vs))/(Math.max(...vs)-Math.min(...vs));
  const to=(id:string)=>href(c,id.includes('-')?id:c.key+'-'+id);
  const pins=pts.map(([x,y,t,id],i)=>`<a href="${to(id)}" aria-label="${t}" style="left:${9+pos(x,xs)}%;top:${91-pos(y,ys)}%">${i+1}</a>`);
  const key=pts.map(([x,y,t,id],i)=>`<a href="${to(id)}">${i+1} · ${t} <code>${x}, ${y}</code></a>`);
  return `<details><summary>Landmarks · ${title}</summary><div class="qc-coords"><div>${pins.join('')}</div>
    <div>${key.join('')}</div></div><p>North is up. Each axis fits the landmarks independently. Choose a number for directions.</p></details>`;
}
const moon=`<div class="qci-turns"><small>Untouched puzzle · Turn tracker</small>
  <div aria-hidden="true"><b>North</b><b>West</b><b>East</b><b>South</b></div>
  <p aria-live="polite"></p><button data-turn="-1">Undo</button><button data-turn="1">Turn done</button><button data-turn="0">Reset</button>
  <p class="credit">Mark each turn after you make it in the game. Reset only clears this tracker.</p></div>`;

const verses = `<div class="qc-tool"><h4>Bernard’s replies</h4>
  <p>Choose the friendly greeting first. Each link takes you back to the page you need to read.</p>
  ${[['Friendship','The Roads to Darkness','w6','Greeting about a friend'],['Ring','Threadbare Book','w5','Question about trust'],
    ['Hug','Torn-Out Paper','w6','Verse about loneliness'],['Healing','Patched Parchment','roof','Verse about empty sheets'],
    ['Combat','Evil’s Ascent','w2','Verse about light in every living thing']].map(([a,b,c,d])=>
    `<div class="qc-verse"><b>${a}</b><div><a href="#${c}">${b} ↗</a><br>${d}</div></div>`).join('')}
</div>`;
const pedestals = `<div class="qc-tool" data-dawn><h4>Four pedestals</h4>
  <p>Ordinary versions work. Tick a name when its pedestal glows. Saved on this device.</p>
  ${[['Welkinglory','Longsword',''],['Stockhold','Mace','cellar'],['Vaseid','Battleaxe','w2'],['Seed','Warhammer','w3']].map(([name,item,spot])=>
    `<div class="qc-ped"><label><input type="checkbox" data-plaque="${name}"> ${name}</label>
     ${spot?`<a href="#${spot}">${item} ↗</a>`:'<span>Longsword · in place</span>'}</div>`).join('')}
  <p data-glow aria-live="polite"></p><button type="button" data-reset-dawn>Reset pedestals</button></div>`;
const planner = `<div class="qc-tool" data-planner><h4>Plan your two items</h4>
  <p>Choose in any order. Both slots can use the same mould. The status follows your pickup checks on this page.</p>
  <div class="qc-plans">${[1,2].map(i=>`<div><label>Item ${i}
    <select data-plan><option value="">Choose an item</option>
      ${['Splint','Scale Mail','Shield','Longsword','Scimitar','Mace'].map(name=>
        `<option value="${name}">${name==='Splint'?'Splint Armour':name}</option>`).join('')}
    </select></label><div data-finding></div></div>`).join('')}</div>
  <p aria-live="polite" data-report></p><button data-clear>Reset choices</button>
</div>`;
function protection(c:Chapter) {
  const cases=[
    ['A torch, Light or Selûne’s Blessing','Stay on the lighter roads to Last Light. Turn back at the deeper shadows. Meet the Harpers by the bridge or go to the ambush site.','shadow-w2','Find the convoy'],
    ['Kar’niss’s working Moonlantern','You can cross if everyone stays inside its light. Inspect the lantern somewhere safe if you want the party to move independently.','shadow-bell','Free Dolly'],
    ['Balthazar’s working Moonlantern','Equip it and stay together, especially at jumps. This lantern protects you in the deep curse. There’s no pixie to release.','inn-leave','Take the hospital road'],
    ['Pixie Blessing or the bell','Check for Pixie Blessing on each companion. If it’s missing, ring the Filigreed Feywild Bell somewhere safe and ask Dolly to restore it. Carrying the bell alone won’t protect you.','shadow-bell','Check the blessing'],
    ['A broken lantern or no light','A broken lantern gives no protection. Get back to a lit spot, equip a torch and follow the eastern roads. If you’re already inside Moonrise, look for a working lantern upstairs.','shadow-moonrise','Find the spare']
  ];
  return `<div class="qc-tool" data-curse><h4>Can I cross into Reithwin?</h4><p>Choose what you have before you cross the river.</p>
    ${cases.map(([label,body,id,link])=>`<details name="curse"><summary>${label}</summary><p>${body}</p><a href="${href(c,id)}">${link} →</a></details>`).join('')}</div>`;
}
function extraName(c:Chapter,s:Stop) {
  return c.steps.filter(step=>step.bonus).length>1?'bonus-'+s.anchor:'bonus';
}

function copyAssets(c:Chapter,out:string) {
  const {def:{game,folder}}=edition(c);
  const root='/assets/illustrated/'+game+'/'+c.slug;
  const dest=path.join(out,root);
  fs.mkdirSync(dest,{recursive:true});
  const dir=path.join(base,'assets');
  const local=path.join(dir,folder,c.slug);
  const names=['hero','1','2','3',...c.steps.filter(s=>s.bonus).map(s=>extraName(c,s))];
  for (const name of names) fs.copyFileSync(path.join(local,name+'.webp'),path.join(dest,name+'.webp'));
  for (const ext of ['js','css']) {
    const parts=['edition','act1'].map(n=>fs.readFileSync(path.join(dir,n+'.'+ext),'utf8'));
    fs.writeFileSync(path.join(dest,'edition.'+ext),game===bg3.game?parts.join('\n'):parts.join('\n').replaceAll('qc.bg3.', 'qc.'+game+'.'));
  }
  return root;
}

export function actOneGuide(out:string,c:Chapter,steps:readonly Step[],checklist:boolean) {
  const {def,routes:{book,aliases}}=edition(c);
  const game=def.game, isBG=def===bg3;
  const ref=(r:string|Pair)=>{
    if(isBG) return wiki(r as string);
    const {label,url}=sourceLink(def,r);
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  };
  if(!matches(c,steps)) {
    console.warn('Keeping standard guide after source changes',game,c.slug);
    return '';
  }
  const root=copyAssets(c,out), index=book.indexOf(c);
  const next=book[index+1];
  const act=['I','II','III'][(c.act??1)-1];
  const onward=isBG && c.key==='inn'? `<a href="/guides/baldur-s-gate-3/house-of-healing/">House of Healing →</a>` : '';
  const links=(pairs:Pair[])=>pairs.map(([id,t])=>`<a href="${href(c,id)}">${t} →</a>`).join('');
  const pictures=[{file:'hero',label:c.name,caption:c.intro,id:c.steps[0].anchor}];
  const figure=(file:string,s:Stop,caption:string)=>{
    const i=pictures.push({file,label:s.area,caption,id:s.anchor})-1;
    return `<figure><button data-photo="${i}" class="zoom" aria-label="Enlarge illustration"><img src="${root}/${file}.webp" loading="lazy" alt=""></button>
      <figcaption class="credit">${caption} · AI illustration</figcaption></figure>`;
  };
  const notes=(id:string)=>`<details data-notes><summary>Original guide notes</summary></details>`;
  const stop=(s:Stop,i:number)=>{
    const after=c.steps[i+1];
    const forward=after?[after.id,after.area]:next?[next.key,next.name]:null;
    const skip=s.branchOnly || s.choices.some(([id])=>id===(after?.id||next?.steps[0].id));
    const items=s.stash.map(p=>`<label><input type="checkbox" data-pick="${isBG && p==='Ring of Protection'?'grove-ring':s.id+'-'+p}">${p}</label>`).join('');
    return `<section class="stop" data-stop="${s.anchor}">
      <div class="step-title"><b>${i+1}</b><div><small>${s.area}</small><h3>${s.title}</h3></div></div>
      ${!isBG?'':s.id==='ros-w4'?pedestals:s.id==='grym-w7'?planner:s.id==='tower-w7'?verses:''}
      ${s.image?figure(String(s.image),s,s.caption!):''}
      <div class="prose">${s.text.map((t,n)=>(s.bonus && n===Math.min(1,s.text.length-1)?figure(extraName(c,s),s,s.bonus[1]):'')+'<p>'+bold(t)+'</p>').join('')}</div>
      ${items?`<details class="qc-picks"><summary>Pickup check · <span></span></summary><p>Some rewards depend on your choices. Checks stay in this browser.</p>${items}</details>`:''}
      ${isBG && s.id==='temple-w6'?moon:''}
      ${isBG && (s.id==='shadow-w1'||s.id==='inn-leave')?protection(c):''}
      <p class="transition-line">${bold(s.exit)}</p><div class="qc-links">${links(s.choices)}
      ${skip?'':forward?links([forward as Pair]):onward}</div>
      <p class="credit">Reference · ${ref(s.source)}</p>
      ${c.reviewed[s.anchor]?notes(s.anchor):''}</section>`;
  };
  const content=c.steps.map(stop).join('');
  // Preserve the three original #w links whose directions are shared across two swamp pages.
  const shared=Object.keys(c.reviewed).filter(id=>aliases[c.key+'-'+id]).map(id=>{
    const target=aliases[c.key+'-'+id],s=book.flatMap(b=>b.steps).find(t=>t.id===target)!;
    return `<section class="stop" data-stop="${id}"><h3>${s.area}</h3><p>${links([[target,s.title]])}</p>${notes(id)}</section>`;
  }).join('');
  const nav=[...c.steps.map(s=>[s.anchor,s.area]),...Object.keys(c.reviewed).filter(id=>aliases[c.key+'-'+id]).map(id=>[id,book.flatMap(b=>b.steps).find(t=>t.id===aliases[c.key+'-'+id])!.area])];
  const gallery=pictures.map((p,i)=>`<div data-page="${i}"><img src="${root}/${p.file}.webp" alt="${p.label}" loading="lazy">
    <small>AI illustration</small><h3>${p.label}</h3><p>${p.caption}</p><a href="#${p.id}">Go to this stop →</a></div>`).join('');
  const find=book.flatMap(b=>b.steps.map(s=>`<a href="${href(c,s.id)}">${b.name} · ${s.area}<span>${s.title} ${s.stash.join(' · ')}</span></a>`)).join('');
  return `<link rel="stylesheet" href="${root}/edition.css">
  <template id="qc-illustrated" data-order="${Object.keys(c.reviewed).join(' ')}">
    <div class="qci banner"><small>${def.title} &nbsp; ◆ &nbsp; ${isBG?`Act ${act}`:"Walkthrough"}</small><h1>${c.name}</h1><p>${c.intro}</p>
      <div class="buttons"><a href="#${c.steps[0].anchor}">Start here ↓</a><button data-album>Gallery</button><a href="#qc-find">Find an item</a>
      ${checklist?'<a href="#checklist">Checklist</a>':''}</div><span>AI illustration</span></div>
    <nav class="qci itinerary qc-act" aria-label="On this route"><small>On this route</small>
      <select data-jump aria-label="Choose a stop">${nav.map(([id,t],i)=>`<option value="#${id}">${i+1} · ${t}</option>`).join('')}</select>
      ${nav.map(([id,t],i)=>`<a href="#${id}"><b>${i+1}</b>${t}</a>`).join('')}</nav>
    <div class="qci journey qc-act"><h2>Choose your route</h2><div class="qc-links">${links(c.jump)}</div>
      <div id="qc-find"><input type="search" aria-label="Search all illustrated routes" placeholder="Search items and stops"><div hidden>${find}</div></div>
      ${isBG?chart(c):""}${content}${shared}
      <details><summary>Sources and illustrations</summary><p>Scenes are AI illustrations. Follow the written directions and ${isBG?"in-game coordinates":"visible landmarks"} for navigation.</p>
      ${c.refs.map(ref).join('<br>')}</details>
      ${isBG?`<p class="credit">This unofficial guide is permitted under the <a href="https://company.wizards.com/en/legal/fancontentpolicy">Fan Content Policy</a>. Wizards of the Coast has not approved or endorsed it. Some materials belong to Wizards of the Coast. © Wizards of the Coast LLC.</p>\n      `:""}<h2>Area guide</h2></div>
    <dialog class="qci reader qc-act" aria-label="Gallery"><div class="bar"><button data-album>Gallery</button><button data-close aria-label="Close">✕</button></div>
      <div data-index><div class="tiles">${pictures.map((p,i)=>`<button data-photo="${i}"><img src="${root}/${p.file}.webp" loading="lazy" alt="">${p.label}<small>AI illustration</small></button>`).join('')}</div></div>
      <div data-viewer><div aria-live="polite">${gallery}</div><div class="bar"><button data-delta="-1">← Previous</button><span data-counter></span><button data-delta="1">Next →</button></div></div></dialog>
  </template><script defer src="${root}/edition.js"></script>`;
}
