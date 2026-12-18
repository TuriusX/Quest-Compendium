const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(require.resolve('../electron/answerCard.html'),'utf8');
const body = html.slice(html.indexOf('const Glass ='),html.indexOf('  Glass.init();'));
const callbacks = new Map();
let serial = 0, time = 0, draws = 0;
const schedule = f => { callbacks.set(++serial,f); return serial; };
const cancel = n => callbacks.delete(n);
const gl = new Proxy({drawArrays(){ draws++; }}, {get: (o,k) => o[k] || (() => true)});
const canvas = {getContext:()=>gl,addEventListener(){}};
const glass = require('node:vm').runInNewContext(body+'; Glass.init(); Glass;', {
  $:()=>canvas, O:{}, S:{}, window:{devicePixelRatio:1}, performance:{now:()=>time},
  setTimeout:schedule, clearTimeout:cancel, requestAnimationFrame:schedule, cancelAnimationFrame:cancel,
});
function advance(n) {
  for(let i=0;i<n;i++){
    time+=100;
    const fs=[...callbacks.values()];
    callbacks.clear();
    for(const f of fs) f();
  }
}
glass.run(true);
assert.equal(draws,1);
advance(50);
assert.equal(draws,1,'idle glass keeps its last frame');
glass.talk('listen');
glass.level(.8);
advance(6);
assert.ok(draws>6);
glass.talk('');
advance(100);
assert.equal(callbacks.size,0,'settles after voice');
glass.hover(true);
advance(3);
assert.equal(callbacks.size,1);
advance(100);
assert.equal(callbacks.size,0,'a parked pointer does not run at monitor refresh');
const held = draws;
advance(10);
assert.equal(draws,held);
glass.run(true);
assert.equal(draws,held+1,'settings changes redraw the resting orb');
glass.hover(false);
advance(70);
assert.equal(callbacks.size,0);
glass.pulse(true);
advance(4);
assert.equal(callbacks.size,1);
glass.run(false);
assert.equal(callbacks.size,0);
console.log('Glass orb wakes on hover, speech and unread answers, stops drawing at rest.');
