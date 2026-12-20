import './style.css';
import {funnelOpened} from '../utils/funnel';
import React,{useState,useRef,useEffect,useMemo,Fragment} from 'react';
import {createRoot} from 'react-dom/client';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {Signpost,Compass,Check,ScrollText,BookOpen,MapPin,MessageCircle,ChevronDown,ChevronRight,ChevronLeft,ArrowUp,Camera,Mic,X,Square,Volume2,VolumeX,Expand,Gamepad2,LogOut,UserRound,Undo2,RefreshCw,ExternalLink,MonitorSmartphone,Search,Headphones,Sun,WifiOff,History,Play,ShieldCheck,ArrowRight,Feather,House,TriangleAlert,Maximize2,Sparkles} from 'lucide-react';
import {auth,signInWithGoogle,logOut} from '../lib/firebase';
import {ask,searchGames,watchWho,type Game,type Who,type Turn,fetchVisual} from '../web/webApi';
import {Shot,rememberShot,clearShots,noteMiss,getShot} from '../components/PrecisionShot';
import {turnsOf} from '../web/webCloud';
import {questionOf} from '../utils/questLogView';
import {installments,collection,specificTitle} from '../utils/askFocus';
import {getApiBaseUrl} from '../utils/api';
import {actionVisual} from '../questAction';
import {tabFor} from '../utils/accountTurns';
import {type GameTab,type ChatMessage} from '../types';
import {answers,apiGame,append,blank,doneFor,example,focus,games,stepId,tick,track,type Change,type Shelf} from './model';
import {focusItem} from '../focusItem';
import {write,watch} from './bridge';
import {speak,photo,listen} from './media';
import {Guide} from './Guide';

