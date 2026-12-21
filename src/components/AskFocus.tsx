import React, {useEffect, useRef, useState} from 'react';
import {collection, focusText, installmentFor, installments, needsArea, type Focus, type FocusInput} from '../utils/askFocus';

type Picture = {full:string; thumb:string};
type Choice = Focus & {pic?:Picture};
type Prompt = {game:string; titles?:string[]; selected?:string; finish:(value:Choice|null)=>void};

// A choice belongs to this playthrough only. Never persist a photo or count a
// question simply because a player opened or dismissed the chooser.
export function useAskFocus(scope:string, locale:string, resize?:(file:Blob)=>Promise<Picture|null>) {
  const [selected,setSelected]=useState<string>();
  const [fresh,setFresh]=useState(false); // a game picked since the last question
  const picked=useRef<{game:string; installment:string}|null>(null);
  const [prompt,show]=useState<Prompt|null>(null);
  const last=useRef<{game:string; installment:string; since:number} | null>(null);
  const pending=useRef<Prompt|null>(null);
  useEffect(()=>{
    last.current=null;
    picked.current=null;
    setSelected(undefined);
    setFresh(false);
    return ()=>{ pending.current?.finish(null); };
  },[scope]);
  const open=(game:string,titles?:string[],selected?:string)=>new Promise<Choice|null>(resolve=>{
    (window as any).electronAPI?.showPanel?.();
    pending.current?.finish(null);
    const p:Prompt={game,titles,selected,finish:value=>{
      if(pending.current!==p)return;
      pending.current=null;
      show(null);
      resolve(value);
    }};
    pending.current=p;
    show(p);
  });
  async function choose(o:FocusInput & {retry?:{manualArea?:string;installment?:string;generalAdvice?:boolean}}):Promise<Choice|null>{
    if(o.quick==='after'&&!o.answered)return null;
    const result:Choice={};
    if(collection(o.game,o.appId)){
      const titles=installments(o.game,o.appId);
      const prior=last.current?.game===o.game?last.current:null;
      const chosen=picked.current?.game===o.game?picked.current.installment:undefined;
      Object.assign(result,installmentFor({titles,question:o.question,retry:o.retry?.installment,picked:chosen,prior}));
      if(result.fresh&&o.quick==='after')return null;
    }
    if(o.retry?.manualArea)result.area=o.retry.manualArea;
    else if(o.retry?.generalAdvice)result.generalAdvice=true;
    else if(needsArea(result.fresh?{...o,place:undefined,objective:false}:o)){
      const answer=await open(o.game,undefined,result.installment);
      if(!answer)return null;
      Object.assign(result,answer);
    }
    if(result.installment){
      last.current={game:o.game,installment:result.installment,since:result.since!};
      setSelected(result.installment);
    }
    picked.current=null;
    setFresh(false);
    return result;
  }
  /** The player says which of a collection's games they're playing (the "Which game?" button). No question waits for it. */
  async function pick(game:string,appId?:number){
    const installment=(await open(game,installments(game,appId)))?.installment;
    if(!installment)return;
    picked.current={game,installment};
    setSelected(installment);
    setFresh(installment!==(last.current?.game===game?last.current.installment:undefined));
  }
  /** Closes an open choice; whether there was one. */
  const dismiss=()=>{const p=pending.current;p?.finish(null);return !!p;};
  return {choose, pick, dismiss, fresh, dialog:prompt?<Chooser key={prompt.titles?'title':'area'} prompt={prompt} locale={locale} resize={resize}/>:null,
    selected, reset:()=>{last.current=null;picked.current=null;setSelected(undefined);setFresh(false);pending.current?.finish(null);}};
}

function Chooser({prompt:p,locale,resize}:{prompt:Prompt;locale:string;resize?: (file:Blob)=>Promise<Picture|null>}) {
  const el=useRef<HTMLDialogElement>(null);
  const [value,setValue]=useState('');
  const [reading,setReading]=useState(false);
  const t=focusText(locale);
  const desktop=!!(window as any).electronAPI;
  useEffect(()=>{
    const d=el.current!;
    // Keep the controller keyboard above the chooser in the desktop overlay.
    if(desktop)d.show();else d.showModal();
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')p.finish(null);};
    if(desktop)window.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('keydown',escape);d.close();};
  },[desktop,p]);
  const submit=()=>{if(value.trim()&&!reading)p.finish(p.titles?{installment:value.trim()}:{area:value.trim()});};
  return <>{desktop&&<div className="fixed inset-0 bg-black/60" style={{zIndex:350}}/>}<dialog ref={el} role="dialog" aria-modal="true" className="qc-ask-focus" aria-labelledby="qc-focus-title" onCancel={e=>{e.preventDefault();p.finish(null);}}>
    <style>{`
      dialog.qc-ask-focus{position:fixed;inset:0;z-index:351;margin:auto;padding:20px;color:#f8f6ff;background:#22212f;border:1px solid #63577d;border-radius:18px;width:min(366px,92vw);max-height:90dvh;overflow:auto;box-shadow:0 12px 50px #0006; -webkit-app-region:no-drag}
      .qc-ask-focus::backdrop{background:#080714ae}
      .qc-ask-focus form{display:grid;gap:10px}
      .qc-ask-focus button,.qc-ask-focus input,.qc-ask-focus label{font:inherit;font-size:16px;line-height:1.3;border-radius:10px;padding:11px;background:#38354c;color:inherit;text-align:center;cursor:pointer;border:1px solid #535064;min-width:0}
      .qc-ask-focus input{background:#161520;text-align:left;cursor:text}
      .qc-ask-focus button:focus-visible,.qc-ask-focus button:hover,.qc-ask-focus label:focus-within{outline:2px solid #c6adff}
      .qc-ask-focus button[type=submit]{background:#c2a5ff;color:#171420;font-weight:650}
      .qc-ask-focus button:disabled{opacity:.55}
    `}</style>
    <form onSubmit={e=>{e.preventDefault();submit();}}>
      <small style={{color:'#ffcf89'}}>{p.selected||p.game}</small>
      <strong id="qc-focus-title" style={{fontSize:21}}>{p.titles?t.game:t.where}</strong>
      {!p.titles&&<span style={{fontSize:14,color:'#c4bfd6'}}>{t.help}</span>}
      {p.titles?.length?p.titles.map(item=><button key={item} type="button" onClick={()=>p.finish({installment:item})}>{item}</button>):<>
        <input data-qc-context type="text" autoFocus maxLength={80} aria-label={p.titles?t.game:t.hint} placeholder={p.titles?t.game:t.hint} value={value} onChange={e=>setValue(e.target.value)}/>
        <button type="submit" disabled={reading||!value.trim()}>{p.titles?value.trim()||t.game:t.use}</button>
      </>}
      {!p.titles&&<>
        {resize&&<label>{t.photo}<input style={{position:'absolute',width:1,height:1,opacity:0}} type="file" disabled={reading} accept="image/*" onChange={async e=>{
          const file=e.target.files?.[0]; if(!file)return;
          e.target.value=''; setReading(true);
          const pic=await resize(file).catch(()=>null);
          if(pic)p.finish({pic}); else setReading(false);
        }}/></label>}
        <button type="button" disabled={reading} onClick={()=>p.finish({generalAdvice:true})}>{t.general}</button>
      </>}
      <button type="button" data-qc-cancel style={{background:'transparent',border:'none'}} onClick={()=>p.finish(null)}>{t.cancel}</button>
    </form>
  </dialog></>;
}
