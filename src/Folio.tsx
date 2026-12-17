import React, { useSyncExternalStore,useState } from 'react';
import { useT,useLocale } from './i18n';
import { Search, BookOpen, MapPin, Sparkles, ChevronDown, ChevronUp, ScrollText, PlayCircle, PanelsTopLeft, MessageCircle } from 'lucide-react';
import { useGameArt } from './utils/gameArt';
import { sharpIgdb, useArt } from './utils/artCache';
import { displayGameName } from './utils/gameName';
import scenery from './scenery.json';
const wording={
 en:['Use original layout','Try new layout','Web searched','No web search recorded','Search status unknown','Guide cited','Location','Artwork','Playing','Related pages may include suggested reading.'],
 es:['Usar diseño original','Probar nuevo diseño','Búsqueda web realizada','Sin búsqueda web registrada','Búsqueda desconocida','Guía citada','Ubicación','Ilustración','En juego','Las páginas relacionadas pueden incluir lecturas sugeridas.'],
 pt:['Usar layout original','Testar novo layout','Pesquisa na web feita','Sem pesquisa na web registrada','Pesquisa desconhecida','Guia citado','Local','Ilustração','Jogando','As páginas relacionadas podem incluir leituras sugeridas.'],
 de:['Ursprüngliches Layout','Neues Layout testen','Websuche erfolgt','Keine Websuche erfasst','Websuche unbekannt','Guide zitiert','Ort','Bild','Im Spiel','Verwandte Seiten können Leseempfehlungen enthalten.'],
 fr:['Disposition originale','Essayer la nouvelle disposition','Recherche web effectuée','Aucune recherche web enregistrée','Recherche inconnue','Guide cité','Lieu','Illustration','En jeu','Ces pages peuvent inclure des suggestions de lecture.'],
 ru:['Исходный вид','Попробовать новый вид','Поиск в интернете','Поиск не зафиксирован','Поиск неизвестен','Цитата из гайда','Локация','Иллюстрация','В игре','Среди ссылок могут быть рекомендации.'],
 ja:['元のレイアウトに戻す','新しいレイアウトを試す','ウェブ検索済み','ウェブ検索の記録なし','検索状況不明','ガイド引用あり','場所','イラスト','プレイ中','関連ページにはおすすめの記事が含まれる場合があります。'],
 ko:['기존 화면 사용','새 화면 사용','웹 검색 완료','웹 검색 기록 없음','검색 여부 불명','공략 인용','위치','삽화','플레이 중','관련 페이지에는 추천 자료가 포함될 수 있습니다.'],
 zh:['使用原布局','试用新布局','已搜索网页','无网页搜索记录','搜索状态未知','已引用攻略','地点','插图','游戏中','相关页面可能包含推荐阅读内容。']
};
export const windowsLayout = !!(window as any).electronAPI && /Win/.test(navigator.platform);
const enabled=()=>windowsLayout && localStorage.getItem('folio.layout')!=='original';
function apply(){const h=document.documentElement;h.dataset.design=enabled()?'new':'original';h.dataset.ui=enabled()?'folio':h.dataset.savedUi||'lofi'}
if(windowsLayout) apply();
const sub=(fn:()=>void)=>{window.addEventListener('folio-layout',fn);window.addEventListener('storage',fn);return ()=>{window.removeEventListener('folio-layout',fn);window.removeEventListener('storage',fn)}};
if(windowsLayout) window.addEventListener('storage',apply);
export const useFolio=()=>useSyncExternalStore(sub,enabled);
export function changeLayout(on:boolean){
 if(!windowsLayout) return;
 localStorage.setItem('folio.layout',on?'new':'original');apply();window.dispatchEvent(new Event('folio-layout'))
}
export function SwitchLayout({close,cls}:{close:()=>void,cls:string}){
 const on=useFolio(),w=wording[useLocale()];
 if (!windowsLayout) return null;
 return <button className={cls} type="button" role="menuitem" data-design-switch="" onClick={()=>{changeLayout(!on);close()}}><PanelsTopLeft size={16} color="var(--accent-color)"/>{w[on?0:1]}</button>
}
const key=(s:string)=>s.normalize('NFD').toLowerCase().replace(/^the /,'').replace(/[^a-z0-9]/g,'');
export function Banner({name,id,place}:{name:string,id:number,place:string}){
 const w=wording[useLocale()], [mini,setMini]=useState(()=>localStorage.getItem('folio.compact')==='1');
 const game=displayGameName(name)||name;
 const bg=id===1086940||['baldursgate3','bg3','baldursgateiii'].includes(key(game));
 const er=id===1245620||key(game)==='eldenring';
 const art=bg?(scenery as Record<string,string>)[key(place)]||(!place?'bg.webp':''):er&&(!place||key(place)==='limgrave')?'er.webp':'';
 const ig=useGameArt(!art&&!mini?id:null,!art&&!mini?game:null);
 const img=useArt(!art&&!mini?[sharpIgdb(ig.art,'wide')]:[]);
 return <div className={'folio-banner'+(mini?' compact':'')}>
 {!mini&&(art||img)&&<img src={art?'./folio/'+art:img!} alt="" draggable="false"/>}
 <div className="folio-place"><span>{place?<MapPin/>:<Sparkles/>}{place?w[6]:'Quest Compendium'}</span><strong title={place||game}>{place||game}</strong></div>
 <button type="button" aria-label={w[7]} title={w[7]} aria-expanded={!mini} onClick={()=>{setMini(!mini);localStorage.setItem('folio.compact',mini?'0':'1')}}>{mini?<ChevronDown/>:<ChevronUp/>}</button>
 </div>
}
export const ModeGlyph=({tab}:{tab:string})=>tab==='guide'?<BookOpen size={16}/>:<MessageCircle size={16}/>;
export function LogSwitch({visible,ready}:{visible:boolean,ready:boolean}){
 const t=useT();return <button className="folio-log" type="button" aria-pressed={visible} disabled={!ready} title={t(!ready?'header.questLogEmpty':visible?'menu.questLogHide':'menu.questLogShow')} onClick={()=>window.dispatchEvent(new Event('qc-toggle-log'))}><ScrollText size={16}/>{t('tracker.logTitle')}</button>
}
export function Research({msg}:{msg:{searched?:boolean,guideRefs?:{area:string;name:string}[],visual?:{kind:string},visualHidden?:boolean,sourceLinks?:unknown[]}}){
 const w=wording[useLocale()],t=useT(),refs=msg.guideRefs||[],video=msg.visual?.kind==='video'&&!msg.visualHidden;
 if(msg.searched===undefined&&!refs.length&&!video&&!msg.sourceLinks?.length)return null;
 const status=<span className={msg.searched?'yes':''}><Search/>{w[msg.searched===true?2:msg.searched===false?3:4]}</span>;
 return <div className="folio-proof">
 {refs.length||msg.sourceLinks?.length?<details><summary>{status}{refs.length>0&&<span><BookOpen/>{w[5]}</span>}<ChevronDown/></summary>
 {refs.map((r,i)=><p key={i}>{[...new Set([r.area,r.name].filter(Boolean))].join(' · ')}</p>)}
 {msg.sourceLinks?.length?<p>{w[9]}</p>:null}</details>:status}
 {video&&<button type="button" onClick={e=>{const x=e.currentTarget.closest('[data-qc-answer-card]')?.querySelector<HTMLElement>('.folio-clip');x?.focus({preventScroll:true});x?.scrollIntoView({block:'center'})}}><PlayCircle/>{t('visual.video')}</button>}
 </div>
}
