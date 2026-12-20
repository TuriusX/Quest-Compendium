import {tabFor,liveTabs,sharedTalk,sharedTurns,erasedAt,type AccountGame} from './src/utils/accountTurns';
import {cleanTombstones,withoutDeletedMessages,tabTime} from './src/hooks/tabMerge';
import {setStepDone,type DoneItem} from './src/utils/progressMemory';
import {buildLogView} from './src/utils/questLogView';
import type {GameTab} from './src/types';

export type Change={mid:string;index:number;text:string;done:boolean;tabId?:string;answerId?:string};
type Data={tabs?:GameTab[],deletedTabs?:Record<string,number>,erasedGames?:Record<string,number>,settings?:{gameDone?:Record<string,DoneItem[]>}};
export function validChange(c:Change){
  return !!c&&typeof c.mid==='string'&&!!c.mid&&c.mid.length<=256&&Number.isInteger(c.index)&&c.index>=0&&c.index<8
    &&typeof c.text==='string'&&!!c.text&&c.text.length<=400&&typeof c.done==='boolean'
    &&[c.tabId,c.answerId].every(v=>v===undefined||typeof v==='string'&&v.length<=256);
}
// Match the phone companion: a selected task takes priority over a more recent explanation.
function active(tab:GameTab){
  const all=tab.messages.filter(m=>m.role==='assistant'&&!m.aside&&!m.isStreaming&&m.text?.trim()&&m.modelUsed!=='Limit Reached').sort((a,b)=>b.timestamp-a.timestamp);
  const current=all.find(m=>m.id===tab.questLog?.now)||all.find(m=>m.steps?.some(s=>s.kind!=='warning'));
  const view=buildLogView({...tab,questLog:{...tab.questLog,now:current?.id}},null,{gameKey:tab.id,accent:'#f6cf8c'});
  return view?.checklist?.length?current?.id:undefined;
}
function forGame(data:Data,game:AccountGame){
  const deleted=cleanTombstones(data.deletedTabs),tabs=Array.isArray(data.tabs)?data.tabs:[];
  const matches=liveTabs({tabs,deleted}).filter(t=>tabFor([t],game));
  const tab=tabFor(matches,game);
  return {tabs,tab:tab&&withoutDeletedMessages(tab,deleted),ambiguous:matches.length>1};
}
export function companionRead(data:Data,game:AccountGame){
  const {tab,ambiguous}=forGame(data,game);
  if(ambiguous)return {ok:false,ambiguous:true,turns:[]};
  const current=tab&&active(tab), all=sharedTurns(tab,Number.MAX_SAFE_INTEGER,true);
  const turns=all.slice(-20);
  const goal=current&&all.find(x=>x.answerId===current);
  if(goal&&!turns.includes(goal))turns.unshift(goal);
  return {ok:true,tabId:tab?.id,turns,focus:goal?goal.mid:null,talk:sharedTalk(tab,20),
    place:tab?.place?.name?.slice(0,80),erasedAt:erasedAt(data.erasedGames,game)||undefined};
}
export function companionEdit(data:Data,game:AccountGame,c:Change,now=Date.now()){
  const {tabs,tab,ambiguous}=forGame(data,game);
  if(!validChange(c)||!tab||ambiguous||c.tabId&&tab.id!==c.tabId)return;
  const msgs=tab.messages.filter(m=>!m.aside&&(m.role==='assistant'||m.role==='user'));
  const pos=msgs.findIndex(m=>m.id===c.mid&&m.role==='user'),answer=msgs[pos+1];
  if(pos<0||answer?.role!=='assistant'||answer.isStreaming||answer.modelUsed==='Limit Reached'||(c.answerId&&answer.id!==c.answerId))return;
  const step=answer.steps?.[c.index];
  if(!step||step.kind==='warning'||step.text!==c.text||tab.questLog?.passed?.some(s=>s.id==='s:'+answer.id+':'+c.index))return;
  const done=new Set(answer.doneSteps||[]);
  if(done.has(c.index)===c.done)return {changed:false} as const;
  if(c.done)done.add(c.index);else done.delete(c.index);
  const key=(tab.memoryKey||tab.activeSteamGame?.name||tab.name).trim().toLowerCase();
  if(!key||['__proto__','constructor','prototype'].includes(key))return;
  const memory=setStepDone(data.settings?.gameDone?.[key],step.text,c.done);
  // Older Deck answers have steps but no explicit selection. Windows requires the ID.
  const adopt=!tab.questLog?.now && active(tab)===answer.id;
  const updated=tabs.map(t=>t.id!==tab.id?t:{...t,lastActive:Math.max(tabTime(t)+1,now),
    ...(adopt?{questLog:{...t.questLog,now:answer.id}}:{}),
    messages:t.messages.map(m=>m.id!==answer.id?m:{...m,doneSteps:[...done].sort((a,b)=>a-b)})});
  return {changed:true,key,memory,tabs:updated} as const;
}
