import {test} from 'node:test';
import assert from 'node:assert/strict';
import {period,publicSource,excerpt,inspect,label,verdict,timings,allowance} from '../scripts/pipeline/weeklyQuality';
test('Saturday uses seven closed days in Chicago including both DST changes',()=>{
  const p=period(Date.parse('2026-12-19T19:00:00Z'));
  assert.equal(p.id,'2026-12-19');
  assert.equal(p.dates[0],'2026-12-12');
  assert.equal(p.dates[6],'2026-12-18');
  assert.equal(p.start,Date.parse('2026-12-12T06:00:00Z'));
  assert.equal(period(p.end+86400000).id,p.id);
  for(const [date,hours] of [['2026-03-14',167],['2026-11-07',169]] as const){
    const w=period(Date.parse(date+'T18:00:00Z'));
    assert.equal((w.end-w.start)/3600000,hours);
  }
});
test('source reads strip tracking, ignore unknown domains and require item text',()=>{
  assert.equal(publicSource('https://bg3.wiki/wiki/Boots?q=me#id'),'https://bg3.wiki/wiki/Boots');
  assert.equal(publicSource('https://example.org/abc'),'');
  assert.equal(publicSource('http://bg3.wiki/wiki/Boots'),'');
  assert.equal(excerpt('<script>Key</script><p>other</p>','Key'),'');
  assert.equal(label('Hi @everyone'),'');
  assert.equal(label('https://example.com'),'');
  assert.equal(label("Hellrider’s Pride"),"Hellrider’s Pride");
});
test('pickup sensitivity, disputed records and hidden pictures',()=>{
  const e={type:'tip',name:'Collect the Underpass Key from the shelves',fields:{why:'Opens the gate'},sources:['gamespew.com']};
  const r={name:'Underpass Key',type:'item',id:'key'};
  assert.equal(inspect('Game',[e],[],new Map(),true)[0].issue,'no matching item record');
  assert.equal(inspect('Game',[e],[r],new Map(),true)[0].issue,'no local picture');
  assert.equal(inspect('Game',[e],[r],new Map([['key',{picHidden:true}]]),true).length,0);
  assert.equal(inspect('Game',[e],[{...r,status:'disputed'}],new Map(),true).length,0);
});
test('ignore unsupported model text, bound costs and omit diagnostic text',()=>{
  const evidence='The switch opens the drawbridge.';
  const answer=JSON.stringify({result:'supports',topic:'effect',evidence});
  assert.equal(verdict(answer,evidence).result,'supports');
  assert.equal(verdict(answer,'nothing').result,'unclear');
  assert.equal(allowance('short'),true);
  assert.equal(allowance('x'.repeat(9000)),false);
  assert.deepEqual(timings(['[chat-search] mode=auto allowed=true asked=true searches=0 model=test build=100ms answer=45000ms',
    '[usage] chat test in=10 out=12 ≈ $0.0900 (+$0.014 search)','other message']),
    {slow:1,missing:1,expensive:1,answered:1,calls:1});
});
