const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createHdrCapture, monitorPoint, runNative } = require('../electron/hdrCapture.cjs');
const display = { id: 4, bounds: { x:-1920, y:0, width:1920, height:1080 } };
const screen = { dipToScreenPoint: p => ({x:p.x*2,y:p.y*2}) };
test('monitor selection preserves a negative origin and display scaling',()=>{
  assert.deepEqual(monitorPoint(screen,display),{x:-1920,y:1080});
  assert.equal(monitorPoint({dipToScreenPoint:()=>({x:NaN,y:0})},display),null);
});
const windowsTest = process.platform==='win32' ? test : test.skip;
function mock() {
  const jobs=[];
  const helper=createHdrCapture({timeout:50,warn:()=>{},start:point=>{
    const proc=new EventEmitter();
    proc.terminate=async()=>{proc.killed=true};
    jobs.push({proc,point});
    return proc;
  }});
  return {jobs,helper,invoke:()=>helper.capture(screen,display)};
}
windowsTest('on-demand single frame, coalesces overlapping calls and never starts a watcher',async()=>{
  const {jobs,invoke}=mock(); assert.equal(jobs.length,0);
  const a=invoke(),b=invoke();assert.equal(jobs.length,1);
  const {proc,point}=jobs[0];
  const jpeg=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(120),Buffer.from([255,217])]);
  proc.emit('message',runNative(point,(exe,args,opts)=>{
    assert.deepEqual(args,['-1920','1080']);assert.equal(opts.windowsHide,true);
    return {status:0,stdout:jpeg};
  }));
  proc.emit('exit',0);
  assert.equal(await a,'data:image/jpeg;base64,'+jpeg.toString('base64'));assert.equal(await a,await b);
  assert.equal(jobs.length,1);
});
windowsTest('SDR, missing helper, corrupt image, timeout, quit and excessive output fall back safely',async()=>{
  for(const fault of ['sdr','missing','corrupt','timeout','quit','oversize']){
    const {jobs,invoke,helper}=mock(),shot=invoke(),{proc}=jobs[0];
    const reply=(status,len)=>proc.emit('message',runNative(jobs[0].point,()=>({status,stdout:Buffer.alloc(len)})));
    if(fault==='sdr')reply(2,0);
    if(fault==='missing')proc.emit('error',new Error('missing'));
    if(fault==='corrupt')reply(0,201);
    if(fault==='oversize')reply(0,2097153);
    if(fault==='quit')helper.stop();
    assert.equal(await shot,null);
    if(['timeout','quit'].includes(fault))assert.equal(proc.killed,true);
  }
});
