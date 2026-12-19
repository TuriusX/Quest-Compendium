import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklistFor, leaveLink, renderChecklist } from '../scripts/guides/missableGuide';
import { routes } from '../scripts/guides/missableNotes';
import { checklistJS } from '../scripts/guides/missableScript';
import { balance, bucketFor, byTraffic, comparisonLine, control, envelope, hasDeadlineEvidence, missingDeadlines, pilot, recoveryActive, recoveryCap, scorecard, trafficByGame } from '../scripts/pipeline/recovery';

test('reviewed routes cover every legacy record once and exclude disputed or changed identities',()=>{
  assert.deepEqual(Object.keys(routes),pilot);
  for (const [i,k] of pilot.entries()){
    const route=routes[k];
    const notes=route.stops.flatMap(s=>s.cards);
    const rows=notes.flatMap(n=>n.refs).map(r=>({slug:r.slug,area:'Test & place',e:{id:r.id,name:r.name}}));
    assert.equal(rows.length,[26,33,25][i]);
    assert.equal(new Set(rows.map(r=>r.slug+'/'+r.e.id)).size,rows.length);
    assert.equal(checklistFor(k,rows,false),undefined);
    assert.equal(checklistFor(k,rows.slice(1),true),undefined);
    assert.equal(checklistFor(k,[...rows.slice(1),{...rows[0],e:{...rows[0].e,name:'Reassigned'}}],true),undefined);
    const list=checklistFor(k,[...rows.reverse(),{slug:'fresh',area:'New',e:{id:'x9',name:'<test>'}}],true)!;
    assert.equal(list.other.length,1);
    const html=renderChecklist(list,k,'A & B','<img alt="">','','');
    assert.ok(html.includes('&lt;test&gt;') && !html.includes('<test>'));
    assert.equal(html.match(/<h1>/g)?.length,1);
    assert.equal(html.match(/data-card="/g)?.length,notes.length);
    assert.doesNotMatch(html,/Being checked|<table|[?&]ask=|undefined/);
    assert.ok(!html.split('</article>')[0].includes('<script'));
    for (const r of rows){
      const href=leaveLink(list,r.slug).match(/#([^"]+)"/)?.[1];
      assert.ok(href && html.includes('id="'+href+'"'));
    }
    for(const [,url] of route.sources) assert.match(url,/^https:\/\//);
    assert.match(html,[/Primer XXII/,/Geth Pulse Rifle/,/Davik’s War Suit/][i]);
  }
  assert.equal(checklistFor(control[0],[],true),undefined);
  new Function(checklistJS);
});
test('recovery shares divide unspent dollars once, keep tighter day and month limits and expire',()=>{
  const e=envelope(undefined,'2026-12',11.38);
  const amounts=['repairs','demand','upkeep','new'].map(k=>+balance(e,k as keyof typeof e.used,30,30).toFixed(3));
  assert.deepEqual(amounts,[9.31,5.586,2.793,.931]);
  assert.equal(recoveryCap(90),30);
  assert.equal(recoveryCap(15),15);
  assert.equal(recoveryCap(NaN),0);
  assert.equal(balance(e,'repairs',30,.1),.1);
  e.used.repairs=9.32;
  assert.equal(balance(envelope(e,'2026-12',20.70),'repairs',30,30),0);
  assert.equal(balance(e,'new',10,30),0);
  assert.equal(balance(envelope(e,'2027-01',0),'repairs',15,30),7.5);
  assert.equal(recoveryActive(new Date('2026-12-20'),'1'),true);
  assert.equal(recoveryActive(new Date('2026-12-20'),'0'),false);
  assert.equal(recoveryActive(new Date('2027-02-01'),'1'),false);
  assert.deepEqual(['missables','queries','translate','build'].map(k=>bucketFor(k)),['repairs','demand','upkeep','new']);
  assert.equal(bucketFor('careful',false),'new');
});
test('clicks win ties across pages, stored evidence must address all named gaps',()=>{
  const stats=trafficByGame({'a/home':[30,2,1],'a/trial':[10,2,2],'b/main':[500,1,2]});
  assert.ok(byTraffic(stats.get('a'),stats.get('b'))<0);
  const gaps=missingDeadlines([{missable:true,name:'Ring'},{missable:true,name:'Blade',lockout:'Act I'},{name:'Gem'}]);
  assert.deepEqual(gaps,['Ring']);
  assert.equal(hasDeadlineEvidence(gaps,[{text:'Take the ring before leaving.'}]),true);
  assert.equal(hasDeadlineEvidence(gaps,[{text:'There is a ring.'},{text:'Leave before dawn.'}]),false);
  assert.equal(hasDeadlineEvidence([],[]),false);
});
test('only canonical English checklists count, with weighted position and no invented ranks',()=>{
  const row=(k:string,i:number,p:number,lang='')=>({keys:['https://questcompendium.com/'+lang+'guides/'+k+'/missables/'],impressions:i,position:p,clicks:1});
  const c=scorecard([row(pilot[0],10,10),row(pilot[1],30,2),row(pilot[1],40,1,'es/'),row(control[2],20,11)],'a','b');
  assert.deepEqual(c.pilot,{clicks:2,impressions:40,position:4});
  assert.equal(c.control.impressions,20);
  assert.equal(c.pages[pilot[2]].position,null);
  assert.match(comparisonLine(c),/comparison 1 clicks, 20 impressions/);
});
