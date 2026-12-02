// The Quest Compendium button card's setup for the controller seen (src/utils/qcButtonSetup.ts; Dec 2 2026).
//   npx tsx tests/qcButtonSetup.test.ts
import assert from 'node:assert/strict';
import { setupFor, SETUP_STEPS, type SeenController } from '../src/utils/qcButtonSetup';

let passed = 0;
const t = (name: string, fn: () => void) => { fn(); passed++; };
const pad = (o: Partial<SeenController>): SeenController => ({ name: 'Pad', vendorId: 0x1234, productId: 1, sending: true, readHere: true, qcButton: 0, ...o });

t("the owner's 8BitDo in D-input mode: ready, R4", () => {
  const s = setupFor({ hid: [pad({ name: '8BitDo Ultimate 2 Wireless Controller for PC', vendorId: 0x2dc8, productId: 0x6012, qcButton: 18 })], xinput: 0, playstation: false });
  assert.deepEqual([s.kind, s.mode, s.ready], ['8bitdo-dinput', 'dinput', true]);
});

t('the same 8BitDo in X-input mode (Windows lists its Xbox-style copy): switch to D-input', () => {
  const s = setupFor({ hid: [pad({ name: '8BitDo Ultimate 2 Wireless Controller for PC', vendorId: 0x2dc8, productId: 0x310b, readHere: false, sending: false, xinput: true })], xinput: 1, playstation: false });
  assert.deepEqual([s.kind, s.mode, s.ready], ['8bitdo-xinput', 'xinput', false]);
});

t('a GameSir: its own app', () => {
  assert.equal(setupFor({ hid: [pad({ name: 'GameSir G7 Pro', vendorId: 0x3537, readHere: false, xinput: true })], xinput: 1, playstation: false }).kind, 'gamesir');
});

t('an Xbox Elite Series 2: Xbox Accessories; an Elite Series 1 or a plain Xbox pad: Steam Input', () => {
  assert.equal(setupFor({ hid: [pad({ name: 'Xbox Elite Wireless Controller Series 2', vendorId: 0x045e, readHere: false })], xinput: 1, playstation: false }).kind, 'elite2');
  assert.equal(setupFor({ hid: [pad({ name: 'Xbox Elite Wireless Controller', vendorId: 0x045e, readHere: false })], xinput: 1, playstation: false }).kind, 'steam');
  assert.equal(setupFor({ hid: [], xinput: 1, playstation: false }).kind, 'steam');
});

t('a DualSense Edge: Steam Input, as PlayStation', () => {
  const s = setupFor({ hid: [pad({ name: 'DualSense Edge Wireless Controller', vendorId: 0x054c, productId: 0x0df2, readHere: false })], xinput: 0, playstation: true });
  assert.deepEqual([s.kind, s.mode], ['steam', 'playstation']);
});

t('any other controller read directly: press the button you want', () => {
  assert.equal(setupFor({ hid: [pad({ name: 'Some D-input pad' })], xinput: 0, playstation: false }).kind, 'dinput');
});

t('nothing seen: connect it; every setup has its steps', () => {
  assert.equal(setupFor({ hid: [], xinput: 0, playstation: false }).kind, 'none');
  assert.equal(setupFor(null).kind, 'none');
  for (const n of Object.values(SETUP_STEPS)) assert.ok(n >= 1);
});

console.log(`qcButtonSetup: ${passed} passed`);
