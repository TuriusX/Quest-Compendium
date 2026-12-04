/**
 * Live mode's controls in the Talk tab (alpha, step 1, Dec 3 2026: the owner's account, Windows desktop only). Off:
 * a "Go Live" button. On: what Live is doing, time and cost against the limits, a hold-to-talk button, open mic for
 * headphones, a box to type to Live, and End. The words are English only while it's an owner-only alpha.
 */
import React, { useEffect, useState } from 'react';
import { Mic, Square, Send, Headphones, Eye } from './icons';
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from '../utils/api';
import { live, type LiveInfo } from '../utils/liveSession';
import { clock } from '../utils/liveCost';

/** Live's state, kept up to date. */
export function useLive(): LiveInfo {
  const [info, setInfo] = useState<LiveInfo>(live.info);
  useEffect(() => live.subscribe(setInfo), []);
  return info;
}

let availability: Promise<boolean> | null = null;
/** Whether Live is offered here: the desktop app, and the server says this account may use it (asked once). */
export function useLiveAvailable(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!(window as any).electronAPI?.liveCapture) return;
    if (!availability) {
      availability = (async () => {
        const u = auth.currentUser;
        const token = u ? await u.getIdToken().catch(() => null) : null;
        if (!token) return false;
        const res = await fetch(`${getApiBaseUrl()}/api/live/status`, { headers: { Authorization: `Bearer ${token}` } });
        const data: any = await res.json().catch(() => ({}));
        return data?.available === true;
      })().catch(() => false);
      // A failed check (signed out, offline) is asked again next time.
      void availability.then((v) => { if (!v) availability = null; });
    }
    let on = true;
    void availability.then((v) => { if (on) setOk(v); });
    return () => { on = false; };
  }, [auth.currentUser?.uid]);
  return ok;
}

export function GoLiveButton({ onStart, error }: { onStart: () => void; error: string }) {
  return (
    <div className="flex flex-col items-center gap-1 mb-2">
      <button
        type="button"
        data-qc-live-start=""
        onClick={onStart}
        title="Live mode (alpha): talk while it sees your game"
        className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 border border-teal-400/45 text-teal-200 bg-teal-500/10 hover:bg-teal-500/20 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <Eye className="w-3.5 h-3.5" />
        Live
        <span className="ml-1 px-1.5 py-px rounded text-[9.5px] font-bold tracking-wider uppercase bg-emerald-400/20">alpha</span>
      </button>
      {error && <div className="text-[11.5px] text-rose-300 text-center">{error}</div>}
    </div>
  );
}

/**
 * Live in the title bar on its own (owner, Dec 3 2026: "a live button pretty prominently ... at the top of the main
 * overlay window", and Ask / Talk / Guide stay in their row; teal and an eye, not a red "LIVE" that reads as
 * streaming). Off: "Live". On: the time left and End. Only where this account has Live. Starting it shows Talk.
 */
export function LiveTopButton({ compact }: { compact?: boolean }) {
  const onStart = () => live.request('start');
  const offered = useLiveAvailable();
  const info = useLive();
  if (!offered) return null;
  const on = info.state !== 'off';
  const left = Math.max(0, info.sessionMinutes * 60 - info.seconds);
  return <LiveTopButtonView on={on} starting={info.state === 'starting'} left={left} compact={compact} onClick={() => (on ? live.request('stop') : onStart())} />;
}

/** The top bar's Live button as it looks (also drawn on its own for screenshots). */
export function LiveTopButtonView({ on, starting, left, compact, onClick }: { on: boolean; starting?: boolean; left: number; compact?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      data-qc-live-top=""
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      onClick={onClick}
      title={on ? 'End Live' : 'Live mode (alpha): talk while it sees your game'}
      aria-label={on ? `Live, ${clock(left)} left. End Live` : 'Live'}
      className={`flex-shrink-0 ${compact ? 'h-[26px]' : 'h-7'} px-2.5 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white ${
        on ? 'border-teal-300/60 bg-teal-700/60 text-teal-50 hover:bg-teal-700/80' : 'border-teal-400/45 text-teal-200 bg-teal-500/10 hover:bg-teal-500/20'
      }`}
    >
      <Eye className="w-3.5 h-3.5" />
      {on ? (
        <>
          <span className="tabular-nums">{starting ? 'Live' : `Live · ${clock(left)}`}</span>
          <span className="text-teal-100/80 font-medium ml-0.5">End</span>
        </>
      ) : (
        'Live'
      )}
    </button>
  );
}

