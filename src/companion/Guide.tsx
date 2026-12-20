import React,{useState,useEffect} from 'react';
import {BookOpen,ExternalLink,Check,ChevronLeft,Search,MapPin,MessageCircle} from 'lucide-react';
import {guideApi,type GuideAreaInfo} from '../utils/guideApi';
import {fetchGuideIndex, type GuideIndexGame} from '../utils/guideIndex';
import {matchGuideArea} from '../utils/guideMatch';
import {gameKey} from '../utils/accountTurns';
import type {WalkStep} from '../utils/guideSteps';
import type {GameTab} from '../types';

const path=encodeURIComponent;
export function Guide({tab,scope,ask}:{tab:GameTab;scope:string;ask:(text:string,area:string)=>void}){
  const [catalog,setCatalog]=useState<GuideIndexGame[]>(),[q,setQ]=useState(''),[areas,setAreas]=useState<GuideAreaInfo[]>();
  const [problem,setProblem]=useState(false);
  const match=catalog?.find(g=>gameKey(g.game)===gameKey(tab.name));
  const key=tab.guideKey||match?.key;
  const [area,setArea]=useState<GuideAreaInfo>(),[rows,setRows]=useState<WalkStep[]>(),[intro,setIntro]=useState('');
  const [done,setDone]=useState<string[]>([]);
  const local='qc-companion-guide:'+JSON.stringify([scope,tab.id,key]);
  const normalized=(s:string)=>gameKey(s).replace(/^the /,'');
  const matches=tab.place?.name?areas?.filter(a=>normalized(a.name)===normalized(tab.place!.name)):[];
  const here=matches?.length===1?matches[0]:areas?.[matchGuideArea(areas||[],tab.place?.name,tab.place?.story)?.index??-1];
  useEffect(()=>{if(!key)fetchGuideIndex().then(setCatalog).catch(()=>setProblem(true))},[key]);
  useEffect(()=>{
    if(!key)return;
    let live=true;
    guideApi('/api/guides/'+path(key)).then(g=>{
      if(!live)return;
      const list:GuideAreaInfo[]=g?.areas||[];setAreas(list);
      const last=list.find(a=>a.slug===localStorage.getItem(local));if(last)setArea(last);
    }).catch(()=>{if(live)setProblem(true)});
    return ()=>{live=false};
  },[key]);
  useEffect(()=>{
    if(!key||!area)return;
    let live=true;
    localStorage.setItem(local,area.slug);
    try{setDone(JSON.parse(localStorage.getItem(local+':'+area.slug)||'[]'))}catch{setDone([])}
    guideApi('/api/guides/'+path(key)+'/'+path(area.slug)).then(g=>{
      if(!live)return;setRows(g?.walkthrough||[]);setIntro(g?.overview||'');
    }).catch(()=>{if(live)setProblem(true)});
    return ()=>{live=false};
  },[key,area]);
  const url='https://questcompendium.com/guides/'+(key?path(key)+'/':'')+(area?path(area.slug)+'/':'');
  const open=<a className="textlink" href={url} target="_blank" rel="noopener noreferrer">Open on website <ExternalLink size={15}/></a>;
  if(problem||(!key&&catalog))return <section className="pane"><h2>{problem?'Guide unavailable':'No walkthrough for this game yet'}</h2><p>Ask still works for any game.</p>{open}</section>;
  if(!areas)return <section className="pane">Opening the guide…</section>;
  if(!area)return <section className="pane"><div className="row apart"><h2>Walkthrough</h2>{open}</div>
    <label className="search"><Search size={18}/><input placeholder="Find an area" value={q} onChange={e=>setQ(e.target.value)}/></label>
    {here&&!q&&<button className="line accent" onClick={()=>setArea(here)}><MapPin size={18}/>{here.name} · Your area</button>}
    {areas.filter(a=>(q||a!==here)&&a.name.toLowerCase().includes(q.toLowerCase())).map(a=><button className="line" key={a.slug} onClick={()=>setArea(a)}><BookOpen size={17}/>{a.name}</button>)}</section>;
  return <section className="pane"><div className="row apart"><button className="textlink" onClick={()=>{setArea(undefined);setRows(undefined);setIntro('');localStorage.removeItem(local)}}><ChevronLeft size={16}/> All areas</button>{open}</div>
    <h2>{area.name}</h2><p>{intro}</p>
    {rows?.length?<p className="note">{done.length} / {rows.length} steps · Saved on this device</p>:rows?<p>See the full guide on the website.</p>:<p>Loading steps…</p>}
    {rows?.map((r,i)=>{const id=r.id||String(i),checked=done.includes(id);return <article key={id} className="walk">
      <button className="line" aria-pressed={checked} onClick={()=>{const next=checked?done.filter(x=>x!==id):[...done,id];setDone(next);localStorage.setItem(local+':'+area.slug,JSON.stringify(next))}}><span className="box">{checked&&<Check size={15}/>}</span>{r.title}</button>
      {!checked&&<><p>{r.text}</p>{r.warn&&<p className="warn">{r.warn}</p>}{r.tip&&<p>{r.tip}</p>}<button className="textlink" onClick={()=>ask('Help me with “'+r.title+'” in '+area.name+'.',area.name)}><MessageCircle size={16}/> Ask about this step</button></>}
    </article>})}</section>
}
