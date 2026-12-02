/**
 * DirectInput controllers read directly (owner, Dec 2 2026: "build the DirectInput controller support"). An 8BitDo in
 * D-input mode (and most non-Xbox pads) isn't an XInput controller, and a game that talks to Steam Input itself gets no
 * XInput stand-in from Steam either, so the app never saw the controller at all. hidPads.cjs reads such a controller's
 * HID input reports; this module, pure so it can be tested without one, turns them into XInput's shape (controller.cjs
 * merges it with the Xbox and PlayStation pads).
 *
 * The layout comes from the controller's own report descriptor (WebHID's device.collections): every field's place in
 * the report, its size and its range. Standard HID gamepad usages are used: the hat switch for the D-pad, X / Y for the
 * left stick, Z / Rz (or Rx / Ry) for the right, Accelerator / Brake (or Rx / Ry) for the triggers, and the Button page.
 * Which button number is which face button differs between makers: BUTTON_MAPS by vendor, else the common D-input one.
 */

const BITS = {
  up: 0x0001, down: 0x0002, left: 0x0004, right: 0x0008, start: 0x0010, back: 0x0020, ls: 0x0040, rs: 0x0080,
  lb: 0x0100, rb: 0x0200, guide: 0x0400, a: 0x1000, b: 0x2000, x: 0x4000, y: 0x8000,
};
const HAT = [BITS.up, BITS.up | BITS.right, BITS.right, BITS.down | BITS.right, BITS.down, BITS.down | BITS.left, BITS.left, BITS.up | BITS.left];

const GD = 0x01, SIM = 0x02, BUTTON = 0x09;
const U = { x: 0x30, y: 0x31, z: 0x32, rx: 0x33, ry: 0x34, rz: 0x35, hat: 0x39, accel: 0xc4, brake: 0xc5 };

/** Vendors read through XInput or sonyPads.cjs already (Microsoft, Sony), and Valve's own devices: never read here. */
const SKIP_VENDORS = new Set([0x045e, 0x054c, 0x28de]);

/**
 * Button number (1-based) -> name, by vendor id. 'lt' / 'rt' are digital triggers (pads without trigger axes);
 * 'extra' buttons (paddles and the like) are reported apart, never as a face button.
 */
const BUTTON_MAPS = {
  // 8BitDo in D-input mode: recorded on an Ultimate 2 Wireless (owner's controller, Dec 2 2026; tests/hidPads.test.ts).
  // 3 and 6 are unused; LT / RT are also axes (Brake / Accelerator); a back paddle came as 18 (an extra button).
  0x2dc8: { 1: 'a', 2: 'b', 4: 'x', 5: 'y', 7: 'lb', 8: 'rb', 9: 'lt', 10: 'rt', 11: 'back', 12: 'start', 13: 'guide', 14: 'ls', 15: 'rs' },
};
/**
 * The Quest Compendium button by default, by maker (owner, Dec 2 2026: "the top right clicky button ... 8bitdo calls it
 * R4 ... maybe that could be the default QC button"): the 8BitDo Ultimate 2's R4 is button 18 in D-input mode. A button
 * the player picks in Settings ("Press the button you want to use") replaces it.
 */
const QC_DEFAULT = { 0x2dc8: 18 };
// The common D-input layout (Logitech and most generic pads): 1 X, 2 A, 3 B, 4 Y, 5 LB, 6 RB, 7 LT, 8 RT, 9 Back,
// 10 Start, 11 L3, 12 R3, 13 Home.
const GENERIC = { 1: 'x', 2: 'a', 3: 'b', 4: 'y', 5: 'lb', 6: 'rb', 7: 'lt', 8: 'rt', 9: 'back', 10: 'start', 11: 'ls', 12: 'rs', 13: 'guide' };

const isGamepadCollection = (c) => c && c.usagePage === GD && (c.usage === 0x04 || c.usage === 0x05);
const isDinputPad = (vendorId, collections) => !SKIP_VENDORS.has(Number(vendorId)) && (collections || []).some(isGamepadCollection);

/** A usage as WebHID gives it: (page << 16) | id. */
const pageOf = (u) => Math.floor(u / 0x10000);
const idOf = (u) => u & 0xffff;

/**
 * The fields of each input report, from the descriptor: { [reportId]: [{ page, usage, bit, size, min, max, nullOk }] }
 * (button fields come one per button). Only the gamepad's own collection(s).
 */
