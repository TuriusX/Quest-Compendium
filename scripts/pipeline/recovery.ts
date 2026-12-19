import type { PageStatMap } from '../guides/pageStats';

// The website switch is independent. The temporary allocation expires after
// the four-week readout so it never permanently replaces normal prioritisation.
export const recoveryActive = (date = new Date(), flag = process.env.QC_RECOVERY) =>
  flag === '1' && date.toISOString().slice(0,10) < '2027-02-01';
export const recoveryCap = (limit:number) => Number.isFinite(limit) ? Math.min(30, Math.max(0,limit)) : 0;
const shares = { repairs:.50, demand:.30, upkeep:.15, new:.05 };
export type Bucket = keyof typeof shares;
export type Envelope = {month:string; base:number; used:Record<Bucket,number>};
export function envelope(previous:Envelope|undefined, month:string, spent:number):Envelope {
  return previous?.month===month ? previous : {month,base:Math.max(0,spent),used:{repairs:0,demand:0,upkeep:0,new:0}};
}
export function balance(e:Envelope,b:Bucket,cap:number,available:number) {
  const n=(recoveryCap(cap)-e.base)*shares[b]-e.used?.[b];
  return Number.isFinite(n) ? Math.max(0,Math.min(available,n)) : 0;
}
export function bucketFor(kind:string, live=true):Bucket {
  if(!live || kind==='build' || kind==='build-checked') return 'new';
  if(kind==='translate'||kind==='revisit') return 'upkeep';
  if(['queries','upgrade','extend','achievements'].includes(kind)) return 'demand';
  return 'repairs';
}
export type Counts=readonly number[];
export const byTraffic = (a?: Counts,b?: Counts) => (b?.[1]||0)-(a?.[1]||0) || (b?.[0]||0)-(a?.[0]||0);
export function trafficByGame(stats:PageStatMap){
  const result = new Map<string,number[]>();
  for(const [id,[impressions,clicks]] of Object.entries(stats)){
    const key=id.split('/')[0];
    const [i,c]=result.get(key)||[0,0];
    result.set(key,[i+impressions,c+clicks]);
  }
  return result;
}

export function missingDeadlines(items:any[]){
  return items.filter(i=>i?.missable && i.name && !String(i.lockout||'').trim()).map(i=>String(i.name)).slice(0,6);
}
// Only consider *trusted* stored evidence. A broad statement about the area alone
// is insufficient to skip a search for a particular item's deadline.
export function hasDeadlineEvidence(gaps:string[],evidence:{text:string}[]){
  return gaps.length>0 && gaps.every(name=>evidence.slice(0,40).some(e=>
    e.text.toLowerCase().includes(name.toLowerCase()) &&
    /\b(?:before|until|missable|no longer|cannot return|permanently|one chance|locked out|unavailable)\b/i.test(e.text)));
}

// Never compare translated pages, guide indexes or similarly named remakes.
// Report exact URLs and impression-weighted position, independent of held-page stats.
export const pilot = ['final-fantasy-x-x-2-hd-remaster','mass-effect-2-legendary-edition','star-wars-knights-of-the-old-republic'];
export const control = ['mass-effect-1-legendary-edition','trails-in-the-sky-1st-chapter','final-fantasy-vii'];
type Row={keys:string[];clicks:number;impressions:number;position:number};
export function scorecard(rows:Row[], start:string, end:string){
  function sum(items:Row[]){
    let clicks=0, impressions=0, weight=0;
    for(const r of items){clicks+=r.clicks; impressions+=r.impressions; weight+=r.impressions*r.position;}
    return {clicks,impressions,position:impressions?Number((weight/impressions).toFixed(2)):null};
  }
  const forGame=(key:string)=>rows.filter(r=>{
    const u=new URL(r.keys[0]);
    return u.origin==='https://questcompendium.com' && u.pathname==='/guides/'+key+'/missables/' && !u.search;
  });
  const pages=Object.fromEntries([...pilot,...control].map(k=>[k,sum(forGame(k))]));
  return {start,end,pages,pilot:sum(pilot.flatMap(forGame)),control:sum(control.flatMap(forGame))};
}
export function comparisonLine(c:ReturnType<typeof scorecard>){
  const str=(g:typeof c.pilot)=>`${g.clicks} clicks, ${g.impressions} impressions${g.position===null?'':', position '+g.position}`;
  return `Missables · ${c.start} – ${c.end} final · pilot ${str(c.pilot)} · comparison ${str(c.control)}`;
}
