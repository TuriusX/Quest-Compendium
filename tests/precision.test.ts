import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {scope,parseSpot,instruction} from '../src/utils/precision';
import {visiblePart} from '../answerStream';
for(const q of ['How do I get through these ruins?', 'Which weapon should I equip?', 'Where is the lever?', 'Which enemy should I attack first?', '¿Dónde está?', 'どのレバー？','Which dialogue option?'])assert.equal(scope(q),1);
for(const q of ['What should I do next?', 'What is the best build?', 'Where am I?', 'How do I level up?', 'Where do I go next?', 'Explain the lore', ''])assert.equal(scope(q),0);
assert.equal(scope('Which symbols in what order?'),3);
assert.ok(instruction(3).length<490);
const block='<qc-spot>["still",[374,825,"Pull lever"]]</qc-spot>',full='Go left.\n'+block;
assert.deepEqual(parseSpot(full,1),{text:'Go left.',precision:{still:true,targets:[{x:.825,y:.374,label:'Pull lever'}]}});
for(let i=0;i<full.length;i++) assert.ok(!visiblePart(full.slice(0,i)).includes('<'));
assert.equal(parseSpot(full,0).precision,undefined);
for(const bad of [block+block,block.replace('825','9999'),block.replace('374','null'),block.replace('still','fast'),block.replace('Pull lever','<x>'),block.slice(0,-3)]){
 const r=parseSpot('Hello\n'+bad,1);assert.equal(r.precision,undefined);assert.equal(r.text,'Hello');
}
const multi='Puzzle<qc-spot>["still",[344,233,"A"],[120,344,"B"]]</qc-spot>';
assert.equal(parseSpot(multi,1).precision,undefined);
assert.equal(parseSpot(multi,3).precision?.targets.length,2);
assert.equal(parseSpot(multi,3).precision?.still,false);
assert.equal(parseSpot(multi.replace('120,344','340,230'),3).precision,undefined);

// Exercise the actual renderer-to-main bridge. Previously it stripped every marker.
let bridge:any, delivered:any;
runInNewContext(readFileSync('electron/preload.cjs','utf8'),{
  require:()=>({
    contextBridge:{exposeInMainWorld:(name:string,api:any)=>{if(name==='electronAPI')bridge=api}},
    ipcRenderer:{sendSync:()=>false,send:(name:string,data:any)=>{if(name==='answer-arrived')delivered=data}}
  })
});
function through(p:any){
  bridge.answerArrived({id:'trial',picture:{url:'data:image/jpeg;base64,abcd',wide:true,...p}});
  return JSON.parse(JSON.stringify(delivered.picture));
}
for(const raw of [full,full.replace('still','scene'),multi]){
  const p=parseSpot(raw,3).precision!;
  const out=through(p);
  assert.deepEqual(out.targets,p.targets);
  assert.equal(out.still,p.still);
}
const candidate=parseSpot(full,1).precision!;
for(const patch of [{url:'https://example.com/game.jpg'},{video:true},{wide:false},{targets:[null]}, {targets:[{x:NaN,y:.4,label:'Rock'}]},{targets:Array(4).fill(candidate.targets[0])}]){
  assert.equal(through({...candidate,...patch}).targets,undefined);
}
assert.equal(through({...candidate,targets:[...candidate.targets,...candidate.targets]}).still,false);
assert.equal(scope('Show me which rock the Amulet of Sylvanus is under.'),1);
for (const q of ['Mark it on my screen','Can you mark that rock?', 'Please put a marker on my screen',
  'Highlight the correct rock', 'Circle the boulder', 'Pinpoint it', 'Mark on screen', 'Place an arrow here',
  'Marca la roca', 'Marque a pedra', 'Markiere den Stein', 'Entoure le rocher', 'Отметь камень', '印を付けて', '표시해 줘', '标出石头']) assert.equal(scope(q),1,q);
for (const q of ['Mark this as done','Mark it found','Show me a walkthrough','Where is it? No markers',
  'Where is it? Don’t mark it', 'How do I earn marks?']) assert.equal(scope(q),0,q);
assert.equal(scope('Repeat','where'),1);
assert.equal(scope('Mark the levers in order'),3);
for(const q of ['What option should I choose?', 'How do I sort this inventory?', 'Zoom in on the lock', 'What key do I press?'])assert.equal(scope(q),1,q);
for(const q of ['Where? No arrows', 'Which path? Don’t draw anything', '¿Dónde? Sin marcadores', 'どこ？マーカーなし', 'Onde? Não marque'])assert.equal(scope(q,'where'),0,q);
assert.match(instruction(1),/Never infer hidden contents/);
assert.ok(instruction(1).length<410);
console.log('Precision gating, language, streaming, limits, coordinate safety and refusal cases passed.');