function layoutFrom(collections) {
  const out = {};
  const walk = (c) => {
    for (const r of c.inputReports || []) {
      let bit = 0;
      const fields = out[r.reportId] || (out[r.reportId] = []);
      for (const it of r.items || []) {
        const size = Number(it.reportSize) || 0, count = Number(it.reportCount) || 0;
        if (it.isConstant || !size || !count) { bit += size * count; continue; }
        const usages = it.isRange
          ? Array.from({ length: Math.max(0, it.usageMaximum - it.usageMinimum + 1) }, (_, i) => it.usageMinimum + i)
          : Array.isArray(it.usages) ? it.usages : [];
        for (let i = 0; i < count; i++) {
          const u = usages[Math.min(i, usages.length - 1)];
          if (u !== undefined) {
            // Signed when the range goes below zero (two's complement in `size` bits).
            fields.push({ page: pageOf(u), usage: idOf(u), bit: bit + i * size, size, min: Number(it.logicalMinimum) || 0, max: Number(it.logicalMaximum) || 0, nullOk: !!it.hasNull });
          }
        }
        bit += size * count;
      }
    }
    for (const k of c.children || []) walk(k);
  };
  for (const c of (collections || []).filter(isGamepadCollection)) walk(c);
  return out;
}

function readBits(data, bit, size) {
  let v = 0;
  for (let i = 0; i < size; i++) {
    const b = bit + i;
    const byte = data[b >> 3];
    if (byte === undefined) return null;
    if ((byte >> (b & 7)) & 1) v |= 1 << i;
  }
  return v >>> 0;
}
const signed = (v, size, min) => (min < 0 && v >= 2 ** (size - 1) ? v - 2 ** size : v);

/** A field's value scaled to -1..1 (sticks) or 0..1 (triggers), from its logical range. */
const unit = (f, v) => (f.max > f.min ? (v - f.min) / (f.max - f.min) : 0);
const stick = (f, v, flip) => {
  const n = Math.max(-32768, Math.min(32767, Math.round((unit(f, v) * 2 - 1) * 32767)));
  return flip ? Math.max(-32768, Math.min(32767, -n)) || 0 : n;
};

/**
 * One input report to an XInput-like state ({ wButtons, sThumbLX, sThumbLY, sThumbRX, sThumbRY, bLeftTrigger,
 * bRightTrigger, extra }), or null when the report isn't one of the controller's input reports.
 * `extra`: the numbers of pressed buttons the map doesn't name (a paddle, say).
 */
function parseHid(layout, vendorId, reportId, data) {
  const fields = layout && layout[reportId];
  if (!fields || !fields.length || !data) return null;
  // Too short for the fields read here (a different report under the same id): not this controller's input.
  const need = Math.max(0, ...fields.filter((f) => f.page === GD || f.page === SIM || f.page === BUTTON).map((f) => f.bit + f.size));
  if (data.length * 8 < need) return null;
  const map = BUTTON_MAPS[Number(vendorId)] || GENERIC;
  const get = (page, usage) => fields.find((f) => f.page === page && f.usage === usage);
  const val = (f) => { if (!f) return null; const v = readBits(data, f.bit, f.size); return v === null ? null : signed(v, f.size, f.min); };
  const has = (u) => !!get(GD, u);
  // The right stick: Z / Rz on most D-input pads; Rx / Ry otherwise. Triggers: Accelerator / Brake, else whichever pair
  // isn't the right stick.
  const rightZ = has(U.z) && has(U.rz);
  const rsX = rightZ ? get(GD, U.z) : get(GD, U.rx), rsY = rightZ ? get(GD, U.rz) : get(GD, U.ry);
  let ltF = get(SIM, U.brake), rtF = get(SIM, U.accel);
  if (!ltF && !rtF && rightZ && has(U.rx) && has(U.ry)) { ltF = get(GD, U.rx); rtF = get(GD, U.ry); }
  const state = { wButtons: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0, bLeftTrigger: 0, bRightTrigger: 0, extra: [] };
  const lx = get(GD, U.x), ly = get(GD, U.y);
  if (lx) state.sThumbLX = stick(lx, val(lx), false);
  if (ly) state.sThumbLY = stick(ly, val(ly), true);
  if (rsX) state.sThumbRX = stick(rsX, val(rsX), false);
  if (rsY) state.sThumbRY = stick(rsY, val(rsY), true);
  const trig = (f) => (f ? Math.max(0, Math.min(255, Math.round(unit(f, val(f)) * 255))) : 0);
  state.bLeftTrigger = trig(ltF);
  state.bRightTrigger = trig(rtF);
  const hat = get(GD, U.hat);
  if (hat) {
    const v = val(hat);
    const i = v === null ? -1 : v - hat.min;
    if (i >= 0 && i < 8 && v <= hat.max) state.wButtons |= HAT[i];
  }
  for (const f of fields) {
    if (f.page !== BUTTON || f.size !== 1 || !val(f)) continue;
    const name = map[f.usage];
    if (name === 'lt') state.bLeftTrigger = 255;
    else if (name === 'rt') state.bRightTrigger = 255;
    else if (name && BITS[name]) state.wButtons |= BITS[name];
    else state.extra.push(f.usage);
  }
  return state;
}

module.exports = { layoutFrom, parseHid, isDinputPad, BUTTON_MAPS, GENERIC, BITS, SKIP_VENDORS, QC_DEFAULT };
