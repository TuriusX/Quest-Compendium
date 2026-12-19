import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { getFirestore, type DocumentSnapshot } from 'firebase-admin/firestore';
import { itemName, profileId } from './itemLibrary';
import { pickupBox } from './itemPictures';

export type Artwork = {bytes:Buffer; box?:ReturnType<typeof pickupBox>};
type Page={url:string;site:string;title:string};
// Keep the bytes seen by the verifier in memory only. Do not serialize them
// with an answer or fetch a possibly different file after the check.
export const checkedArt=new WeakMap<object,Artwork>();

// Only follow one reviewed reference within this game's cards. Return
// the canonical record so picture moderation and credit have one owner.
export async function resolveArtworkAliases(docs:DocumentSnapshot[]) {
  const result=new Map(docs.map(d=>[d.id,d]));
  const aliases=docs.filter(d=>d.id.startsWith('item.') && !d.get('picHidden') && /^item\.[0-9a-f]{32}$/.test(d.get('aliasOf')||''));
  if(!aliases.length)return result;
  const targets=await getFirestore().getAll(...aliases.map(d=>d.ref.parent.doc(d.get('aliasOf'))));
  targets.forEach((d,i)=>{if(d.exists)result.set(aliases[i].id,d);});
  return result;
}

export async function renderArtwork(art:Artwork) {
  const img=sharp(art.bytes,{limitInputPixels:4096**2});
  const {width:w,height:h}=await img.metadata();
  if(!w || !h || w<64 || h<32)return;
  const b=art.box;
  if(b) {
    const width=w*(b.right-b.x)/1000, height=h*(b.bottom-b.y)/1000;
    if(Math.max(width,height)<48 || Math.min(width,height)<12 || Math.max(width/height,height/width)>9)return;
    const pad=Math.max(width,height)*.09;
    const left=Math.max(0,Math.floor(w*b.x/1000-pad)), top=Math.max(0,Math.floor(h*b.y/1000-pad));
    img.extract({left,top,width:Math.min(w-left,Math.ceil(width+2*pad)),height:Math.min(h-top,Math.ceil(height+2*pad))});
  }
  const data=await img.resize(384,384,{fit:'inside',withoutEnlargement:true}).webp({quality:92}).toBuffer();
  if(data.length>500000)return;
  return {pic:createHash('sha256').update(data).digest('hex').slice(0,32),
    mime:'image/webp',data:data.toString('base64')};
}

// A shared card holds only isolated art and credit. It never adds a place,
// puts an item in a player's inventory, or overwrites an existing report.
export async function saveArtwork(key:string,name:string,src:string,page:Page,art:Artwork,apply:boolean,options:{fromVisual?:boolean;aliases?:string[]}={}) {
  if(!key || key.includes('/') || !name.trim() || name.length>90 || !page.site ||
    !/^https:\/\//i.test(page.url) || !/^https:\/\//i.test(src))return;
  const rendered=await renderArtwork(art);
  if(!rendered)return;
  const {pic,...image}=rendered;
  const aliases=[...new Set((options.aliases||[]).map(itemName))].filter(s=>s && s!==itemName(name));
  const card={name,assetKind:'icon',pic,page,at:Date.now(),...(options.fromVisual?{visualUrl:src}:{}),...(aliases.length?{aliases}:{})};
  if(!apply)return card;
  const db=getFirestore(),ref=db.collection('gameRecords').doc(key).collection('cards').doc(profileId(name));
  return db.runTransaction(async tx=>{
    if((await tx.get(ref)).exists)return;
    const alternate=aliases.map(a=>ref.parent.doc(profileId(a)));
    for (const doc of alternate)if((await tx.get(doc)).exists)return;
    tx.set(db.collection('wikiPics').doc(pic),{...image,src,page:page.url,at:card.at});
    tx.create(ref,card);
    for (const doc of alternate)tx.create(doc,{aliasOf:ref.id});
    return card;
  });
}
