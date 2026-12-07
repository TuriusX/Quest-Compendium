/**
 * Live mode's controls in the Talk tab (alpha, step 1, Dec 3 2026: the owner's account, Windows desktop only). Live is
 * started from its button in the title bar (LiveTopButton). On: what Live is doing, time and cost against the limits, a hold-to-talk button, open mic for
 * headphones, a box to type to Live, and End. The words are English only while it's an owner-only alpha.
 */
import React, { useEffect, useState } from 'react';
import { Send, Headphones, Eye } from './icons';
import { TalkMicButton } from './TalkMic';
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from '../utils/api';
import { live, type LiveInfo, type LiveFace } from '../utils/liveSession';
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
      {/* (The eye only on the start button: while Live is on, the time says enough. Owner, Dec 3 2026.) */}
      {!on && <Eye className="w-3.5 h-3.5" />}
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

/**
 * Live's face in the orb (Dec 7 2026, owner-only test; owner: "the orb can expand and the person's face comes up in it
 * and you can talk to it"): none, our own drawn companion (free), or a realistic face (Anam, lip-synced to Live's voice;
 * the free plan's 30 minutes a month, 3 a session). Realistic: which face, from Anam's stock ones.
 */
function LiveFacePicker({ info }: { info: LiveInfo }) {
  const [avatars, setAvatars] = useState<{ id: string; name: string; variant: string; stock?: boolean }[] | null>(null);
  const [avatar, setAvatar] = useState(live.avatar());
  const [note, setNote] = useState('');
  useEffect(() => {
    if (info.face !== 'real' || avatars) return;
    let on = true;
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken().catch(() => null);
        const res = await fetch(`${getApiBaseUrl()}/api/live/avatars`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const d: any = await res.json().catch(() => ({}));
        if (!on) return;
        if (!res.ok) return setNote(String(d?.error || 'No faces from the server.'));
        // (The owner's own faces first, then Anam's stock ones.)
        const list = Array.isArray(d.avatars) ? d.avatars : [];
        setAvatars(list);
        if (!live.avatar() && list[0]) { live.setAvatar(list[0].id); setAvatar(list[0].id); }
      } catch (e: any) {
        if (on) setNote(String(e?.message || e));
      }
    })();
    return () => { on = false; };
  }, [info.face, avatars]);
  const opt = (f: LiveFace, label: string) => (
    <button
      key={f}
      type="button"
      data-qc-live-face={f}
      aria-pressed={info.face === f}
      onClick={() => live.setFace(f)}
      className={`h-[24px] px-2.5 rounded-full text-[11.5px] font-semibold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors ${info.face === f ? 'bg-teal-500/25 text-teal-50 border border-teal-300/50' : 'border border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.07]'}`}
    >
      {label}
    </button>
  );
  return (
    <div className="flex flex-col gap-1 mb-1.5">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11.5px] text-zinc-400 mr-0.5">Face</span>
        {opt('off', 'Off')}
        {opt('drawn', 'Drawn')}
        {opt('real', 'Realistic')}
        {info.face === 'real' && avatars && avatars.length > 0 && (
          <select
            data-qc-live-avatar=""
            value={avatar}
            onChange={(e) => { setAvatar(e.target.value); live.setAvatar(e.target.value); }}
            className="h-[24px] max-w-[150px] rounded-full bg-[#13141d] border border-white/15 text-[11.5px] text-zinc-200 px-2 outline-none"
          >
            {avatars.map((a) => <option key={a.id} value={a.id}>{a.stock === false ? '★ ' : ''}{a.name}{a.variant ? ` (${a.variant})` : ''}</option>)}
          </select>
        )}
      </div>
      {(info.faceNote || note) && info.face === 'real' && <div className="text-[11px] text-rose-300">{info.faceNote || note}</div>}
      {info.face === 'real' && avatar && <FaceProfile id={avatar} />}
    </div>
  );
}

/**
 * The realistic face's voice and persona (owner, Dec 7 2026: "He has a woman's voice. If we are to implement this
 * feature we need to have avatar specific voices and persona's"). The server suggests both from the face the first
 * time; changed here, they're used from the next Live.
 */
