/**
 * DirectInput controllers (an 8BitDo in D-input mode, most non-Xbox pads), read directly (owner, Dec 2 2026). Windows'
 * XInput doesn't see them, and Steam gives no XInput stand-in to a game that talks to Steam Input itself, so the app
 * never saw the controller: the quick menu opened by its button couldn't be used with the stick or closed with B.
 *
 * As with PlayStation controllers (sonyPads.cjs), a hidden window reads the controllers' HID input reports (Chromium's
 * WebHID, built in) in its own session, which may open game controllers only (not Xbox or Sony ones, read elsewhere, nor
 * Valve's). The page sends each controller's report layout once and then its reports; hidPadParse.cjs turns them into
 * XInput's shape, and controller.cjs merges them with the other pads. No focus needed.
 */
const { BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const { layoutFrom, parseHid, SKIP_VENDORS, PADDLE_VENDORS } = require('./hidPadParse.cjs');

const STALE_MS = 1500; // nothing from a controller this long: gone (D-input pads may report only on change)

function createHidPads() {
  const pads = new Map(); // key -> { vendorId, layout, state, at }
  let win = null;
  let onKind = null;
  let onExtra = null;
  const ses = session.fromPartition('qc-hid-pads');
  ses.setPermissionCheckHandler((wc, permission) => permission === 'hid');
  // Any HID device but Microsoft's, Sony's and Valve's; the page itself opens only game controllers (Chromium never
  // lets a page open keyboards or mice).
  ses.setDevicePermissionHandler((d) => d.deviceType === 'hid' && !SKIP_VENDORS.has(Number(d.device && d.device.vendorId)));
  ses.on('select-hid-device', (event, details, callback) => { event.preventDefault(); callback(''); });

  ipcMain.on('hid-pad-layout', (event, p) => {
    if (!win || event.sender !== win.webContents || !p) return;
    const layout = layoutFrom(p.collections);
    pads.set(String(p.key), { vendorId: Number(p.vendorId), layout, state: null, at: 0, extra: [] });
    console.log(`[hid-pads] reading ${String(p.name || '').slice(0, 60)} (${Number(p.vendorId).toString(16)}:${Number(p.productId).toString(16)}), reports ${Object.keys(layout).join(',') || 'none'}`);
  });
  ipcMain.on('hid-pad-report', (event, r) => {
    if (!win || event.sender !== win.webContents || !r) return;
    const p = pads.get(String(r.key));
    if (!p) return;
    const state = parseHid(p.layout, p.vendorId, Number(r.reportId), r.data instanceof Uint8Array ? r.data : Uint8Array.from(r.data || []));
    if (!state) return;
    const first = !p.state;
    // Extra buttons (a paddle the map doesn't name): told when one goes down.
    const pressedNow = state.extra.filter((n) => !p.extra.includes(n));
    p.state = state;
    p.extra = state.extra;
    p.at = Date.now();
    if (first && onKind) onKind('dinput');
    if (pressedNow.length && onExtra) for (const n of pressedNow) onExtra(n, String(r.key));
  });
  ipcMain.on('hid-pad-gone', (event, key) => {
    if (win && event.sender === win.webContents) pads.delete(String(key));
  });
  ipcMain.on('hid-pad-log', (event, msg) => {
    if (win && event.sender === win.webContents) console.log('[hid-pads]', String(msg).slice(0, 200));
  });

  function start() {
    if (win && !win.isDestroyed()) return;
    win = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true,
      webPreferences: { partition: 'qc-hid-pads', preload: path.join(__dirname, 'hidPadsPreload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    win.loadFile(path.join(__dirname, 'hidPads.html'));
    win.on('closed', () => { win = null; });
  }

  return {
    start,
    /** The D-input controllers' states now (each like XInput's XINPUT_GAMEPAD). Some only report on a change, so a
     * controller at rest stays in the list while it's connected (the page says when one goes). */
    states() {
      const out = [];
      for (const p of pads.values()) if (p.state) out.push(p.state);
      return out;
    },
    connected: () => [...pads.values()].some((p) => p.state),
    /** A back paddle held now (makers whose extra buttons are paddles): the Quest Compendium button, like its key. */
    paddleDown: () => [...pads.values()].some((p) => PADDLE_VENDORS.has(p.vendorId) && p.extra && p.extra.length > 0),
    gone(key) { pads.delete(String(key)); },
    onKind(cb) { onKind = cb; },
    /** A button the layout doesn't name went down (button number, controller key). */
    onExtra(cb) { onExtra = cb; },
    _pads: pads,
  };
}

module.exports = { createHidPads, STALE_MS };
