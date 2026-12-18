/**
 * The quick menu over the game (controller mode; owner, Nov 17 2026: wheel first).
 *
 * The open combo (hold L3 + R3 by default) always opens this ring, over the game or the panel; it never shows or
 * hides the panel itself. Asking items (Help me here, Screenshot and ask, Speak, a quick question from its list) run
 * with the game in front, and their answer goes on the answer card (answerCard.cjs), never taking focus. Only the
 * panel's own items (Open the panel, Open this answer, Type, Switch game) bring the panel in. While the ring is up it
 * holds focus, so the game doesn't react to the sticks or A; focus goes back once every button is let go.
 *
 * The page (wheel.html) draws the ring and the quick questions list; either stick or the d-pad points
 * (ringPoint.js). This module owns the window, the focus and the controller input while it's open.
 *
 * The fan (owner, Nov 19 2026: "the radial wheel flares out from the orb in whatever corner of the screen it is on
 * inward"): with the orb on, show() gets `how.fan` (the hub on screen, the corner, the card size's scale) and the menu
 * opens as a quarter circle from the orb toward the screen's centre (fanLayout.cjs), the middle of the game kept clear.
 * Its window covers only that corner and is click-through except over the fan's parts (hit-tested here every 40 ms
 * against what the page reports, as the card does: answerCard.cjs). Opened by resting the mouse on the orb or from its
 * menu (how.mode 'mouse'), it never takes focus (the game keeps the keyboard; Esc closes it while it's up) and it closes
 * once the mouse has left the fan for a moment. Each fan's window is closed when it goes and a fresh one made for the
 * next (a window hidden and shown again loses the button-down of later clicks: answerCard.cjs found the same).
 *   Opening never picks anything (owner, Nov 19 2026: "I just don't want to click those shortcuts and it start asking
 * questions to the app again"): only a click, A / Enter / a number on a pointed item, or letting go of the shortcut's
 * keys while pointing at one (fanLayout.cjs releasePicks) does.
 */
const { BrowserWindow, ipcMain, screen, globalShortcut } = require('electron');
const path = require('path');
const fanMath = require('./fanLayout.cjs');

const FAN_LEAVE_MS = 250; // the mouse away from the fan this long (opened by the mouse): it closes (owner, Nov 20 2026: quickly; was 650)
const FAN_MENU_GRACE_MS = 1500; // opened from the orb's menu: the mouse has this long to reach it first
// The mouse still resting on the orb this long after the fan opened: its outer ring opens too (owner, Nov 20 2026:
// "hovering a bit longer opens the second level", in place of the More button). Nov 21 2026: half a second later.
const OUTER_REST_MS = 950;

/**
 * @param {{ focusHelper: object, display: () => Electron.Display, whenReleased: () => Promise<void>,
 *   onChoose: (key: string) => void, onTalk: (state: 'start'|'end'|'cancel') => void }} opts
 */
