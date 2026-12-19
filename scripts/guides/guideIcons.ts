/** Reuse existing, credited inventory art in the static site. No web lookups or AI.
 * Deliberately separate from source discovery. Adding a wiki there cannot grant permission here. */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {Firestore} from 'firebase-admin/firestore';
import sharp from 'sharp';
import {cardProfile, itemName, profileId, verifiedIcon, type ItemProfile} from '../../itemLibrary';

export const approvedGame = 'baldur-s-gate-3';
type Card = NonNullable<Parameters<typeof cardProfile>[1]> & {credit?:string};
export type StoredCard = {id:string; card:Card};
type RecordRow = {id?:string; name?:string; status?:string; type?:string; fields?:{rank?:unknown}};
export type GuideIcon = {page:string; hash:string};
export type GuideIcons = Map<string,GuideIcon>;

export function selectGuideIcons(key:string, names:string[], records:RecordRow[], cards:StoredCard[]):GuideIcons {
  const result:GuideIcons=new Map();
  if(key!==approvedGame) return result;
  const wanted=new Set(names.filter(Boolean).map(itemName));
  const blocked=new Set<string>();
  const recordNames=new Map<string,string>();
  for(const r of records) {
    if(!r.name || r.type!=='item') continue;
    const name=itemName(r.name);
    if(r.id) recordNames.set(r.id,name);
    if(r.status==='disputed') blocked.add(name);
    if(r.fields?.rank) wanted.add(name);
  }
  const profiles:ItemProfile[]=[];
  const trusted=new Map<string,GuideIcon>();
  for(const {id,card:c} of cards) {
    if(c.picHidden && recordNames.has(id)) blocked.add(recordNames.get(id)!);
    const name=itemName(c.name || recordNames.get(id) || '');
    if(!name || !wanted.has(name)) continue;
    const p=cardProfile({rid:id,name},c);
    profiles.push(p);
    if(c.picHidden) blocked.add(name);
    if(!p.icon || !c.name || id!==profileId(name) || c.credit!=='© Larian Studios' ||
       !/^[0-9a-f-]{36}$/i.test(c.uuid || '') || !/^[a-f0-9]{32}$/.test(c.pic || '') ||
       c.page?.site!=='bg3.wiki' || itemName(c.page.title || '')!==name ||
       c.page.url!=='https://bg3.wiki/wiki/'+encodeURIComponent(c.name.replace(/ /g,'_'))) continue;
    trusted.set(name,{page:c.page.url,hash:c.pic!});
  }
  for(const [name,icon] of trusted) {
    if(blocked.has(name)) continue;
    const hit=verifiedIcon(name,profiles);
    if(hit?.pic==='/api/wiki-pic/'+icon.hash) result.set(name,icon);
  }
  return result;
}

export async function thumbnail(icon:GuideIcon, stored?:FirebaseFirestore.DocumentData) {
  if(!stored || stored.mime!=='image/webp' || stored.page!==icon.page ||
     !/^https:\/\/bg3\.wiki\/w\/images\/[a-f0-9]\/[a-f0-9]{2}\/[\w%.'()-]+_Unfaded\.png$/i.test(stored.src) ||
     typeof stored.data!=='string' || stored.data.length>512*1024) return;
  const bytes=Buffer.from(stored.data,'base64');
  if(createHash('sha256').update(bytes).digest('hex').slice(0,32)!==icon.hash) return;
  try {
    const image=sharp(bytes,{limitInputPixels:256*256});
    const meta=await image.metadata();
    if(meta.format!=='webp' || (meta.pages || 1)>1) return;
    return await image.resize(104,104,{fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer();
  } catch { return; }
}

/** Bounded, game-scoped reads. Do not use a partial card list that could omit a report.
 * Only write images actually used by the final page to a fresh output directory. */
export async function loadGuideIcons(db:Firestore,key:string,names:string[],records:RecordRow[]) {
  const icons:GuideIcons=new Map(), images=new Map<string,Buffer>();
  if(key===approvedGame && names.length) {
    const snap=await db.collection('gameRecords').doc(key).collection('cards')
      .select('name','pic','page','picHidden','credit','uuid','assetKind','what').limit(1201).get();
    if(snap.size<=1200) {
      const chosen=selectGuideIcons(key,names,records,snap.docs.map(d=>({id:d.id,card:d.data()})));
      // Some rings and keys share the same icon. The blob records one of those
      // articles. Require a trusted exact match for that article too, and link
      // each row to its own page. Read and resize the file just once.
      const grouped=groupByArt(chosen);
      const list=[...grouped].slice(0,320);
      for(let i=0;i<list.length;i+=12) {
        const batch=list.slice(i,i+12);
        const pics=await db.getAll(...batch.map(([hash])=>db.collection('wikiPics').doc(hash)));
        await Promise.all(pics.map(async pic=>{
          const stored=pic.data(), matches=grouped.get(pic.id);
          const source=matches?.find(([,icon])=>icon.page===stored?.page);
          if(!source || !matches) return;
          const small=await thumbnail(source[1],stored);
          if(small) {
            images.set(pic.id,small);
            for(const [name,icon] of matches) icons.set(name,icon);
          }
        }));
      }
    }
  }
  return {icons,images};
}

export function groupByArt(icons:GuideIcons) {
  const groups=new Map<string,[string,GuideIcon][]>();
  for(const pair of icons) {
    const hash=pair[1].hash;
    if(!groups.has(hash)) groups.set(hash,[]);
    groups.get(hash)!.push(pair);
  }
  return groups;
}

export function writeGuideIcons(out:string, images:Map<string,Buffer>, used:Set<string>) {
  const dir=path.join(out,'assets','guide-icons',approvedGame);
  // This dedicated directory may persist between full builds. Clear only our generated WebPs.
  if(fs.existsSync(dir)) for(const file of fs.readdirSync(dir)) {
    if(/^[a-f0-9]{32}\.webp$/.test(file) && !used.has(file.slice(0,-5))) fs.unlinkSync(path.join(dir,file));
  }
  if(used.size) fs.mkdirSync(dir,{recursive:true});
  for(const hash of used) {
    const bytes=images.get(hash);
    if(bytes && /^[a-f0-9]{32}$/.test(hash)) fs.writeFileSync(path.join(dir,hash+'.webp'),bytes);
  }
}
