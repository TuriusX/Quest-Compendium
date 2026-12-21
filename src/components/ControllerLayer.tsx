/**
 * Controller support for the interface: everything you need without touching a keyboard.
 *
 * Input comes from the desktop app's system-level controller service (electron/controller.cjs) when available,
 * otherwise from the browser Gamepad API (web app, or while the window is focused).
 *
 *   D-pad / left stick  move between stops (src/utils/padStops.ts): each answer, the quick questions, the Ask bar, the
 *                       quest log's rows; A on an answer goes into it, B comes back out
 *   A  select (on the Ask bar: the keyboard)          B  back (closes dialogs, steps out of an answer; never hides the app)
 *   X  voice question (press again to send); on an answer: read it aloud
 *   Y  quick questions (hold: ask out loud, immersive mode); on an answer: its Actions menu
 *   A small prompt bar in the corner shows only the buttons that do something for what's selected (step 2).
 *   Menu  the quick menu (step 3): a ring of actions picked with the right stick or the d-pad, A to choose. It holds
 *         what used to be hidden on L3, R3, View and Menu (they still work): Help me here, Screenshot and ask, Speak,
 *         Find markers again, Quest log, Pro / Fast, Switch game, Type, Settings, Hide the app
 *   View  quest log
 *   LB / RB  Ask, Guide, then the previous / next game   LT / RT  page through long answers   Right stick  scroll
 *   R3 (press the right stick)  switch Pro / Fast for the next question
 *
 * The rest of the app is reached through small window events, so no app logic lives here:
 *   'qc-ask' {text}         send a question        'qc-set-input' {text}   mirror typed text into the question box
 *   'qc-switch-tab' {delta} change compendium      'trigger-voice-record' / 'trigger-auto-screenshot-submit' (existing)
 *   'qc-talk' {state}       hold to talk           'qc-pad-mode' {dir}     bumpers: Ask / Guide / games
 *   'qc-toggle-answer-model'  R3: Pro / Fast
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n';
import { padQuestionList, quickLabelKey } from '../utils/quickQuestions';
import { createRingPointer, nextStop, ringSpot, type Stop } from '../utils/padStops';
import { glyph, styleFromId, type PadStyle } from '../utils/padGlyphs';
import { applySuggestion, buildVocab, deleteWord, suggest, type Vocab } from '../utils/padWords';
import { padClick } from '../utils/padClick';
import { live } from '../utils/liveSession';
import { ONE_TAB } from '../utils/oneTab';
import { useLive, useLiveAvailable } from './LivePanel';
import { AudioLines, BookOpenText, Camera, CircleHelp, Eye, EyeOff, Gamepad2, Keyboard, LocateFixed, Mic, Move, ScanSearch, ScrollText, Settings, Zap } from 'lucide-react';

type Btn = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'start' | 'back' | 'ls' | 'rs';
type PadEvent =
  // A direction says where it came from (the d-pad or the left stick) and whether it's a key-repeat (the quick menu
  // points with the sticks' own direction and takes only fresh d-pad presses).
  | { type: 'button'; button: Btn | 'lt' | 'rt'; src?: 'dpad' | 'stick'; repeat?: boolean }
  | { type: 'scroll'; dy: number }
  | { type: 'talk'; state: 'start' | 'end' }
  // Hold B to go back to the game (owner, Nov 22 2026): 'start' once it's held a moment (the ring fills over ms),
  // 'cancel' when let go too soon (then B's normal press follows), 'done' when the panel goes.
  | { type: 'hold'; button: 'b'; state: 'start' | 'cancel' | 'done'; ms?: number }
  // Either stick's direction while pushed (x right, y up, -1..1), and x = y = 0 once let go: points in the quick menu.
  | { type: 'stick'; x: number; y: number; which?: 'left' | 'right' };

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, ' +
  '[role="button"]:not([aria-disabled="true"]), [role="tab"], [role="option"], [role="switch"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';

const electronAPI = () => (typeof window !== 'undefined' ? (window as any).electronAPI : undefined);
const emit = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

// ---- Helpers for finding what's on screen -------------------------------------------------------------------

function isVisible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  if (r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) return false;
  const cs = getComputedStyle(el as HTMLElement);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.pointerEvents !== 'none';
}

/** The top-most open dialog (full-screen fixed overlay), if any; otherwise the whole page. */
function topScope(): HTMLElement {
  const overlays = Array.from(document.querySelectorAll<HTMLElement>('.fixed.inset-0, [role="dialog"]')).filter(
    (el) => !el.closest('[data-qc-pad-ui]') && isVisible(el) && el.querySelector(FOCUSABLE),
  );
  if (!overlays.length) return document.body;
  overlays.sort((a, b) => (parseInt(getComputedStyle(b).zIndex) || 0) - (parseInt(getComputedStyle(a).zIndex) || 0));
  return overlays[0];
}

function focusables(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.closest('[data-qc-pad-ui]') && isVisible(el));
}

const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** Pick the nearest element in a direction (classic spatial navigation). */
function nextInDirection(from: HTMLElement | null, dir: 'up' | 'down' | 'left' | 'right', items: HTMLElement[]): HTMLElement | null {
  if (!items.length) return null;
  if (!from || !items.includes(from)) return items[0];
  const a = from.getBoundingClientRect();
  const ac = center(a);
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    const bc = center(b);
    const dx = bc.x - ac.x;
    const dy = bc.y - ac.y;
    let primary: number, secondary: number;
    // Sideways distance: none when the two overlap side by side (a wide slider row under a button counts as straight
    // below it), else the gap between them.
    const sideX = Math.max(0, b.left - a.right, a.left - b.right);
    const sideY = Math.max(0, b.top - a.bottom, a.top - b.bottom);
    if (dir === 'down') { if (b.top < a.bottom - 4 && dy <= 4) continue; primary = Math.max(0, b.top - a.bottom); secondary = sideX + Math.abs(dx) * 0.05; }
    else if (dir === 'up') { if (b.bottom > a.top + 4 && dy >= -4) continue; primary = Math.max(0, a.top - b.bottom); secondary = sideX + Math.abs(dx) * 0.05; }
    else if (dir === 'right') { if (b.left < a.right - 4 && dx <= 4) continue; primary = Math.max(0, b.left - a.right); secondary = sideY + Math.abs(dy) * 0.05; }
    else { if (b.right > a.left + 4 && dx >= -4) continue; primary = Math.max(0, a.left - b.right); secondary = sideY + Math.abs(dy) * 0.05; }
    const score = primary + secondary * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  return best;
}

function scrollableIn(scope: HTMLElement): HTMLElement | null {
  const chat = scope.querySelector<HTMLElement>('[data-qc-scroll]');
  if (chat && isVisible(chat)) return chat;
  const candidates = Array.from(scope.querySelectorAll<HTMLElement>('*')).filter((el) => {
    const cs = getComputedStyle(el);
    return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 4 && isVisible(el);
  });
  return candidates.sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? null;
}

// ---- Stops (controller mode step 1, owner Nov 17 2026) ---------------------------------------------------------

/** Marked stops: each answer, the quick questions, the Ask bar (data-pad-stop, data-qc-ask-input). */
const STOP_SEL = '[data-pad-stop], [data-qc-ask-input]';

/**
 * A control worth stopping on: it says something (not an icon-only button), it's big enough to see, and it's not in the
 * header (the header's controls move to the quick menu). The Send button is never one: an empty Send asks about a
 * screenshot, one stray press away.
 */
/** Shown at all (not hidden or collapsed), wherever it is scrolled to. */
function shown(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none';
}

function meaningful(el: HTMLElement): boolean {
  if (el.closest('header') || el.closest('[data-qc-pad-ui]') || el.matches('[data-qc-send], [data-qc-log-popout], [data-pad-stop="quick"], [aria-hidden="true"]')) return false;
  const r = el.getBoundingClientRect();
  if (r.height < 18) return false;
  const text = (el.innerText || (el as HTMLInputElement).value || '').trim();
  return text.length >= 2 || el.matches('textarea, input[type="text"], select');
}

/**
 * The stops on screen now, in two zones: the quest log ('log', every row that says something) and the rest ('main':
 * the marked stops of the conversation, or on other views such as the Guide, the controls that say something).
 */
function gatherStops(): { els: HTMLElement[]; stops: Stop[] } {
  const els: HTMLElement[] = [];
  const add = (el: HTMLElement) => {
    if (!els.includes(el) && isVisible(el)) els.push(el);
  };
  const log = document.querySelector<HTMLElement>('[data-qc-log]');
  if (log && isVisible(log)) focusables(log).filter(meaningful).forEach(add);
  // (Not the quick questions under the answers: with a controller, questions are asked from the quick menu only. Owner,
  // Nov 23 2026: an A press there asked one by accident.)
  const marked = Array.from(document.querySelectorAll<HTMLElement>(STOP_SEL)).filter((el) => !el.closest('[data-qc-log]') && !el.closest('[data-qc-pad-ui]') && !el.matches('[data-pad-stop="quick"]'));
  const ask = marked.find((el) => el.matches('[data-qc-ask-input]'));
  // Answers scrolled out of view still count (up from the oldest one on screen goes on to older ones; the conversation
  // scrolls to it).
  if (ask && isVisible(ask)) marked.forEach((el) => (el.matches('[data-pad-stop="answer"]') ? shown(el) && !els.includes(el) && els.push(el) : add(el)));
  else focusables(document.body).filter((el) => !el.closest('[data-qc-log]') && meaningful(el)).forEach(add);
  const stops = els.map((el, id) => {
    const r = el.getBoundingClientRect();
    return { id, zone: el.closest('[data-qc-log]') ? 'log' : 'main', box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } };
  });
  return { els, stops };
}

