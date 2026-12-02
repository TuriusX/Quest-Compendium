/**
 * "Your Quest Compendium button" (owner, Nov 22 2026): a button the game never sees, the one controller way in over a
 * game (no combos since Dec 2 2026: they "work okay on some games but then mess up others"). Tap it for the quick menu,
 * hold it to talk.
 *
 * Dec 2 2026 (owner: "the software can detect the controller and have good instructions ... depending on which
 * controller you're using"): the card sees the controller (main's get-controllers) and shows the setup for it
 * (utils/qcButtonSetup.ts): an 8BitDo in D-input mode is ready (its R4), a D-input controller learns the button pressed
 * in the test, and the rest get their maker's or Steam Input's steps. The older choices (which key the button sends,
 * which route) are under "Other ways".
 */
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Gamepad2, Loader2 } from 'lucide-react';
import { useT } from '../i18n';
import { keyLabel, shortcutKeys } from '../utils/shortcut';
import { AppSettings } from '../types';
import { setupFor, SETUP_STEPS, type Seen } from '../utils/qcButtonSetup';

type Route = NonNullable<AppSettings['qcButtonRoute']>;
const ROUTES: Route[] = ['steam', 'elite', 'software', 'none'];
/** The keys a button can send: one plain key games don't use (Steam Input presses combos like Alt+Q unreliably). */
const BUTTON_KEYS = ['Backslash', 'Scrolllock', 'quick'] as const;
const KEY_NAMES: Record<string, string> = { Backslash: '\\', Scrolllock: 'Scroll Lock', Insert: 'Insert' };

type Test = 'idle' | 'waiting' | 'pad' | 'keys' | 'short' | 'learned';