export function LiveControls({ info, soundEnabled }: { info: LiveInfo; soundEnabled?: boolean }) {
  const [text, setText] = useState('');
  void soundEnabled;
  const starting = info.state === 'starting';
  const left = info.sessionMinutes * 60 - info.seconds;
  const status = starting
    ? 'Connecting…'
    : info.state === 'ending'
      ? 'Ending…'
      : info.listening
        ? info.micMode === 'open' ? 'Listening (open mic)' : 'Listening…'
        : info.speaking
          ? 'Speaking'
          : info.micMode === 'open' ? 'Listening (open mic)' : 'Watching · hold to talk';
  // Hold to talk: pressed = listening, let go = Live answers. (The Quest Compendium button and the voice shortcut do the same.)
  const down = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); live.talk('tstart'); };
  const up = () => live.talk('end');
  return (
    <div data-qc-live="" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-[11.5px]">
        <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
          <span className={`w-2 h-2 rounded-full ${starting ? 'bg-amber-300 animate-pulse' : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'}`} />
          LIVE
          <span className="px-1 py-px rounded text-[9px] font-bold tracking-wider uppercase bg-emerald-400/20">alpha</span>
          <Eye className="w-3 h-3 ml-1 text-zinc-400" aria-label="Watching your screen" />
        </span>
        <span className="text-zinc-400 tabular-nums" title="Time left this session · cost this session (today, of the daily limit)">
          {clock(left)} left · ${info.usd.toFixed(3)} <span className="text-zinc-600">(${(info.spentToday + info.usd).toFixed(2)} / ${info.dailyUsd.toFixed(0)} today)</span>
        </span>
      </div>
      <div role="status" aria-live="polite" className="h-5 text-center text-[12px] font-semibold text-[var(--accent-color)]">{status}</div>
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => live.setMicMode(info.micMode === 'open' ? 'hold' : 'open')}
          aria-pressed={info.micMode === 'open'}
          title={info.micMode === 'open' ? 'Open mic is on (use headphones). Tap for hold to talk.' : 'Open mic: Live always listens. Use headphones, or it hears itself.'}
          className={`w-10 h-10 rounded-full flex items-center justify-center border cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white ${info.micMode === 'open' ? 'border-emerald-400/50 text-emerald-300 bg-emerald-500/15' : 'border-white/15 text-zinc-300 hover:text-white hover:bg-white/10'}`}
        >
          <Headphones className="w-4 h-4" />
        </button>
        <button
          type="button"
          data-qc-live-talk=""
          disabled={info.state !== 'live' || info.micMode === 'open'}
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); live.talk('tstart'); } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') live.talk('end'); }}
          aria-label="Hold to talk to Live"
          title="Hold to talk"
          className={`w-16 h-16 rounded-full flex items-center justify-center select-none cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-all disabled:opacity-50 disabled:cursor-default ${
            info.listening
              ? 'bg-red-500/25 text-red-200 border-2 border-red-400/60 shadow-[0_0_22px_rgba(239,68,68,0.45)] animate-pulse'
              : 'bg-emerald-400 text-black shadow-[0_0_18px_rgba(52,211,153,0.55)] hover:scale-105'
          }`}
        >
          <Mic className="w-7 h-7" />
        </button>
        <button
          type="button"
          data-qc-live-end=""
          onClick={() => void live.stop('ended')}
          disabled={info.state === 'ending'}
          title="End Live"
          aria-label="End Live"
          className="w-10 h-10 rounded-full flex items-center justify-center border border-rose-400/40 text-rose-300 hover:bg-rose-500/15 disabled:opacity-30 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); live.say(text); setText(''); }} className="flex items-center gap-2 rounded-2xl bg-[#13141d] border border-white/15 focus-within:border-emerald-400/60 pl-3.5 pr-1.5 py-1.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          data-qc-live-input=""
          disabled={info.state !== 'live'}
          placeholder="Type to Live…"
          className="flex-1 min-w-0 bg-transparent text-[14px] text-white outline-none placeholder:text-zinc-500"
        />
        <button type="submit" disabled={!text.trim() || info.state !== 'live'} aria-label="Send to Live" className="p-2 rounded-xl bg-emerald-400 text-black disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
