// D-input controllers read directly (electron/hidPadParse.cjs; owner, Dec 2 2026). The layout and reports are the
// owner's own 8BitDo Ultimate 2 Wireless in D-input mode, recorded one button at a time (tests/hidPads.8bitdo.json).
//   npx tsx tests/hidPads.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { layoutFrom, parseHid, isDinputPad, BITS } = require('../electron/hidPadParse.cjs');

const rec = JSON.parse(fs.readFileSync(new URL('./hidPads.8bitdo.json', import.meta.url), 'utf8'));
const layout = layoutFrom(rec.collections);
const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((x) => parseInt(x, 16)));
const parse = (name: string) => parseHid(layout, rec.vendorId, 1, bytes(rec.reports[name]));
let passed = 0;
const t = (name: string, fn: () => void) => { fn(); passed++; };

t('the 8BitDo is a D-input pad; Xbox, Sony and Valve devices are not read here', () => {
  assert.equal(isDinputPad(rec.vendorId, rec.collections), true);
  assert.equal(isDinputPad(0x045e, rec.collections), false);
  assert.equal(isDinputPad(0x054c, rec.collections), false);
  assert.equal(isDinputPad(0x28de, rec.collections), false);
  assert.equal(isDinputPad(rec.vendorId, [{ usagePage: 1, usage: 6 }]), false); // a keyboard
});

t('at rest: no buttons, sticks centred, triggers up', () => {
  const s = parse('rest');
  assert.equal(s.wButtons, 0);
  for (const k of ['sThumbLX', 'sThumbLY', 'sThumbRX', 'sThumbRY']) assert.ok(Math.abs(s[k]) < 1000, `${k} ${s[k]}`);
  assert.equal(s.bLeftTrigger, 0);
  assert.equal(s.bRightTrigger, 0);
  assert.deepEqual(s.extra, []);
});

t('each face button, bumper and middle button is the one asked for, alone', () => {
  for (const name of ['a', 'b', 'x', 'y', 'lb', 'rb', 'back', 'start', 'ls', 'rs']) {
    assert.equal(parse(name).wButtons, BITS[name], name);
  }
  assert.equal(parse('home').wButtons, BITS.guide);
});

t('the triggers: LT and RT fully pressed, the other up', () => {
  const lt = parse('lt'), rt = parse('rt');
  assert.equal(lt.bLeftTrigger, 255);
  assert.equal(lt.bRightTrigger, 0);
  assert.equal(rt.bRightTrigger, 255);
  assert.equal(rt.bLeftTrigger, 0);
  assert.equal(lt.wButtons, 0);
});

t('the D-pad', () => {
  assert.equal(parse('up').wButtons, BITS.up);
  assert.equal(parse('right').wButtons, BITS.right);
  assert.equal(parse('down').wButtons, BITS.down);
  assert.equal(parse('left').wButtons, BITS.left);
});

t('the sticks: up is positive Y, right is positive X (as XInput)', () => {
  assert.ok(parse('lsup').sThumbLY > 30000);
  assert.ok(parse('lsright').sThumbLX > 30000);
  assert.ok(parse('rsup').sThumbRY > 30000);
  assert.ok(parse('rsright').sThumbRX > 30000);
  assert.ok(Math.abs(parse('lsup').sThumbRY) < 1000, 'the right stick stays put while the left moves');
});

t('the back paddle is an extra button, never a face button', () => {
  const s = parse('paddle');
  assert.equal(s.wButtons, 0);
  assert.deepEqual(s.extra, [18]);
});

t('a report the controller has no layout for, or a short one, is ignored', () => {
  assert.equal(parseHid(layout, rec.vendorId, 7, bytes(rec.reports.rest)), null);
  const s = parseHid(layout, rec.vendorId, 1, new Uint8Array(3));
  assert.ok(s === null || s.wButtons === 0);
});

t('an unknown maker gets the common D-input buttons (2 = A, 1 = X)', () => {
  const r = bytes(rec.reports.a); // button 1 down
  assert.equal(parseHid(layout, 0x1234, 1, r).wButtons, BITS.x);
});

console.log(`hidPads: ${passed} passed`);
