import {getFirestore} from 'firebase-admin/firestore';
import {cardProfile,lookupNames,profileId,verifiedIcon,type ItemProfile} from './itemLibrary';
import {baseGameKey,guideKeyFor} from './guidesApi';
import {resolveArtworkAliases} from './itemArtwork';

// No model, web search, area creation or shared writes. A focused item may
// exist in another area, but its acquisition instructions stay in that area.
export async function stepIcon(game:string,appId:number|undefined,name:string) {
  const key=await guideKeyFor(game,appId).catch(()=>null) || baseGameKey(game);
  if(!key || key.includes('/'))return {};
  const root=getFirestore().collection('gameRecords').doc(key),cards=root.collection('cards');
  const [shared,rows]=await Promise.all([cards.doc(profileId(name)).get(),
    root.collection('records').where('name','in',lookupNames(name)).select('type','name','status').limit(13).get()]);
  if(rows.size>12)return {key};
  const picks:ItemProfile[]=[];
  const profile=(await resolveArtworkAliases([shared])).get(shared.id);
  if(profile?.exists)picks.push(cardProfile({rid:profile.id,name},profile.data()));
  const items=rows.docs.filter(d=>d.get('type')==='item');
  if(items.length){
    const docs=await getFirestore().getAll(...items.map(r=>cards.doc(r.id)));
    for(const [i,d] of docs.entries()){
      const card=d.data();
      const row={rid:d.id,name:items[i].get('name'),disputed:items[i].get('status')==='disputed'};
      picks.push(cardProfile(row,card));
    }
    // Only unresolved legacy cards, only the URL field. Never download
    // picture bytes or contact the source to open a step.
    const unresolved=docs.filter(d=>!d.get('assetKind') && /^[a-f0-9]{24,40}$/.test(d.get('pic')||'') &&
      !picks.find(p=>p.rid===d.id)?.icon);
    if(unresolved.length && !picks.some(p=>p.picHidden || p.disputed)) {
      const sources=await getFirestore().getAll(...unresolved.map(d=>getFirestore().collection('wikiPics').doc(d.get('pic'))),{fieldMask:['src']});
      unresolved.forEach((d,i)=>{
        const j=picks.findIndex(p=>p.rid===d.id);
        picks[j]=cardProfile(picks[j],d.data(),sources[i].get('src'));
      });
    }
  }
  return {key,card:verifiedIcon(name,picks),
    canCheck:!picks.some(p=>p.picHidden || p.disputed || (p.icon && p.pic))};
}
