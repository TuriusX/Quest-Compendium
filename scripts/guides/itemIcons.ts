/** Exact game icons from bg3.wiki for published pickups. No player data, model or search API.
 * npx tsx scripts/guides/itemIcons.ts [--area hollow] [--limit 30] [--apply]
 * Icons © Larian Studios. Keep the individual article and attribution with every image.
 */
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { db, arg } from './common';
import { itemName, profileId } from '../../itemLibrary';

const agent = { 'User-Agent':'QuestCompendium/1.0 (+https://questcompendium.com)' };
const key = 'baldur-s-gate-3';

export function exactIcon(name: string, html: string) {
  const title = html.match(/<title>([^<]+) - bg3\.wiki<\/title>/i)?.[1]?.replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
  const src = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  const uuid = html.match(/<summary>UUID<\/summary>\s*<code class="bg3wiki-uid-box">([0-9a-f-]{36})<\/code>/i)?.[1];
  if (!uuid || !title || itemName(title)!==itemName(name) || !src || !/^https:\/\/bg3\.wiki\/w\/images\/[a-f0-9]\/[a-f0-9]{2}\/[\w%.'()-]+_Unfaded\.png$/i.test(src)) return null;
  return { src, uuid, title };
}

export async function fetchIcon(name: string) {
  const url = 'https://bg3.wiki/wiki/' + encodeURIComponent(name.replace(/ /g,'_'));
  const get = (address: string) => fetch(address,{headers:agent,redirect:'error',signal:AbortSignal.timeout(12000)});
  const page = await get(url);
  if (page.status === 429 || page.status >= 500) throw Error('Wiki unavailable, stopping');
  if (!page.ok) return null;
  const source = exactIcon(name,await page.text());
  if (!source) return null;
  const img = await get(source.src);
  if (!img.ok || !img.headers.get('content-type')?.startsWith('image/png')) return null;
  const bytes = Buffer.from(await img.arrayBuffer());
  if (bytes.length > 4_000_000) return null;
  const picture = sharp(bytes,{limitInputPixels:4096**2});
  const m = await picture.metadata();
  if (m.format !== 'png' || !m.width || m.width < 96 || m.width !== m.height) return null;
  const data = await picture.resize(256,256,{withoutEnlargement:true}).webp({quality:92}).toBuffer();
  const pic = createHash('sha256').update(data).digest('hex').slice(0,32);
  return { card:{name, pic, uuid:source.uuid, page:{url,title:source.title,site:'bg3.wiki'},credit:'© Larian Studios'},
    image:{src:source.src,page:url,mime:'image/webp',data:data.toString('base64')} };
}

// Also used by a real, one-time area fill. Reading the log never requests a wiki page.
export async function storeIcon(name:string, apply=true) {
  const result=await fetchIcon(name);
  if (!result) return null;
  if (apply) {
    const batch=db().batch();
    batch.set(db().collection('wikiPics').doc(result.card.pic),{...result.image,at:Date.now()});
    // A concurrent run or a moderator always wins. Never reset reports.
    batch.create(db().collection('gameRecords').doc(key).collection('cards').doc(profileId(name)),{...result.card,assetKind:'icon',at:Date.now()});
    await batch.commit();
  }
  return result.card;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const area = String(arg('area',''));
  const limit = Math.max(1,Math.min(400,Number(arg('limit','30')) || 30));
  const game = db().collection('gameRecords').doc(key);
  const pages = (await db().collection('guides').doc(key).collection('areas').where('status','==','published').select('items').get()).docs;
  const all = pages.filter(d=>!area || d.id===area).flatMap(d => (d.data().items || []).map((i:any)=>String(i.name||'').trim()));
  const names = new Map<string,string>();
  for (const name of all) if (name && name.length<=90) names.set(profileId(name),name);
  const seen = new Set((await game.collection('cards').select().get()).docs.map(d=>d.id));
  let requests=0, ok=0;
  for (const [id,name] of names) {
    if (seen.has(id)) continue;
    if (requests>=limit) break;
    requests++;
    await new Promise(resolve=>setTimeout(resolve,1000));
    const result = await storeIcon(name,apply);
    if (!result) continue;
    ok++;
    console.log(apply?'Stored':'Verified',name,result.pic);
  }
  console.log({requests,ok,apply});
}
if (/itemIcons\.ts$/.test(process.argv[1]||'')) main().catch(e=>{console.error(e.message);process.exitCode=1;});
