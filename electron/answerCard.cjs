/**
 * Pop-up answers over the game (owner, Nov 17-18 2026: "a brilliant change"; the design look "Pop-up answers").
 * An answer to something asked while playing (the controller's quick menu, or the keyboard's shortcuts with the panel
 * away) shows here instead of the panel sliding out: a card in a corner of the game's screen that never takes focus
 * (focusable: false, only ever shown with showInactive). The mouse goes through it except over the card itself, where
 * its buttons (More / Open / ✕) work without taking focus either. Cards never mention markers (owner, Nov 17).
 *
 *   thinking({ question, mode, place })   asked: the question and what's happening ("Got your screen", "Asking Pro"…)
 *   stage({ screen } | { sent, model } | { partial } | { step })   what's happening, as the app learns it (partial: the answer
 *        so far; step: what it's doing before it writes)
 *   answer(payload)   the answer: title, steps, warnings in amber, one picture (or none), the text behind More
 *   update(payload)   the same answer with its picture, arrived later
 *   more()   the rest of the answer in place, then its next part (the quick menu's "More of this answer")
 *   pause() / resume()   while the quick menu is open, or the mouse is over the card
 *   setPrefs({ size, corner, speak, orb, orbStyle })   Settings: Small / Medium / Large, the corner, reading aloud, the orb and its look
 *   speaking(on)   a part of the answer is being read aloud: the card stays until it's done
 *   keepReading() / stopReading()   the next part read aloud (the quick menu's Keep reading) / reading stops now
 *
 * The whole answer (owner, Nov 23 2026: no more summaries; "just reading the actual full answer is going to be more
 * valuable"): the card shows the answer itself in smaller type, and More (the card's button, or the quick menu's More
 * of this answer) grows the card to show the rest. It is read aloud a part at a time (spokenParts: about 25 seconds,
 * ending where a paragraph or sentence ends; opts.onSpeak), unless the card's speaker button or Settings turned that
 * off (opts.onSpeakPref). The quick menu's Keep reading reads the next part; the controller's combo stops the voice at
 * once (it opens the quick menu: main.cjs), since holding A or B would press them in the game too.
 *
 * The orb (owner, Nov 19 2026: "a glowing orb floating there that contorts itself into a card and then back up to the
 * orb again"; Settings → Pop-up answers, on by default): while the panel is away (setAway), this window stays over the
 * game and shows a clear glass orb in the theme's colour (nothing inside: owner, Nov 19 2026) in the card's corner, in place of the book spine and the quest log's
 * ribbon at the screen edge. Cards grow out of it and fold back into it (answerCard.html draws both, the orb in WebGL).
 * A left click brings the last card back (never read aloud; with none yet, a line on how to ask); a right click opens
 * its menu (Open Quest Compendium, Quest log, Open the wheel, Mute read-aloud, Hide until next answer: opts.onOrb). A
 * card whose time ran out leaves a dot on the orb. The state is electron/orbState.cjs.
 *   Why one window: the orb and the card are the same thing on screen (the card is the orb, opened), so the morph is
 * one page animating one shape, with nothing to line up between windows. While the orb is on, the window keeps the
 * card's full size in its corner (no resizing mid-morph: a transparent window being resized flickers). The orb off: the
 * card works as before.
 *   The mouse (both ways, Nov 19 2026): the window is click-through without forwarding, and the main process hit-tests
 * the cursor against the parts the page reports (the orb, the card, the menu) every 40 ms, letting the mouse in only
 * over them, as the quest log does (tracker.cjs). The card used to let itself in from the page's mouseenter, which on
 * Windows flips straight back (setIgnoreMouseEvents(false) fires a mouseleave): its buttons' clicks went to the game.
 */
const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const orbState = require('./orbState.cjs');

const WIDTH = 520; // at Medium, on a 1080p screen
const SCALE = { s: 0.85, m: 1, l: 1.3 };
const MARGIN = 24;
const THINKING_MS = 120000; // a question that never got an answer goes after this
const HINT_MS = 7000; // the orb's how-to-ask line
const AFTER_READ_MS = 3000; // the card after its part has been read aloud to the end
const CAPTION_AFTER_MS = 4000; // a Talk reply's caption after its last word (Dec 1 2026, "Desktop Orb Talk")
const FOLD_MS = 520; // the card folding back into the orb (the page's animation, and a little more)
const MENU_LEAVE_MS = 1400; // the orb's menu closes once the mouse has been away from it this long
const DWELL_MS = 150; // the mouse resting on the orb this long opens the quick menu's fan (owner, Nov 20 2026: "near-instant"; was 480 ms; just enough that a cursor passing over doesn't)
const ORB_DOUBLE_MS = 400; // two clicks on the orb this close together: a double click (the main window)

/** How long an answer stays: reading time for what's showing (20 s + 1 s per 15 words), at most 90 s; a warning, 30 s at least. */
/**
 * What a card reads aloud (owner, Nov 20 2026: every new card is read, whichever way it was asked; Nov 23 2026: no
 * summaries, the real answer, "read aloud until it feels like that's enough ... at a logical end like the end of a
 * sentence or paragraph", and the player chooses to hear more). The answer in plain words (no markdown, links or tags),
 * cut into parts of about READ_WORDS words (some 25 seconds aloud), each ending where a paragraph ends, or a sentence
 * in a long one. The first part is read; "Keep reading" on the quick menu reads the next.
 */