funnelOpened();
const api=getApiBaseUrl();
const samples={tabs:[example(),example(true)]};
const localKey='qc-companion-guest-v1';
const loadGuest=():Shelf=>{try{return JSON.parse(localStorage.getItem(localKey)||'null')||{tabs:[]}}catch{return {tabs:[]}}};
const clean=(s?:string)=>/^https:\/\//i.test(s||'')?s:undefined;
const src=(s?:string)=>/^\/api\/wiki-pic\/[0-9a-f]{24,40}$/.test(s||'')?api+s:clean(s);
const hero=(t:GameTab)=>/baldur.*gate 3/i.test(t.name)?(/hollow/i.test(t.place?.name||'')?'/folio/hollow.webp':'/folio/bg.webp'):/elden ring/i.test(t.name)?'/folio/er.webp':clean(t.activeSteamGame?.headerImage);
const sections=[['Playing',Compass],['Quest Log',ScrollText],['Guides',BookOpen]] as const;
type Page=typeof sections[number][0];
type Modal='account'|'games'|'history'|'couch'|'art'|'ask'|'detail'|'place'|null;
type Mode='sample'|'guest'|'account';
function Sheet({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current!;dialog.showModal();return ()=>dialog.close()},[]);
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="sheet"><div className="row apart"><h2>{title}</h2><button className="icon" aria-label="Close" onClick={close}><X/></button></div>{children}</div>
  </dialog>;
}
function Lookup({who,choose}:{who:Who;choose:(g:Game)=>void}){
  const [q,set]=useState(''),[matches,list]=useState<Game[]>([]);
  useEffect(()=>{let live=true;list([]);if(q.trim().length<2)return;
    const timer=setTimeout(()=>searchGames(who,q.trim()).then(x=>{if(live)list(x.slice(0,5))}),350);
    return ()=>{live=false;clearTimeout(timer)}},[q]);
  return <><label className="search"><Search size={18}/><input type="search" maxLength={100} value={q} placeholder="Find or add a game" onChange={e=>set(e.target.value)}/></label>
    {matches.map((g,i)=><button key={i} className="line" onClick={()=>choose(g)}>{g.name}<ChevronRight/></button>)}
    {q.trim()&&<button className="line accent" onClick={()=>choose({name:q.trim(),appId:0})}>Use “{q.trim()}”</button>}</>
}
function useArt(tab:GameTab,mode:Mode){
  const {view}=focus(tab),step=view.now?.step,game=apiGame(tab);
  const [gear,store]=useState<{area:string,items:{name:string;effect?:string;card?:{pic?:string;picHidden?:boolean;page?:{site?:string}}}[]}>();
  const place=tab.place?.name;
  const area=JSON.stringify([mode,tab.id,game.name,place]);
  useEffect(()=>{
    if(!step||step.pick||!place||mode==='sample')return;
    const ac=new AbortController();
    fetch(api+'/api/worth?'+new URLSearchParams({game:game.name,place,appId:String(game.appId),log:'1',lang:'en'}),{signal:ac.signal})
      .then(r=>r.json()).then(d=>{if(!ac.signal.aborted&&Array.isArray(d.worth?.gear))store({area,items:d.worth.gear})}).catch(()=>{});
    return ()=>ac.abort();
  },[area,!!step,!!step?.pick]);
  const match=step&&!step.pick&&gear?.area===area?focusItem(step.text+' '+(step.label||''),gear.items):undefined;
  const pick=step?.pick||match;
  const saved=match?.card;
  const [icon,set]=useState<{key:string;url:string;credit?:string}>();
  const key=JSON.stringify([mode,game.name,game.appId,pick?.name]);
  useEffect(()=>{
    if(!pick?.name||mode==='sample'||saved?.picHidden||saved?.pic)return;
    const ac=new AbortController();
    fetch(api+'/api/worth/item?'+new URLSearchParams({game:game.name,appId:String(game.appId),item:pick.name}),{signal:ac.signal})
      .then(r=>r.json()).then(({card})=>{if(!ac.signal.aborted&&card&&!card.picHidden&&/^\/api\/wiki-pic\/[a-f0-9]{24,40}$/.test(card.pic))set({key,url:api+card.pic,credit:card.page?.site})}).catch(()=>{});
    return ()=>ac.abort();
  },[key,saved?.picHidden,saved?.pic]);
  const art=!pick||saved?.picHidden?undefined:mode==='sample'?(tab.id==='demo-bg'?{url:'/companion/ring.webp',credit:'bg3.wiki'}:{url:'/companion/sword.jpg',credit:'Elden Ring · In-game icon'}):
    saved?.pic&&/^\/api\/wiki-pic\/[0-9a-f]{24,40}$/.test(saved.pic)?{url:api+saved.pic,credit:saved.page?.site}:icon?.key===key?icon:undefined;
  return {art,item:pick};
}
function Visual({message,index}:{message:ChatMessage;index?:number}){
  const v=index==null?message.visual:actionVisual(message.visual,message.steps,index);
  if(v?.kind==='picture'&&src(v.url))return <a href={src(v.url)} target="_blank" rel="noreferrer"><img className="visual" src={src(v.url)} alt={v.alt}/><small>{v.credit}</small></a>;
  if(v?.kind==='video'&&/^[\w-]{11}$/.test(v.videoId))return <a className="video" href={'https://www.youtube.com/watch?v='+v.videoId+'&t='+Math.max(0,Math.floor(v.start||0))+'s'} target="_blank" rel="noreferrer"><img src={'https://i.ytimg.com/vi/'+v.videoId+'/mqdefault.jpg'} alt=""/><Play size={17}/>{v.title}</a>;
  if(v?.kind==='link'&&clean(v.page?.url))return <a className="textlink" href={v.page.url} target="_blank" rel="noreferrer">{v.page.title} <ExternalLink size={14}/></a>;
  return null;
}
function App(){
  const [who,setWho]=useState<Who>(),[guest,setGuest]=useState(localStorage.getItem('qc-companion-mode')==='guest');
  const [remote,setRemote]=useState<Shelf>({tabs:[]}),[offline,setOffline]=useState(true),[linkError,setLinkError]=useState(false);
  const [saved,setSaved]=useState(loadGuest),[demo,setDemo]=useState<Shelf>(samples);
  const [which,select]=useState(''),[fresh,setFresh]=useState<GameTab>(),[modal,show]=useState<Modal>(null),[page,go]=useState<Page>('Playing');
  const [loading,setLoading]=useState(false),[notice,note]=useState(''),[busy,busySet]=useState(false);
  const [reading,read]=useState(''),[couch,setCouch]=useState(false),[awake,wake]=useState(false);
  const [draft,type]=useState(''),[pic,attach]=useState(''),[pending,push]=useState(''),[area,locate]=useState(''),[part,pick]=useState('');
  const [historyId,review]=useState(''),[recording,rec]=useState(false),[failure,setFailure]=useState<Turn>();
  const [active,setActive]=useState(!document.hidden);
  const mic=useRef<AbortController>(undefined),end=useRef<()=>void>(undefined),request=useRef<AbortController>(undefined),audio=useRef<()=>void>(undefined),file=useRef<HTMLInputElement>(null);
  const uid=who?.user?.uid,mode:Mode=uid?'account':guest?'guest':'sample',sample=mode==='sample';
  useEffect(()=>clearShots(),[uid,mode]);
  const scope=uid||mode,state=uid?remote:guest?saved:demo;
  const list=useMemo(()=>games(state),[state]);
  const selected=list.find(t=>t.id===which);
  const tab=selected||fresh||list[0];
  const t=tab||samples.tabs[0],id=tab?.id;
  const game=apiGame(t),{view,current,latest}=focus(t),steps=view.checklist||[],now=view.now,{art,item}=useArt(t,tab?mode:'sample');
  const [failedArt,broken]=useState('');
  const cover=hero(t),shown=answers(t).find(m=>m.id===historyId)||latest;
  const locked=busy||loading||recording;
  const titles=installments(game.name,game.appId);
  const [activity,updateActivity]=useState('');
  const stop=()=>{audio.current?.();audio.current=undefined;read('')};
  const play=(m:ChatMessage)=>{stop();if(reading===m.id)return;read(m.id);audio.current=speak(m.text,err=>{read('');if(err)note(err)})};
  const silence=()=>{mic.current?.abort();end.current=undefined;rec(false);stop()};
  const reset=()=>{silence();request.current?.abort();request.current=undefined;busySet(false);push('');locate('');pick('');review('');attach('');type('');setFailure(undefined);go('Playing');note('');show(null)};
  useEffect(()=>watchWho(w=>{
    if(w.user?.uid!==auth.currentUser?.uid)return;
    setWho(w);setRemote({tabs:[]});setOffline(true);setLinkError(false);select('');setFresh(undefined);reset();
  }),[]);
  useEffect(()=>{const change=()=>{setActive(!document.hidden);if(document.hidden){mic.current?.abort();rec(false);stop()}};
    const hide=()=>{mic.current?.abort();stop()};
    document.addEventListener('visibilitychange',change);window.addEventListener('pagehide',hide);
    return ()=>{document.removeEventListener('visibilitychange',change);window.removeEventListener('pagehide',hide)}},[]);
  useEffect(()=>{if(!uid||!active)return;
    setOffline(true);setLinkError(false);
    return watch(uid,(s,cached)=>{setRemote(s);setOffline(cached)},()=>{setLinkError(true);setOffline(true)});
  },[uid,active]);
  useEffect(()=>{if(!id||!uid||!active||offline)return;
    if(!which)select(id);
    if(selected&&fresh)setFresh(undefined);
  },[uid,active,id,offline,which,!!selected]);
  useEffect(()=>{if(!uid||offline||!which||selected||fresh)return;
    reset();select('');note('This playthrough is no longer available.');
  },[uid,offline,which,!!selected,!!fresh]);
  useEffect(()=>{if(!notice)return;const k=setTimeout(()=>note(''),6500);return ()=>clearTimeout(k)},[notice]);
  useEffect(()=>{let lock:any,gone=false;
    if(couch&&active)navigator.wakeLock?.request('screen').then(x=>{if(gone){void x.release();return}lock=x;wake(true);x.addEventListener('release',()=>wake(false))}).catch(()=>wake(false));
    return ()=>{gone=true;wake(false);void lock?.release()};
  },[couch,active]);
  const last=useRef({scope,id,answer:latest?.id});
  useEffect(()=>{
    const prev=last.current;last.current={scope,id,answer:latest?.id};
    if(!couch||!active||modal||!latest||prev.scope!==scope||id!==prev.id||prev.answer===latest.id||recording||Date.now()-latest.timestamp>120000)return;
    play(latest);
  },[id,scope,latest?.id]);
  const selectGame=(x:GameTab,isNew=false)=>{reset();select(x.id);setFresh(isNew?x:undefined);window.scrollTo(0,0)};
  const choose=(g:Game)=>{const have=tabFor(list,g);selectGame(have||blank(g),!have)};
  const changeGuest=(v:boolean)=>{localStorage.setItem('qc-companion-mode',v?'guest':'sample');setGuest(v);select('');setFresh(undefined);reset();if(v&&!saved.tabs.length)show('games')};
  const saveLocal=(next:Shelf)=>{if(sample){setDemo(next);return}
    setSaved(next);try{localStorage.setItem(localKey,JSON.stringify(next))}catch{note('Storage full. This session is temporary.')}
  };
  async function mark(row:typeof steps[number]){
    if(!current||!row.step||locked)return;
    const change:Change={answer:current.id,index:stepId(row),tab:t.id,text:row.step.text,value:!row.done};
    setLoading(true);
    try{if(uid)await write(uid,t,change);else saveLocal(tick(state,change))}
    catch{note('Couldn’t save that step. Reconnect and check the latest objective.')}
    finally{setLoading(false)}
  }
  async function follow(m:ChatMessage){
    if(locked)return;
    const change={tab:t.id,answer:m.id,previous:t.questLog?.now};
    setLoading(true);
    try{if(uid)await write(uid,t,change);else saveLocal(track(state,change));show(null);navigate('Quest Log')}
    catch{note('This objective changed or belongs to a different area. Check the latest step.')}
    finally{setLoading(false)}
  }
  async function send(audioData?:string){
    if(sample){show('account');return}
    if(!who||!tab||request.current||loading||(!audioData&&!draft.trim()&&!pic)||uid&&offline)return;
    const installment=part.trim()||specificTitle(titles,draft)||(t as GameTab & {collectionPick?:string}).collectionPick;
    if(collection(game.name,game.appId)&&!installment){show('ask');note('Select a game in this collection.');return}
    const ac=new AbortController();request.current=ac;
    const at=Date.now(),question=draft.trim()||(audioData?'Voice question':'Help me with this screen.');
    const place=area?{name:area,confirmed:true,checkedAt:at}:t.place;
    const changed=!!installment&&installment!==(t as GameTab & {collectionPick?:string}).collectionPick;
    stop();busySet(true);push('');show(null);go('Playing');review('');setFailure(undefined);updateActivity('Finding an answer…');
    requestAnimationFrame(()=>document.querySelector('.latest')?.scrollIntoView({block:'nearest'}));
    try{
      const r=await ask(who,{game,question,image:pic||undefined,audio:audioData,place:changed&&!area?null:place,
        installment,history:changed?[]:turnsOf(t),language:'English',guideKey:t.guideKey||undefined,
        done:changed?[]:doneFor(state,t),signal:ac.signal,onText:push,onStep:updateActivity});
      if(ac.signal.aborted)return;
      if(!r.answer||r.problem){note(r.problem?.text||'No answer. Try again.');return}
      const turn:Turn={id:crypto.randomUUID(),q:r.heard||question,at,answer:r.answer,title:r.title,steps:r.steps,model:r.model,sources:r.sources};
      if(pic&&r.precision)rememberShot('w'+turn.id+'-a',pic,r.precision.targets);
      if(pic&&r.pointRequested&&!r.chat&&!getShot('w'+turn.id+'-a'))
        noteMiss('w'+turn.id+'-a','No clear target to mark. Move closer or try another angle.');
      type('');attach('');
      const action={turn,place:r.place||place||undefined,newGame:!!fresh};
      try{
        if(uid)await write(uid,t,action);
        else {saveLocal(append(fresh?{...state,tabs:[...state.tabs,t]}:state,t,turn,action.place));setFresh(undefined)}
      }catch{setFailure(turn);note('Answer received but could not be synced. It is shown here only.')}
    }catch{if(!ac.signal.aborted)note('Couldn’t reach the server. Try again when connected.')}
    finally{if(request.current===ac){request.current=undefined;busySet(false);push('')}}
  }
  async function record(){
    if(sample){show('account');return}
    if(mic.current){end.current?.();return}
    if(locked)return;
    const ac=new AbortController();mic.current=ac;stop();rec(true);
    try{
      const data=await listen(ac.signal,couch,finish=>end.current=finish);
      if(data&&!ac.signal.aborted){rec(false);await send(data)}
    }catch(e){if(!ac.signal.aborted)note((e as Error).message)}
    finally{if(mic.current===ac){mic.current=undefined;end.current=undefined;rec(false)}}
  }
  const navigate=(p:Page)=>{go(p);review('');window.scrollTo(0,0)};
  const navigation=<nav aria-label="Main">{sections.map(([p,I])=><button aria-current={page===p?'page':undefined} key={p} onClick={()=>navigate(p)}><I size={19}/>{p}</button>)}</nav>;
  const label=sample?'Sample':uid?linkError?'Sync error':offline?'Connecting':'Synced':'Guest';
  const badge=<button className={'account '+(uid&&!offline?'live':'')} onClick={()=>show('account')}><span className="dot"/>{label}<UserRound size={16}/></button>;
  const readingBtn=(m:ChatMessage)=><button className="icon" aria-label={reading===m.id?'Stop reading':'Listen'} onClick={()=>play(m)}>{reading===m.id?<Square/>:<Volume2/>}</button>;
  const actionRow=(row:typeof steps[number])=><button key={row.id} className="line step" aria-pressed={row.done} disabled={locked||!!uid&&offline} onClick={()=>mark(row)}>
    <span className="box">{row.done&&<Check size={16}/>}</span><span>{row.text}{row.sub&&<small>{row.sub}</small>}</span></button>;
  const latestCard=busy||failure||latest?<section className="pane latest">
    <div className="row apart"><div className="kicker"><MessageCircle size={15}/>{busy?'Asking':failure?'Unsaved answer':'Latest answer'}</div>
      <div className="row">{latest&&!busy&&!failure&&readingBtn(latest)}<button className="icon" aria-label="Answer history" onClick={()=>show('history')}><History/></button></div></div>
    {busy?<><div className="prose" role="status">{pending||activity}</div><button className="textlink" onClick={()=>request.current?.abort()}><Square size={14}/> Stop</button></>:failure?<div className="prose"><Markdown>{failure.answer}</Markdown></div>:latest&&<>
      <h3>{questionOf(t.messages,latest.id)||latest.title||'Your answer'}</h3>
      <div className="prose excerpt"><Markdown skipHtml components={{img:()=>null,a:p=><a {...p} target="_blank" rel="noreferrer"/>}}>{latest.text}</Markdown></div>
      <Shot id={latest.id} key={latest.id} title="Show me"/>
      <Visual message={latest} index={latest.id===current?.id&&now?stepId(now):undefined}/>
      <button className="textlink" onClick={()=>{review(latest.id);show('detail')}}>Open answer <ArrowRight size={16}/></button>
    </>}
  </section>:null;
  const lastDone=steps.slice().reverse().find(s=>s.done);
  const objective=<section className="quest pane">
    <div className="row apart"><span className="kicker"><span className="diamond"/> {view.done?'Objective complete':now?'Current step':'Ready to play'}</span>
      {steps.length>0&&<button className="meter" aria-label="View checklist" onClick={()=>navigate('Quest Log')}>{steps.map(s=><i key={s.id} className={s.done?'done':s.id===now?.id?'now':''}/>)}<span>{steps.filter(s=>s.done).length}/{steps.length}</span></button>}</div>
    {now?<><div className="mission">
      {art&&art.url!==failedArt?<button className="artifact" onClick={()=>show('art')} aria-label={'Inspect '+item?.name}><img src={art.url} alt={item?.name} onError={()=>broken(art.url)}/><Maximize2 size={13}/></button>:null}
      <div><h2>{now.text}</h2>{now.sub&&<div className="hint"><MapPin size={15}/>{now.sub}</div>}
      {(item?.effect||now.detail)&&<p>{item?.effect||now.detail}</p>}</div></div>
      {view.watch&&<div className="warn"><TriangleAlert size={16}/> {view.watch.text}</div>}
      <div className="actions"><button className="primary" disabled={locked||!!uid&&offline} onClick={()=>mark(now)}><Check size={18}/> Mark done</button>
      <button className="secondary" disabled={locked} onClick={()=>{if(sample){review(current?.id||'');show('detail');return}type('Help me with this step: '+now.text+(now.sub?' — '+now.sub:''));show('ask')}}>{sample?'How to get it':'Help me here'}<ChevronRight size={16}/></button></div>
    </>:view.done?<><h2>{current?.title||'All steps complete'}</h2><p>All steps checked. Ask a follow-up or choose another objective.</p></>:<><h2>What are you working on?</h2><p>Ask a question or photograph your game screen. Steps from your answer will appear here.</p></>}
    {lastDone&&<button disabled={locked||!!uid&&offline} className="textlink undo" onClick={()=>mark(lastDone)}><Undo2 size={15}/> Undo · {lastDone.text}</button>}
  </section>;
  const compose=<section className={'composer'+(couch?' hands':'')}>
    {recording?<><button aria-label="Cancel recording" className="icon" onClick={silence}><X/></button><span role="status">Listening…</span><button className="mic" onClick={record}><ArrowUp/></button></>:<>
    <button className="icon" disabled={locked} aria-label="Add photo" onClick={()=>sample?show('account'):file.current?.click()}><Camera/></button>
    <button className="start" disabled={locked} onClick={()=>sample?show('account'):show('ask')}>{pic?'Photo ready':draft||'Ask about your game…'}</button>
    <button className={'icon'+(couch?' accent':'')} aria-pressed={couch} aria-label="Couch mode" onClick={()=>show('couch')}><Headphones/></button>
    <button className="mic" aria-label="Ask by voice" onClick={record} disabled={locked||!!uid&&offline}><Mic/></button></>}
  </section>;
  const message=notice&&<div role="status" className="toast">{notice}</div>;
  return <><header><div className="bar"><button className="brand" onClick={()=>navigate('Playing')}><img alt="" src="gold.svg"/>Quest Compendium</button>{navigation}{badge}</div></header>
    <main>
    {tab?<><section className="scene" style={cover?{backgroundImage:'url("'+encodeURI(cover)+'")'}:{}}>
      <button className="switch" disabled={locked} onClick={()=>show('games')}><Gamepad2 size={18}/><span>{t.name}</span><ChevronDown size={15}/></button>
      <div className="location"><div className="eyebrow"><i/> {sample?'Sample playthrough':uid?'Your playthrough':'On this device'} <i/></div>
      <button disabled={locked} onClick={()=>show('place')}><h1>{area||t.place?.name||'Set your location'}</h1><ChevronDown size={18}/></button></div>
    </section>
    {uid&&list[0]&&list[0].id!==id&&!fresh&&<button className="recent" disabled={locked} onClick={()=>selectGame(list[0])}>Most recent · {list[0].name} <ArrowRight size={16}/></button>}
    <div className="content">
      {page==='Playing'?<><div className="stack">{objective}{compose}{couch&&<small className="couch">Couch mode · Tap mic, speak, then pause · {awake?'Screen awake':'Keep this tab open'}</small>}
        {sample&&<button className="textlink connect" onClick={()=>show('account')}><MonitorSmartphone size={18}/> Connect your own games <ArrowRight size={15}/></button>}</div>{latestCard}</>:
      page==='Quest Log'?<><section className="pane"><div className="kicker"><ScrollText size={16}/>Quest log</div><h2>{current?.title||'Your steps'}</h2>
        {steps.length?steps.map(actionRow):<p>No active steps yet.</p>}<button className="textlink" onClick={()=>show('history')}>Previous answers <History size={16}/></button></section>{latestCard}</>:
      <Guide key={scope+id} scope={scope} tab={t} ask={(q,a)=>{if(sample){show('account');return}type(q);locate(a);show('ask')}}/>}
    </div></>:<section className="empty pane"><Compass size={40}/><h2>{uid&&offline?'Connecting to your account…':'What are you playing?'}</h2><p>{linkError?'Couldn’t connect. Check your sign-in.':'Choose your game to start asking questions.'}</p>
      <button className="primary" onClick={()=>show('games')}>Choose game</button></section>}
    </main><footer>{navigation}</footer>
    <input ref={file} hidden type="file" accept="image/*" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{attach(await photo(f));show('ask')}catch(e){note((e as Error).message)}}}/>
    {!modal&&message}
    {modal&&<Sheet key={modal} title={({account:'Your companion',games:'Choose a game',ask:'Ask a question',history:'Answer history',detail:'Your answer',art:item?.name||'Item',couch:'Couch mode',place:'Your location'})[modal]} close={()=>show(null)}>
      {notice&&<p className="warn">{notice}</p>}
      {modal==='account'&&<>
      {uid?<><p>{who?.user?.displayName||'Signed in'} · {label}</p><button className="line" disabled={locked} onClick={async()=>{silence();await logOut();changeGuest(false)}}><LogOut/> Sign out</button></>:<>
        <p>{sample?'The sample uses saved examples. No questions are spent.':'Guest answers stay in this browser.'} Sign in with the same Google account you use in Quest Compendium.</p>
        <button className="primary wide" disabled={locked||!who} onClick={async()=>{try{await signInWithGoogle();show(null)}catch{note('Sign-in didn’t open. Allow pop-ups and try again.')}}}><UserRound size={17}/> Sign in with Google</button>
        <button className="line" disabled={locked} onClick={()=>changeGuest(!guest)}>{guest?'Return to sample':'Try as guest'}<ChevronRight size={18}/></button></>}
      <p>Questions use your normal allowance. Signed-in changes update your playthrough. Guest history stays in the view where you asked.</p>
      <div className="info"><strong>Windows</strong> · Saved answers and step checkboxes sync while this page is visible.<br/><br/><strong>Steam Deck</strong> · Link the same account and start the same game. Open the gold Q, then Phone companion. Checkmarks sync while Quick Access is open.</div>
      <a className="line" href="/?premium=1">Premium <ChevronRight size={16}/></a>
      <a className="textlink" href="/?companion=0">Open classic view and settings <ExternalLink size={15}/></a></>}
      {modal==='games'&&<>{!sample&&who&&<Lookup who={who} choose={choose}/>}
        {list.map(x=><button className="line game" key={x.id} onClick={()=>selectGame(x)}>{hero(x)?<img alt="" src={hero(x)}/>:<Gamepad2/>}<span>{x.name}<small>{x.place?.name}</small></span>{x.id===id&&<Check/>}</button>)}
        {sample&&<><button className="line" onClick={()=>{setDemo(samples);selectGame(samples.tabs[0])}}><RefreshCw size={17}/> Reset samples</button><button className="primary wide" onClick={()=>show('account')}>Connect your games</button></>}</>}
      {modal==='history'&&<>{!answers(t).length&&<p>Your answers will appear here.</p>}{answers(t).map(m=><button className="line" key={m.id} onClick={()=>{review(m.id);show('detail')}}>{questionOf(t.messages,m.id)||m.title||'Answer'}<ChevronRight size={16}/></button>)}</>}
      {modal==='detail'&&shown&&<><div className="row apart"><h3>{questionOf(t.messages,shown.id)||shown.title}</h3>{readingBtn(shown)}</div>
        <Shot id={shown.id} key={shown.id} title="Show me"/>
        {shown.steps?.some(s=>s.kind!=='warning')&&t.questLog?.now!==shown.id&&<button className="textlink" disabled={locked||!!uid&&offline} onClick={()=>follow(shown)}><ScrollText size={17}/> Make this my objective</button>}
        <div className="prose"><Markdown skipHtml remarkPlugins={[remarkGfm]} components={{a:p=><a {...p} target="_blank" rel="noreferrer"/>,img:()=>null}}>{shown.text}</Markdown></div>
        <Visual message={shown} index={shown.id===current?.id&&now?stepId(now):undefined}/>{shown.sourceLinks?.map((l,i)=>clean(l.url)&&<a className="line" key={i} href={l.url} target="_blank" rel="noreferrer">{l.title}<ExternalLink size={14}/></a>)}</>}
      {modal==='art'&&art&&<><img className="large" alt={item?.name} src={art.url}/><p>{item?.effect}</p><p>{now?.step?.text}</p><small>{art.credit}</small></>}
      {modal==='couch'&&<><p>Tap the microphone once. Pause after speaking to send. This device reads new answers aloud and tries to keep the screen awake.</p><p className="note">The microphone stops after each question or when you leave. Keep this tab visible.</p>
        <button className="primary wide" onClick={()=>{stop();setCouch(!couch);show(null)}}>{couch?'Turn off':'Enable couch mode'}</button></>}
      {modal==='place'&&<form onSubmit={e=>{e.preventDefault();show(null)}}><p>Override the location for your next questions in this game.</p><input placeholder={t.place?.name||'Area name'} maxLength={100} value={area} onChange={e=>locate(e.target.value)}/><button className="primary wide">Done</button><button className="textlink" type="button" onClick={()=>{locate('');show(null)}}>Use saved location</button></form>}
      {modal==='ask'&&<form onSubmit={e=>{e.preventDefault();void send()}}>
        <label>{t.name}</label>
        {collection(game.name,game.appId)&&(titles.length?<select value={part||(t as GameTab & {collectionPick?:string}).collectionPick||''} onChange={e=>pick(e.target.value)}><option value="">Choose the installment</option>{titles.map(s=><option key={s}>{s}</option>)}</select>:<input placeholder="Game in the collection" value={part} onChange={e=>pick(e.target.value)}/>)}
        <input aria-label="Area" value={area} maxLength={100} placeholder={t.place?.name||'Location (optional)'} onChange={e=>locate(e.target.value)}/>
        <textarea autoFocus maxLength={1500} placeholder="What do you need help with?" value={draft} onChange={e=>type(e.target.value)}/>
        {pic&&<button className="line" type="button" onClick={()=>attach('')}><img className="thumb" src={pic} alt="Attachment"/> Remove photo <X size={16}/></button>}
        {pic&&!draft.trim()&&<button className="textlink" type="button" onClick={()=>type(latest?'Show me where to act on your last answer in this photo.':'Show me where to interact on this screen.')}><MapPin size={16}/> Show me where</button>}
        <div className="actions"><button className="secondary" type="button" onClick={()=>file.current?.click()}><Camera size={17}/> Photo</button><button className="primary" disabled={locked||(!draft.trim()&&!pic)||!!uid&&offline}>Send <ArrowUp size={16}/></button></div><p className="note">Uses your regular question allowance.</p></form>}
    </Sheet>}
  </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
