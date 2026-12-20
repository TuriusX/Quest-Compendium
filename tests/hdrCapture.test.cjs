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
  const jobs=[],warnings=[];
  const helper=createHdrCapture({timeout:50,backupTimeout:50,warn:r=>warnings.push(r),start:(point,mode)=>{
    const proc=new EventEmitter();
    proc.terminate=async()=>{proc.killed=true};
    jobs.push({proc,point,mode});
    return proc;
  }});
  return {jobs,helper,warnings,invoke:signal=>helper.capture(screen,display,signal)};
}
const jpeg=Buffer.concat([Buffer.from([255,216]),Buffer.alloc(120),Buffer.from([255,217])]);
const image='data:image/jpeg;base64,'+jpeg.toString('base64');
test('HDR initialization can exceed 490 ms, with bounded output and a shorter GDI backup',()=>{
  for (const mode of ['hdr','gdi']) {
    const result=runNative({x:-1920,y:1080},(exe,args,opts)=>{
      assert.equal(opts.windowsHide,true);
      assert.equal(opts.maxBuffer,2097152);
      assert.equal(require('node:path').basename(exe),mode==='hdr'?'HdrCapture.exe':'PrecisionRing.exe');
      assert.deepEqual(args,mode==='hdr'?['-1920','1080']:['snapshot','-1920','1080']);
      assert.ok(mode==='hdr'?opts.timeout>=1000&&opts.timeout<=1300:opts.timeout<=500);
      return {status:0,stdout:jpeg};
    },mode);
    assert.deepEqual(result,{image,mode});
  }
});
windowsTest('on-demand single frame, coalesces overlapping calls and never starts a watcher',async()=>{
  const {jobs,invoke}=mock(); assert.equal(jobs.length,0);
  const a=invoke(),b=invoke();assert.equal(jobs.length,1);
  const {proc,point}=jobs[0];
  proc.emit('message',runNative(point,(exe,args,opts)=>{
    assert.deepEqual(args,['-1920','1080']);assert.equal(opts.windowsHide,true);
    return {status:0,stdout:jpeg};
  }));
  proc.emit('exit',0);
  assert.deepEqual(await a,{image,mode:'hdr'});assert.equal(await a,await b);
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
    assert.equal(jobs.length,['sdr','quit'].includes(fault)?1:2);
    if(['timeout','quit'].includes(fault))assert.equal(proc.killed,true);
  }
});
windowsTest('a timed-out HDR request uses the live marker pixel source exactly once',async()=>{
  const {jobs,invoke,warnings}=mock(),shot=invoke();
  jobs[0].proc.emit('message',runNative(jobs[0].point,()=>({error:{code:'ETIMEDOUT'}})));
  await Promise.resolve();
  assert.deepEqual(jobs.map(j=>j.mode),['hdr','gdi']);
  assert.deepEqual(jobs[0].point,jobs[1].point);
  jobs[0].proc.emit('exit',1);
  jobs[1].proc.emit('message',{image,mode:'gdi'});
  assert.deepEqual(await shot,{image,mode:'gdi'});
  assert.deepEqual(warnings,['hdr-timeout']);
});
windowsTest('an expired panel snapshot cannot launch a backup or return late pixels',async()=>{
  const deadline=new AbortController();
  const {jobs,invoke}=mock(),shot=invoke(deadline.signal);
  deadline.abort();
  jobs[0].proc.emit('message',{image,mode:'hdr'});
  assert.equal(await shot,null);
  assert.ok(jobs[0].proc.killed);
  assert.equal(jobs.length,1);
});
