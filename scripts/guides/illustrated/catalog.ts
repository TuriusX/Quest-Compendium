import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nautiloid } from './nautiloid';
import { limgrave } from './limgrave';

export type Step = { id: string; title: string; text: string; tip?: string; warn?: string };
type RouteLink = { href: string; text: string };
export type Stop = {
  id:string; sourceTitle?:string; room:string; title:string; marker?:string;
  group?:string; links?:RouteLink[]; prerequisite?:RouteLink; returnToRoad?:boolean; finish?:boolean;
  copy:string; next:string; help:string[]; ref:string|number; scene:number;
  portrait?:number|null; objects:number[]; compare?:number[]; expandItems?:boolean;
  pins:{name:string; hint:string; x:number; y:number; ref?:string|number}[];
  floor:string; path:string;
};
export type Book = {
  key:string; slug:string; title:string; game:string; region:string; subtitle:string;
  heading:string; intro:string; closingScene:number; stops:Stop[]; sources:string[][];
  art:{sheet:string; tile:number; title:string; caption:string; label:string; stop:number; creditUrl?:string}[];
  itemCredit:string;
  tripsTitle?:string; tripsIntro?:string; returns?:RouteLink[];
  branches?:{id:string; name:string; goal:string; art:number}[];
};
type Sheet = { file:string; columns:number; rows:number };
export type Edition = {
  book: Book; flag:string; folder:string; theme?:string; roomReference?:string;
  sheets: Record<string, Sheet>; reviewed: Record<string,string>;
  // Independently researched pickups, including items absent from the source checklist.
  pickups: Record<string,string[]>;
};
export const standardSheets = {
  scene:{file:'scenes.webp',columns:2,rows:3},
  person:{file:'portraits.webp',columns:2,rows:2},
  object:{file:'items.webp',columns:3,rows:3},
};

// Insertion order is the source walkthrough order. The reader can take a different route.
// These revisions include the proposed owner edits in fixFacts-2026-12-14, simulated offline.
export const catalog: Edition[] = [
  {
    book:nautiloid, flag:'QC_ILLUSTRATED_GUIDES', folder:'', sheets:standardSheets,
    pickups:{w4:['Gold Key','Eldritch Rune','Elaborate Reliquary'],w5:['Everburn Blade']},
    roomReference:'https://bg3.wiki/wiki/File:Prologue-0{n}.jpg',
    reviewed:{
      "w1": "e64c78dcdfd54bbc680eb2874eeb93e9d1e31046b5c054c6054c67d3eb246908",
      "w2": "644dff6fd47da8fe5ff31b8dd831843abedcef27c307ae8ef79ed47fbd2a1e61",
      "w3": "3e1eb0ce7d8d756679bf4b8afb72ed3c5d2ac4c70065dff33bb0f4276aaf0b86",
      "w4": "abf8c571a1c61a8858db73497cc14ea5138566ff4999b48c84a08684bb5e04d4",
      "w5": "ccd725528f824805ca313e73b951cda2146725e3dd176093308887000fba2fa5"
    }
  },
  {
    book:limgrave, flag:'QC_ILLUSTRATED_LIMGRAVE', folder:'limgrave', theme:'limgrave.css',
    pickups:{
      w1:['Smithing Stone [1]','Crafting Kit'],
      w3:['Spectral Steed Whistle','West Limgrave map','Whetstone Knife','Ash of War: Storm Stomp','Lordsworn’s Greatsword','Flail'],
      night:['Spirit Calling Bell','Lone Wolf Ashes'], w5:['Golden Seed','Spirit Jellyfish Ashes','Stonesword Key','Uchigatana','Deathroot'],
      w2:['Tailoring Tools','Sewing Needle'], w4:['Reduvia','Margit’s Shackle'],
      mine:['Smithing Stone [1]','Roar Medallion'],
      mistwood:['East Limgrave map','Greenspill Crystal Tear','Spiked Cracked Tear','Axe Talisman','Finger Snap'],
      fort:['Golden Seed','Bloody Slash','Dectus Medallion (Left)','Erdsteel Dagger','Nomadic Warrior’s Cookbook [6]'],
      hound:['Twinblade','Bloodhound’s Fang','Somber Smithing Stone [2]'], margit:['Talisman Pouch'],
      w6:['Flask of Wondrous Physick','Crimson Crystal Tear','Sacred Tear'],
    },
    sheets:{
      ...standardSheets,
      person:{file:'portraits.webp',columns:3,rows:3},
      object:{file:'items.webp',columns:3,rows:4},
      detour:{file:'detours.webp',columns:2,rows:2},
      roads:{file:'roads.webp',columns:2,rows:2}
    },
    reviewed:{
      "w1": "b4b61204e604d9b5cc5e97c8861ce291787af0049f921828fce047b7f67436f6",
      "w2": "b534d785d1afac27f47a2809941bf4d6e4732945db5dc2ba86eeb56b7e694f9a",
      "w3": "09e32bb371baed031938473868ab651be14b881b050c18450a1027e0a2c45e59",
      "w4": "cbbf95b31391e33a153a7f7670a9e88a1ac39497b134e6ccc1cd90a3ac59197c",
      "w5": "3711bfbb6c1844b696d956f7d2998488494b15240575f84b9edd77901e74c598",
      "w6": "d5f25a20caba30cc788176c517b969512462747cc61e0d9378913a8012ef367e"
    }
  },
];