const READ_WORDS = 65;
const wordCount = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
function plainSpoken(s) {
  return String(s || '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#+\s*(.*?)[.:]?\s*$/gm, '$1.')
    .replace(/^\s*(?:[-•*]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function spokenParts(text) {
  // Paragraphs: blank lines, and each list item on its own.
  const paras = String(text || '')
    .split(/\n\s*\n|\n(?=\s*(?:[-•*]|\d+[.)])\s)/)
    .map((para, i, all) => {
      const words = plainSpoken(para);
      return words && i + 1 < all.length && !/[.!?…:;,。！？]$/.test(words) ? words + '.' : words;
    })
    .filter(Boolean);
  const parts = [];
  let cur = '';
  for (const p of paras) {
    // A long paragraph goes sentence by sentence (so a part can end inside it, at a sentence's end).
    const pieces = wordCount(p) > READ_WORDS * 1.5 ? p.split(/(?<=[.!?…])\s+|(?<=[。！？])/u).map((x) => x.trim()).filter(Boolean) : [p];
    for (const piece of pieces) {
      // (A paragraph that would take it well past the mark waits for the next part; up to 30% over, it's finished.)
      if (cur && wordCount(cur) + wordCount(piece) > READ_WORDS * 1.3 && wordCount(cur) >= READ_WORDS * 0.5) {
        parts.push(cur);
        cur = piece;
      } else cur = cur ? `${cur} ${piece}` : piece;
      // Inside a long paragraph: a sentence's end, once enough has been said.
      if (pieces.length > 1 && wordCount(cur) >= READ_WORDS) {
        parts.push(cur);
        cur = '';
      }
    }
    // Enough said by the end of a paragraph: a natural place to stop.
    if (wordCount(cur) >= READ_WORDS * 0.7) {
      parts.push(cur);
      cur = '';
    }
  }
  // A short last bit goes with the part before it (never a "Keep reading" for one line).
  if (cur) {
    if (parts.length && wordCount(cur) < 15) parts[parts.length - 1] += ` ${cur}`;
    else parts.push(cur);
  }
  return parts;
}

function readingMs(text, hasWarning) {
  const words = String(text || '').split(/\s+/).filter(Boolean).length;
  const ms = Math.min(90000, 20000 + Math.round(words / 15) * 1000);
  return hasWarning ? Math.max(30000, ms) : ms;
}

// A drawn answer (wide: shown across the card, whole) may be a data URL of a few hundred KB; tag: "Illustration".
const pictureOf = (p) => (p && typeof p.url === 'string' && p.url
  ? {
      url: p.url, credit: String(p.credit || '').slice(0, 120), video: !!p.video,
      ...(p.wide&&p.url.startsWith('data:image/')&&Array.isArray(p.targets)?{targets:p.targets.slice(0,3).filter(t=>t&&Number.isFinite(t.x)&&t.x>0&&t.x<1&&Number.isFinite(t.y)&&t.y>0&&t.y<1).map(t=>({x:t.x,y:t.y,label:String(t.label||'').slice(0,44)}))}:{}),
      ...(p.wide ? { wide: true, tag: String(p.tag || '').slice(0, 40) } : {}),
      // A video plays on the card itself (Nov 20 2026): its id, where to start, its length and title.
      ...(p.video && /^[\w-]{6,20}$/.test(String(p.videoId || ''))
        ? { videoId: String(p.videoId), start: Math.max(0, Math.round(Number(p.start) || 0)), seconds: Math.max(0, Math.round(Number(p.seconds) || 0)), title: String(p.title || '').slice(0, 200) }
        : {}),
    }
  : null);

/**
 * @param {{ display: () => Electron.Display, strings: () => object, onAction: (what: string, current: object|null) => void,
 *   onSpeak?: (s: { id: string, text: string } | null) => void, onSpeakPref?: (on: boolean) => void,
 *   onOrb?: (what: 'open'|'log'|'ask'|'fan'|'busy') => void }} opts
 * onSpeak(null) stops the reading. onOrb('fan'): the mouse rested on the orb (open the quick menu's fan; Nov 19 2026);
 * onOrb('busy'): the orb was clicked or its menu opened (a fan the mouse opened makes way).
 */
/**
 * A short record of what the card did with the mouse (owner, Dec 8 2026: "clicking full answer in the quick answer card
 * doesn't do anything anymore", while the reply was still being read; it couldn't be made to fail here): what the
 * mouse is over, when the window takes it, presses and clicks on the page, and what each became. card-debug.log in
 * the app's data folder, the last ~300 KB (the older half dropped).
 */
const cardLog = (() => {
  let file = null;
  return (...a) => {
    try {
      const fs = require('fs');
      if (!file) file = path.join(require('electron').app.getPath('userData'), 'card-debug.log');
      const line = `${new Date().toISOString().slice(5, 23)} ${a.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' ')}
`;
      fs.appendFileSync(file, line);
      if (fs.statSync(file).size > 300_000) { const t = fs.readFileSync(file, 'utf8'); fs.writeFileSync(file, t.slice(t.length / 2)); }
    } catch { /* never in the way */ }
  };
})();

function createAnswerCard(opts) {
  let win = null;
  let ready = false;
  let queue = [];
  let timer = null;
  let current = null; // the answer on the card (or put away), for "Open this answer"
  let last = null; // the last answer the card showed: the orb's left click (and the quick menu's "Last card") brings it back
  let thinkingNow = null;
  let shownAt = 0;
  let prefs = { size: 'm', corner: 'tr', speak: true, orb: true, orbStyle: 'orb', relisten: false, quiet: true };
  let orb = orbState.createOrbState();
  let speakingNow = false; // a part of the answer is being read aloud (the timer waits)
  let readingPart = -1; // which part (current.readAt then moves on when it ends by itself)
  let height = 200;
  let moreState = { more: false, part: 0, parts: 0 };
  let total = 0; // the current timer's full length
  let endsAt = 0;
  let pausedLeft = 0;
  let mouseOver = false;
  // Live mode on the orb (Dec 3 2026): its state as the app sends it, and whether this account has Live (the menu's item).
  let liveNow = { on: false };
  let liveOfferedNow = false;
  // Live's face in the orb (Dec 7 2026, owner-only test): '' (none), 'drawn' or 'real' while one is up. Its window
  // going (the panel came in) ends a real one's session: the app is told, and starts a fresh one when it needs it.
  let faceNow = '';
  const faceLost = () => { if (faceNow && opts.onFaceStatus) opts.onFaceStatus('closed'); faceNow = ''; };
  let videoOn = false; // a video plays on the card (Nov 20 2026): its time waits until it stops
  // The orb's mouse: the parts of the page the mouse may reach ({ id, x, y, w, h }, window coordinates), what it's over
  // now, whether the window takes the mouse (null: unknown, right after a show), and when it last was over the menu.
  let hits = [];
  let overId = '';
  let mouseIn = null;
  // A video made full screen in the card (owner, Nov 21 2026: "I cannot minimize it... I had to exit the app"): the
  // window takes the mouse and the keys until it leaves full screen (Esc, or the player's own button).
  let fullScreen = false;
  let watch = null;
  let menuSeenAt = 0;
  let dwellFrom = 0; // since when the mouse has rested on the orb (the fan opens after DWELL_MS)
  let dwellDone = false;
  let lastOrbClick = null; // the orb's last click (a second one soon after: the main window)
  let cardControls = false;
  let fanOn = false; // the quick menu's fan is out of the orb: it glows
  // Seen in the player's own screenshots and recordings (owner, Nov 24 2026: Settings' "Show the overlay in screenshots
  // and recordings", so he can take real in-game shots); always kept out of the app's own screenshots for the AI
  // (hideForCapture, from main.cjs's captures).
  let recordable = false;
  let captureHidden = false;

  const scale = () => SCALE[prefs.size] || 1;
  const width = () => Math.round(WIDTH * scale());
  const maxHeight = () => {
    const d = opts.display();
    // Nearly the screen's height (Nov 23 2026, owner: "card expand down more not out. I want to be able to read all of
    // it in the card if the player wants to do that"): More grows the card down, and pages through the whole answer.
    return Math.round((d.workArea || d.bounds).height - MARGIN * 2);
  };
  const alive = () => !!win && !win.isDestroyed();

  const send = (channel, payload) => {
    if (channel === 'card-show') ensure(); // the first message makes the window (it waits for the page to load)
    if (!alive()) return;
    if (!ready) queue.push([channel, payload]);
    else win.webContents.send(channel, payload);
  };

  function ensure() {
    if (alive()) return win;
    ready = false;
    win = new BrowserWindow({
      width: width(),
      height,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      // Never throttled while hidden: a transparent window shown again otherwise keeps its old (empty) frame.
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'answerCardPreload.cjs') },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    // Clicks go through to the game (except over the card, the orb or its menu: see the watch); never in the app's own
    // screenshots (hideForCapture), in the player's own only with the setting on.
    applyMouseMode();
    win.setContentProtection(!recordable || captureHidden);
    const w = win;
    cardLog('window', 'new');
    w.webContents.on('console-message', (...args) => {
      const m = args[0] && args[0].message !== undefined ? args[0].message : args[2];
      if (typeof m === 'string' && m.startsWith('[card]')) cardLog(m);
    });
    win.webContents.once('did-finish-load', () => {
      if (win !== w) return; // dropped meanwhile
      ready = true;
      w.webContents.send('orb-state', orbLook());
      for (const [c, p] of queue) w.webContents.send(c, p);
      queue = [];
      if (fanOn) w.webContents.send('orb-fan', true);
      w.webContents.send('orb-live', liveNow);
      w.webContents.send('orb-live-offered', liveOfferedNow);
    });
    win.loadFile(path.join(__dirname, 'answerCard.html'));
    // Full screen: the window is click-through and never focused, so neither Esc nor the player's exit button would
    // reach it. While full screen it takes the mouse and the keys; leaving gives them back to the game.
    let watchWas = false;
    win.webContents.on('enter-html-full-screen', () => {
      if (win !== w || fullScreen) return;
      watchWas = !!watch;
      stopWatch();
      fullScreen = true;
      // The whole screen (a transparent window doesn't go full screen by itself: the player would fill the card only).
      w.setBounds(opts.display().bounds);
      w.setFocusable(true);
      w.setIgnoreMouseEvents(false);
      w.focus();
    });
    win.webContents.on('leave-html-full-screen', () => {
      if (win !== w || !fullScreen) return;
      fullScreen = false;
      // Back to the card's place (again a moment later: Chromium resizes the page as it leaves full screen).
      place();
      setTimeout(() => { if (win === w) place(); }, 150);
      w.setFocusable(false);
      w.blur();
      applyMouseMode();
      if (watchWas) startWatch();
    });
    // Electron leaves Esc to the page: it ends full screen here, as a browser does.
    win.webContents.on('before-input-event', (event, input) => {
      if (!fullScreen || input.type !== 'keyDown' || input.key !== 'Escape') return;
      event.preventDefault();
      w.webContents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {});
    });
    win.on('closed', () => {
      if (win !== w) return; // dropped on purpose (drop() has cleaned up)
      win = null;
      fullScreen = false;
      ready = false;
      stopWatch();
      faceLost();
    });
    return win;
  }

  /**
   * Gone until it's needed again: closed, not hidden. A window hidden and shown again loses the button-down of every
   * later click (the quest log found the same: tracker.cjs), so the card's buttons and the orb would stop working; a
   * fresh window each time doesn't.
   */
  function drop() {
    if (!alive()) return;
    cardLog('window', 'dropped');
    fullScreen = false;
    const w = win;
    win = null;
    ready = false;
    queue = [];
    hits = [];
    stopWatch();
    mouseOver = false;
    faceLost();
    w.destroy();
  }

  /** Where the window goes: the card's corner of the game's screen, at the card's height or (the orb on) its full room. */
  function bounds() {
    const d = opts.display();
    const { x, y, width: W, height: H } = d.workArea || d.bounds;
    const right = prefs.corner === 'tr' || prefs.corner === 'br';
    const bottom = prefs.corner === 'bl' || prefs.corner === 'br';
    // The orb on (owner, Nov 19 2026: the orb closer to the corner): the window sits right on the screen's corner, the
    // orb in its corner (13 px from the edges at Medium), and the card keeps its MARGIN inside it (the morph slides it
    // from the orb out to there).
    if (orb.on) {
      const w = width() + MARGIN, h = maxHeight() + MARGIN;
      return { x: Math.round(right ? x + W - w : x), y: Math.round(bottom ? y + H - h : y), width: w, height: h };
    }
    const w = width();
    const h = Math.max(60, Math.min(maxHeight(), height));
    return { x: Math.round(right ? x + W - w - MARGIN : x + MARGIN), y: Math.round(bottom ? y + H - h - MARGIN : y + MARGIN), width: w, height: h };
  }
  function place() {
    if (!alive() || fullScreen) return; // a full-screen video keeps the whole screen until it leaves
    const next = bounds();
    const b = win.getBounds();
    if (b.x !== next.x || b.y !== next.y || b.width !== next.width || b.height !== next.height) win.setBounds(next);
  }

  // ---- The orb ----------------------------------------------------------------------------------------------------
  // home: where a card grows from and folds back to (the orb on and the panel away, even while hidden until next answer).
  const orbLook = () => ({
    ...orbState.look(orb), on: orb.on, home: orb.on && orb.away, geo: { ...orbState.orbGeometry(scale()), inset: MARGIN }, speak: prefs.speak,
    // The orb's look (owner, Nov 21 2026): the glass orb, or the app's icon floating and glowing.
    icon: prefs.orbStyle !== 'orb',
    goldQ: prefs.orbStyle === 'q',
    scale: scale(), right: prefs.corner === 'tr' || prefs.corner === 'br', bottom: prefs.corner === 'bl' || prefs.corner === 'br', strings: opts.strings(),
  });

  /** Click-through, without forwarding: the watch lets the mouse in over the page's parts. */
  function applyMouseMode() {
    if (!alive() || fullScreen) return;
    mouseIn = null;
    win.setIgnoreMouseEvents(true);
  }
  function setMouseIn(on) {
    if (!alive() || fullScreen || mouseIn === on) return;
    mouseIn = on;
    cardLog('mouse', on ? 'taken' : 'through', overId || '-');
    if (on) win.setIgnoreMouseEvents(false);
    else win.setIgnoreMouseEvents(true);
  }
  /**
   * The orb held (Dec 6 2026): Talk until the button comes up. The page says when it's let go, and the button is watched
   * here too (keyHeld.cjs), because the page never hears the let-go if the mouse wandered off the orb's window. At most
   * two minutes.
   */
  let holdWatch = null;
  function startHold() {
    if (holdWatch) return;
    dwellDone = true;
    if (opts.onOrb) opts.onOrb('hold');
    const t0 = Date.now();
    holdWatch = setInterval(() => {
      if (require('./keyHeld.cjs').mouseDown() === false || Date.now() - t0 > 120000) endHold();
    }, 40);
  }
  function endHold() {
    if (!holdWatch) return;
    clearInterval(holdWatch);
    holdWatch = null;
    if (opts.onOrb) opts.onOrb('hold-end');
  }
  function startWatch() {
    if (watch || fullScreen) return;
    watch = setInterval(() => {
      if (!alive() || !win.isVisible()) return void over('');
      const p = require('electron').screen.getCursorScreenPoint();
      const b = win.getBounds();
      const x = p.x - b.x, y = p.y - b.y;
      const hit = hits.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
      over(hit ? hit.id : holdWatch ? 'orb' : ''); // (held: the orb keeps the mouse until it's let go)
      // The mouse resting on the orb opens the quick menu's fan (owner, Nov 19 2026), once per stay: a short dwell, so
      // a cursor passing over it doesn't. Only opens the menu; nothing in it is picked (main.cjs, wheel.cjs).
      if (overId === 'orb' && orbState.look(orb).orb && !orb.menu) {
        if (!dwellFrom) dwellFrom = Date.now();
        else if (!dwellDone && Date.now() - dwellFrom >= DWELL_MS) {
          dwellDone = true;
          if (opts.onOrb) opts.onOrb('fan');
        }
      } else {
        dwellFrom = 0;
        dwellDone = false;
      }
      // The menu has no focus to lose: it closes once the mouse has stayed away from it (and the orb) for a moment.
      if (orb.menu) {
        if (hit) menuSeenAt = Date.now();
        else if (Date.now() - menuSeenAt > MENU_LEAVE_MS) dispatch({ type: 'menu', open: false });
      }
    }, 40);
  }
  function stopWatch() {
    clearInterval(watch);
    watch = null;
    overId = '';
    mouseIn = null;
    dwellFrom = 0;
    dwellDone = false;
  }
  /** The mouse is over a part of the page (or none): the window takes it there, the page lights it, the card's time waits. */
  function over(id) {
    setMouseIn(!!id);
    if (id === overId) return;
    overId = id;
    cardLog('over', id || '-', JSON.stringify(hits.map((h) => h.id)));
    send('orb-hover', id);
    const onCard = id === 'card';
    if (onCard !== mouseOver) {
      mouseOver = onCard;
      if (mouseOver) pause();
      else resume();
    }
  }

  /** The orb's state changed: the window shows or goes, and the page draws it. */
  function dispatch(ev) {
    const before = orbState.look(orb);
    const prev = JSON.stringify(orb);
    orb = orbState.reduce(orb, ev);
    const now = orbState.look(orb);
    if (ev.type === 'menu' && now.menu) menuSeenAt = Date.now();
    if (orb.on && now.window) {
      const w = ensure();
      place();
      if (!w.isVisible()) {
        w.showInactive();
        w.webContents.invalidate();
        mouseIn = null; // Windows' click-through state after a hide/show isn't known: the watch applies it again
      }
      startWatch();
    } else if (orb.on && before.window && !now.window && !shownAt) {
      // Nothing to show (the panel came in, or Hide until next answer): after the fold, if one is running.
      setTimeout(() => {
        if (!shownAt && !orbState.look(orb).window) drop();
      }, before.card ? FOLD_MS : 0);
    }
    if (prev !== JSON.stringify(orb) || ev.type === 'pref') send('orb-state', orbLook());
  }

  function startTimer(ms) {
    clearTimeout(timer);
    total = ms;
    endsAt = Date.now() + ms;
    pausedLeft = 0;
    timer = setTimeout(() => hide('timer'), ms);
    send('card-timer', { left: ms, total: ms, paused: false });
    if (cardControls || fanOn || mouseOver || speakingNow || videoOn) pause();
  }

  function showFor(ms, kind) {
    const w = ensure();
    place();
    if (!w.isVisible()) {
      w.showInactive();
      mouseIn = null;
    }
    w.webContents.invalidate(); // a fresh frame for what's just been sent
    startWatch();
    shownAt = Date.now();
    startTimer(ms);
    dispatch({ type: 'show', kind });
  }

  /** The card goes: it fades (the orb off) or folds back into the orb. reason: 'timer', 'close' or 'other'. */
  function hide(reason = 'other') {
    if (speakingNow) stopSpeaking();
    talkMode('');
    clearTimeout(timer);
    timer = null;
    const wasShown = !!shownAt;
    if (wasShown && reason === 'close') opts.onDismiss?.();
    shownAt = 0;
    thinkingNow = null;
    pausedLeft = 0;
    videoOn = false;
    send('card-hide', {});
    if (wasShown) dispatch({ type: 'fold', reason }); // (the orb off: only its state, nothing on screen)
    if (orb.on) {
      mouseOver = false;
      return;
    }
    // After the fade.
    setTimeout(() => {
      if (!shownAt) drop();
    }, 260);
  }

  const look = () => ({ strings: opts.strings(), scale: scale(), bottom: prefs.corner === 'bl' || prefs.corner === 'br', right: prefs.corner === 'tr' || prefs.corner === 'br', maxHeight: maxHeight(), speak: prefs.speak, orb: orb.on });

  /** The answer's parts to read aloud (worked out once per text). */
  const partsOf = (c) => {
    if (!c) return [];
    if (!c.parts || c.partsFor !== c.text) { c.parts = spokenParts(c.text); c.partsFor = c.text; }
    return c.parts;
  };
  /** Reads the card's next part aloud (the first, for a new answer). force: even with reading aloud off (Keep reading). */
  const speak = (force = false) => {
    if (!current || !opts.onSpeak || (!prefs.speak && !force)) return;
    const parts = partsOf(current);
    const at = Number(current.readAt) || 0;
    if (at >= parts.length) return;
    readingPart = at;
    current.readStarted = true;
    opts.onSpeak({ id: current.id, text: parts[at] });
  };
  /** More of the answer to read aloud (and none being read now): "Keep reading" on the quick menu. */
  // (Also once the card has gone, for the answer "Open this answer" would still open: Keep reading brings it back.)
  const canKeepReading = () => !!current && !speakingNow && current.state === 'answer' && (!!shownAt || Date.now() - current.at < 120000) && !!current.readStarted && (Number(current.readAt) || 0) < partsOf(current).length;
  const paintRead = () => send('card-read', { more: canKeepReading() });
  /**
   * The orb's living look (Dec 1 2026): 'listen' (green, breathing), 'think' (gathering itself), 'speak' (an answer being
   * read) or '' (resting). Since Dec 2 2026 (owner: "the game should get quieter when you are talking and when QC is
   * talking") every answer read aloud gets it, not only Talk's; the game is quieter while the player talks and while an
   * answer is read, and through the thinking only for Talk (a full answer's 10-20 s of thinking keep the game as it is).
   */
  let talkNow = '';
  let quietNow = false;
  const talkFlow = () => !!((thinkingNow && thinkingNow.talk) || (current && current.caption));
  function talkMode(m) {
    const quiet = m === 'listen' || m === 'speak' || (m === 'think' && talkFlow());
    if (m === talkNow && quiet === quietNow) return;
    if (m !== talkNow) send('orb-talk', m);
    talkNow = m;
    quietNow = quiet;
    if (opts.onTalkMode) opts.onTalkMode(prefs.quiet && quiet ? m : '');
  }
  function stopSpeaking() {
    talkMode('');
    if (opts.onSpeak) opts.onSpeak(null);
    if (speakingNow) { speakingNow = false; resume(); }
    paintRead();
  }
  /** The card's speaker button and the orb's Mute read-aloud: reading aloud off (it stops now) or on again. */
  function toggleSpeak(readNow) {
    prefs.speak = !prefs.speak;
    if (opts.onSpeakPref) opts.onSpeakPref(prefs.speak);
    if (prefs.speak) { if (readNow) speak(); }
    else stopSpeaking();
    if (current && shownAt) send('card-show', { ...current, ...look() });
    send('orb-state', orbLook());
  }

  function pause() {
    if (!shownAt || pausedLeft || thinkingNow) return;
    clearTimeout(timer);
    pausedLeft = Math.max(1000, endsAt - Date.now());
    send('card-timer', { left: pausedLeft, total, paused: true });
  }
  function resume() {
    if (!shownAt || !pausedLeft || mouseOver || speakingNow || videoOn || cardControls || fanOn) return;
    const left = pausedLeft;
    pausedLeft = 0;
    endsAt = Date.now() + left;
    timer = setTimeout(() => hide('timer'), left);
    send('card-timer', { left, total, paused: false });
  }

  /** The last answer back on the card (the orb's left click, the quick menu's "Last card"): never read aloud. */
  function recall() {
    if (!last) return false;
    if (speakingNow) stopSpeaking();
    thinkingNow = null;
    current = { ...last, at: Date.now() };
    moreState = { more: false, part: 0, parts: 0 };
    const warns = current.steps.filter((s) => s.kind === 'warning');
    showFor(readingMs(`${current.title} ${current.text.split(/\s+/).slice(0, 120).join(' ')}`, warns.length > 0), 'answer');
    send('card-show', { ...current, ...look() });
    paintRead();
    return true;
  }
  /** No answer yet: one line on how to ask (the quick menu's keys, the controller's combo). */
  function hint() {
    if (speakingNow) stopSpeaking();
    thinkingNow = null;
    showFor(HINT_MS, 'hint');
    send('card-show', { state: 'hint', ...look() });
  }

  // From the page: its height (the window follows), whether More has more, the mouse over it, its buttons.
  const fromCard = (event) => alive() && event.sender === win.webContents;
  ipcMain.on('card-size', (event, h) => {
    if (!fromCard(event)) return;
    height = Math.max(60, Math.round(Number(h) || 0) + 2);
    place();
  });
  ipcMain.on('card-state', (event, s) => {
    if (!fromCard(event)) return;
    moreState = { more: !!(s && s.more), part: Number(s && s.part) || 0, parts: Number(s && s.parts) || 0 };
  });
  ipcMain.on('card-action', (event, what) => {
    if (!fromCard(event)) return;
    cardLog('action', what, { last: last ? { caption: !!last.caption, id: last.id } : null, thinking: !!thinkingNow, speaking: speakingNow });
    if (what === 'keep' && canKeepReading()) return void api.keepReading();
    if (what === 'close') return void api.hide();
    if (what === 'open') opts.onAction('open', current);
    if (what === 'deeper' && last && last.caption) opts.onAction('deeper', last);
    // The speaker button: reading aloud off (it stops now) or on again (it reads this one).
    if (what === 'speak') toggleSpeak(true);
    // Pin beside the game (pin.cjs): the video goes on in its own small window (the card's player has stopped).
    const p = current && current.picture;
    if (what === 'pin' && p && p.videoId) require('./pin.cjs').open({ kind: 'video', videoId: p.videoId, start: p.start, title: p.title });
    else if (what === 'pin' && p && !p.video && !p.wide && /^https:\/\//.test(p.url)) require('./pin.cjs').open({ kind: 'picture', url: p.url, title: p.credit });
  });
  // The mini player (Nov 20 2026): while a video plays the card stays (its time waits; reading aloud stops). Stopped,
  // the card has at least 15 s more.
  // Live's face reports back: 'ready' (a real face is speaking Live's voice now), 'closed', or 'error: ...'.
  ipcMain.on('face-status', (event, st) => {
    if (!fromCard(event)) return;
    const v = String(st || '').slice(0, 300);
    if (v === 'closed' || v.startsWith('error')) faceNow = '';
    if (opts.onFaceStatus) opts.onFaceStatus(v);
  });
  ipcMain.on('card-video', (event, on) => {
    if (!fromCard(event) || !shownAt) return;
    if (on && !videoOn) {
      videoOn = true;
      if (speakingNow) stopSpeaking();
      pause();
    } else if (!on && videoOn) {
      videoOn = false;
      if (pausedLeft) pausedLeft = Math.max(pausedLeft, 15000);
      resume();
    }
  });
  // The orb's parts the mouse may reach (window coordinates), as the page lays them out.
  ipcMain.on('orb-hits', (event, list) => {
    if (!fromCard(event)) return;
    hits = (Array.isArray(list) ? list : []).slice(0, 8).map((r) => ({
      id: ['orb', 'card', 'menu'].includes(r && r.id) ? r.id : 'card',
      x: Number(r.x) || 0, y: Number(r.y) || 0, w: Math.max(0, Number(r.w) || 0), h: Math.max(0, Number(r.h) || 0),
    }));
    cardLog('hits', hits.map((h) => `${h.id} ${h.x},${h.y} ${h.w}x${h.h}`).join(' | '), alive() ? win.getBounds() : null);
  });
  ipcMain.on('orb-action', (event, what) => {
    if (fromCard(event)) cardLog('orb', what);
    if (!fromCard(event) || !orb.on) return;
    const l = orbState.look(orb);
    // The orb pressed (owner, Dec 6 2026: a click asked by accident too often): resting on it doesn't open the fan now.
    // HELD, it talks until it's let go; a click opens the fan (where Talk is one pick away), or, while Talk listens,
    // sends now (main.cjs).
    const orbUp = l.orb || (shownAt && current && current.caption);
    if (what === 'press') { dwellDone = true; return; }
    if (what === 'hold') { if (orbUp) startHold(); return; }
    if (what === 'hold-end') return void endHold();
    // A click on the face grown out of the orb (Dec 7 2026; Live's, or Quick's): as a click on the orb (main.cjs). A
    // double click opens the main window, as on the orb.
    if (what === 'face') {
      dwellDone = true;
      const now = Date.now(), double = lastOrbClick !== null && now - lastOrbClick < ORB_DOUBLE_MS;
      lastOrbClick = double ? null : now;
      return void (opts.onOrb && opts.onOrb(double ? 'open' : 'face'));
    }
    // A double click opens the main window (owner, Dec 7 2026: "We should probably make double left clicking the orb
    // bring up the main window"): the first click has already opened the fan, which makes way (main.cjs).
    if (what === 'click') {
      const now = Date.now(), double = lastOrbClick !== null && now - lastOrbClick < ORB_DOUBLE_MS;
      lastOrbClick = double ? null : now;
      if (double && orbUp) return void (opts.onOrb && opts.onOrb('open'));
    }
    if (what === 'click' && orbUp) {
      dwellDone = true;
      if (opts.onOrb) opts.onOrb('click');
      return;
    }
    // A click or the menu on the orb: a fan the mouse opened makes way (main.cjs).
    if ((what === 'click' && l.orb) || (what === 'menu' && !orb.menu)) {
      dwellDone = true; // (not again until the mouse has left the orb)
      if (opts.onOrb) opts.onOrb('busy');
    }
    if (what === 'click' && l.orb) {
      if (orbState.clickAction(!!last) === 'recall') recall();
      else hint();
      return;
    }
    // The right-click opens the orb's menu in the quick menu's window (owner, Dec 7 2026: "Everything else can be placed
    // in a right click on the orb elegantly designed to work with controller and keyboard"; main.cjs).
    if (what === 'menu') return void (opts.onOrb && opts.onOrb('menu'));
    if (what === 'menu-close') return void dispatch({ type: 'menu', open: false });
    if (!l.menu) return;
    dispatch({ type: 'menu', open: false });
    if (what === 'mute') return void toggleSpeak(false);
    if (what === 'hide') return void dispatch({ type: 'hide' });
    if (['open', 'log', 'ask', 'live'].includes(what) && opts.onOrb) opts.onOrb(what);
  });

  const api = {
    /** Asked over the game: the card shows the question and what's happening. mode: 'pad' or 'keys' (its hints). */
    thinking({ question, mode, place: where, talk } = {}) {
      cardLog('thinking', { talk: !!talk, q: String(question || '').slice(0, 40) });
      current = null;
      thinkingNow = { state: 'thinking', question: String(question || ''), mode: mode === 'pad' ? 'pad' : 'keys', place: String(where || ''), ...(talk ? { talk: true } : {}) };
      // The orb gathers itself while it thinks, until the narrator starts (Talk, Dec 1 2026; every question, Dec 2).
      talkMode('think');
      showFor(THINKING_MS, 'thinking');
      send('card-show', { ...thinkingNow, ...look() });
    },
    /** What's happening while it thinks: the screenshot it took, the question sent (with Pro or Fast). */
    stage(s) {
      if (!thinkingNow || !s) return;
      if (typeof s.screen === 'string' && s.screen.startsWith('data:image')) thinkingNow.screen = s.screen;
      if (s.sent) {
        thinkingNow.sent = true;
        thinkingNow.model = s.model === 'Pro' || s.model === 'Fast' ? s.model : '';
      }
      if (typeof s.place === 'string' && s.place) thinkingNow.place = s.place;
      // The answer so far, as it's written (Dec 1 2026): shown in place of the stages until the whole answer comes.
      if (typeof s.partial === 'string') thinkingNow.partial = s.partial.slice(0, 6000);
      // What it's doing before it writes (a thought headline): the stage under "Asking Pro".
      if (typeof s.step === 'string') thinkingNow.step = s.step.slice(0, 120);
      send('card-show', { ...thinkingNow, ...look() });
    },
    /** An answer (the newest while the card is up): it replaces whatever the card showed. */
    answer(a) {
      if (!a || !a.text) return;
      cardLog('answer', { id: String(a.id || ''), talk: a.talk === true, read: a.readAloud === true });
      // The last answer again (its video found after the card had gone, Nov 23 2026): it comes back with the video,
      // where it had got to reading it, and isn't read from the start again. Not over a newer question's card.
      const again = !!last && last.id === String(a.id || '');
      if (again && thinkingNow) {
        last.picture = pictureOf(a.picture);
        return;
      }
      const readFrom = again ? { readAt: Number(last.readAt) || 0, readStarted: !!last.readStarted } : { readAt: 0 };
      const mode = (thinkingNow && thinkingNow.mode) || (current && current.mode) || 'keys';
      // What was asked, as the card said it while thinking ("Screenshot & ask", a quick question), not the app's
      // stand-in text for a screenshot or a voice question.
      // (A Talk reply: the words that were heard, not the card's "Voice question".)
      const asked = (a.talk === true && String(a.question || '').trim()) || (thinkingNow && thinkingNow.question) || (current && current.id === String(a.id || '') && current.question) || '';
      thinkingNow = null;
      const steps = (Array.isArray(a.steps) ? a.steps : []).slice(0, 8).map((s) => ({ kind: s.kind === 'warning' ? 'warning' : 'step', label: String(s.label || '').slice(0, 160), where: String(s.where || '').slice(0, 160) }));
      current = {
        state: 'answer', mode,
        id: String(a.id || ''), question: asked || String(a.question || ''), title: String(a.title || ''), text: String(a.text || '').slice(0, 32000),
        steps, model: a.model === 'Pro' || a.model === 'Fast' ? a.model : '', place: String(a.place || ''), combat: !!a.combat,
        picture: pictureOf(a.picture),
        // (No summary since Nov 23 2026, owner: "just reading the actual full answer is going to be more valuable".)
        ...readFrom,
        // Immersive mode (Nov 20 2026): the card's storybook look.
        immersive: !!a.immersive,
        // A Talk reply (owner, Dec 1 2026: "always default read aloud ... unless that feature is muted by a toggle since
        // it's talk mode anyway"): read even with the pop-up's reading off; Talk's own mute sends readAloud false.
        talk: a.readAloud === true,
        // Its look (Dec 1 2026): a caption beside the orb, not the answer card.
        caption: a.talk === true,
        at: Date.now(),
      };
      // The orb keeps thinking until the voice starts (speaking: 'speak'); an answer that won't be read lets it rest.
      talkMode(current.talk || prefs.speak ? 'think' : '');
      last = current;
      moreState = { more: false, part: 0, parts: 0 };
      if (speakingNow) stopSpeaking();
      showFor(readingMs(`${current.title} ${current.text.split(/\s+/).slice(0, 180).join(' ')}`, steps.some((s) => s.kind === 'warning')), 'answer');
      send('card-show', { ...current, ...look() });
      paintRead();
      if (!again) speak(current.talk);
    },
    /**
     * A short note over the game (a followed achievement can be done here, or was just unlocked; Dec 2 2026): the card
     * for a few seconds, never read aloud, and not "the last answer" (Last answer and Go deeper keep the real one). Never
     * over a question being answered or an answer still up.
     */
    note(a) {
      if (!a || !a.text || thinkingNow) return false;
      if (shownAt && current && !current.note) return false;
      current = {
        state: 'answer', mode: 'keys', id: String(a.id || `note-${Date.now()}`), question: '', title: String(a.title || '').slice(0, 160),
        text: String(a.text || '').slice(0, 600), steps: [], model: '', place: '', combat: false, picture: null, readAt: 0,
        immersive: false, talk: false, caption: false, note: true, at: Date.now(),
      };
      moreState = { more: false, part: 0, parts: 0 };
      showFor(Math.max(6000, readingMs(`${current.title} ${current.text}`, false)), 'answer');
      send('card-show', { ...current, ...look() });
      return true;
    },
    /** The same answer, updated (its picture arrived later): the card redraws without restarting its time. */
    update(a) {
      if (!current || !a || String(a.id || '') !== current.id || !shownAt) return false;
      // The same answer with new text (it changed in the app): the card shows it, with time to read it.
      const text = String(a.text || '').slice(0, 32000);
      if (text && text !== current.text) {
        current.text = text;
        current.picture = pictureOf(a.picture);
        current.steps = (Array.isArray(a.steps) ? a.steps : []).slice(0, 8).map((s) => ({ kind: s.kind === 'warning' ? 'warning' : 'step', label: String(s.label || '').slice(0, 160), where: String(s.where || '').slice(0, 160) }));
        moreState = { more: false, part: 0, parts: 0 };
        last = current;
        send('card-show', { ...current, ...look() });
        startTimer(readingMs(text.split(/\s+/).slice(0, 180).join(' '), false));
        return true;
      }
      const picture = pictureOf(a.picture);
      if (JSON.stringify(picture) !== JSON.stringify(current.picture)) {
        const newDrawing = !!(picture && picture.wide && !(current.picture && current.picture.wide));
        current.picture = picture;
        last = current;
        send('card-show', { ...current, ...look() });
        // A drawing arrived (a few seconds after the answer): at least 25 s more to look at it, unless paused.
        if (newDrawing && !pausedLeft && endsAt - Date.now() < 25000) startTimer(25000);
      }
      return true;
    },
    /** More of this answer: the rest in place, then the next part. Its time starts over (reading time for a part). */
    more() {
      if (!current) return;
      if (!shownAt) {
        showFor(30000, 'answer');
        send('card-show', { ...current, ...look() });
      }
      send('card-more');
      startTimer(Math.min(90000, Math.max(25000, readingMs(current.text.split(/\s+/).slice(0, 140).join(' '), false))));
    },
    /** Whether More has more to show (the quick menu then offers it first). */
    canMore: () => !!current && !!shownAt && moreState.more,
    pause,
    resume,
    /** A part is being read aloud (true) or the reading ended (false): the card stays a little after it ends. */
    speaking(on) {
      if (on !== speakingNow) cardLog('speaking', on, { shown: !!shownAt, thinking: !!thinkingNow });
      if (!shownAt || thinkingNow) return;
      if (on && !speakingNow) {
        speakingNow = true;
        paintRead();
        talkMode('speak');
        if (!pausedLeft) {
          clearTimeout(timer);
          pausedLeft = Math.max(1000, endsAt - Date.now());
          send('card-timer', { left: pausedLeft, total, paused: true });
        }
      } else if (!on && speakingNow) {
        // The part was read to its end (a stop goes through stopSpeaking, which leaves the part to read again).
        speakingNow = false;
        if (current && readingPart >= 0) current.readAt = readingPart + 1;
        readingPart = -1;
        // Then 3 s more, and it goes (owner, Nov 23 2026: "the card lasts for maybe 3 more seconds after it is done
        // with its normal reading"). The mouse over it or a video playing still keeps it.
        if (pausedLeft) pausedLeft = current && current.caption ? CAPTION_AFTER_MS : AFTER_READ_MS;
        resume();
        paintRead();
        talkMode('');
        // A Talk reply read to its end: the player can answer straight back without pressing anything (main.cjs
        // listens for 8 seconds; silence ends it).
        if (current && current.caption && prefs.relisten && opts.onTalkDone) opts.onTalkDone();
      }
    },
    /** More of the answer read aloud (the quick menu's "Keep reading"): the next part, the card back if it had gone. */
    keepReading() {
      if (!current) return;
      if (!shownAt) {
        showFor(30000, 'answer');
        send('card-show', { ...current, ...look() });
      }
      if (speakingNow) return;
      speak(true);
    },
    canKeepReading,
    /**
     * Reading aloud stops now and the card goes with it (the controller's combo or the shortcut opened the quick menu;
     * owner, Nov 23 2026: muting "also dismisses it"). Keep reading brings it back and starts that part again.
     */
    stopReading(keepVisible = false) {
      if (!speakingNow) return;
      stopSpeaking();
      if (keepVisible && api.hasReader()) return;
      hide('close');
    },
    hide() {
      current = null;
      hide('close');
    },
    /** Out of sight now; the answer stays for "Open this answer" a little longer. */
    putAway() {
      if (shownAt) hide('other');
    },
    /** Showing (thinking or an answer): answers that arrive now go on it. */
    isShowing: () => !!shownAt,
    /** A question and answer the player deleted (Nov 20 2026): never brought back as the last card; off the card if it's up. */
    forget(id) {
      if (!id) return;
      if (last && last.id === id) last = null;
      if (current && current.id === id) { current = null; if (shownAt) hide('close'); }
    },
    isThinking: () => !!thinkingNow,
    hasReader: () => !!shownAt && !thinkingNow && current?.state === 'answer' && !current.caption,
    readerFocus(on) {
      cardControls = !!on;
      if (on) pause();
      else resume();
      send('card-controls', cardControls);
    },
    readerInput(key) {
      if (!cardControls || !api.hasReader()) return;
      if (key === 'prev' || key === 'next' || key === 'media') {
        if (pausedLeft) pausedLeft = Math.max(pausedLeft, 15000);
        send('card-navigate', key);
      }
    },
    /** Talk is listening (the orb turns green; a card that's out goes, so the orb shows) or not any more. */
    listening(on, keepCard = false) {
      if (on) {
        if (speakingNow) stopSpeaking();
        // (Back and forth keeps the reply's caption up while it listens: it fades by itself.)
        if (shownAt && !thinkingNow && !keepCard) hide('other');
      }
      talkMode(on ? 'listen' : '');
    },
    /** Whether the newest answer is a Talk reply, however long ago (owner, Dec 2 2026: "if someone asks a question and
     * then gets distracted for 5 minutes they should be able to still come back and go deeper"): the fan then puts Go
     * deeper first. */
    talkRecent: () => !!last && !!last.caption,
    /** What was said for the last Talk reply (Go deeper shows it while the full answer is written). */
    lastTalkQuestion: () => (last && last.caption ? String(last.question || '') : ''),
    /** Whether that Talk reply is read aloud (its Mute / Unmute on the fan). */
    talkVoiceOn: () => !!last && !!last.talk,
    /** Say it again: the last Talk reply back as its caption, read from the start. */
    sayAgain() {
      if (!last || !last.caption) return false;
      if (speakingNow) stopSpeaking();
      thinkingNow = null;
      current = { ...last, at: Date.now(), readAt: 0, readStarted: false };
      last = current;
      moreState = { more: false, part: 0, parts: 0 };
      showFor(readingMs(current.text.split(/\s+/).slice(0, 120).join(' '), false), 'answer');
      send('card-show', { ...current, ...look() });
      talkMode('think');
      speak(true);
      return true;
    },
    /** Live mode's state ({on, listening, speaking, left}): the orb's ring and eye (Dec 3 2026). */
    live(o) {
      liveNow = o && typeof o === 'object' ? { on: !!o.on, listening: !!o.listening, speaking: !!o.speaking, left: Number(o.left) || 0 } : { on: false };
      if (alive()) send('orb-live', liveNow);
    },
    /**
     * Live's face (Dec 7 2026, owner-only test): {type:'start', mode:'drawn'|'real', token?, rate?} | {type:'pcm', data, rate}
     * | {type:'end'} (a reply's end) | {type:'stop'} (cut off) | {type:'off'}. Only while the orb's window is up.
     */
    face(m) {
      if (!m || typeof m !== 'object') return;
      if (!alive()) { if (m.type === 'start' && opts.onFaceStatus) opts.onFaceStatus('closed'); return; }
      if (m.type === 'start') faceNow = m.mode === 'real' ? 'real' : 'drawn';
      if (m.type === 'off') faceNow = '';
      send('orb-face', m);
    },
    /** Whether this account has Live (the orb's menu offers it). */
    liveOffered(on) {
      liveOfferedNow = !!on;
      if (alive()) send('orb-live-offered', liveOfferedNow);
    },
    /** How loud the voice is now, 0-1 (the orb moves with it while it listens or a Talk reply is read). */
    level(v) {
      if (!orb.on || !alive()) return;
      send('orb-level', Math.max(0, Math.min(1, Number(v) || 0)));
    },
    /** The last answer back on the card (the fan's "Last answer", Dec 1 2026). */
    recallLast: () => recall(),
    /** The answer "Open this answer" opens: the one on the card, or put away within the last 2 minutes. */
    recent() {
      return current && Date.now() - current.at < 120000 ? current : null;
    },
    /** The last answer back on the card ("Last card" in the quick menu); false with none. */
    recall,
    /** There's a last answer to bring back (and it isn't on the card now). */
    hasLast: () => !!last && !(shownAt && current && current.id === last.id),
    /** The orb is on (Settings): it stands in for the book spine and the quest log's ribbon while the panel is away. */
    orbOn: () => orb.on,
    /** The orb's menu (in the quick menu's window since Dec 7 2026): Mute read-aloud, and Hide until next answer. */
    readAloudOn: () => !!prefs.speak,
    toggleReadAloud: () => toggleSpeak(false),
    hideOrb: () => dispatch({ type: 'hide' }),
    /** The panel went away (true) or came in (false): the orb shows only while it's away. */
    setAway(away) {
      if (!!away === orb.away) return;
      dispatch({ type: 'away', away: !!away });
    },
    /**
     * Where the orb is on screen while it shows (its sphere's square, and whether it's on the right), for the quest
     * log's heads-ups beside it (in place of the spine); null otherwise.
     */
    anchor() {
      if (!alive() || !win.isVisible() || !orbState.look(orb).orb) return null;
      const b = win.getBounds();
      const g = orbState.orbGeometry(scale());
      const right = prefs.corner === 'tr' || prefs.corner === 'br';
      const bottom = prefs.corner === 'bl' || prefs.corner === 'br';
      return {
        rect: { x: right ? b.x + b.width - g.box : b.x, y: bottom ? b.y + b.height - g.box : b.y, width: g.box, height: g.box },
        right,
      };
    },
    /**
     * Where the quick menu's fan flares from (owner, Nov 19 2026), while the orb is on and the panel away: the orb's
     * centre on screen, or with a card out, the card's corner toward the screen's centre (the fan's items act on that
     * card, so it stays in view: More, the hint's next level, Open this answer). `dot`: the orb isn't showing (a card
     * is out, or Hide until next answer), so the fan draws its own hub. null otherwise (the full ring in the middle).
     */
    fanAnchor() {
      if (!orb.on || !orb.away) return null;
      const s = scale();
      const g = orbState.orbGeometry(s);
      const right = prefs.corner === 'tr' || prefs.corner === 'br';
      const bottom = prefs.corner === 'bl' || prefs.corner === 'br';
      const b = alive() ? win.getBounds() : bounds();
      // (A Talk caption sits beside the orb, which stays out: the fan comes from the orb itself.)
      const c = shownAt && !(current && current.caption) && hits.find((r) => r.id === 'card');
      if (c) {
        const off = Math.round(10 * s); // a little off the card's corner, toward the screen's centre
        return {
          hub: { x: Math.round(b.x + (right ? c.x - off : c.x + c.w + off)), y: Math.round(b.y + (bottom ? c.y - off : c.y + c.h + off)) },
          corner: prefs.corner, scale: s, dot: true, card: true,
        };
      }
      return {
        hub: { x: Math.round(right ? b.x + b.width - g.box / 2 : b.x + g.box / 2), y: Math.round(bottom ? b.y + b.height - g.box / 2 : b.y + g.box / 2) },
        corner: prefs.corner, scale: s, dot: !orbState.look(orb).orb && !(shownAt && current && current.caption), card: false,
      };
    },
    /** Seen in the player's screenshots and recordings (the setting), or kept out of every capture. */
    setRecordable(on) {
      recordable = !!on;
      if (alive() && !captureHidden) win.setContentProtection(!recordable);
    },
    /** Kept out of the app's own screenshot about to be taken (the AI's); true if that changed anything. */
    hideForCapture() {
      if (!recordable || captureHidden || !alive() || !win.isVisible()) return false;
      captureHidden = true;
      win.setContentProtection(true);
      return true;
    },
    showAfterCapture() {
      if (!captureHidden) return;
      captureHidden = false;
      if (alive()) win.setContentProtection(!recordable);
    },
    /** The fan is out of the orb (true) or gone (false): the orb glows brighter while it's out. */
    setFan(on) {
      if (fanOn === !!on) return;
      fanOn = !!on;
      if (!fanOn) resume();
      send('orb-fan', fanOn);
    },
    /** The app's look changed (its theme's colour): the orb and the card redraw in it. */
    restyle() {
      send('orb-state', orbLook());
    },
    setPrefs(p) {
      const orbWas = orb.on;
      prefs = {
        size: SCALE[p && p.size] ? p.size : 'm',
        corner: ['tr', 'tl', 'br', 'bl'].includes(p && p.corner) ? p.corner : 'tr',
        speak: !(p && p.speak === false),
        orb: !(p && p.orb === false),
        orbStyle: p && (p.orbStyle === 'q' || p.orbStyle === 'icon') ? p.orbStyle : 'orb',
        // Talk's back and forth (Dec 1 2026, "Desktop Orb Talk" step 2): after a Talk reply is read, listen for an answer.
        // Off unless turned on (owner, Dec 1 2026: "You should have to click it again or press \ again").
        relisten: !!(p && p.relisten === true),
        // The game quieter while Talk listens and speaks (Dec 1 2026).
        quiet: !(p && p.quiet === false),
      };
      if (!prefs.quiet && opts.onTalkMode) opts.onTalkMode('');
      if (prefs.orb !== orbWas) {
        if (!prefs.orb) stopWatch();
        orb = orbState.reduce(orb, { type: 'pref', on: prefs.orb });
        applyMouseMode();
        // Turned off with nothing on the card: the window goes (the spine and the ribbon come back, main.cjs).
        if (!prefs.orb && !shownAt) drop();
        dispatch({ type: 'pref', on: prefs.orb });
      }
      if (alive()) place();
      send('orb-state', orbLook());
    },
  };
  return api;
}

// Keep the result with the existing bounded local card log. Never include a
// screenshot, target, window title, game name or question in this diagnostic.
function logMarkerResult(state, elapsed = 0) {
  if (/^[a-z-]{1,36}$/.test(state)) cardLog('marker', state, Math.round(elapsed));
}
module.exports = { createAnswerCard, readingMs, spokenParts, logMarkerResult };
