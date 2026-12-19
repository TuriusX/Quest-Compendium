/**
 * Import individually reviewed inventory thumbnails from a public source.
 * No model or paid search. Defaults to verification only. Run explicitly
 * with --apply after comparing the named items and the original credits.
 */
import './common';
import {itemPictures, pickupBox} from '../../itemPictures';
import {saveArtwork} from '../../itemArtwork';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

const page={title:'Silver Pines Walkthrough: All Puzzles, Codes & Key Locations',
  site:'Bonus Action',url:'https://bonus-action.com/guides/silver-pines-walkthrough-all-puzzles-codes-key-locations/'};
// Coordinates around isolated pickup art, normalized to 1000. The purpose of
// this manifest is source review, not runtime game or item matching.
const reviewed=[
  {aliases:['Checkin Key','Check In Key'],name:'Check-in Key',label:'CHECKIN KEY',file:'028-Outskirts-General-Store-Freezer-Checkin-Key.webp',
    box:[364,461,446,540],hash:'6b8e2249206e3a87ec9f851279f006bf3cb214ef2f550daf239fd10b444145cd'},
  {aliases:['Box Cutter'],name:'Boxcutter',label:'BOXCUTTER',file:'029-Outskirts-General-Store-exterior-Boxcutter.webp',
    box:[374,429,432,573],hash:'28fb72dbba4127c5788b9c5ced1352e3de45ff489e1e8d6c558205fd89a42093'},
];
const get=(url:string)=>fetch(url,{redirect:'error',headers:{'User-Agent':'QuestCompendium/1.0 (+https://questcompendium.com)'},signal:AbortSignal.timeout(12000)});
async function main(){
  const apply=process.argv.includes('--apply');
  const res=await get(page.url);
  if(!res.ok)throw Error('Cannot read source page');
  const html=await res.text();
  for(const r of reviewed){
    const src=itemPictures(html,r.name,page.url)[0];
    if(!src || src!=='https://bonus-action.com/wp-content/uploads/2026/10/'+r.file)throw Error('Review changed article for '+r.name);
    const box=pickupBox(r.name,r.label,r.box);
    if(!box)throw Error('Mismatched name or box');
    const img=await get(src);
    if(!img.ok || !img.headers.get('content-type')?.startsWith('image/webp'))throw Error('Missing screenshot');
    const bytes=Buffer.from(await img.arrayBuffer());
    const hash=createHash('sha256').update(bytes).digest('hex');
    const m=await sharp(bytes).metadata();
    if(m.width!==1920 || m.height!==1080 || ((apply || r.hash) && hash!==r.hash))throw Error('Review changed source for '+r.name);
    const art=await saveArtwork('silver-pines',r.name,src,page,{bytes,box},apply,{aliases:r.aliases});
    console.log(r.name,hash,art?.pic || 'skipped',apply?'apply':'dry run');
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