function createWheel(opts) {
  let win = null;
  let ready = false;
  let previous = null; // the window that had focus (the game), given back on close
  let items = []; // [{ key, label }] from the app (localized)
  let strings = {}; // { title, listening, select, close, ask, cancel }
  let queue = [];
  // Seen in the player's own screenshots and recordings (owner, Nov 24 2026: Settings' "Show the overlay in screenshots
  // and recordings"); always kept out of the app's own screenshots for the AI (hideForCapture).
  let recordable = false;
  let captureHidden = false;

  const send = (channel, payload) => {
    if (!win || win.isDestroyed()) return;
    if (!ready) queue.push([channel, payload]);
    else win.webContents.send(channel, payload);
  };

  function ensure() {
    if (win && !win.isDestroyed()) return win;
    ready = false;
    win = new BrowserWindow({
      width: 560,
      height: 560,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      // Never throttled: a fan shown without focus otherwise left its highlight half-drawn (found testing, Nov 19 2026).
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'wheelPreload.cjs') },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    // Never in the app's own screenshots (the AI sees the game, not the menu: hideForCapture); in the player's own only
    // with the setting on.
    win.setContentProtection(!recordable || captureHidden);
    win.webContents.once('did-finish-load', () => {
      ready = true;
      for (const [c, p] of queue) win.webContents.send(c, p);
      queue = [];
    });
    win.loadFile(path.join(__dirname, 'wheel.html'));
    win.on('focus', () => { if (open && reader) opts.onReaderFocus?.(true); });
    win.on('blur', () => { if (reader) opts.onReaderFocus?.(false); });
    win.on('closed', () => {
      win = null;
      ready = false;
    });
    return win;
  }

  let open = false;
  let reader = false;
  let focused = false; // the menu took focus from the game when it opened (the controller and keyboard ways)
  // Keyboard and mouse (owner, Nov 18 2026): the mouse points from where the cursor was when the menu opened, as an
  // offset, so a game that hides the cursor or holds it in the middle of the screen doesn't matter. Read here (not
  // from the page's mouse events) so it works wherever the cursor is, even off the menu's window.
  let aimTimer = null;
  function startAim() {
    stopAim();
    const from = screen.getCursorScreenPoint();
    let last = '';
    aimTimer = setInterval(() => {
      if (!open) return stopAim();
      const p = screen.getCursorScreenPoint();
      const v = `${p.x - from.x},${p.y - from.y}`;
      if (v === last) return;
      last = v;
      send('wheel-input', { type: 'aim', dx: p.x - from.x, dy: p.y - from.y });
    }, 16);
  }
  function stopAim() {
    if (aimTimer) clearInterval(aimTimer);
    aimTimer = null;
  }

  // The fan (owner, Nov 19 2026): its layout and window while it's up, the page's parts the mouse may reach, the item
  // the mouse is over, and when the mouse was last on it.
  let fan = null; // { L, hub (window coordinates), mode }
  let fanHits = [];
  let fanWatch = null;
  let fanOver = -2;
  let fanSeenAt = 0;
  let fanMouseIn = null;
  let escOn = false;
  let restFrom = 0; // since when the mouse has rested on the orb with the fan up (0: not there)
  let outerAsked = false; // the outer ring has been opened by resting (once per opening)
  // Voice picked here (owner, Nov 20 2026): the menu stays up listening until the app says the player stopped talking
  // (voiceDone) or it's ended (A / a click) or cancelled (B / Esc / closing it).
  let talking = false;

  function fanMouse(on) {
    if (!win || win.isDestroyed() || fanMouseIn === on) return;
    fanMouseIn = on;
    win.setIgnoreMouseEvents(!on);
  }
  function startFanWatch() {
    stopFanWatch();
    fanWatch = setInterval(() => {
      if (!open || !fan || !win || win.isDestroyed()) return stopFanWatch();
      const p = screen.getCursorScreenPoint();
      const b = win.getBounds();
      const x = p.x - b.x, y = p.y - b.y;
      const hit = fanHits.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
      fanMouse(!!hit);
      // (-3: the More button, which opens the outer ring when clicked)
      const i = hit && hit.id === 'item' ? hit.i : hit && hit.id === 'more' ? -3 : -1;
      if (i !== fanOver) {
        fanOver = i;
        send('wheel-input', { type: 'hover', i: i === -3 ? -1 : i, more: i === -3 });
      }
      // Resting on the orb (the fan's hub) a bit longer: the outer ring opens too, once.
      const s = fan.L.scale;
      if (!talking && !outerAsked && fan.L.outer && Math.hypot(x - fan.hub.x, y - fan.hub.y) <= 30 * s) {
        if (!restFrom) restFrom = Date.now();
        else if (Date.now() - restFrom >= OUTER_REST_MS) {
          outerAsked = true;
          send('wheel-input', { type: 'outer' });
        }
      } else restFrom = 0;
      // Opened by the mouse: it goes once the mouse has left the fan (and the orb) for a moment (not while listening).
      if (talking) fanSeenAt = Date.now();
      else if (fan.mode === 'mouse') {
        if (hit || fanMath.inFan(x - fan.hub.x, y - fan.hub.y, fan.L, undefined, outerAsked)) fanSeenAt = Math.max(fanSeenAt, Date.now());
        else if (Date.now() - fanSeenAt > FAN_LEAVE_MS) close();
      }
    }, 40);
  }
  function stopFanWatch() {
    if (fanWatch) clearInterval(fanWatch);
    fanWatch = null;
  }
  /** Esc closes a fan opened by the mouse (it has no focus to hear keys): only while it's up. */
  function escape(on) {
    if (!globalShortcut || on === escOn) return;
    try {
      if (on) escOn = !globalShortcut.isRegistered('Escape') && globalShortcut.register('Escape', () => close());
      else { globalShortcut.unregister('Escape'); escOn = false; }
    } catch { escOn = false; }
  }

  /** Open; `override`: the items for this opening (main.cjs adds "Open this answer" and swaps in "Back to the game").
   * `how`: { mode: 'pad' } (the controller), { mode: 'keys', keys } (the keyboard shortcut and its keys) or
   * { mode: 'mouse', from: 'hover' | 'menu' } (the orb); with `fan: { hub, corner, scale, dot, accent }` it's the fan
   * from the orb (hub: the orb's centre on screen, or the card's inner corner while a card is out; dot: draw a hub,
   * the orb itself isn't showing). */
  function show(override, how = { mode: 'pad' }) {
    const list = Array.isArray(override) ? override : items;
    const mode = how && (how.mode === 'keys' || how.mode === 'mouse') ? how.mode : 'pad';
    const f = how && how.fan && how.fan.hub ? how.fan : null;
    const w = ensure();
    const d = opts.display();
    const area = d.workArea || d.bounds;
    const questions = Array.isArray(strings.questions) ? strings.questions : [];
    const keys = mode === 'keys';
    let fanPage = null;
    if (f) {
      // (inner: fewer on the inner ring; point: the item pointed at as it opens, never picked: Go deeper after a Talk reply.)
      const inner = Number.isInteger(f.inner) && f.inner > 0 ? f.inner : undefined;
      const L = fanMath.layout(list.length, f.corner, f.scale, inner);
      const r = fanMath.windowFor(f.hub, L, area);
      w.setBounds({ x: r.x, y: r.y, width: r.width, height: r.height });
      fan = { L, hub: r.hub, mode };
      fanHits = [];
      fanOver = -2;
      fanSeenAt = Date.now() + (how.from === 'menu' ? FAN_MENU_GRACE_MS : 0);
      fanMouseIn = null;
      restFrom = 0;
      // (One level, Dec 2 2026: the whole fan is out from the start, for the mouse too.)
      outerAsked = !!f.oneLevel;
      fanMouse(false);
      fanPage = { corner: L.corner, scale: L.scale, hub: r.hub, dot: !!f.dot, accent: f.accent || '', ...(inner ? { inner } : {}), ...(Number.isInteger(f.point) && f.point >= 0 && f.point < list.length ? { point: f.point } : {}), ...(f.oneLevel ? { oneLevel: true } : {}) };
    } else {
      fan = null;
      w.setIgnoreMouseEvents(false); // (the whole ring takes the mouse, as before)
      const { x, y, width, height } = area;
      w.setBounds({ x: Math.round(x + (width - 560) / 2), y: Math.round(y + (height - 560) / 2), width: 560, height: 560 });
    }
    open = true;
    w.setOpacity(1); // (reopened before the last close let go of it)
    // No controller the app can read (noPad: opened by a controller's button that Steam Input turns into a key): the page
    // shows the mouse's way to pick and close (click, Esc), not A and B, which would do nothing.
    // The menu (owner, Dec 7 2026: everything but Quick, Full and Type): its items, and whether it opens on it (the orb's
    // right-click).
    const menu = Array.isArray(how.menu) ? how.menu.filter((i) => i && i.key && i.label).slice(0, 16) : [];
    reader = !!how.reader && mode === 'pad' && !how.noFocus && !how.noPad;
    send('wheel-open', { reader, items: list, menu, view: how.view === 'menu' && menu.length ? 'menu' : 'wheel', strings, questions, mode: how.noPad ? 'mouse' : mode, keys: keys && Array.isArray(how.keys) ? how.keys : [], fan: fanPage, talkKey: String(how.talkKey || '').slice(0, 20), ...(Number.isInteger(how.select) && how.select >= 0 && how.select < list.length ? { select: how.select } : {}) });
    if (keys) startAim();
    if (f) startFanWatch();
    if (mode === 'mouse' || how.noFocus) {
      // From the orb, by the mouse: never focused (the game keeps the keyboard and doesn't blink). The controller too
      // when it can only be read while the game has focus (noFocus: Steam Input, see giveFocusBack); Esc closes it.
      previous = null;
      focused = false;
      w.setFocusable(false);
      w.showInactive();
      escape(true);
      console.log(mode === 'mouse' ? '[wheel] open (fan, mouse)' : `[wheel] open (${f ? 'fan, ' : ''}${mode}, game keeps focus)`);
      return;
    }
    focused = true;
    w.setFocusable(true); // (a ring shown without focus last time)
    previous = opts.focusHelper.other ? opts.focusHelper.other() : null;
    w.show();
    w.focus();
    if (reader && w.isFocused()) opts.onReaderFocus?.(true);
    const took = opts.focusHelper.take ? opts.focusHelper.take(w) : null;
    if (!previous && took) previous = took;
    console.log(f ? `[wheel] open (fan, ${mode})` : '[wheel] open');
  }

  /** Close; `toPanel`: the panel opens next and takes focus itself (no hand-back to the game; resolves with the game's
   * window, for the panel to give focus back to). */
  function close(toPanel = false) {
    if (!open) return Promise.resolve();
    open = false;
    // Closed while listening (Esc, B, the shortcut again): the recording stops and nothing is sent.
    if (talking) {
      talking = false;
      opts.onTalk('cancel');
    }
    stopAim();
    stopFanWatch();
    escape(false);
    const wasFan = fan;
    fan = null;
    if (opts.onClose) opts.onClose();
    const w = win;
    send('wheel-close', {});
    // A fan's window goes for good; a fresh one (never shown) waits for the next opening.
    const retire = () => {
      if (!wasFan || !w || w.isDestroyed()) return;
      if (win === w) { win = null; ready = false; queue = []; }
      w.destroy();
      setTimeout(() => { if (!open && !win) ensure(); }, 50);
    };
    if (toPanel || !w || w.isDestroyed()) {
      if (w && !w.isDestroyed()) w.hide();
      retire();
      // The panel takes focus next: it gets the game's window, to give focus back to when it goes away.
      const game = previous;
      previous = null;
      return Promise.resolve(game);
    }
    // Opened by the mouse (or without focus): it never had focus, so there's none to give back.
    if ((wasFan && wasFan.mode === 'mouse') || !focused) {
      w.hide();
      retire();
      previous = null;
      return Promise.resolve();
    }
    // Out of sight at once; focus back to the game once every button is let go.
    w.setOpacity(0);
    const back = previous;
    previous = null;
    return opts.whenReleased().then(() => {
      if (!w || w.isDestroyed() || (open && win === w)) return;
      if (opts.focusHelper.restore) opts.focusHelper.restore(w, back, {});
      w.hide();
      w.setOpacity(1);
      retire();
    });
  }

  // The page picked something, or closed. ('q:<id>': a quick question from its list.)
  ipcMain.on('wheel-choose', (event, key) => {
    if (!win || event.sender !== win.webContents || !open) return;
    if (['reader-prev', 'reader-next', 'reader-media'].includes(key)) {
      // A background game can receive these buttons too. Never bind them in that mode.
      if (reader && focused && win.isFocused() && !talking) opts.onReaderInput?.(key.slice(7));
      return;
    }
    if (key === 'speak' || key === 'talk') {
      // Voice keeps the menu up, listening, and asks by itself once the player stops talking (owner, Nov 20 2026; the
      // app's voiceEnd.ts): A / Enter / a click asks sooner, B / Esc cancels.
      talking = true;
      // Talk (owner, Nov 30 2026): the same listening, sent as a Talk message (short reply, no screenshot).
      opts.onTalk(key === 'talk' ? 'tauto' : 'auto');
      return;
    }
    opts.onChoose(String(key || ''));
  });
  ipcMain.on('wheel-talk', (event, state) => {
    if (!win || event.sender !== win.webContents || !open) return;
    if (state === 'end' || state === 'cancel') {
      talking = false;
      opts.onTalk(state);
      close();
    }
  });
  ipcMain.on('wheel-dismiss', (event) => {
    if (!win || event.sender !== win.webContents) return;
    close();
  });
  // The fan's parts the mouse may reach (window coordinates): its items (with their index), the caption, the list.
  ipcMain.on('wheel-hits', (event, list) => {
    if (!win || event.sender !== win.webContents || !fan) return;
    fanHits = (Array.isArray(list) ? list : []).slice(0, 40).map((r) => ({
      id: ['item', 'more', 'caption', 'list'].includes(r && r.id) ? r.id : 'caption', i: Number.isInteger(r && r.i) ? r.i : -1,
      x: Number(r.x) || 0, y: Number(r.y) || 0, w: Math.max(0, Number(r.w) || 0), h: Math.max(0, Number(r.h) || 0),
    }));
  });

  return {
    /** Seen in the player's screenshots and recordings (the setting), or kept out of every capture. */
    setRecordable(on) {
      recordable = !!on;
      if (win && !win.isDestroyed() && !captureHidden) win.setContentProtection(!recordable);
    },
    /** Kept out of the app's own screenshot about to be taken (the AI's); true if that changed anything. */
    hideForCapture() {
      if (!recordable || captureHidden || !win || win.isDestroyed() || !win.isVisible()) return false;
      captureHidden = true;
      win.setContentProtection(true);
      return true;
    },
    showAfterCapture() {
      if (!captureHidden) return;
      captureHidden = false;
      if (win && !win.isDestroyed()) win.setContentProtection(!recordable);
    },
    isOpen: () => open,
    /** The menu in place of the wheel, while it's open (the orb right-clicked with the wheel up). */
    showMenu() {
      if (open) send('wheel-input', { type: 'menu' });
    },
    /**
     * The menu stays up but the game gets focus back (Dec 2 2026): a controller that Steam Input turns into a controller
     * only for the game in front (an 8BitDo in DirectInput mode, say) turns into a mouse and keys the moment the menu
     * takes focus, and the menu could then neither be used nor closed with it. Esc closes it from now on.
     */
    giveFocusBack() {
      if (!open || !focused || !win || win.isDestroyed()) return;
      focused = false;
      if (reader) opts.onReaderFocus?.(false);
      reader = false;
      const back = previous;
      previous = null;
      if (opts.focusHelper.restore) opts.focusHelper.restore(win, back, {});
      win.setFocusable(false);
      escape(true);
    },
    /** Open as the fan from the orb: how it was opened ('pad', 'keys', 'mouse'); null when closed or the full ring. */
    fanMode: () => (open && fan ? fan.mode : null),
    hasItems: () => items.length > 0,
    items: () => items.slice(),
    strings: () => strings,
    show,
    close,
    /** The app's labels for the ring (localized): [{ key, label }] and the page's strings. */
    setItems(next, nextStrings) {
      items = Array.isArray(next) ? next.filter((i) => i && i.key && i.label).slice(0, 14) : [];
      strings = nextStrings && typeof nextStrings === 'object' ? nextStrings : {};
    },
    /** Controller input while the ring is open: buttons, the stick's direction, and hold-to-talk. */
    input(evt) {
      if (!evt) return;
      if (evt.type === 'talk') {
        // The talk button: listen while held; letting go asks.
        talking = false;
        opts.onTalk(evt.state);
        send('wheel-input', { type: 'listening', on: evt.state === 'start' });
        if (evt.state === 'end') close();
        return;
      }
      send('wheel-input', evt);
    },
    /** The app's recording ended by itself (the player stopped talking, or never started): true when this menu was
     * listening (it closes; main.cjs shows the card's "asking" for 'end'). */
    voiceDone() {
      if (!open || !talking) return false;
      talking = false;
      close();
      return true;
    },
  };
}

module.exports = { createWheel };
