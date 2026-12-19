import {createHash} from 'node:crypto';
import {getFirestore, type Firestore} from 'firebase-admin/firestore';
import {estimateCost} from './usage';
import {profileId} from './itemLibrary';

// One UTC calendar month shared across games, apps, concurrent requests and
// serving revisions. Integer millionths of a dollar. Config may reduce the
// owner's $1 ceiling or switch this supplementary check off, never raise it.
export const IMAGE_LIMIT=1_000_000;
export const IMAGE_MODEL='gemini-3.8-flash';
export const IMAGE_OUTPUT=1200;
export const IMAGE_RESERVE=40_000;
export const imageMonth=(now:number)=>new Date(now).toISOString().slice(0,7);
export function canReserve(enabled:unknown,cap:unknown,used:unknown) {
  // One 768px image, short text, no tools, one attempt. Recheck the rate
  // table against a padded input allowance before allowing any call.
  const padded=estimateCost(IMAGE_MODEL,{usageMetadata:{promptTokenCount:8192,candidatesTokenCount:IMAGE_OUTPUT}});
  return enabled===true && typeof cap==='number' && Number.isSafeInteger(cap) &&
    typeof used==='number' && Number.isSafeInteger(used) && used>=0 &&
    used+IMAGE_RESERVE<=Math.min(cap,IMAGE_LIMIT) && padded!==null && padded>0 &&
    Math.ceil(padded*1e6)<=IMAGE_RESERVE;
}

export function imageCharge(result:any) {
  const u=result?.usageMetadata;
  if(!Number.isSafeInteger(u?.promptTokenCount) || u.promptTokenCount<=0 ||
     !Number.isSafeInteger(u.candidatesTokenCount) || u.candidatesTokenCount<0 ||
     !Number.isSafeInteger(u.thoughtsTokenCount??0) || (u.thoughtsTokenCount??0)<0 ||
     u.candidatesTokenCount+(u.thoughtsTokenCount||0)===0) return IMAGE_RESERVE;
  const cost=estimateCost(IMAGE_MODEL,result);
  return cost && cost>0 ? Math.ceil(cost*1e6) : IMAGE_RESERVE;
}

function refs(key:string,name:string, now:number, db:Firestore) {
  const month=imageMonth(now);
  const cfg=db.doc('config/itemImageChecks'), ledger=db.doc('itemCheckMonths/'+month);
  const pid=profileId(name);
  const id=createHash('sha256').update(key+'|'+pid).digest('hex');
  const attempt=ledger.collection('attempts').doc(id);
  const shared=db.collection('gameRecords').doc(key).collection('cards').doc(pid);
  return {cfg,ledger,attempt,shared};
}

// Skip repeat article reads. The transaction below always checks again.
export async function worthChecking(key:string,name:string) {
  const db=getFirestore(), {cfg,ledger,attempt}=refs(key,name,Date.now(),db);
  const [config,total,seen]=await db.getAll(cfg,ledger,attempt);
  return !seen.exists && canReserve(config.get('enabled'),config.get('limitMicros'),total.exists ? total.get('usedMicros') : 0);
}

// Charge first. An interrupted call or a failed settlement retains its full
// reservation. The game/item pair cannot be charged again in this month.
export async function reservePicture(key:string,name:string, now=Date.now(), db:Firestore=getFirestore()) {
  const {cfg,ledger,attempt,shared}=refs(key,name,now,db);
  const ok=await db.runTransaction(async tx=>{
    const [config,total,seen,existing]=await tx.getAll(cfg,ledger,attempt,shared);
    const used=total.exists ? total.get('usedMicros') : 0;
    if(seen.exists || existing.exists || !canReserve(config.get('enabled'),config.get('limitMicros'),used))return false;
    tx.set(ledger,{usedMicros:used+IMAGE_RESERVE,updatedAt:now},{merge:true});
    tx.create(attempt,{at:now,chargeMicros:IMAGE_RESERVE,status:'reserved'});
    return true;
  });
  if(!ok)return;
  return async (result:any,accepted:boolean)=>{
    const amount=imageCharge(result);
    await db.runTransaction(async tx=>{
      const [old,total]=await tx.getAll(attempt,ledger);
      if(old.get('status')!=='reserved')return;
      const used=total.get('usedMicros');
      if(!Number.isSafeInteger(used) || used<IMAGE_RESERVE)return;
      tx.update(ledger,{usedMicros:used-IMAGE_RESERVE+amount,updatedAt:Date.now()});
      tx.update(attempt,{chargeMicros:amount,status:!result?'failed':accepted?'accepted':'rejected'});
    });
  };
}