export function QcButtonCard({ settings, onUpdateSettings, onBlip }: { settings: AppSettings; onUpdateSettings: (u: Partial<AppSettings>) => void; onBlip?: () => void }) {
  const tr = useT();
  const api = typeof window !== 'undefined' ? (window as any).electronAPI : null;
  const quickKeys = settings.quickMenuShortcut && settings.quickMenuShortcut !== 'off' ? settings.quickMenuShortcut : 'Alt+Q';
  // 'quick': the button sends the quick menu's own keyboard shortcut instead (works with controller apps that send combos).
  const choice = settings.qcButtonKey && settings.qcButtonKey !== 'off' ? (settings.qcButtonKey === quickKeys ? 'quick' : settings.qcButtonKey) : 'Backslash';
  const keys = choice === 'quick' ? quickKeys : choice;
  const route: Route = settings.qcButtonRoute || 'steam';
  const [test, setTest] = useState<Test>('idle');
  const [learnedText, setLearnedText] = useState('');
  const timer = useRef<number | null>(null);

  // The controllers the app sees, now and every few seconds (one plugged in or switched mode while Settings is open).
  const [seen, setSeen] = useState<Seen | null>(null);
  useEffect(() => {
    if (!api?.getControllers) return;
    let alive = true;
    const look = () => api.getControllers().then((s: Seen) => alive && setSeen(s)).catch(() => {});
    look();
    const iv = window.setInterval(look, 3000);
    return () => { alive = false; window.clearInterval(iv); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setup = setupFor(seen);

  // The test: main reports the button (its key, or a D-input controller's own button) instead of opening the quick menu.
  useEffect(() => {
    if ((test !== 'waiting' && test !== 'short') || !api?.qcButtonTest) return;
    api.qcButtonTest(true);
    const off = api.onQcButtonPressed?.((info: { via: string; fromPad: boolean; button?: number; name?: string; vendorId?: number; productId?: number }) => {
      // A D-input controller's own button (Dec 2 2026): that one is the Quest Compendium button from now on.
      if (info.via === 'pad-button' && Number(info.button) > 0) {
        onUpdateSettings({ qcPadButton: { vendorId: Number(info.vendorId) || 0, productId: Number(info.productId) || 0, button: Number(info.button) }, qcButtonWorkedAt: Date.now() });
        setLearnedText(tr('qcb.learned', { button: String(info.button), name: String(info.name || '').trim() || tr('qcb.yourController') }));
        setTest('learned');
        api.qcButtonTest(false);
        return;
      }
      // Let go too soon: say to hold it, and keep listening.
      if (info.via === 'short') { setTest('short'); return; }
      setTest(info.fromPad ? 'pad' : 'keys');
      api.qcButtonTest(false);
      if (info.via === 'button' || info.via === 'keys') onUpdateSettings({ qcButtonWorkedAt: Date.now() });
    });
    timer.current = window.setTimeout(() => setTest('idle'), 60000);
    return () => {
      api.qcButtonTest(false);
      if (typeof off === 'function') off();
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [test]); // eslint-disable-line react-hooks/exhaustive-deps

  const worked = !!settings.qcButtonWorkedAt || setup.ready;
  const caps = KEY_NAMES[keys] ? [KEY_NAMES[keys]] : shortcutKeys(keys).map((k) => keyLabel(k));
  const keyText = caps.join(' + ');
  const modeText = setup.mode ? tr(`qcb.mode.${setup.mode}`) : '';

  return (
    <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-dim)] p-4 space-y-3" id="qc-button-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Gamepad2 className="w-5 h-5 mt-0.5 text-[var(--accent-color)] flex-shrink-0" />
          <div>
            <div className="text-sm font-bold text-white">{tr('qcb.title')}</div>
            <div className="text-[11px] text-zinc-300 leading-relaxed">{tr('qcb.intro')}</div>
          </div>
        </div>
        <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded-full whitespace-nowrap ${worked ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-zinc-300'}`}>
          {worked ? tr('qcb.statusOk') : tr('qcb.statusNot')}
        </span>
      </div>

      {/* The controller the app sees, and its setup. */}
      <div className="rounded-lg bg-black/30 border border-white/[0.08] p-3 space-y-2" data-qc-setup={setup.kind}>
        <div className="text-[11px] text-zinc-400">
          {setup.kind === 'none' ? tr('qcb.seenNone') : (
            <>
              {tr('qcb.seen')} <span className="font-semibold text-white">{setup.name || tr('qcb.yourController')}</span>{modeText ? <span className="text-zinc-400"> · {modeText}</span> : null}
            </>
          )}
        </div>
        <ol className={`${SETUP_STEPS[setup.kind] > 1 ? 'list-decimal pl-5' : 'list-none pl-0'} space-y-1 text-[11px] text-zinc-200 leading-relaxed`}>
          {Array.from({ length: SETUP_STEPS[setup.kind] }, (_, i) => (
            <li key={i}>{tr(`qcb.s.${setup.kind}.${i + 1}`, { keys: keyText })}</li>
          ))}
        </ol>
      </div>

      {/* The test (and, on a controller read directly, picking the button by pressing it). */}
      <div className="rounded-lg bg-black/30 border border-white/[0.08] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[11px] text-zinc-300 min-w-0" aria-live="polite">
          {test === 'idle' && tr(setup.kind === 'dinput' || setup.kind === '8bitdo-dinput' ? 'qcb.testIdlePick' : 'qcb.testIdle')}
          {test === 'waiting' && <span className="flex items-center gap-2 text-white"><Loader2 className="w-3.5 h-3.5 animate-spin" />{tr('qcb.testWaiting')}</span>}
          {test === 'short' && <span className="flex items-center gap-2 text-amber-300">{tr('qcb.testShort')}</span>}
          {test === 'pad' && <span className="flex items-center gap-2 text-emerald-300 font-semibold"><CheckCircle2 className="w-4 h-4" />{tr('qcb.testPad')}</span>}
          {test === 'keys' && <span className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="w-4 h-4" />{tr('qcb.testKeys', { keys: keyText })}</span>}
          {test === 'learned' && <span className="flex items-center gap-2 text-emerald-300 font-semibold"><CheckCircle2 className="w-4 h-4" />{learnedText}</span>}
        </div>
        <button
          onClick={() => { onBlip?.(); setTest(test === 'waiting' || test === 'short' ? 'idle' : 'waiting'); }}
          disabled={!api?.qcButtonTest}
          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--accent-color)] text-[#16101f] cursor-pointer disabled:opacity-40"
        >
          {test === 'waiting' || test === 'short' ? tr('qcb.testStop') : test === 'idle' ? tr('qcb.testStart') : tr('qcb.testAgain')}
        </button>
      </div>
      {settings.qcPadButton && (
        <button
          onClick={() => { onBlip?.(); onUpdateSettings({ qcPadButton: null }); }}
          className="text-[11px] text-zinc-400 underline underline-offset-2 cursor-pointer hover:text-zinc-200"
        >
          {tr('qcb.resetPicked')}
        </button>
      )}

      {/* The older choices: which key the button sends, and the general routes. */}
      <details className="group">
        <summary className="text-[11px] font-semibold text-zinc-300 cursor-pointer select-none hover:text-white">{tr('qcb.otherWays')}</summary>
        <div className="space-y-3 pt-3">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-white">{tr('qcb.keyQ')}</div>
            <div className="grid grid-cols-3 gap-2">
              {BUTTON_KEYS.map((k) => {
                const on = choice === k;
                const name = k === 'quick' ? shortcutKeys(quickKeys).map((x) => keyLabel(x)).join(' + ') : KEY_NAMES[k];
                return (
                  <button
                    key={k}
                    aria-pressed={on}
                    onClick={() => { onBlip?.(); onUpdateSettings({ qcButtonKey: k === 'quick' ? quickKeys : k }); }}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${on ? 'bg-black/40 border-[var(--accent-border)]' : 'bg-black/20 border-white/[0.08] hover:border-white/20'}`}
                  >
                    <kbd className="px-1.5 py-0.5 rounded bg-black/40 border border-white/15 text-white font-mono text-[11px]">{name}</kbd>
                    <div className="text-[10px] text-zinc-400 mt-1">{tr(`qcb.key.${k}`)}</div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-white">{tr('qcb.whichQ')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ROUTES.map((r) => (
                <button
                  key={r}
                  aria-pressed={route === r}
                  onClick={() => { onBlip?.(); onUpdateSettings({ qcButtonRoute: r }); }}
                  className={`p-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${route === r ? 'bg-black/40 border-[var(--accent-border)] text-white' : 'bg-black/20 border-white/[0.08] text-zinc-300 hover:border-white/20'}`}
                >
                  {tr(`qcb.route.${r}`)}
                </button>
              ))}
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-[11px] text-zinc-300 leading-relaxed">
              {[1, 2, 3, 4].map((n) => {
                const k = `qcb.${route}.${n}`;
                const v = tr(k, { keys: keyText });
                return v && v !== k ? <li key={n}>{v}</li> : null;
              })}
            </ol>
          </div>
        </div>
      </details>
    </div>
  );
}
