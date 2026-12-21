/** Cross-instance protection for pending Ask calls. Persist only opaque keys and
 * expiry, never prompts, images, answer text, names or account identifiers. */
import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

const digest = (s:string) => createHash('sha256').update(s).digest('hex');
const clean = (v:unknown) => typeof v === 'string' ? v.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase() : '';
const validId = (s:unknown):s is string => typeof s==='string' && /^[\da-f-]{32,36}$/i.test(s);
type Flight = { id:string; expires:number; stopped?:boolean };
type Active = Record<string,Flight>;
export function questionKey(uid:string, b:any) {
  const text=clean(b.question);
  const history=Array.isArray(b.history)?b.history:[];
  const last=history.slice(-8).reverse().find((m:any)=>m?.role==='assistant' && m.text);
  // A fresh capture of the same game on a second tap can have different pixels.
  // Audio and image-only questions need their own identity.
  return digest(JSON.stringify([uid,clean(b.activeGame?.name)||clean(b.tabName),clean(b.installment),
    clean(b.place?.name),!!b.generalAdvice,clean(b.quick)||text,clean(last?.text),
    b.audioBase64 ? digest(String(b.audioBase64)) : !b.quick && b.imageBase64 ? digest(String(b.imageBase64)) : '']));
}
export function flights(db:Firestore, uid:string) {
  const ref=db.collection('pendingAnswers').doc(digest(uid));
  async function edit<T>(fn:(a:Active)=>T) {
    return db.runTransaction(async tx=>{
      const snapshot=await tx.get(ref);
      const active:Active={};
      for(const [k,v] of Object.entries((snapshot.data()?.active||{}) as Active))
        if(v.expires>Date.now()) active[k]=v;
      const result=fn(active);
      if(Object.keys(active).length) tx.set(ref,{active});
      else if(snapshot.exists) tx.delete(ref);
      return result;
    });
  }
  return {
    async claim(body:any) {
      const key=questionKey(uid,body);
      const id=validId(body.askId)?body.askId:randomUUID();
      const ok=await edit(a=>{
        if(a[key] || Object.values(a).some(v=>v.id===id)) return false;
        a[key]={id,expires:Date.now()+180000};
        return true;
      });
      if(!ok)return null;
      return {
        cancelled:async()=>{
          // Can't be read: not known to be stopped, so the player gets their answer.
          const snapshot=await ref.get().catch(()=>null);
          if(!snapshot)return false;
          const current=snapshot.data()?.active?.[key];
          return current?.id!==id || current.stopped===true;
        },
        release:()=>edit(a=>{ if(a[key]?.id===id)delete a[key]; })
      };
    },
    async cancel(id:unknown) {
      if(!validId(id))return false;
      return edit(a=>{
        const found=Object.values(a).find(v=>v.id===id);
        if(!found)return false;
        found.stopped=true;
        return true;
      });
    }
  };
}
