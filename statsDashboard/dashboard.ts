export const dashboard = String.raw`
// The controller is sent inline so the admin page needs no extra asset route.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths = {
  overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  spending:'M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7m18 6h-5v3h5M6 5l11-3 1 3',
  players:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a4 4 0 0 1 0 7m1 4q4 1 4 6',
  answers:'M21 11v1a9 9 0 1 1-6-8.5M9 11l3 3 9-10',
  talk:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V6M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8',
  questions:'M21 11a9 8 0 0 1-9 8l-4-.6L3 21l1.6-5.1A9 8 0 1 1 21 11ZM8 11h.2m3.8 0h.2m3.8 0h.2',
  signup:'M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M15 21a7 7 0 0 0-14 0M18 8v6m-3-3h6',
  arrow:'M4 12h15m-6-6 6 6-6 6',
  star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  tick:'M4 12l5 5L20 6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const sections = {overview:'Overview',spending:'Spending',players:'Players & Premium',answers:'Answer quality',talk:'Talk'};
const periods = {'24h':'Last 24 hours','7d':'Last 7 days','30d':'Last 30 days'};
const scope = d => d.window==='24h' ? 'Today' : periods[d.window];
const tabs = document.querySelector('nav');
const compactNames = {players:'Players',answers:'Answers'};
tabs.innerHTML = Object.entries(sections).map(([id,name])=>'<a href="#'+id+'" aria-label="'+esc(name)+'">'+icon(id)+
  '<span class="full">'+esc(name)+'</span><span class="compact">'+esc(compactNames[id]||name)+'</span></a>').join('');
const colors = {apps:'plum',guides:'gold',website:'mint',live:'sky',local:'rose',other:'slate'};
const categories = {apps:'Apps',guides:'Guides',website:'Website',live:'Live mode',local:'Local scripts',other:'Other'};
const tone = c => 'var(--'+c+')';
const dot = c => '<i class="dot" style="--tone:'+tone(c)+'"></i>';
const num = n => Number(n||0).toLocaleString('en-US');
const money = (n,digits=2) => '$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const usd = n => money(n,n>0 && n<.1 ? 4:2);
const ratio = (n,d) => d ? (n>0 && n/d<.01 ? '<1':Math.round(n/d*100))+'%' : '—';
const average = (n,d) => d ? (n/d).toFixed(1) : '—';
const pct = (n,d) => d && n ? Math.max(0,Math.min(100,n/d*100)):0;
const central = (at,options) => new Date(at).toLocaleString('en-US',{...options,timeZone:'America/Chicago'});
const shortDay = day => central(day+'T12:00:00Z',{month:'short',day:'numeric'});
const daily = d => d.window==='30d'?30:7;
const since = d => daily(d)+' calendar days · includes today';
const unavailable = '<p>Data unavailable for this period.</p>';
const note = t => '<p class="note">'+esc(t)+'</p>';
const action = (id,label) => '<a class="action" href="#'+id+'">'+esc(label)+icon('arrow')+'</a>';
const box = (title,body,sub='',right='',cl='') => '<section class="box '+cl+'"><div class="cardhead"><div><h2>'+esc(title)+'</h2>'+(sub?'<p>'+esc(sub)+'</p>':'')+'</div>'+right+'</div>'+body+'</section>';
const grid = (a,b,wide=false) => '<div class="grid'+(wide?' asym':'')+'">'+a+b+'</div>';
const rows = arr => arr.map(([a,b])=>'<div class="item"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>').join('');
const track = (part,total,c) => '<div class="track"><i style="--tone:'+tone(c)+';width:'+pct(part,total)+'%"></i></div>';
const stats = (...k) => '<div class="stats">'+k.join('')+'</div>';
function delta(current,previous,invert=false){
  if(previous==null)return 'No comparison available';
  if(!previous)return current?'Up from zero':'No change';
  const n=Math.round((current-previous)/previous*100);
  const vs=' vs '+(invert?usd(previous):num(previous));
  return !n?'Flat'+vs:'<strong class="'+((n>0)!==invert?'up':'down')+'">'+(n>0?'↗ +':'↘ ')+n+'%</strong>'+vs;
}
function spark(values) {
  if(values.length<2||!Math.max(...values))return '';
  const max=Math.max(...values);
  const points=values.map((v,i)=>[i/(values.length-1)*99+0.5,27-24*v/max].join(',')).join(' ');
  return '<svg class="trend" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 '+points+' 100,30" fill="var(--tone)" opacity=".09"/><polyline points="'+points+'" fill="none" stroke="var(--tone)" stroke-width="1.9" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
}
function metric(id,title,value,detail,c='plum',series=[]){
  return '<div class="box kpi" style="--tone:'+tone(c)+'"><div class="klabel">'+icon(id)+esc(title)+'</div>'+spark(series)+'<span class="value">'+esc(value)+'</span><div class="detail">'+detail+'</div></div>';
}
function ranking(items,c='plum',currency=false){
  const max=Math.max(0,...items.map(i=>i[1]));
  return '<div class="ranks">'+items.map(([name,n,desc],i)=>'<div class="rank"><span class="idx">'+String(i+1).padStart(2,'0')+'</span><div><div class="line"><span>'+esc(name)+'</span>'+(desc?'<span class="muted">'+esc(desc)+'</span>':'')+'</div>'+track(n,max,c)+'</div><b>'+(currency?usd(n):num(n))+'</b></div>').join('')+'</div>';
}
const platforms=[['desktop','Desktop','plum'],['deck','Deck','mint'],['web','Web','gold']];
function mix(apps) {
  const sum=platforms.reduce((s,[k])=>s+(apps[k]||0),0);
  return '<div class="split">'+platforms.map(([k,label,c])=>'<i style="background:'+tone(c)+';width:'+pct(apps[k],sum)+'%"></i>').join('')+'</div>'+
    platforms.map(([k,label,c])=>'<div class="item"><span>'+dot(c)+label+'</span><b>'+num(apps[k])+' &nbsp; <span class="muted">'+esc(ratio(apps[k]||0,sum))+'</span></b></div>').join('');
}
function chart(days,keys,currency=false,extra=null){
  if(!days.length)return '<p>No daily records yet.</p>';
  const totals=days.map(d=>keys.reduce((s,[k])=>s+Number(d[k]||0),0));
  const max=Math.max(...totals,currency ? .0004 : 1);
  const unit=Math.pow(10,Math.floor(Math.log10(max/4)));
  const step=Math.max(currency?0:1,Math.ceil(max/4/unit)*unit);
  const top=step*4, fmt=currency?usd:num;
  const axes=[4,3,2,1,0].map(i=>'<div><span>'+fmt(step*i)+'</span></div>').join('');
  const n=days.length;
  const bars=days.map((day,i)=>{
    const bits=keys.map(([k,name,c])=>'<i style="background:'+tone(c)+';height:'+pct(day[k]||0,totals[i])+'%"></i>').join('');
    const label=[shortDay(day.day)+(keys.length>1?' · '+fmt(totals[i]):''),...keys.map(([k,l])=>l+'   '+(day[k]==null?'—':fmt(day[k]))),extra?extra(day):''].filter(Boolean).join('\n');
    const show=n<=7||i===n-1||i%6===0&&i<n-3;
    const axis=show?'<small>'+esc(shortDay(day.day))+'</small>':'';
    return '<button class="col" aria-label="'+esc(label)+'" data-tip="'+esc(label)+'"><span class="stack" style="height:'+pct(totals[i],top)+'%">'+bits+'</span>'+axis+'</button>';
  }).join('');
  const legend=keys.map(([,name,c])=>'<span>'+dot(c)+esc(name)+'</span>').join('');
  return '<div class="chart'+(currency?' currency':'')+'"><div class="lines">'+axes+'</div><div class="columns'+(n>7?' dense':'')+'">'+bars+'</div></div><div class="legend">'+legend+'</div>';
}
let graph='questions';
function activity(d){
  const days=d.series.slice(-daily(d));
  const options={
    questions:['Questions',platforms],
    players:['Players',[['players','Signed in','plum'],['guests','Guests','mint']]],
    signups:['Sign-ups',[['signups','New accounts','mint']]],
    cost:['Cost per question',[['per','Average cost','gold']]],
    site:['Website',[['site','Website questions','sky']]],
    locate:['Locate me',[['locFound','Found','mint'],['missed','Not found','slate']]],
    limits:['Limits',[['limitRefused','Questions refused','rose']]],
  };
  const select='<select id="measure" aria-label="Activity metric">'+Object.entries(options).map(([k,[v]])=>'<option value="'+k+'"'+(graph===k?' selected':'')+'>'+v+'</option>').join('')+'</select>';
  const cost=graph==='cost';
  const series=days.map(x=>({...x,missed:Math.max(0,x.loc-x.locFound),per:x.costQ?x.dollars/x.costQ:null}));
  return box('Daily activity',chart(series,options[graph][1],cost,cost?x=>num(x.costQ)+' questions · '+usd(x.dollars)+(x.searched!=null?' · '+ratio(x.searched,x.costQ)+' searched':''):null),since(d),select,'chartbox');
}
function costs(d) {
  const s=d.spend;
  if(!s)return unavailable;
  if(!s.total)return '<p>No AI spending recorded.</p>';
  let at=0;
  const color=g=>colors[g.id]||'slate';
  const seg=s.groups.map(g=>{
    const begin=at;at+=pct(g.d,s.total);
    return tone(color(g))+' '+begin+'% '+at+'%';
  }).join(',');
  return '<div class="ringbox"><div class="ring" style="background:conic-gradient('+(seg||'var(--well),var(--well)')+')"><div><b>'+usd(s.total)+'</b>'+scope(d)+'</div></div><div class="ringlist">'+
    s.groups.map(g=>'<div class="line"><span>'+dot(color(g))+esc(categories[g.id]||g.label)+'</span><b>'+usd(g.d)+'</b></div>').join('')+'</div></div>';
}
function feedback(d){
  const f=d.feedback;
  if(!f)return unavailable;
  const total=f.up+f.down;
  return '<div class="line"><h3>Helpful votes</h3><b>'+esc(ratio(f.up,total))+'</b></div>'+
    '<div class="split"><i style="background:var(--mint);width:'+pct(f.up,total)+'%"></i><i style="background:var(--rose);width:'+pct(f.down,total)+'%"></i></div>'+
    rows([['Helpful',num(f.up)],['Not helpful',num(f.down)],['Reports',num(f.reports)],['Open reports',num(f.open)]]);
}
const games = (d,count) => box('Top games',d.games?.length?ranking(d.games.slice(0,count).map(g=>[g.name,g.q])):'<p>No game activity recorded.</p>','Questions · includes your activity',count===5?action('players','All games'):'');
function overview(d){
  const n=d.now,p=d.prev,s=d.spend,b=d.business,days=d.series.slice(-daily(d)),all=n.players+n.guests;
  return stats(
    metric('questions','Questions',num(n.questions),delta(n.questions,p.questions),'plum',days.map(x=>x.q)),
    metric('players','Active players',num(all),delta(all,p.players+p.guests),'mint',days.map(x=>x.players+x.guests)),
    metric('signup','Sign-ups',num(n.signups),delta(n.signups,p.signups),'sky',days.map(x=>x.signups)),
    metric('spending',d.window==='24h'?'AI spend today':'AI spend',s?usd(s.total):'—',s?delta(s.total,s.prev,true):'Unavailable','gold',s?s.series.slice(-daily(d)).map(x=>x.total):[])
  )+grid(activity(d),box('AI spending',costs(d)+(d.cost?'<div class="item"><span>Cost per question</span><b>'+(d.cost.q?money(d.cost.dollars/d.cost.q,4):'—')+'</b></div>'+note('Includes owner and test spending. Answer cost is calculated separately.'):''),
    'AI and Google Search · '+scope(d).toLowerCase(),action('spending','Breakdown')),true)+
    grid(games(d,5),box('Players & Premium',rows([['Signed in',num(n.players)],['Guests',num(n.guests)],['Returning players',num(n.returning)],['Questions per player',average(n.questions,all)],['Active Premium accounts',b?num(b.premium):'—'],['Trials started',d.trials?num(d.trials.started):'—']]),periods[d.window]+' · Premium is current',action('players','Details')),true)+
    grid(box('Questions by platform',mix(n.apps)),box('Answer feedback',feedback(d),'',action('answers','Details')));
}

function breakdown(s){
  if(!s.groups.length)return '<p>No spending recorded.</p>';
  return s.groups.map(g=>{
    const lines=g.lines.map(l=>{
      const meta=[l.n?num(l.n)+' calls':'',l.s?num(l.s)+' searches':'',l.n&&!l.detail.length?money(l.d/l.n,4)+' per call':''].filter(Boolean);
      return rows([[l.label,usd(l.d)]])+(meta.length?'<p class="detail">'+meta.join(' · ')+'</p>':'')+
        l.detail.map(x=>'<div class="line subline"><span>'+esc(x.label)+'</span><span>'+usd(x.d)+'</span></div>').join('');
    }).join('');
    return '<details><summary><span class="nm">'+dot(colors[g.id]||'slate')+esc(g.label)+'</span><span class="share">'+esc(ratio(g.d,s.total))+'</span><b>'+usd(g.d)+'</b></summary><div class="inner">'+lines+'</div></details>';
  }).join('');
}
// Owner, Dec 4 2026: "overall costs of everything and then breaking it down from there".
function spending(d){
  const s=d.spend,c=d.cost,b=d.business;
  if(!c||!b?.improver)return box('Spending ledger',costs(d),scope(d))+box('Answer costs and guide budget',unavailable);
  const month=central(d.at,{month:'long'});
  const answers=box('Answer costs',rows([['Questions with a cost record',num(c.q)],['Total answer cost',usd(c.dollars)],['Average per question',c.q?money(c.dollars/c.q,4):'—'],['Searched',num(c.searched)+' · '+ratio(c.searched,c.q)],['Player Ask and Talk costs this month',usd(b.playerCostMonth)]] )+note('Monthly player costs exclude owner and test activity. The per-question figure uses recorded answer costs only.'),scope(d));
  const budget=box('Guide improvements',rows([['Spent',usd(b.improver.dollars)],['Monthly cap',usd(b.improver.cap)]])+track(b.improver.dollars,b.improver.cap,'gold')+note(b.improver.capAt?'The monthly cap has been reached.':'This cap applies to guide improvements only.'),month);
  if(!s)return box('Spending ledger',unavailable+(b.search?note(b.search):''))+grid(answers,budget);
  const days=s.series.slice(-daily(d));
  const active=Object.entries(categories).filter(([k])=>days.some(x=>x[k]>0)).map(([k,label])=>[k,label,colors[k]]);
  const history=s.beforeStart?note('Before '+s.startedDay+', totals were reconstructed from server logs and nightly guide records. Local scripts were counted only by month and are excluded from those daily totals. '+s.localMonths.map(m=>m.month+' · '+usd(m.dollars)).join(' / ')):'';
  const costNote='AI and Google Search costs include owner and test use. Hosting, database, Microsoft Store and Stripe fees are excluded.';
  return stats(
    metric('spending',scope(d),usd(s.total),delta(s.total,s.prev,true),'gold'),
    metric('questions','Cost per question',c.q?money(c.dollars/c.q,4):'—',num(c.q)+' recorded questions'),
    metric('clock',month+' so far',usd(s.month.total),'Through day '+num(s.month.day),'mint'),
    metric('spending','Projected month',usd(s.month.projected),'At the current daily pace','sky')
  )+grid(box('Daily spending',active.length?chart(days,active,true):'<p>No spending recorded.</p>',since(d),'','chartbox'),
    box('Where it went',costs(d)+note(costNote),scope(d)),true)+
    grid(box('Spending by activity',breakdown(s)+history+(s.month.localBefore?note('Month to date includes '+usd(s.month.localBefore)+' from local scripts before daily tracking began.'):''),
      'Select a category to see individual costs.'),
    box('Models and search',(s.models.length?ranking(s.models.map(m=>[m.model.replace(/_/g,'.'),m.d,num(m.n)+' calls']),'sky',true):'<p>No model counts yet.</p>')+
      note('Model calls'+(s.modelsFrom?' tracked from '+s.modelsFrom:'')+'. Guide pipeline counts begin '+(s.startedDay||'with the ledger')+'. Live voice is excluded.')+
      '<h2>Google Search</h2>'+rows([['Searches',num(s.searches)],['Cost included in total',usd(s.searchDollars)+' · '+ratio(s.searchDollars,s.total)]])+(b.search?note(b.search):''),scope(d)))+
      grid(answers,budget);
}
function players(d){
  const n=d.now,p=d.prev,b=d.business,t=d.trials,w=d.site,all=n.players+n.guests,days=d.series.slice(-daily(d));
  if(!b||!w)return games(d,10)+box('Player details',unavailable);
  return stats(metric('players','Active players',num(all),delta(all,p.players+p.guests),'mint'),
    metric('clock','Returning',num(n.returning),esc(ratio(n.returning,all))+' of active players'),
    metric('signup','Sign-ups',num(n.signups),delta(n.signups,p.signups),'sky'),
    metric('star','Premium accounts',num(b.premium),'Current · '+num(b.accounts)+' accounts total','gold'))+
    grid(box('Daily players',chart(days,[['players','Signed in','plum'],['guests','Guests','mint']]),since(d),'','chartbox'),
      box('Daily sign-ups',chart(days,[['signups','New accounts','sky']]),since(d),'','chartbox'))+
    grid(box('Player mix',rows([['New players',num(all-n.returning)],['Returning players',num(n.returning)],['Signed in',num(n.players)],['Guests',num(n.guests)],['Questions per player',average(n.questions,all)],['Sign-ups from the site',num(n.fromSite)]])+'<h2>Questions by platform</h2>'+mix(n.apps)),
    box('Trials and subscriptions', (t?rows([['Trials started',num(t.started)],['Converted',num(t.converted)],['Cancelled',num(t.cancelled)],['Currently in trial',num(t.live)]])+note('Trial events can belong to different groups of players. A conversion can follow a trial started before this period.'):unavailable)+
      '<h2>Homepage app</h2>'+rows([['Tries',num(w.home)],['With a screenshot',num(w.homeShots)],['Without a game guide',num(w.homeNoGuide)],['Premium starts',num(w.homePremium)],['Sign-ups since launch',num(w.homeSignups)]]),periods[d.window]))+
    grid(games(d,10),box('Website ask box',chart(days,[['site','Questions','mint']])+rows([['Questions',num(w.questions)],['Outside guide coverage',num(w.uncovered)],['Cost',usd(w.dollars)]]),since(d),'','chartbox'));
}
function quality(d){
  const f=d.feedback,l=d.limits,w=d.worth,a=d.achHelp,x=d.facts,z=d.locate;
  if(!l||!w||!a||!x||!z||!d.cost)return box('Answer feedback',feedback(d))+box('Answer details',unavailable);
  const limited=l.free.players+l.premium.players+l.guest.players;
  return stats(metric('tick','Helpful votes',f?ratio(f.up,f.up+f.down):'—',f?num(f.up+f.down)+' votes':'Unavailable','mint'),
    metric('answers','Open reports',f?num(f.open):'—',f?num(f.reports)+' reports':'Unavailable','rose'),
    metric('players','Hit a limit',num(limited),'Across all plans','gold'),
    metric('questions','Searched answers',ratio(d.cost.searched,d.cost.q),scope(d)+' · '+num(d.cost.q)+' cost records','sky'))+
    grid(box('Answer feedback',feedback(d)),box('Daily limits',rows(['guest','free','premium'].map((k,i)=>[['Guest','Free','Premium'][i],num(l[k].players)+' players · '+num(l[k].refused)+' refused']))+note('Player counts measure who reached a limit. Refusals count how many questions were blocked.')))+
    grid(box('Fact checks',rows([['Answers using checked facts',num(x.answers)],['Searched anyway',num(x.searched)],['Flagged for review',num(x.flagged)],['Confirmed',num(x.confirmed)],['Corrected',num(x.corrected)],['Disputed',num(x.disputed)]])),
      box('Location and visuals',rows([['Locate me checks',num(z.n)],['Automatic',num(z.auto)],['Place found',num(z.found)+' · '+ratio(z.found,z.n)],['Cost',usd(z.dollars)]])+(d.visual?note(d.visual.replace(/\*\*/g,'')):'')))+
    grid(box('Worth getting here',rows([['Areas',num(w.areas)],['Empty results',num(w.empty)],['Failed',num(w.failed)],['Cost',usd(w.dollars)]])),
      box('Achievement help',rows([['New games',num(a.games)],['Tips',num(a.tips)],['Videos',num(a.videos)],['Failed',num(a.failed)],['Cost',usd(a.dollars)]])));
}
// Talk (owner, Dec 1 2026: "include talk statistics"; Dec 5 2026: "cost per question but not cost per talk reply.
// Also there isn't any graphs for talk data"): counted from Dec 1 2026, apart from questions, so the charts start there.
function talk(d){
  const t=d.talk;
  if(!t)return box('Talk activity',unavailable);
  const all=t.players+t.guests;
  const days=d.series.slice(-daily(d)).filter(x=>x.day>='2026-12-01').map(x=>({...x,typed:x.talk-x.talkSpoken,per:x.talk?x.talkDollars/x.talk:null}));
  const sub=days.length?shortDay(days[0].day)+' – '+shortDay(days[days.length-1].day):'';
  return stats(metric('talk','Replies',num(t.replies),delta(t.replies,d.talkPrev?.replies)),
    metric('players','Talk players',num(all),esc(ratio(all,d.now.players+d.now.guests))+' of active players','mint'),
    metric('spending','Cost per reply',t.replies?money(t.dollars/t.replies,4):'—',usd(t.dollars)+' total','gold'),
    metric('questions','Searched',ratio(t.searched,t.replies),num(t.searched)+' replies','sky'))+
    grid(box('Daily replies',chart(days,[['talkDesktop','Desktop','plum'],['talkDeck','Deck','mint'],['talkWeb','Web','gold']]),sub,'','chartbox'),
      box('Input method',chart(days,[['talkSpoken','Spoken','mint'],['typed','Typed','sky']])+rows([['Spoken',ratio(t.spoken,t.replies)],['Typed',ratio(t.replies-t.spoken,t.replies)]]),sub,'','chartbox'))+
    grid(box('Daily players',chart(days,[['talkPlayers','Signed in','plum'],['talkGuests','Guests','mint']]),sub,'','chartbox'),
      box('Daily cost per reply',chart(days,[['per','Cost per reply','gold']],true,x=>num(x.talk)+' replies · '+usd(x.talkDollars)+' · '+ratio(x.talkSearched,x.talk)+' searched'),sub,'','chartbox'))+
    grid(box('Talk usage',rows([['Signed in',num(t.players)],['Guests',num(t.guests)],['Replies per player',average(t.replies,all)],['Also used Ask',num(t.askedToo)+' · '+ratio(t.askedToo,all)],['Players at limit',num(t.limited.players)],['Refusals',num(t.limited.refused)]])),
    box('Replies by platform',mix(t.apps)+note('Separate counts began December 1, 2026. Earlier Talk replies counted as questions. Voice playback is included in Spending under Read aloud and voices.')));
}

const views={overview,spending,players,answers:quality,talk};
let user=null,data=null,request=0,pending=null,win='7d';
try { const saved=localStorage.getItem('qc-stats-window'); if(Object.hasOwn(periods,saved))win=saved; }catch{}
const tip=document.createElement('div');
tip.id='tip';tip.hidden=true;tip.setAttribute('aria-hidden','true');document.body.append(tip);
function hideTip(){
  tip.hidden=true;
  tip.textContent='';
  document.querySelectorAll('[data-on]').forEach(el=>el.removeAttribute('data-on'));
}
function showTip(e){
  const target=e.target.closest('[data-tip]');
  if(!target)return;
  hideTip();
  target.setAttribute('data-on','');
  tip.textContent=target.dataset.tip;tip.hidden=false;
  const r=target.getBoundingClientRect();
  tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,r.left+r.width/2-tip.offsetWidth/2))+'px';
  tip.style.top=Math.max(6,r.top>tip.offsetHeight+10?r.top-tip.offsetHeight-5:Math.min(innerHeight-tip.offsetHeight-5,r.bottom+6))+'px';
}
for(const name of ['pointerover','focusin','click'])$('out').addEventListener(name,showTip);
$('out').addEventListener('pointerout',e=>{if(e.pointerType==='mouse'&&!e.relatedTarget?.closest?.('[data-tip]'))hideTip();});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('[data-tip]'))hideTip();});
document.addEventListener('focusout',hideTip);
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});
window.addEventListener('scroll',hideTip,{passive:true});
window.addEventListener('resize',hideTip);
function draw(){
  hideTip();
  const id=location.hash.slice(1);
  const section=Object.hasOwn(views,id)?id:'overview';
  tabs.querySelectorAll('a').forEach(a=>{
    if(a.hash==='#'+section){
      a.setAttribute('aria-current','page');
      tabs.scrollLeft=a.offsetLeft-tabs.offsetLeft-8;
    } else a.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-win]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.win===win)));
  $('title').textContent=sections[section];
  $('caption').textContent=periods[win]+' · Compared with the previous '+(win==='24h'?'24 hours':win.slice(0,-1)+' days')+' · Central time'+(data?.now.approx||data?.prev.approx?' · Activity partly estimated':'');
  if(!data || data.window!==win){$('out').replaceChildren();$('stamp').textContent='';return}
  const updated=central(data.at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' CT';
  $('stamp').textContent='Updated '+updated;
  const scopeNote=win==='24h'?'Activity covers the last 24 hours. Daily spending and answer costs cover today in Central time.':'Spending uses Central calendar days including today. Activity uses the rolling period.';
  const approximate=data.now.approx||data.prev.approx?' Part of this comparison uses estimated activity from daily totals.':'';
  $('out').innerHTML=views[section](data)+'<div class="foot"><span>Updated '+esc(updated)+'</span><span>Daily charts include today, which is still in progress.</span>'+
    '<details><summary>How these numbers are counted</summary><p>'+scopeNote+approximate+'</p><p>Activity excludes owner accounts and test traffic. Top games includes your activity. Total AI spending includes owner and test use. Premium accounts and active trials are current counts.</p></details></div>';
}
window.addEventListener('hashchange',()=>{if(user){draw();window.scrollTo(0,0);$('title').focus({preventScroll:true});}});
$('out').addEventListener('change',e=>{
  if(e.target.id!=='measure'||!data)return;
  graph=e.target.value;
  e.target.closest('section').outerHTML=activity(data);
  $('measure').focus({preventScroll:true});
});
function gate(message,login){
  $('menu').hidden=$('report').hidden=$('refresh').hidden=true;
  $('gate').hidden=false;
  $('message').textContent=message;
  $('signin').hidden=!login;
  $('switchAccount').hidden=login;
  data=null;
  $('out').replaceChildren();$('stamp').textContent='';hideTip();
}
async function load(fresh=false){
  if(!user)return;
  const attempt=++request, period=win, owner=user;
  pending?.abort();
  pending=new AbortController();
  const signal=pending.signal;
  const timer=setTimeout(()=>pending?.signal===signal&&pending.abort(),60000);
  const current=()=>attempt===request && user===owner;
  $('refresh').disabled=true;
  $('notice').textContent=data?'Refreshing…':'Loading stats…';
  $('out').setAttribute('aria-busy','true');
  try{
    const token=await owner.getIdToken();
    if(!current())return;
    const r=await fetch('/api/admin/stats?window='+period+(fresh?'&fresh=1':''),{headers:{Authorization:'Bearer '+token},signal,cache:'no-store'});
    if(!current())return;
    if(r.status===401||r.status===403){
      gate(r.status===403?'This Google account does not have owner access.':'Sign in again to continue.',false);
      return;
    }
    if(!r.ok)throw Error('stats');
    const next=await r.json();
    if(!current())return;
    if(next.window!==period||!next.now||!next.prev||!next.series)throw Error('stats');
    const prior=data;
    data=next;
    try {draw()}catch(e){data=prior;throw e}
    $('notice').textContent='';
  }catch(e){
    if(current())$('notice').innerHTML=(data?'Refresh failed. Showing the last successful update.':'Could not load these stats.')+' <button class="action" id="retry">Try again</button>';
  }finally{
    clearTimeout(timer);
    if(current()){$('refresh').disabled=false;$('out').removeAttribute('aria-busy');}
  }
}
$('refresh').onclick=()=>load(true);
$('notice').onclick=e=>{if(e.target.id==='retry')load(true)};
document.querySelectorAll('[data-win]').forEach(b=>b.onclick=()=>{
  if(win===b.dataset.win||!user)return;
  win=b.dataset.win;data=null;
  try{localStorage.setItem('qc-stats-window',win)}catch{}
  draw();load();
});
function accountChanged(account){
  request++;
  pending?.abort();user=account;data=null;graph='questions';
  gate('Sign in with your authorized Google account to view Quest Compendium activity and spending.',true);
  if(!account)return;
  $('gate').hidden=true;
  $('menu').hidden=$('report').hidden=$('refresh').hidden=false;
  draw();load();
}
`;
