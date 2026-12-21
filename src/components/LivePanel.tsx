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
import { live, FACES_TABLED, type LiveInfo, type LiveFace } from '../utils/liveSession';
import { clock } from '../utils/liveCost';
import { TtsPlayer } from '../utils/ttsPlayer';

/** Live's state, kept up to date. */
export function useLive(): LiveInfo {
  const [info, setInfo] = useState<LiveInfo>(live.info);
  useEffect(() => live.subscribe(setInfo), []);
  return info;
}

// Keep the alpha implementation available for a future trial, with no status requests while paused.
export const LIVE_TRIAL = false;
let availability: Promise<boolean> | null = null;
/** Whether Live is offered here: the desktop app, and the server says this account may use it (asked once). */
export function useLiveAvailable(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!LIVE_TRIAL) return;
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
export function LiveFacePicker({ info }: { info: LiveInfo }) {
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
 * The realistic face's voice and character (owner, Dec 7 2026: "He has a woman's voice. If we are to implement this
 * feature we need to have avatar specific voices and persona's"; then "the AI picked an American black man's voice for a
 * young chivalrous knight instead of a British man. Not really giving me much confidence in its choices"). The server
 * suggests them from the face the first time; here they can be changed, suggested again from the owner's own words,
 * and heard. The accent is read as a direction with the voice (Quick); Live is told it.
 */
type Profile = { voice: string; who: string; accent: string; voiceDesc: string; delivery: string; describe: string; by: string; voices: { name: string; gender: string; sound: string }[] };
const SAMPLE = "Well met. Ask me anything about your game, and I'll tell you what I know.";
function FaceProfile({ id }: { id: string }) {
  const [p, setP] = useState<Profile | null>(null);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const take = (d: any) => {
    const v: Profile = { voice: String(d.voice || ''), who: String(d.who || ''), accent: String(d.accent || ''), voiceDesc: String(d.voiceDesc || ''), delivery: String(d.delivery || ''), describe: String(d.describe || ''), by: String(d.by || 'ai'), voices: Array.isArray(d.voices) ? d.voices : [] };
    setP(v);
    setEdit(v);
  };
  const call = async (path: string, body?: unknown) => {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    const res = await fetch(`${getApiBaseUrl()}${path}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
    } : { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const d: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(String(d?.error || `The server said ${res.status}`));
    return d;
  };
  useEffect(() => {
    let on = true;
    setP(null);
    setNote('');
    void call(`/api/live/avatar-profile?id=${encodeURIComponent(id)}`).then((d) => { if (on && d?.voice) take(d); }).catch((e) => { if (on) setNote(String(e?.message || e)); });
    return () => { on = false; };
  }, [id]);
  if (!p || !edit) return note ? <div className="text-[11px] text-rose-300">{note}</div> : null;
  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => { setEdit({ ...edit, [k]: e.target.value }); setNote(''); };
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    try { await what(); } catch (e: any) { setNote(String(e?.message || e)); } finally { setBusy(false); }
  };
  const save = () => call('/api/live/avatar-profile', { id, voice: edit.voice, who: edit.who, accent: edit.accent, voiceDesc: edit.voiceDesc, delivery: edit.delivery }).then(take);
  const suggest = () => run(async () => { setNote('Suggesting…'); take(await call('/api/live/avatar-profile/suggest', { id, describe: edit.describe })); setNote('Suggested: hear it, then change anything.'); });
  // Saved first, so what's heard is what Quick will say.
  const hear = () => run(async () => {
    await save();
    setNote('Playing…');
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    const res = await fetch(`${getApiBaseUrl()}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ text: SAMPLE, style: 'face', face: id, stream: true }),
    });
    if (!res.ok) throw new Error(`The voice said ${res.status}`);
    const player = new TtsPlayer(() => setNote('Saved.'));
    for (const line of (await res.text()).split('\n')) {
      try { const o = line.trim() ? JSON.parse(line) : null; if (o?.audioBase64) player.enqueue(`data:${o.mimeType || 'audio/wav'};base64,${o.audioBase64}`); } catch { /* a broken line */ }
    }
    player.finish();
  });
  const field = 'rounded-lg bg-[#13141d] border border-white/15 text-[12px] text-zinc-100 px-2 py-1 outline-none';
  const label = (text: string, el: React.ReactNode) => <label className="flex flex-col gap-0.5"><span className="text-[10.5px] uppercase tracking-wide text-zinc-500">{text}</span>{el}</label>;
  const btn = 'h-[24px] px-3 rounded-full text-[11.5px] font-semibold cursor-pointer disabled:opacity-40';
  return (
    <div className="text-[11.5px] text-zinc-300">
      <button type="button" data-qc-live-face-profile="" onClick={() => setOpen(!open)} className="text-left text-zinc-400 hover:text-white cursor-pointer outline-none focus-visible:underline">
        Voice: <span className="text-zinc-200">{p.voice}</span>{p.accent ? <> · <span className="text-zinc-200">{p.accent}</span></> : null}{p.who ? <> · <span className="italic">{p.who.slice(0, 50)}{p.who.length > 50 ? '…' : ''}</span></> : null} <span className="text-teal-300">{open ? 'Close' : 'Change'}</span>
      </button>
      {open && (
        <div className="mt-1.5 flex flex-col gap-1.5">
          {label('Describe them in your own words', (
            <div className="flex gap-1.5">
              <input value={edit.describe} onChange={set('describe')} maxLength={300} placeholder="e.g. a young, chivalrous English knight" className={`${field} flex-1 min-w-0`} />
              <button type="button" disabled={busy} onClick={() => void suggest()} className={`${btn} border border-teal-300/50 text-teal-100`}>Suggest</button>
            </div>
          ))}
          {label('Who they are', <input value={edit.who} onChange={set('who')} maxLength={120} className={field} />)}
          {label('Accent', <input value={edit.accent} onChange={set('accent')} maxLength={120} placeholder="e.g. British, received pronunciation" className={field} />)}
          {label('Voice', (
            <select value={edit.voice} onChange={set('voice')} className={`${field} h-[28px]`}>
              {(['m', 'f'] as const).map((g) => (
                <optgroup key={g} label={g === 'm' ? 'Men' : 'Women'}>
                  {p.voices.filter((v) => v.gender === g).map((v) => <option key={v.name} value={v.name}>{v.name}: {v.sound}</option>)}
                </optgroup>
              ))}
            </select>
          ))}
          {label('How they sound', <input value={edit.voiceDesc} onChange={set('voiceDesc')} maxLength={120} placeholder="age, man or woman, timbre" className={field} />)}
          {label('How they talk', <textarea value={edit.delivery} onChange={set('delivery')} rows={2} maxLength={240} className={`${field} resize-none`} />)}
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={() => void hear()} className={`${btn} border border-white/15 text-zinc-100`}>Hear it</button>
            <button type="button" disabled={busy} onClick={() => void run(async () => { await save(); setNote('Saved: Quick uses it now, Live from its next session.'); })} className={`${btn} bg-teal-400 text-black`}>Save</button>
            {note && <span className="text-zinc-400">{note}</span>}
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
      {!FACES_TABLED && <LiveFacePicker info={info} />}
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