export function fingerprint(s:Step) {
  return createHash('sha256').update(JSON.stringify([s.id,s.title,s.text||'',s.tip||'',s.warn||''])).digest('hex');
}

export function sourceIssues(edition: Edition, steps:readonly Step[]) {
  const ids = Object.keys(edition.reviewed);
  const issues: string[] = [];
  if (steps.length !== ids.length) issues.push('Step count changed');
  steps.forEach((s,i)=>{
    if (ids[i] !== s.id) issues.push(`Step ${i+1} expected ${ids[i]}, found ${s.id}`);
    else if (edition.reviewed[s.id] !== fingerprint(s)) issues.push(`${s.id} wording changed`);
    else if (edition.book.stops.find(t=>t.id===s.id)?.sourceTitle !== s.title) issues.push(`${s.id} title mismatch`);
  });
  return issues;
}

export function assets(e:Edition) {
  const base = path.resolve('scripts/guides/illustrated/assets');
  const local = path.join(base,e.folder);
  return [
    ...['edition.css','edition.js'].map(name=>path.join(base,name)),
    ...['hero.webp',...Object.values(e.sheets).map(s=>s.file),...(e.theme?[e.theme]:[])].map(name=>path.join(local,name))
  ];
}

export function checkEdition(e:Edition) {
  const {book:b} = e;
  const errors:string[] = [];
  const require = (ok:unknown, why:string) => { if(!ok) errors.push(why); };
  const ids = new Set(b.stops.map(s=>s.id));
  const tiles = new Set<string>();
  const sources = new Set(b.sources.map(([,url])=>url));
  require(b.stops.length && ids.size === b.stops.length, 'Missing or duplicate stop');
  for (const [id,names] of Object.entries(e.pickups)) {
    const copy = b.stops.find(stop=>stop.id===id)?.copy || '';
    require(ids.has(id),'Unknown pickup stop '+id);
    for (const name of names) require(!!name.trim() && copy.includes(name),`${id} instructions omit ${name}`);
  }
  require(b.sources.length && [...sources].every(u=>/^https:\/\//.test(u)), 'Missing source URL');
  for (const id of Object.keys(e.reviewed)) require(b.stops.some(s=>s.id===id && s.sourceTitle), 'Missing original step '+id);
  for (const [i,a] of b.art.entries()) {
    const sheet=e.sheets[a.sheet], tile=a.sheet+'/'+a.tile;
    require(sheet && Number.isInteger(a.tile) && a.tile>=0 && a.tile<sheet.columns*sheet.rows && !tiles.has(tile), 'Bad or duplicate tile '+tile);
    tiles.add(tile);
    require(b.stops[a.stop] && a.title && a.caption, 'Incomplete artwork '+i);
    if(a.sheet==='object') require(b.itemCredit && a.creditUrl?.startsWith('https://'), 'Missing item credit at '+i);
  }
  const picture=(n:number) => b.art[n];
  const scene=(n:number) => ['scene','detour','roads'].includes(picture(n)?.sheet);
  require(scene(b.closingScene),'Missing closing scene');
  if (b.branches) {
    require(b.tripsTitle && b.tripsIntro, 'Missing side trip labels');
    for (const trip of b.branches) require(ids.has(trip.id) && picture(trip.art), 'Broken side trip '+trip.id);
  }
  for(const s of b.stops){
    require(/^[a-z0-9-]+$/.test(s.id) && !['side-trips','walkthrough','checklist'].includes(s.id),'Invalid stop '+s.id);
    require(Boolean(s.sourceTitle)===Object.hasOwn(e.reviewed,s.id),'Source mapping for '+s.id);
    require(s.copy.trim() && s.title && s.room && s.next && s.help[0] && s.help[1], 'Incomplete copy at '+s.id);
    require(s.path && s.pins.length>=2 && s.pins.every(p=>p.name && p.hint && p.x>=18 && p.x<=362 && p.y>=18 && p.y<=192),'Incomplete diagram at '+s.id);
    for (const ref of [s.ref,...s.pins.map(p=>p.ref??s.ref)]) {
      require(typeof ref==='string' ? sources.has(ref) : e.roomReference && Number.isInteger(ref) && ref>0,'Unknown reference at '+s.id);
    }
    require(scene(s.scene) && b.stops[picture(s.scene).stop]?.id===s.id,'Wrong scene at '+s.id);
    if(s.portrait!=null) require(picture(s.portrait)?.sheet==='person','Wrong portrait at '+s.id);
    for (const n of [...s.objects,...s.compare||[]]) require(picture(n)?.sheet==='object','Bad item at '+s.id);
    const links=s.returnToRoad?b.returns:s.links;
    if(s.returnToRoad) require(links?.some(link=>ids.has(link.href.slice(1))),'Missing way back at '+s.id);
    for(const link of [...links||[],...s.prerequisite?[s.prerequisite]:[]]){
      const anchor=link.href.slice(1);
      require(link.href.startsWith('#') ? ids.has(anchor) || (b.branches && anchor==='side-trips') : /^\.\.\/[a-z0-9-]+\/$/.test(link.href),'Broken link '+link.href);
    }
  }
  let bytes=0;
  for(const file of assets(e)){
    if(!fs.existsSync(file)) errors.push('Missing '+path.basename(file));
    else bytes+=fs.statSync(file).size;
  }
  require(bytes<=1024*1024,'Files exceed 1 MiB');
  return {errors:[...new Set(errors)],bytes};
}