function FaceProfile({ id }: { id: string }) {
  const [p, setP] = useState<{ voice: string; persona: string; by: string; voices: { name: string; gender: string; sound: string }[] } | null>(null);
  const [voice, setVoice] = useState('');
  const [persona, setPersona] = useState('');
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    let on = true;
    setP(null);
    void (async () => {
      const token = await auth.currentUser?.getIdToken().catch(() => null);
      const res = await fetch(`${getApiBaseUrl()}/api/live/avatar-profile?id=${encodeURIComponent(id)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const d: any = await res.json().catch(() => ({}));
      if (!on || !res.ok || !d?.voice) return;
      setP({ voice: d.voice, persona: d.persona || '', by: d.by || 'ai', voices: Array.isArray(d.voices) ? d.voices : [] });
      setVoice(d.voice);
      setPersona(d.persona || '');
    })().catch(() => {});
    return () => { on = false; };
  }, [id]);
  if (!p) return null;
  const save = async () => {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    const res = await fetch(`${getApiBaseUrl()}/api/live/avatar-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ id, voice, persona }),
    });
    setSaved(res.ok ? 'Saved: used from the next Live.' : 'Could not save.');
  };
  return (
    <div className="text-[11.5px] text-zinc-300">
      <button type="button" data-qc-live-face-profile="" onClick={() => setOpen(!open)} className="text-left text-zinc-400 hover:text-white cursor-pointer outline-none focus-visible:underline">
        Voice: <span className="text-zinc-200">{p.voice}</span>{p.persona ? <> · <span className="italic">{p.persona.slice(0, 60)}{p.persona.length > 60 ? '…' : ''}</span></> : null} <span className="text-teal-300">{open ? 'Close' : 'Change'}</span>
      </button>
      {open && (
        <div className="mt-1.5 flex flex-col gap-1.5">
          <select value={voice} onChange={(e) => { setVoice(e.target.value); setSaved(''); }} className="h-[26px] rounded-lg bg-[#13141d] border border-white/15 text-[11.5px] text-zinc-200 px-2 outline-none">
            {(['m', 'f'] as const).map((g) => (
              <optgroup key={g} label={g === 'm' ? 'Men' : 'Women'}>
                {p.voices.filter((v) => v.gender === g).map((v) => <option key={v.name} value={v.name}>{v.name}: {v.sound}</option>)}
              </optgroup>
            ))}
          </select>
          <textarea value={persona} onChange={(e) => { setPersona(e.target.value); setSaved(''); }} rows={3} maxLength={500} placeholder="Who this character is and how they talk" className="rounded-lg bg-[#13141d] border border-white/15 text-[12px] text-zinc-100 px-2 py-1.5 outline-none resize-none" />
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void save()} className="h-[24px] px-3 rounded-full bg-teal-400 text-black text-[11.5px] font-semibold cursor-pointer">Save</button>
            {saved && <span className="text-zinc-400">{saved}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function LiveControls({ info, soundEnabled }: { info: LiveInfo; soundEnabled?: boolean }) {
  const [text, setText] = useState('');
  void soundEnabled;
  const starting = info.state === 'starting';
  const open = info.micMode === 'open';
  const left = Math.max(0, info.sessionMinutes * 60 - info.seconds);
  // (Dec 3 2026 redesign: the Talk dock's layout in teal, the same round button held to talk; no red, no "LIVE".)
  const status = starting
    ? 'Connecting…'
    : info.state === 'ending'
      ? 'Ending…'
      : info.listening
        ? open ? 'Listening · open mic' : 'Listening · let go to send'
        : info.speaking
          ? 'Speaking'
          : open ? 'Listening · open mic' : 'Hold to talk · it sees your game';
  // Hold to talk: pressed = listening, let go = Live answers. (The Quest Compendium button and the voice shortcut do the same.)
  const down = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); live.talk('tstart'); };
  const up = () => live.talk('end');
  return (
    <div data-qc-live="" className="flex flex-col">
      <div className="flex items-center gap-2 mb-1">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-teal-200 tabular-nums min-w-0" title="Time left this session · cost this session (today, of the daily limit)">
          {starting ? 'Live' : `Live · ${clock(left)}`}
          <span className="font-normal text-zinc-500 truncate">· ${info.usd.toFixed(2)} <span className="text-zinc-600">(${(info.spentToday + info.usd).toFixed(2)} / ${info.dailyUsd.toFixed(0)} today)</span></span>
        </span>
        <button
          type="button"
          data-qc-live-openmic=""
          onClick={() => live.setMicMode(open ? 'hold' : 'open')}
          aria-pressed={open}
          title={open ? 'Open mic is on (use headphones). Tap for hold to talk.' : 'Open mic: Live always listens. Use headphones, or it hears itself.'}
          className={`ml-auto flex-shrink-0 h-[26px] px-2.5 rounded-full border text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors ${open ? 'border-teal-300/50 bg-teal-500/15 text-teal-100' : 'border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.07]'}`}
        >
          <Headphones className="w-3.5 h-3.5" />
          Open mic
        </button>
        <button
          type="button"
          data-qc-live-end=""
          onClick={() => void live.stop('ended')}
          disabled={info.state === 'ending'}
          title="End Live"
          className="flex-shrink-0 h-[26px] px-2.5 rounded-full border border-white/12 text-[12px] font-semibold text-zinc-200 hover:text-white hover:bg-white/[0.07] disabled:opacity-40 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          End
        </button>
      </div>
      <LiveFacePicker info={info} />
      <div className="flex flex-col items-center gap-2 pt-1.5 pb-2.5">
        <TalkMicButton
          data-qc-live-talk=""
          tone="teal"
          look={info.listening ? 'listening' : info.speaking ? 'speaking' : 'ready'}
          disabled={info.state !== 'live' || open}
          label="Hold to talk to Live"
          onPointerDown={down}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); live.talk('tstart'); } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') live.talk('end'); }}
        />
        <div role="status" aria-live="polite" className="min-h-[18px] text-center text-[12px] font-semibold text-teal-100">
          {info.error ? <span className="font-normal text-rose-300">{info.error}</span> : status}
        </div>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); live.say(text); setText(''); }} className="flex items-center gap-2 rounded-2xl bg-[#13141d] border border-white/15 focus-within:border-teal-400/60 pl-3.5 pr-1.5 py-1.5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          data-qc-live-input=""
          disabled={info.state !== 'live'}
          placeholder="Type to Live…"
          className="flex-1 min-w-0 bg-transparent text-[14px] text-white outline-none placeholder:text-zinc-500"
        />
        <button type="submit" disabled={!text.trim() || info.state !== 'live'} aria-label="Send to Live" className="p-2 rounded-xl bg-teal-400 text-black disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
