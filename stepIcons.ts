import {getFirestore} from 'firebase-admin/firestore';
import {itemName,profileId,verifiedIcon,type ItemProfile} from './itemLibrary';
import {baseGameKey,guideKeyFor} from './guidesApi';

// No model, web search, area creation or shared writes. A focused item may
// exist in another area, but its acquisition instructions stay in that area.
export async function stepIcon(game:string,appId:number|undefined,name:string) {
  const key=await guideKeyFor(game,appId).catch(()=>null) || baseGameKey(game);
  if(!key || key.includes('/'))return {};
  const root=getFirestore().collection('gameRecords').doc(key),cards=root.collection('cards');
  const [shared,rows]=await Promise.all([cards.doc(profileId(name)).get(),
    root.collection('records').where('name','==',name).select('type','name','status').limit(13).get()]);
  if(rows.size>12)return {key};
  const picks:ItemProfile[]=[];
  const profile=shared.data();
  if(profile && typeof profile.name==='string')picks.push({rid:shared.id,name:profile.name,icon:true,picHidden:profile.picHidden,pic:profile.pic,page:profile.page});
  const items=rows.docs.filter(d=>d.get('type')==='item');
  if(items.length){
    const docs=await getFirestore().getAll(...items.map(r=>cards.doc(r.id)));
    for(const [i,d] of docs.entries()){
      const card=d.data();
      picks.push({rid:d.id,name,disputed:items[i].get('status')==='disputed',picHidden:card?.picHidden,
        icon:card?.assetKind==='icon' && typeof card.name==='string' && itemName(card.name)===itemName(name),
        pic:card?.pic,page:card?.page});
    }
  }
  return {key,card:verifiedIcon(name,picks)};
}
