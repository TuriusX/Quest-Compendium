import {onSnapshot,runTransaction,doc,FieldPath} from 'firebase/firestore';
import {auth,db} from '../lib/firebase';
import {apiGame,append,games,keyOf,tick,track,type Track,type Change,type Shelf} from './model';
import {tabFor} from '../utils/accountTurns';
import {removeUndefinedFields} from '../hooks/tabMerge';
import type {GameTab} from '../types';
import type {Turn,Place} from '../web/webApi';
export function watch(uid:string,cb:(data:Shelf,cached:boolean)=>void,error:()=>void){
  return onSnapshot(doc(db,'users',uid),{includeMetadataChanges:true},snap=>{
    if(auth.currentUser?.uid!==uid||snap.metadata.hasPendingWrites)return;
    const {tabs=[],settings,deletedTabs,erasedGames}=snap.data()||{};
    cb({tabs,settings:{gameDone:settings?.gameDone||{}},deletedTabs,erasedGames},snap.metadata.fromCache);
  },error);
}
export async function write(uid:string,tab:GameTab,action:Change|Track|{turn:Turn;place?:Place;newGame:boolean}){
  const ref=doc(db,'users',uid);
  return runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(auth.currentUser?.uid!==uid)throw Error('Account changed.');
    const s={tabs:[],...snap.data()} as Shelf;
    const now=Date.now();
    if('index' in action){
      const result=tick(s,action,now);
      if(result===s)return;
      const key=keyOf(tab);
      if(!key || keyOf(games(s).find(t=>t.id===tab.id)!)!==key)throw Error('Playthrough changed.');
      tx.update(ref,'tabs',result.tabs,'updatedAt',now,new FieldPath('settings','gameDone',key),result.settings!.gameDone![key]);
    }else if('answer' in action){
      tx.update(ref,'tabs',track(s,action).tabs,'updatedAt',now);
    }else{
      if(action.newGame){
        if(tabFor(games(s),apiGame(tab)) || s.tabs.some(t=>t.id===tab.id))throw Error('Game already added on another device.');
        s.tabs=[...s.tabs,tab];
      }
      const result=append(s,tab,action.turn,action.place,now);
      tx.set(ref,{tabs:removeUndefinedFields(result.tabs),updatedAt:now},{mergeFields:['tabs','updatedAt']});
    }
  });
}