/** Where the controller starts: the Ask bar, else the first stop. */
function defaultStop(): HTMLElement | null {
  const box = document.querySelector<HTMLElement>('[data-qc-ask-input]');
  if (box && isVisible(box)) return box;
  return gatherStops().els[0] ?? null;
}

/** Close the top dialog: its close/cancel button if we can find one, else Escape. Returns false if none open. */
function closeTopDialog(): boolean {
  const scope = topScope();
  if (scope === document.body) return false;
  const buttons = focusables(scope).filter((el) => el.tagName === 'BUTTON');
  const closeBtn =
    buttons.find((b)=>b.hasAttribute('data-qc-cancel')) ||
    buttons.find((b) => b.querySelector('svg.lucide-x, svg[data-icon="close"]')) ||
    buttons.find((b) => /close|cerrar|fechar|cancel|✕|×/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.title ?? ''} ${b.textContent ?? ''}`));
  if (closeBtn) {
    closeBtn.click();
    return true;
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
}

// ---- Input sources ------------------------------------------------------------------------------------------

/** Browser Gamepad API (standard mapping), with the same repeat behavior as the desktop service. */
function useGamepadPolling(enabled: boolean, talkButton: string, onEvent: (e: PadEvent) => void) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const MAP: [number, Btn][] = [[0, 'a'], [1, 'b'], [2, 'x'], [3, 'y'], [4, 'lb'], [5, 'rb'], [8, 'back'], [9, 'start'], [10, 'ls'], [11, 'rs']];
    const prev = new Set<Btn>();
    const rep: Record<string, { since: number; last: number } | null> = { up: null, down: null, left: null, right: null, lt: null, rt: null };
    // Hold to talk on one button: held 350 ms starts listening, letting go sends; a tap is its normal press.
    let talkSince: number | null = null, talking = false;
    let lastScroll = 0;
    let lastStick = 0;
    let stickOut = false;
    let lastStickL = 0;
    let stickOutL = false;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!document.hasFocus()) return;
      const pads = Array.from(navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[];
      if (!pads.length) return;
      const t = performance.now();
      const down = new Set<Btn>();
      const dpad = new Set<string>();
      let lx = 0, ly = 0, ry = 0, rx = 0;
      for (const p of pads) {
        for (const [i, name] of MAP) if (p.buttons[i]?.pressed) down.add(name);
        if (p.buttons[12]?.pressed) down.add('up');
        if (p.buttons[13]?.pressed) down.add('down');
        if (p.buttons[14]?.pressed) down.add('left');
        if (p.buttons[15]?.pressed) down.add('right');
        for (const [i, d] of [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']] as const) if (p.buttons[i]?.pressed) dpad.add(d);
        if (Math.abs(p.axes[0] ?? 0) > Math.abs(lx)) lx = p.axes[0] ?? 0;
        if (Math.abs(p.axes[1] ?? 0) > Math.abs(ly)) ly = p.axes[1] ?? 0;
        if (Math.abs(p.axes[3] ?? 0) > Math.abs(ry)) ry = p.axes[3] ?? 0;
        if (Math.abs(p.axes[2] ?? 0) > Math.abs(rx)) rx = p.axes[2] ?? 0;
        if ((p.buttons[6]?.value ?? 0) > 0.5) down.add('lt' as Btn);
        if ((p.buttons[7]?.value ?? 0) > 0.5) down.add('rt' as Btn);
      }
      if (ly < -0.55) down.add('up');
      if (ly > 0.55) down.add('down');
      if (lx < -0.55) down.add('left');
      if (lx > 0.55) down.add('right');
      const tb = talkButton !== 'off' ? (talkButton as Btn) : null;
      if (tb) {
        if (down.has(tb)) {
          if (talkSince === null) talkSince = t;
          if (!talking && t - talkSince >= 350) { talking = true; onEventRef.current({ type: 'talk', state: 'start' }); }
        } else if (talkSince !== null) {
          if (talking) onEventRef.current({ type: 'talk', state: 'end' });
          else onEventRef.current({ type: 'button', button: tb });
          talkSince = null; talking = false;
        }
      }
      // L3 and R3 have no action of their own (owner, Nov 18 2026: only the quick menu's L3 + R3 hold uses them).
      for (const [, name] of MAP) if (name !== tb && name !== 'ls' && name !== 'rs' && down.has(name) && !prev.has(name)) onEventRef.current({ type: 'button', button: name });
      for (const d of ['up', 'down', 'left', 'right', 'lt', 'rt'] as const) {
        if (!down.has(d as Btn)) { rep[d] = null; continue; }
        const r = rep[d];
        const every = d === 'lt' || d === 'rt' ? 330 : 110;
        const src = d === 'lt' || d === 'rt' ? undefined : dpad.has(d) ? ('dpad' as const) : ('stick' as const);
        if (!r) { rep[d] = { since: t, last: t }; onEventRef.current({ type: 'button', button: d, src }); }
        else if (t - r.since > 380 && t - r.last > every) { r.last = t; onEventRef.current({ type: 'button', button: d, src, repeat: true }); }
      }
      if (Math.abs(ry) > 0.25 && t - lastScroll > 33) { lastScroll = t; onEventRef.current({ type: 'scroll', dy: Math.round(ry * 42) }); }
      if (Math.hypot(rx, ry) > 0.55 && t - lastStick > 50) { lastStick = t; stickOut = true; onEventRef.current({ type: 'stick', which: 'right', x: rx, y: -ry }); }
      else if (stickOut && Math.hypot(rx, ry) <= 0.55) { stickOut = false; onEventRef.current({ type: 'stick', which: 'right', x: 0, y: 0 }); }
      if (Math.hypot(lx, ly) > 0.55 && t - lastStickL > 50) { lastStickL = t; stickOutL = true; onEventRef.current({ type: 'stick', which: 'left', x: lx, y: -ly }); }
      else if (stickOutL && Math.hypot(lx, ly) <= 0.55) { stickOutL = false; onEventRef.current({ type: 'stick', which: 'left', x: 0, y: 0 }); }
      prev.clear();
      for (const [, name] of MAP) if (down.has(name)) prev.add(name);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [enabled, talkButton]);
}

// ---- On-screen keyboard layouts -----------------------------------------------------------------------------

const LETTERS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', "'"],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '?'],
];
const SYMBOLS = [
  ['á', 'é', 'í', 'ó', 'ú', 'à', 'â', 'ê', 'ô', 'ü'],
  ['ñ', 'ç', 'ã', 'õ', '¿', '¡', '!', '-', ':', ';'],
  ['(', ')', '"', '/', '@', '#', '&', '+', '=', '*'],
  ['%', '$', '€', '_', '<', '>', '[', ']', '~', '…'],
];
const ALL_SPECIALS = ['shift', 'symbols', 'space', 'backspace', 'quick', 'send'] as const;
type Special = (typeof ALL_SPECIALS)[number];
// One question tab (Dec 13 2026): one send key (the server picks the quick reply or a real answer), no Quick key.
const SPECIALS: readonly Special[] = ONE_TAB ? ALL_SPECIALS.filter((k) => k !== 'quick') : ALL_SPECIALS;

// ---- The layer ----------------------------------------------------------------------------------------------

export function ControllerLayer({
  enabled, accentColor,
  padStyle = 'auto',
  talkButton = 'y',
  logAttached = false,
  intro = true,
  comboLabel = '',
  context,
}: {
  enabled: boolean;
  accentColor?: string;
  padStyle?: 'auto' | PadStyle;
  talkButton?: string;
  logAttached?: boolean;
  intro?: boolean;
  /** The open combo as the player's controller names it ("Hold L3 + R3"), for the first-time guide. */
  comboLabel?: string;
  /** What the quick menu's question list fits to (App): the quest log's Now goal, a fight, anything asked yet. */
  context?: { goal: string; combat: boolean; asked: boolean };
}) {
  const [talking, setTalking] = useState(false);
  // The chat is recording a voice question (ChatArea's 'qc-recording'): A sends it, and the hint bar says so.
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef(false);
  recordingRef.current = recording;
  useEffect(() => {
    const on = (e: Event) => setRecording(!!(e as CustomEvent).detail?.on);
    window.addEventListener('qc-recording', on);
    return () => window.removeEventListener('qc-recording', on);
  }, []);
  const t = useT();
  const locale = useLocale();
  const [padMode, setPadMode] = useState(false);
  // Hold B: the ring around B, filling over ms (key restarts its animation).
  const [exitHold, setExitHold] = useState<null | { ms: number; key: number }>(null);
  const [panel, setPanel] = useState<null | 'questions' | 'keyboard' | 'actions' | 'quick'>(null);
  const [qmIndex, setQmIndex] = useState(0);
  const ringPointer = useRef(createRingPointer());
  // The Actions menu (Y on an answer): everything the mouse version offers for it, as one list.
  const [actions, setActions] = useState<{ label: string; run: () => void }[]>([]);
  const [aIndex, setAIndex] = useState(0);
  // What the controller is on, for the prompt bar: 'ask' | 'quick' | 'answer' | 'card' | 'log' | 'other'.
  const [kind, setKind] = useState('ask');
  // On a web page in the Guides tab (the controller drives the page; its own prompts).
  const [onPage, setOnPage] = useState(false);
  // The first time a controller is used (step 6): one screen with the layout. A or B closes it for good.
  const [showIntro, setShowIntro] = useState(false);
  useEffect(() => {
    if (!padMode || !intro) return;
    try {
      if (!localStorage.getItem('qc-pad-intro-seen')) setShowIntro(true);
    } catch {
      /* no storage: skip it */
    }
  }, [padMode, intro]);
  const closeIntro = () => {
    setShowIntro(false);
    try {
      localStorage.setItem('qc-pad-intro-seen', '1');
    } catch {
      /* shown again next time */
    }
  };
  // Button names (step 4): the setting, else what the controller says it is (only readable while the panel has focus;
  // the system-level reader can't tell), else Xbox.
  const [detected, setDetected] = useState<PadStyle | null>(null);
  const style: PadStyle = padStyle !== 'auto' ? padStyle : detected || 'xbox';
  useEffect(() => {
    if (padStyle !== 'auto' || typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const look = () => {
      for (const p of Array.from(navigator.getGamepads() || [])) {
        const s = p && styleFromId(p.id);
        if (s) return setDetected(s);
      }
    };
    look();
    window.addEventListener('gamepadconnected', look);
    const timer = setInterval(look, 3000);
    return () => {
      window.removeEventListener('gamepadconnected', look);
      clearInterval(timer);
    };
  }, [padStyle]);
  // The panel tabs' bumper badges (index.css: [data-qc-tabs]) follow the style.
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--qc-g-lb', JSON.stringify(glyph('lb', style).text));
    root.setProperty('--qc-g-rb', JSON.stringify(glyph('rb', style).text));
  }, [style]);
  const [qIndex, setQIndex] = useState(0);
  const [text, setText] = useState('');
  const [kb, setKb] = useState({ row: 1, col: 0, shift: false, symbols: false });
  const [desktopPad, setDesktopPad] = useState<boolean | null>(null);
  const focusedRef = useRef<HTMLElement | null>(null);
  // Inside an answer (A on it): the d-pad moves among its own controls; B comes back out to the answer.
  const cardRef = useRef<HTMLElement | null>(null);
  // The focus is out of date (the panel was hidden, or controller mode ended): the next press starts from the Ask bar
  // instead of acting on a control the player can't see is selected.
  const staleRef = useRef(true);
  // The controller is in the attached quest log (RB from Ask, LB from Guide): up / down move its highlight, A ticks,
  // B or LB goes back to Ask, RB on to Guide. The log is another window: it's driven through the app.
  const [logFocus, setLogFocus] = useState(false);
  const logKey = (action: string) => (window as any).electronAPI?.trackerKey?.(action);
  useEffect(() => {
    // Docked, the log is part of this page (components/QuestLog.tsx): the controller just moves into it (Now's box), and
    // the d-pad, A and B work there like anywhere else. Popped out (or tucked in), it's driven through the app.
    const on = () => {
      const docked = document.querySelector<HTMLElement>('[data-qc-log] [data-qc-log-now]:not([disabled])')
        || document.querySelector<HTMLElement>('[data-qc-log] button:not([disabled])');
      if (docked) { setFocusRef.current(docked); return; }
      setLogFocus(true);
      logKey('focus');
    };
    // Somewhere asked for the controller's focus (a new answer's "Set as Now").
    const focusEl = (e: Event) => {
      const el = (e as CustomEvent).detail?.el;
      if (el instanceof HTMLElement && document.documentElement.classList.contains('qc-pad')) setFocusRef.current(el);
    };
    window.addEventListener('qc-log-focus', on);
    window.addEventListener('qc-pad-focus', focusEl);
    return () => { window.removeEventListener('qc-log-focus', on); window.removeEventListener('qc-pad-focus', focusEl); };
  }, []);
  // Out of the log when controller mode ends or the log goes (detached, put away, the panel hidden).
  useEffect(() => {
    if (logFocus && (!padMode || !logAttached || !enabled)) { setLogFocus(false); logKey('blur'); }
  }, [logFocus, padMode, logAttached, enabled]);

  // The quick questions (src/utils/quickQuestions.ts): the starters, then the ones behind "More" (and "Just a hint"
  // with hint mode on).
  // The quick questions list, fitted to the moment (the quest log's Now goal, a fight, after an answer): the same list
  // in the panel and in the quick menu over the game.
  const quickIds = padQuestionList({ goal: context?.goal, combat: context?.combat, asked: context?.asked });
  const questionLabels = quickIds.map((id) => (id === 'goal' ? t('pad.askGoal', { goal: context?.goal || '' }) : t(quickLabelKey(id))));
  const askListed = (i: number) => {
    const id = quickIds[i];
    if (!id) return;
    emit('qc-ask', id === 'goal' ? { text: questionLabels[i] } : { text: questionLabels[i], quick: id });
  };
  const askListedRef = useRef(askListed);
  askListedRef.current = askListed;

  // Controller mode shows the focus ring and button hints; any mouse or keyboard use hides them again.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('qc-pad', padMode && enabled);
    if (!padMode) return;
    const exit = (e: Event) => {
      if ((e as MouseEvent).isTrusted === false) return;
      setPadMode(false);
      setPanel(null);
      staleRef.current = true;
      cardRef.current = null;
    };
    const onMove = (e: MouseEvent) => {
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 8) exit(e);
    };
    window.addEventListener('mousedown', exit, true);
    window.addEventListener('keydown', exit, true);
    window.addEventListener('mousemove', onMove, true);
    return () => {
      window.removeEventListener('mousedown', exit, true);
      window.removeEventListener('keydown', exit, true);
      window.removeEventListener('mousemove', onMove, true);
    };
  }, [padMode, enabled]);

  useEffect(() => () => document.documentElement.classList.remove('qc-pad'), []);

  const setFocus = useCallback((el: HTMLElement | null) => {
    if (focusedRef.current) focusedRef.current.removeAttribute('data-qc-pad-focus');
    focusedRef.current = el;
    setKind(
      !el ? 'other'
        : el.matches('input[type="range"]') ? 'slider'
        : el.matches('[data-qc-ask-input]') ? 'ask'
        : el.matches('[data-pad-stop="quick"]') ? 'quick'
        : el.matches('[data-pad-stop="answer"]') ? 'answer'
        : cardRef.current && cardRef.current.contains(el) ? 'card'
        : el.closest('[data-qc-log]') ? 'log'
        : el.closest('[role="dialog"], .fixed.inset-0') ? 'dialog'
        : 'other',
    );
    if (!el) return;
    el.setAttribute('data-qc-pad-focus', ''); // an attribute: React redraws class lists (a tab that changes its look), not this
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);
  const setFocusRef = useRef(setFocus);
  setFocusRef.current = setFocus;

  // The keyboard's caret (where letters go; LT / RT move it) and its word suggestions (step 5), from what's on screen.
  const [caret, setCaret] = useState(0);
  const vocabRef = useRef<Vocab>(new Map());
  // Where the on-screen keyboard types: the Ask box, the Guides tab's address bar, or a text box in a web page there.
  const kbTargetRef = useRef<{ kind: 'ask' } | { kind: 'address'; el: HTMLInputElement } | { kind: 'page'; id: string }>({ kind: 'ask' });
  const openKeyboard = useCallback((target?: { kind: 'address'; el: HTMLInputElement } | { kind: 'page'; id: string; value: string }) => {
    kbTargetRef.current = !target ? { kind: 'ask' } : target.kind === 'page' ? { kind: 'page', id: target.id } : target;
    const box = document.querySelector<HTMLTextAreaElement>('[data-qc-ask-input]');
    // (The address bar starts empty, like a browser's selected address: what's typed replaces it.)
    const value = !target ? box?.value ?? '' : target.kind === 'page' ? target.value : '';
    if (target?.kind === 'address') target.el.focus();
    setText(value);
    setCaret(value.length);
    setKb({ row: 1, col: 0, shift: false, symbols: false });
    // Words and names to suggest: the game (header), the quest log, the latest answers.
    const texts = [
      document.querySelector<HTMLElement>('header')?.innerText || '',
      document.querySelector<HTMLElement>('[data-qc-log]')?.innerText || '',
      ...Array.from(document.querySelectorAll<HTMLElement>('[data-pad-stop="answer"]')).slice(-6).map((el) => el.innerText),
    ];
    vocabRef.current = buildVocab(texts);
    setPanel('keyboard');
  }, []);

  /**
   * The quick menu (step 3): what used to sit on hidden buttons, in one ring. Trimmed Dec 2 2026 (owner: "there are too
   * many and it makes it flare out farther for no reason"): Help me here, Screenshot and ask (every question over the
   * game takes one), Find on screen (markers off), Switch game (the running game's compendium opens by itself),
   * Settings and Hide (in the panel and on the orb's menu) left. Talk is back on the desktop's too (owner, Dec 6 2026:
   * the orb's click asked by accident, so it's held to talk now and a click opens this, with Talk in it).
   */
  const desktop = !!electronAPI();
  // Live mode (Dec 3 2026, owner: "a live button pretty prominently in through the orb"): first on the quick menu where
  // this account has it (an owner-only alpha for now, its words English).
  const liveOffered = useLiveAvailable();
  const liveOn = useLive().state !== 'off';
  useEffect(() => { electronAPI()?.liveOffered?.(liveOffered); }, [liveOffered]);
  const quickMenu: { key: string; label: string; Icon: React.ComponentType<{ className?: string }>; run: () => void }[] = [
    // The full, thorough answer, asked out loud (owner, Dec 2 2026: "one of the flare out buttons should be the option to
    // choose the deeper ask function out right instead of talking and going deeper").
    ...(liveOffered ? [{ key: 'live', label: liveOn ? 'End Live' : 'Live', Icon: Eye, run: () => live.request(liveOn ? 'stop' : 'start') }] : []),
    // Talk: say something, the short reply spoken (it listens until the player stops talking).
    // One question tab (Dec 13 2026): the wheel is Ask (spoken, the server picks the quick reply or a real answer) and
    // the keyboard. The item keeps the key 'talk' (main.cjs points at it and holds to talk with it).
    { key: 'talk', label: t(ONE_TAB ? 'main.one' : 'main.talk'), Icon: AudioLines, run: () => emit('qc-talk', { state: 'tauto' }) },
    // (Quick and Full by the modes' own names on the wheel, Dec 7 2026: the wheel is just these two and Type.)
    ...(ONE_TAB ? [] : [{ key: 'speak', label: t('main.ask'), Icon: BookOpenText, run: () => emit('trigger-voice-record') }]),
    { key: 'questions', label: t('pad.suggested'), Icon: CircleHelp, run: () => { setQIndex(0); setPanel('questions'); } },
    { key: 'log', label: t('pad.questLog'), Icon: ScrollText, run: () => emit('qc-toggle-log') },
    { key: 'type', label: t('pad.keyboard'), Icon: Keyboard, run: () => openKeyboardRef.current() },
    // Settings, straight from the game (owner, Dec 2 2026: "we need a settings button in the flare out menu for quicker access").
    ...(desktop ? [{ key: 'settings', label: t('common.settings'), Icon: Settings, run: () => electronAPI()?.openSettingsWindow?.() }] : []),
  ];

  /** The answer the controller is on (the answer itself, or a control inside it). */
  const currentAnswer = (): HTMLElement | null => {
    const el = (document.activeElement as HTMLElement | null) || focusedRef.current;
    return (el?.closest?.('[data-pad-stop="answer"]') as HTMLElement | null) || null;
  };
  /**
   * The Actions menu for an answer: its own buttons in order (read aloud, 👍 / 👎, pin, the markers' Show / Hide and
   * Find again), then what its ⋯ menu holds (save to notes, copy, report), run without opening that menu.
   */
  const openActions = useCallback((answer: HTMLElement) => {
    const items: { label: string; run: () => void }[] = [];
    const seen = new Set<string>();
    for (const el of Array.from(answer.querySelectorAll<HTMLElement>('[data-pad-action]'))) {
      const label = (el.getAttribute('data-pad-label') || el.getAttribute('aria-label') || el.title || el.innerText || '').trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      items.push({ label, run: () => el.click() });
    }
    const id = answer.getAttribute('data-msg-id') || '';
    for (const [action, key] of [['save', 'chat.saveTitle'], ['copy', 'chat.copy'], ['report', 'report.tooltip']] as const) {
      items.push({ label: t(key), run: () => emit('qc-answer-action', { id, action }) });
    }
    setActions(items);
    setAIndex(0);
    setPanel('actions');
  }, [t]);

  /** The Guides tab's web page, when it's on screen and the controller can drive it (no dialog or panel over it). */
  const guidePage = (): { id: string } | null => {
    if (panel || topScope() !== document.body) return null;
    const el = document.querySelector<HTMLElement>('[data-gb-page]');
    if (!el || !isVisible(el)) return null;
    const id = el.getAttribute('data-gb-page') || '';
    return id ? { id } : null;
  };
  const lastLinkStep = useRef(0);
  const guidePageRef = useRef(guidePage);
  guidePageRef.current = guidePage;
  useEffect(() => {
    if (!padMode) return;
    const iv = setInterval(() => {
      const now = !!guidePageRef.current();
      setOnPage((was) => {
        // Onto the page: the ring leaves the app's own controls (the page shows its own on the picked link).
        if (now && !was) setFocusRef.current(null);
        return now;
      });
    }, 350);
    return () => clearInterval(iv);
  }, [padMode]);
  /** Y on a web page: the browser's actions (the Guides tab does them; GuidesBrowser 'qc-gb'). */
  const openBrowserActions = () => {
    const a = (act: string) => () => emit('qc-gb', { act });
    setActions([
      { label: t('gb.home'), run: a('home') },
      { label: t('gb.forward'), run: a('forward') },
      { label: t('gb.reload'), run: a('reload') },
      { label: t('gb.nextTab'), run: a('next-tab') },
      { label: t('gb.prevTab'), run: a('prev-tab') },
      { label: t('gb.newTab'), run: a('new-tab') },
      { label: t('gb.closeTab'), run: a('close-tab') },
      { label: t('gb.favToggle'), run: a('fav') },
      { label: t('gb.openExternal'), run: a('external') },
    ]);
    setAIndex(0);
    setPanel('actions');
  };
  const showIntroRef = useRef(showIntro);
  showIntroRef.current = showIntro;
  const openKeyboardRef = useRef(openKeyboard);
  openKeyboardRef.current = openKeyboard;

  // The quick menu over the game (electron/wheel.cjs): the desktop app shows it, not the panel, when the controller's
  // open combo is used with the panel away. It gets this menu's labels (plus "Open the panel" first; Hide the app means
  // nothing there), and sends back what was picked.
  const quickMenuRef = useRef(quickMenu);
  quickMenuRef.current = quickMenu;
  const quickIdsRef = useRef(quickIds);
  quickIdsRef.current = quickIds;
  useEffect(() => {
    const api = electronAPI();
    // Only the panel sends these (the Settings window has a controller layer too, without the game's context).
    if (!api?.setQuickMenu || /settings/.test(window.location.hash)) return;
    const accent = accentColor || getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim();
    api.setQuickMenu(
      [{ key: 'panel', label: t('pad.openPanel') }, ...quickMenuRef.current.filter((i) => i.key !== 'hide').map(({ key, label }) => ({ key, label }))],
      {
        title: t('pad.quickMenu'), listening: t('pad.listening'), listeningTap: t('pad.listeningTap'), select: t('pad.select'), close: t('common.close'),
        ask: t('pad.ask'), cancel: t('common.cancel'), back: t('pad.back'), accent, glyphs: { a: glyph('a', style), b: glyph('b', style), y: glyph('y', style), rb: glyph('rb', style), lb: glyph('lb', style) },
        // The orb's menu (owner, Dec 7 2026: the wheel is Quick, Full and Type; "everything else can be placed in a right
        // click on the orb elegantly designed to work with controller and keyboard"): Y / Tab / a right-click open it.
        menuMore: t('orb.menuMore'), menuAnswer: t('orb.menuAnswer'), menuRight: t('orb.menuRight'), mute: t('orb.readAloud'), hide: t('orb.hide'),
        // The fan from the orb (Nov 19 2026): how to pick with the mouse, and opening / closing its outer ring.
        fanClick: t('orb.fanClick'), holdTalk: t('orb.holdTalk'), holdTalkOrb: t('orb.holdTalkOrb'), holdKey: t('orb.holdKey'), fanMore: t('orb.fanMore'), fanLess: t('orb.fanLess'), fanRest: t('orb.fanRest'),
        // Opened from the keyboard (the quick menu shortcut): how to point, and listening with Enter.
        aim: t('pad.wheelAim'), listeningKeys: t('pad.listeningKeys'), listeningAuto: t('pad.listeningAuto'),
        // The quick questions list (its own view in the ring), the answer card's words, and the items the desktop app
        // adds or swaps in (electron/main.cjs).
        questionsTitle: t('pad.suggested'), questions: quickIds.map((key, i) => ({ key, label: questionLabels[i] })),
        thinking: t('pad.cardThinking'), more: t('pad.cardMore'), spoken: t('pad.cardSpoken'), openAnswer: t('pad.openAnswer'), backToGame: t('pad.backToGame'),
        moreAnswer: t('card.moreAnswer'), keepReading: t('card.keepReading'), lastCard: t('orb.lastCard'),
        // Talk first on the fan after a Talk reply (Dec 1 2026, "Desktop Orb Talk" step 2).
        answerBack: t('orb.answerBack'), goDeeper: t('orb.goDeeper'), sayAgain: t('orb.sayAgain'), talkMute: t('orb.talkMute'), talkUnmute: t('orb.talkUnmute'),
        // The pop-up answer's own words (electron/answerCard.html).
        card: {
          thinking: t('pad.cardThinking'), gotScreen: t('card.gotScreen'), sending: t('card.sending'), asking: t('card.asking'), proChecking: t('card.proChecking'),
          yourScreen: t('card.yourScreen'), more: t('card.more'), open: t('card.open'), moreBelow: t('card.moreBelow'), part: t('card.part'),
          back: t('gb.back'), close: t('visual.close'), video: t('visual.video'), picture: t('visual.picture'),
          menu: t('pad.quickMenu'), keep: t('card.keepReading'),
          padMore: t('card.padMore'), padOpen: t('card.padOpen'), padKeep: t('card.padKeep'), keysKeep: t('card.keysKeep'), keysOpen: t('card.keysOpen'), combo: comboLabel,
          // The Talk caption (Dec 1 2026): its Go deeper button, and where the rest of Talk's actions are.
          goDeeper: t('orb.goDeeper'), capHint: t('orb.capHint', { combo: comboLabel }),
          mute: t('card.mute'), unmute: t('card.unmute'),
          play: t('visual.play'), pin: t('visual.pin'), pinTitle: t('visual.pinTitle'), startsAt: t('visual.startsAt'),
          // The orb in the card's corner (Nov 19 2026): its menu, its tooltip and its how-to-ask line.
          orbOpen: t('orb.open'), orbLog: t('orb.log'), orbAsk: t('orb.ask'), orbMute: t('orb.mute'), orbHide: t('orb.hide'), orbTip: t('orb.tip'),
          orbHint: t('orb.hint'), orbHintPad: t('orb.hintPad'),
          askShot: t('pad.shotAsk'), askHelp: t('set.locateKey'), askSpoken: t('pad.cardSpoken'),
          notHeard: t('card.notHeard'), notHeardBody: t('card.notHeardBody'),
        },
      },
    );
  }, [accentColor, locale, t, style, questionLabels.join('\n'), quickIds.join(','), comboLabel, liveOffered, liveOn]);
  useEffect(() => {
    electronAPI()?.onQuickAction?.((key: string) => {
      // Speak from the ring: listening while it's up; A asks, B cancels.
      // (Go deeper carries the caption's question: 'talk-deeper|<question>', main.cjs goDeeper.)
      if (key.startsWith('talk-deeper')) return emit('qc-talk', { state: 'deeper', question: key.slice('talk-deeper|'.length) });
      if (key.startsWith('talk-')) return emit('qc-talk', { state: key.slice(5) });
      // Live from the orb's menu: on or off.
      if (key === 'live-toggle' && liveOffered) return live.request('toggle');
      // A quick question picked from the list over the game.
      if (key.startsWith('ask:')) {
        const i = quickIdsRef.current.indexOf(key.slice(4) as never);
        if (i >= 0) askListedRef.current(i);
        return;
      }
      // "Open this answer": the panel came in; the focus goes to that answer once it has settled.
      if (key.startsWith('answer:')) {
        const id = key.slice(7);
        emit('qc-scroll-to-msg', { id });
        setTimeout(() => {
          const el = document.querySelector<HTMLElement>(`[data-pad-stop="answer"][data-msg-id="${CSS.escape(id)}"]`);
          if (el) setFocusRef.current(el);
        }, 350);
        return;
      }
      quickMenuRef.current.find((i) => i.key === key)?.run();
    });
  }, []);

  const typeText = useCallback((next: string, nextCaret: number) => {
    setText(next);
    setCaret(Math.max(0, Math.min(next.length, nextCaret)));
    const tgt = kbTargetRef.current;
    if (tgt.kind === 'ask') emit('qc-set-input', { text: next });
    else if (tgt.kind === 'address') {
      // React keeps its own copy of the value: set it the way typing would.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(tgt.el, next);
      tgt.el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, []);
  const suggestions = panel === 'keyboard' ? suggest(vocabRef.current, text, caret) : [];

  const pressKey = useCallback(
    (key: string | Special) => {
      if (key === 'shift') return setKb((k) => ({ ...k, shift: !k.shift }));
      if (key === 'symbols') return setKb((k) => ({ ...k, symbols: !k.symbols }));
      const at = Math.min(caret, text.length);
      if (key === 'space') return typeText(text.slice(0, at) + ' ' + text.slice(at), at + 1);
      if (key === 'backspace') return at > 0 && typeText(text.slice(0, at - 1) + text.slice(at), at - 1);
      if (key === 'send' || key === 'quick') {
        const tgt = kbTargetRef.current;
        kbTargetRef.current = { kind: 'ask' };
        if (tgt.kind === 'address') tgt.el.form?.requestSubmit();
        else if (tgt.kind === 'page') void electronAPI()?.guideBrowser?.pad(tgt.id, { fill: text, submit: true });
        // Quick: a typed Quick question, its reply on the orb's caption over the game, as a spoken one's is (App.tsx).
        else if (text.trim() && key === 'quick') { emit('qc-set-input', { text: '' }); emit('qc-talk-typed', { text: text.trim() }); }
        else if (text.trim()) emit('qc-ask', { text: text.trim() });
        setText('');
        setCaret(0);
        setPanel(null);
        return;
      }
      const ch = kb.shift ? key.toUpperCase() : key;
      typeText(text.slice(0, at) + ch + text.slice(at), at + ch.length);
      if (kb.shift) setKb((k) => ({ ...k, shift: false }));
    },
    [text, caret, kb.shift, typeText],
  );
  /** A word suggestion in place of the word being typed. */
  const pickSuggestion = (word: string | undefined) => {
    if (!word) return;
    const r = applySuggestion(text, Math.min(caret, text.length), word);
    typeText(r.text, r.caret);
    setKb((k) => (k.row < 0 ? { ...k, row: 0, col: 0 } : k));
  };

  const handle = useCallback(
    (e: PadEvent) => {
      if (!enabled) return;
      if (e.type === 'hold') {
        setExitHold(e.state === 'start' ? { ms: e.ms || 700, key: Date.now() } : null);
        return;
      }
      if (!padMode || staleRef.current) {
        // Into controller mode, or back after the panel was away: the focus starts fresh, on the Ask bar ("Open a tab
        // for X?" when it's showing), so a press never acts on a control the player can't see is selected. The press
        // still counts (A types, X speaks, Y asks a quick question), except a direction or B, which just shows where
        // the focus is.
        setPadMode(true);
        staleRef.current = false;
        cardRef.current = null;
        // The very first time: the guide comes up first, and this press only opens it.
        let seen = true;
        try {
          seen = !!localStorage.getItem('qc-pad-intro-seen');
        } catch {
          /* no storage */
        }
        if (intro && !seen) {
          setShowIntro(true);
          setFocus(defaultStop());
          return;
        }
        if (e.type === 'button' && !panel) {
          const offer = document.querySelector<HTMLElement>('[data-qc-offer-open]');
          if (offer && e.button === 'a') { offer.click(); return; }
          setFocus(offer || defaultStop());
          if (['up', 'down', 'left', 'right', 'b'].includes(e.button)) return;
        }
      }

      // Either stick points in the quick menu; elsewhere its direction means nothing (the right one scrolls, the left
      // one moves as directions).
      if (e.type === 'stick') {
        if (panel === 'quick') {
          const i = ringPointer.current.stick(e.which === 'left' ? 'left' : 'right', e.x, e.y, quickMenu.length);
          if (i !== null) setQmIndex(i);
        }
        return;
      }
      if (showIntroRef.current) {
        if (e.type === 'button' && (e.button === 'a' || e.button === 'b')) closeIntro();
        return;
      }
      if (e.type === 'scroll') {
        if (panel === 'quick') return;
        const pg = !panel ? guidePage() : null;
        if (pg) return void electronAPI()?.guideBrowser?.pad(pg.id, { scroll: -e.dy });
        const el = scrollableIn(topScope());
        if (el) el.scrollBy({ top: e.dy });
        return;
      }
      // Hold to talk (immersive mode): the chat listens while held and sends when let go.
      if (e.type === 'talk') {
        setPanel(null);
        setTalking(e.state === 'start');
        emit('qc-talk', { state: e.state });
        return;
      }
      const b = e.button;
      // A voice question recording (Speak on the quick menu): A sends it (owner, Nov 18 2026: no X shortcut any more).
      if (recordingRef.current && b === 'a') {
        emit('trigger-voice-record');
        return;
      }
      // In the attached quest log.
      if (logFocus) {
        if (b === 'up' || b === 'down') logKey(b === 'down' ? 'next' : 'prev');
        // X removes the highlighted item (Undo shows in the log); there are no tick boxes (Nov 20 2026).
        else if (b === 'a') logKey('check');
        else if (b === 'x') logKey('remove');
        else if (b === 'b' || b === 'rb') {
          setLogFocus(false);
          logKey('blur');
          if (b === 'rb') emit('qc-pad-mode', { dir: 1, fromLog: true });
        }
        return;
      }
      // Triggers page through long answers (and lists), most of a screen at a time. (In the keyboard: the caret.)
      if ((b === 'lt' || b === 'rt') && panel !== 'keyboard') {
        const pg = !panel ? guidePage() : null;
        if (pg) return void electronAPI()?.guideBrowser?.pad(pg.id, { page: b === 'rt' ? -1 : 1 });
        const el = scrollableIn(topScope());
        if (el) el.scrollBy({ top: (b === 'rt' ? 1 : -1) * Math.round(el.clientHeight * 0.8), behavior: 'smooth' });
        return;
      }

      // --- Quick questions panel
      if (panel === 'questions') {
        if (b === 'up') setQIndex((i) => (i + questionLabels.length - 1) % questionLabels.length);
        else if (b === 'down') setQIndex((i) => (i + 1) % questionLabels.length);
        else if (b === 'a') { askListed(qIndex); setPanel(null); }
        else if (b === 'b' || b === 'y') setPanel(null);
        return;
      }

      // --- Quick menu: the d-pad and either stick point at an item, all the same way; A chooses; B or Menu closes.
      if (panel === 'quick') {
        if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
          // The left stick points through its own direction ('stick' above); a held d-pad doesn't repeat.
          if (e.src !== 'stick' && !e.repeat) setQmIndex((i) => ringPointer.current.dpad(b, performance.now(), quickMenu.length, i));
        } else if (b === 'a') {
          const item = quickMenu[qmIndex];
          setPanel(null);
          item?.run();
        } else if (b === 'b' || b === 'start') setPanel(null);
        return;
      }

      // --- Actions menu
      if (panel === 'actions') {
        if (b === 'up') setAIndex((i) => (i + actions.length - 1) % Math.max(1, actions.length));
        else if (b === 'down') setAIndex((i) => (i + 1) % Math.max(1, actions.length));
        else if (b === 'a') {
          const item = actions[aIndex];
          setPanel(null);
          item?.run();
        } else if (b === 'b' || b === 'y') setPanel(null);
        return;
      }

      // --- On-screen keyboard
      if (panel === 'keyboard') {
        const rows = kb.symbols ? SYMBOLS : LETTERS;
        const lastRow = rows.length; // index of the specials row
        // Row -1: the word suggestions above the keys (when there are any).
        if (kb.row < 0) {
          if (!suggestions.length || b === 'down') setKb((k) => ({ ...k, row: 0, col: 0 }));
          else if (b === 'left' || b === 'right') setKb((k) => ({ ...k, col: (k.col + (b === 'right' ? 1 : suggestions.length - 1)) % suggestions.length }));
          else if (b === 'a') pickSuggestion(suggestions[kb.col]);
          if (b === 'down' || b === 'left' || b === 'right' || b === 'a') return;
        }
        if (b === 'lt' || b === 'rt') return setCaret((c) => Math.max(0, Math.min(text.length, c + (b === 'rt' ? 1 : -1))));
        if (b === 'rb') return pickSuggestion(suggestions[0]);
        if (b === 'lb') {
          const r = deleteWord(text, Math.min(caret, text.length));
          return typeText(r.text, r.caret);
        }
        if (b === 'up' && kb.row === 0 && suggestions.length) return setKb((k) => ({ ...k, row: -1, col: 0 }));
        if (b === 'up' || b === 'down') {
          setKb((k) => {
            const row = Math.max(0, Math.min(lastRow, k.row + (b === 'down' ? 1 : -1)));
            let col = k.col;
            if (k.row === lastRow && row !== lastRow) col = Math.round((k.col / (SPECIALS.length - 1)) * 9);
            if (row === lastRow && k.row !== lastRow) col = Math.round((k.col / 9) * (SPECIALS.length - 1));
            return { ...k, row, col };
          });
        } else if (b === 'left' || b === 'right') {
          setKb((k) => {
            const width = k.row === lastRow ? SPECIALS.length : 10;
            return { ...k, col: (k.col + (b === 'right' ? 1 : width - 1)) % width };
          });
        } else if (b === 'a') {
          pressKey(kb.row === lastRow ? SPECIALS[kb.col] : rows[kb.row][kb.col]);
        } else if (b === 'x') pressKey('backspace');
        else if (b === 'y') pressKey('space');
        else if (b === 'start') pressKey('send');
        else if (b === 'b') {
          kbTargetRef.current = { kind: 'ask' };
          setPanel(null);
        }
        return;
      }

      // --- A web page in the Guides tab: scroll, step through its links, open, back, address, the browser's actions.
      const pg = guidePage();
      if (pg && !logFocus) {
        const gb = electronAPI()?.guideBrowser;
        if (b === 'up' || b === 'down') return void gb?.pad(pg.id, { scroll: b === 'up' ? 140 : -140 });
        if (b === 'left' || b === 'right') {
          // The left stick moves links at a gentler pace than its repeat.
          if (e.src === 'stick' && e.repeat && performance.now() - lastLinkStep.current < 260) return;
          lastLinkStep.current = performance.now();
          return void gb?.pad(pg.id, { link: b === 'right' ? 1 : -1 });
        }
        if (b === 'a') {
          void Promise.resolve(gb?.pad(pg.id, { activate: true })).then((r: any) => {
            // A text box on the page (a site's search): the on-screen keyboard types into it.
            if (r?.editable) openKeyboard({ kind: 'page', id: pg.id, value: String(r.value || '') });
          });
          return;
        }
        if (b === 'b') {
          void Promise.resolve(gb?.pad(pg.id, { back: true })).then((r: any) => {
            if (r?.home) emit('qc-gb', { act: 'home' });
          });
          return;
        }
        if (b === 'x') {
          const addr = document.querySelector<HTMLInputElement>('[data-gb-address]');
          if (addr) openKeyboard({ kind: 'address', el: addr });
          return;
        }
        if (b === 'y') return openBrowserActions();
      }

      // --- Normal navigation
      const scope = topScope();
      // Inside an answer: its own controls; B back out to the answer.
      const card = cardRef.current && document.contains(cardRef.current) && scope === document.body ? cardRef.current : null;
      if (cardRef.current && !card) cardRef.current = null;
      if (card) {
        if (b === 'b') {
          cardRef.current = null;
          setFocus(card);
          return;
        }
        if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
          const items = focusables(card).filter((el) => !el.matches('[data-qc-send]'));
          const current = document.activeElement instanceof HTMLElement ? document.activeElement : focusedRef.current;
          const next = nextInDirection(current && card.contains(current) ? current : null, b, items);
          if (next) setFocus(next);
          return;
        }
      }
      // In the docked quest log: B back to the question box; RB on to the Guide, LB back to Ask.
      const inLog = !!(document.activeElement as HTMLElement | null)?.closest?.('[data-qc-log]');
      // In the quest log (the left end): LB stays, B or RB back to the Ask bar.
      if (inLog && b === 'lb') return;
      if (inLog && (b === 'b' || b === 'rb')) {
        setFocus(document.querySelector<HTMLElement>('[data-qc-ask-input]'));
        if (b === 'rb') emit('qc-pad-mode', { dir: 1, fromLog: true });
        return;
      }
      // A slider (text size, volume): left / right change it, a step at a time.
      const onSlider = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'range' ? document.activeElement : null;
      if (onSlider && (b === 'left' || b === 'right')) {
        const step = Number(onSlider.step) || 1;
        const min = onSlider.min === '' ? 0 : Number(onSlider.min);
        const max = onSlider.max === '' ? 100 : Number(onSlider.max);
        const next = Math.max(min, Math.min(max, Number(onSlider.value) + (b === 'right' ? step : -step)));
        // React keeps its own copy of the value: set it the way a person dragging would.
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(onSlider, String(next));
        onSlider.dispatchEvent(new Event('input', { bubbles: true }));
        onSlider.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      if (b === 'up' || b === 'down' || b === 'left' || b === 'right') {
        const current = document.activeElement instanceof HTMLElement ? document.activeElement : focusedRef.current;
        if (scope !== document.body) {
          // A dialog: its controls, as before (dialogs get their own layout in a later step).
          setFocus(nextInDirection(current, b, focusables(scope).filter((el) => !el.matches('[data-qc-send]'))));
          return;
        }
        const { els, stops } = gatherStops();
        const at = current ? els.findIndex((el) => el === current || el.contains(current)) : -1;
        if (at < 0) {
          setFocus(defaultStop());
          return;
        }
        // Answers go in conversation order (scrolled out of view, they can sit below the quick questions on screen):
        // up and down step answer to answer; down from the newest goes to the quick questions, and up from those to
        // the newest answer.
        const answers = els.filter((el) => el.matches('[data-pad-stop="answer"]'));
        const cur = els[at];
        if ((b === 'up' || b === 'down') && answers.includes(cur)) {
          const i = answers.indexOf(cur) + (b === 'down' ? 1 : -1);
          if (i >= 0 && i < answers.length) return setFocus(answers[i]);
          if (b === 'up') return;
          const below = els.filter((el) => !answers.includes(el) && !el.closest('[data-qc-log]'));
          const bottomRow = below.sort((p, q) => p.getBoundingClientRect().top - q.getBoundingClientRect().top || p.getBoundingClientRect().left - q.getBoundingClientRect().left)[0];
          if (bottomRow) setFocus(bottomRow);
          return;
        }
        const to = nextStop(stops, at, b);
        if (to === null) return;
        if (b === 'up' && answers.includes(els[to]) && answers.length) return setFocus(answers[answers.length - 1]);
        // Into the quest log from the conversation: its Now, the row that matters most.
        if (b === 'left' && !cur.closest('[data-qc-log]') && els[to].closest('[data-qc-log]')) {
          // (The marked Now control is its tick box; the stop is the row next to it.)
          const mark = document.querySelector<HTMLElement>('[data-qc-log] [data-qc-log-now]');
          if (mark && isVisible(mark)) {
            const m = mark.getBoundingClientRect();
            const near = els
              .filter((el) => el.closest('[data-qc-log]'))
              .map((el) => ({ el, d: Math.abs(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 - (m.top + m.height / 2)) }))
              .sort((p, q) => p.d - q.d)[0];
            if (near) return setFocus(near.el);
          }
        }
        setFocus(els[to]);
      } else if (b === 'a') {
        const el = (document.activeElement as HTMLElement) || focusedRef.current;
        // "Open a tab for X?" (DetectionLine): A says yes unless the controller is on another button.
        const offer = document.querySelector<HTMLElement>('[data-qc-offer-open]');
        if (offer && (!el || el === document.body || el.matches('[data-qc-ask-input]'))) offer.click();
        else if (el instanceof HTMLInputElement && el.hasAttribute('data-qc-context')) openKeyboard({kind:'address',el});
        else if (el?.matches('[data-qc-ask-input]')) openKeyboard();
        else if (el?.matches('[data-pad-stop="answer"]')) {
          // Into the answer: its first control (the marker chip, a link, the votes).
          const first = focusables(el).filter((c) => !c.matches('[data-qc-send]'))[0];
          if (first) {
            cardRef.current = el;
            setFocus(first);
          }
          // (A click from here never asks a question: utils/padClick.)
        } else if (el && el !== document.body && !el.matches('[data-qc-send]')) padClick(() => el.click());
      } else if (b === 'b') {
        // Back: the open dialog closes. B never hides the app (hiding is the show / hide combo).
        closeTopDialog();
      } else if (b === 'start') {
        // The quick menu, wherever you are (the keyboard: A on the Ask bar, or Type in this menu).
        setQmIndex(0);
        ringPointer.current.reset();
        setPanel('quick');
      } else if (b === 'lb' || b === 'rb') {
        // Ask -> Guide -> the next game (RB), and back (LB). Inside a dialog: nothing.
        if (scope !== document.body) {
          // A dialog with tabs (Settings): the previous / next tab, and the focus on it.
          const tabs = Array.from(scope.querySelectorAll<HTMLElement>('[data-pad-tab], [role="tab"]')).filter(isVisible);
          const at = tabs.findIndex((tb) => tb.getAttribute('aria-selected') === 'true');
          const to = tabs[at + (b === 'rb' ? 1 : -1)];
          if (to) {
            to.click();
            setFocus(to);
          }
        } else {
          emit('qc-pad-mode', { dir: b === 'rb' ? 1 : -1 });
          // The new panel's first stop once it's drawn (the quest log takes the focus itself).
          setTimeout(() => {
            const at = document.activeElement as HTMLElement | null;
            if (!at || at === document.body || !isVisible(at)) setFocusRef.current(defaultStop());
          }, 180);
        }
      }
      // No button shortcuts in the panel (owner, Nov 18 2026: "that's what the radial wheel is for"): X (ask out loud,
      // read aloud), Y (quick questions, an answer's actions), View (quest log), L3 (screenshot and ask) and R3 (Pro /
      // Fast) do nothing here; all of it is on the quick menu (Menu, or the open combo), and A goes into an answer.
    },
    [enabled, padMode, panel, questionLabels, qIndex, kb, pressKey, openKeyboard, setFocus, logFocus, actions, aIndex, openActions, quickMenu, qmIndex, text, caret, suggestions, typeText, showIntro, intro],
  );

  // Desktop: system-level controller service. Falls back to the Gamepad API if it isn't available.
  const handleRef = useRef(handle);
  handleRef.current = handle;
  useEffect(() => {
    const api = electronAPI();
    if (!api?.onControllerInput) {
      setDesktopPad(false);
      return;
    }
    api.onControllerInput((evt: PadEvent) => handleRef.current(evt));
    // The panel slid away: whatever was selected is out of date when it comes back.
    api.onPanelHidden?.(() => {
      staleRef.current = true;
      cardRef.current = null;
    });
    api.onControllerActivated?.(() => {
      setPadMode(true);
      staleRef.current = false;
      cardRef.current = null;
      setTimeout(() => setFocus(defaultStop()), 200);
    });
    // A PlayStation controller read by the desktop app: its button names (when the style is Auto).
    api.onControllerKind?.((kind: string) => { if (kind === 'playstation') setDetected('playstation'); });
    Promise.resolve(api.getControllerStatus?.())
      .then((s: any) => {
        setDesktopPad(!!s?.available);
        if (s?.kind === 'playstation') setDetected('playstation');
      })
      .catch(() => setDesktopPad(false));
  }, [setFocus]);

  useGamepadPolling(enabled && desktopPad === false, talkButton, (evt) => handleRef.current(evt));

  if (!enabled || !padMode) return null;

  const rows = kb.symbols ? SYMBOLS : LETTERS;
  const specialsLabel: Record<Special, string> = {
    shift: '⇧',
    symbols: kb.symbols ? 'abc' : 'á#',
    space: t('pad.space'),
    backspace: '⌫',
    // A question: sent as Quick or Full (owner, Dec 7 2026: the keyboard is how controller players without a mic ask).
    quick: kbTargetRef.current.kind === 'ask' ? t('main.talk') : t('pad.send'),
    send: kbTargetRef.current.kind === 'ask' ? t(ONE_TAB ? 'main.one' : 'main.ask') : t('pad.send'),
  };

  const hasTabs = kind === 'dialog' && !!topScope().querySelector('[data-pad-tab], [role="tab"]');
  const Glyph = ({ b }: { b: string }) => {
    // The d-pad (↕ / ↔): an icon (the pixel font has no arrows).
    if (!/^[a-z0-9]+$/.test(b)) {
      return (
        <span className="qc-glyph" style={{ background: '#3f3f46', color: '#f4f4f5', borderRadius: 5 }}>
          <Move className="w-3 h-3" />
        </span>
      );
    }
    const g = glyph(b, style);
    return (
      <span className="qc-glyph" style={{ background: g.bg, color: g.fg, borderRadius: g.round ? 999 : 5 }}>
        {g.text}
      </span>
    );
  };
  const Hint = ({ b, label }: { b: string; label: string }) => (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <Glyph b={b} />
      {label}
    </span>
  );

  const ringC = 2 * Math.PI * 34;
  const bG = glyph('b', style);
  return (
    <div data-qc-pad-ui className="fixed inset-x-0 bottom-0 z-[400] pointer-events-none flex flex-col items-center gap-2 p-3">
      {exitHold && (
        // Bottom of the panel, above the button hints (owner, Nov 22 2026: clearly visible, not front and center).
        <div className="pointer-events-none flex items-center gap-3 rounded-full bg-[#0d0e15] border border-[var(--accent-border)] pl-1.5 pr-4 py-1.5 shadow-2xl" role="status" aria-live="polite">
          <style>{`@keyframes qcHoldFill{from{stroke-dashoffset:${ringC}}to{stroke-dashoffset:0}}`}</style>
          <div className="relative w-10 h-10 flex-shrink-0">
            <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="8" />
              <circle
                key={exitHold.key}
                cx="40" cy="40" r="34" fill="none" stroke="var(--accent-color)" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={ringC}
                style={{ strokeDashoffset: ringC, animation: `qcHoldFill ${exitHold.ms}ms linear forwards` }}
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="w-6 h-6 flex items-center justify-center text-xs font-bold" style={{ background: bG.bg, color: bG.fg, borderRadius: 999 }}>{bG.text}</span>
            </div>
          </div>
          <div className="text-[13px] font-semibold text-white whitespace-nowrap">{t('pad.holdExit')}</div>
        </div>
      )}
      {panel === 'questions' && (
        <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-[#0d0e15]/97 border border-[var(--accent-border)] shadow-2xl p-3 space-y-1.5" role="listbox" aria-label={t('pad.suggested')}>
          <div className="px-1 pb-1 text-[10px] font-mono uppercase text-zinc-400">{t('pad.questions')}</div>
          {questionLabels.map((label, i) => (
            <div
              key={i}
              role="option"
              aria-selected={i === qIndex}
              className={`px-3 py-2 rounded-xl text-sm border transition-colors ${
                i === qIndex ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-white' : 'border-transparent text-zinc-300'
              }`}
            >
              {label}
            </div>
          ))}
        </div>
      )}

      {showIntro && (
        <div className="fixed inset-0 z-[402] pointer-events-auto flex items-center justify-center bg-black/60 p-4" role="dialog" aria-label={t('pad.introTitle')}>
          <div className="w-full max-w-md rounded-2xl bg-[#0d0e15]/97 border border-[var(--accent-border)] shadow-2xl p-5 space-y-3">
            <div className="text-base font-bold text-white">{t('pad.introTitle')}</div>
            {([
              [['↕'], 'pad.introMove'],
              [['lb', 'rb'], 'pad.introPanels'],
              [['menu'], 'pad.introMenu'],
              // One B row (owner, Nov 24 2026, overlay audit): tap goes back, hold goes back to the game (desktop).
              [['b'], desktop ? 'pad.introBackHold' : 'pad.introBack'],
            ] as [string[], string][]).map(([keys, label]) => (
              <div key={label} className="flex items-center gap-3 text-[13px] text-zinc-200">
                <span className="flex items-center gap-1 w-14 flex-shrink-0">{keys.map((k) => <Glyph key={k} b={k} />)}</span>
                <span>{t(label)}</span>
              </div>
            ))}
            {comboLabel && (
              <p className="text-[12px] leading-snug text-zinc-400">
                <span className="font-semibold text-white">{comboLabel}</span>: {t('pad.introOpenCombo')}
              </p>
            )}
            <div className="flex justify-end">
              <span className="flex items-center gap-1.5 text-[13px] font-semibold text-white"><Glyph b="a" />{t('pad.introOk')}</span>
            </div>
          </div>
        </div>
      )}

      {panel === 'quick' && (
        <div className="fixed inset-0 z-[401] pointer-events-auto flex items-center justify-center bg-black/55" role="menu" aria-label={t('pad.quickMenu')}>
          <div className="relative" style={{ width: 360, height: 360 }}>
            <div className="absolute inset-[70px] rounded-full border border-[var(--accent-border)] bg-[#0d0e15]/95 shadow-2xl flex flex-col items-center justify-center text-center px-6">
              <div className="text-[10px] font-mono uppercase text-zinc-400 mb-1">{t('pad.quickMenu')}</div>
              <div className="text-base font-bold text-white leading-tight">{quickMenu[qmIndex]?.label}</div>
            </div>
            {quickMenu.map((item, i) => {
              const at = ringSpot(i, quickMenu.length, 150);
              const on = i === qmIndex;
              return (
                <div
                  key={item.key}
                  role="menuitem"
                  aria-current={on}
                  aria-label={item.label}
                  className={`absolute w-14 h-14 -ml-7 -mt-7 rounded-full border flex items-center justify-center transition-transform ${
                    on ? 'bg-[var(--accent-color)] border-transparent text-[#16101f] scale-110 shadow-[0_0_18px_var(--accent-glow)]' : 'bg-[#13141d] border-white/15 text-zinc-200'
                  }`}
                  style={{ left: 180 + at.x, top: 180 + at.y }}
                >
                  <item.Icon className="w-6 h-6" />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {panel === 'actions' && (
        <div className="pointer-events-auto w-full max-w-sm rounded-2xl bg-[#0d0e15]/97 border border-[var(--accent-border)] shadow-2xl p-3 space-y-1" role="menu" aria-label={t('pad.actions')}>
          <div className="px-1 pb-1 text-[10px] font-mono uppercase text-zinc-400">{t('pad.actions')}</div>
          {actions.map((item, i) => (
            <div
              key={i}
              role="menuitem"
              aria-current={i === aIndex}
              className={`px-3 py-2 rounded-xl text-sm border transition-colors ${
                i === aIndex ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-white' : 'border-transparent text-zinc-300'
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>
      )}

      {panel === 'keyboard' && (
        <div className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-[#0d0e15]/97 border border-[var(--accent-border)] shadow-2xl p-3.5 space-y-2" aria-label={t('pad.keyboard')}>
          <div className="px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-[15px] text-white min-h-[46px] break-words whitespace-pre-wrap" lang={locale}>
            {text ? (
              <>
                {text.slice(0, caret)}
                <span className="qc-caret" />
                {text.slice(caret)}
              </>
            ) : (
              <>
                <span className="qc-caret" />
                <span className="text-zinc-500">{t('chat.ask')}</span>
              </>
            )}
          </div>
          {/* Word suggestions: names and words from the game, the quest log and the answers (RB takes the first). */}
          <div className="flex flex-wrap gap-1.5 min-h-[34px]" aria-label={t('pad.suggestions')}>
            {suggestions.map((w, i) => (
              <span
                key={w}
                className={`px-3 h-[34px] flex items-center rounded-lg border text-sm font-semibold ${
                  kb.row < 0 && kb.col === i
                    ? 'bg-[var(--accent-color)] text-[#16101f] border-transparent'
                    : i === 0
                      ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-200'
                }`}
              >
                {w}
              </span>
            ))}
          </div>
          {rows.map((row, r) => (
            <div key={r} className="grid grid-cols-10 gap-1.5">
              {row.map((key, c) => (
                <span
                  key={key}
                  className={`h-11 flex items-center justify-center rounded-lg border text-base font-semibold ${
                    kb.row === r && kb.col === c ? 'bg-[var(--accent-color)] text-[#16101f] border-transparent scale-105' : 'bg-white/[0.05] border-white/10 text-zinc-200'
                  }`}
                >
                  {kb.shift ? key.toUpperCase() : key}
                </span>
              ))}
            </div>
          ))}
          <div className="grid gap-1.5" style={{ gridTemplateColumns: ONE_TAB ? '1fr 1fr 2.6fr 1fr 2fr' : '1fr 1fr 2.6fr 1fr 1.4fr 1.4fr' }}>
            {SPECIALS.map((key, c) => {
              const selected = kb.row === rows.length && kb.col === c;
              const on = (key === 'shift' && kb.shift) || (key === 'symbols' && kb.symbols);
              return (
                <span
                  key={key}
                  className={`h-11 flex items-center justify-center rounded-lg border text-sm font-bold ${
                    selected
                      ? 'bg-[var(--accent-color)] text-[#16101f] border-transparent scale-105'
                      : on
                        ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-white'
                        : key === 'send' || key === 'quick'
                          ? 'bg-[var(--accent-dim)] border-[var(--accent-border)] text-white'
                          : 'bg-white/[0.05] border-white/10 text-zinc-200'
                  }`}
                >
                  {specialsLabel[key]}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* The prompt bar: only the buttons that do something for what's selected (step 2), in the corner. */}
      <div data-qc-prompt-bar className="self-end flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-3 py-1.5 rounded-xl bg-black/85 border border-white/10 text-[11px] font-medium text-zinc-200 shadow-lg">
        {panel === 'keyboard' ? (
          <>
            <Hint b="a" label={t('pad.type')} />
            {suggestions.length > 0 && <Hint b="rb" label={t('pad.useSuggestion')} />}
            <Hint b="x" label={t('pad.delete')} />
            <Hint b="lb" label={t('pad.deleteWord')} />
            <Hint b="y" label={t('pad.space')} />
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Glyph b="lt" />
              <Glyph b="rt" />
              {t('pad.cursor')}
            </span>
            <Hint b="menu" label={kbTargetRef.current.kind === 'ask' ? t('main.ask') : t('pad.send')} />
            <Hint b="b" label={t('common.close')} />
          </>
        ) : panel === 'questions' ? (
          <>
            <Hint b="a" label={t('pad.ask')} />
            <Hint b="b" label={t('common.close')} />
          </>
        ) : logFocus ? (
          <>
            <Hint b="↕" label={t('pad.logMove')} />
            <Hint b="a" label={t('tracker.logTick')} />
            <Hint b="x" label={t('tracker.logRemove')} />
            <Hint b="b" label={t('pad.back')} />
          </>
        ) : panel === 'quick' ? (
          <>
            <Hint b="rs" label={t('pad.logMove')} />
            <Hint b="a" label={t('pad.select')} />
            <Hint b="b" label={t('common.close')} />
          </>
        ) : panel === 'actions' ? (
          <>
            <Hint b="a" label={t('pad.select')} />
            <Hint b="b" label={t('common.close')} />
          </>
        ) : talking ? (
          <Hint b={talkButton !== 'off' ? talkButton : 'a'} label={t('pad.listening')} />
        ) : recording ? (
          <Hint b="a" label={t('pad.ask')} />
        ) : onPage ? (
          <>
            <Hint b="↕" label={t('pad.scroll')} />
            <Hint b="↔" label={t('pad.links')} />
            <Hint b="a" label={t('pad.open')} />
            <Hint b="b" label={t('pad.back')} />
            <Hint b="x" label={t('pad.address')} />
            <Hint b="y" label={t('pad.actions')} />
          </>
        ) : kind === 'ask' ? (
          <>
            <Hint b="a" label={t('pad.type')} />
          </>
        ) : kind === 'slider' ? (
          <>
            <Hint b="↔" label={t('pad.adjust')} />
            <Hint b="b" label={t('common.close')} />
          </>
        ) : kind === 'dialog' ? (
          <>
            <Hint b="a" label={t('pad.select')} />
            {hasTabs && (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <Glyph b="lb" />
                <Glyph b="rb" />
                {t('pad.tabs')}
              </span>
            )}
            <Hint b="b" label={t('common.close')} />
          </>
        ) : kind === 'quick' ? (
          <Hint b="a" label={t('pad.ask')} />
        ) : kind === 'answer' ? (
          <>
            <Hint b="a" label={t('pad.open')} />
            <Hint b="rt" label={t('pad.page')} />
          </>
        ) : kind === 'card' ? (
          <>
            <Hint b="a" label={t('pad.select')} />
            <Hint b="b" label={t('pad.back')} />
            {desktop && <Hint b="b" label={t('pad.holdHint')} />}
          </>
        ) : (
          <>
            <Hint b="a" label={t('pad.select')} />
            <Hint b="b" label={t('pad.back')} />
            {desktop && <Hint b="b" label={t('pad.holdHint')} />}
          </>
        )}
      </div>
    </div>
  );
}
