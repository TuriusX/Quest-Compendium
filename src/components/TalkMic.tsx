/**
 * The Talk dock's pieces (owner, Dec 3 2026: the old controls were "ugly", and "the pixel microphone is also ugly").
 * One round button does it all: tap to talk, it shows your voice while it listens (no red), and while it speaks the same
 * button stops it. It stays round and smooth in the pixel look too (its radius is set inline, so the look's square-corner
 * rule, which matches "rounded" class names, leaves it alone). Live uses it in teal, held to talk.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Play, Square } from './icons';

/** A smooth microphone, never the pixel one. */
export function SmoothMic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3.5" />
    </svg>
  );
}

/** The theatre mask: the game's narrator. */
export function NarratorMask({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 5c5 2 11 2 16 0v6a8 8 0 0 1-16 0z" />
      <path d="M8.5 10h1M14.5 10h1" />
      <path d="M9 14.5c1.8 1.3 4.2 1.3 6 0" />
    </svg>
  );
}

/** A voice (sound bars). */
export function VoiceWave({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
    </svg>
  );
}

export type MicLook = 'ready' | 'listening' | 'thinking' | 'speaking';

const ROUND = { borderRadius: 9999 } as const;
const BAR_SHAPE = [0.4, 0.75, 1, 0.65, 0.45];

/** The voice level as five bars: from the mic (level, 0 to 1) when it's known, else a gentle wave. */
function Bars({ level, color }: { level?: React.MutableRefObject<number>; color: string }) {
  const [lv, setLv] = useState(0);
  useEffect(() => {
    if (!level) return;
    let raf = 0;
    let shown = 0;
    const tick = () => {
      // Up fast, down slowly, so it moves like a voice and not like noise.
      const v = level.current;
      shown = v > shown ? v : shown * 0.86 + v * 0.14;
      setLv(shown);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [level]);
  return (
    <span className="flex items-center gap-[3px] h-[26px]" aria-hidden="true">
      {BAR_SHAPE.map((k, i) => (
        <i
          key={i}
          className={level ? undefined : 'qc-talk-bar'}
          style={{
            display: 'block', width: 4, borderRadius: 2, background: color,
            height: level ? Math.round(5 + Math.min(1, lv) * 21 * k) : Math.round(26 * k),
            animationDelay: level ? undefined : `${i * 0.12}s`,
            transition: 'height 60ms linear',
          }}
        />
      ))}
    </span>
  );
}

/**
 * The big round button. tone: the app's accent (Talk) or teal (Live). Pass onClick for tap, or the pointer/key handlers
 * for hold to talk (Live).
 */
export function TalkMicButton({
  look,
  tone = 'accent',
  level,
  label,
  disabled,
  ...handlers
}: {
  look: MicLook;
  tone?: 'accent' | 'teal';
  level?: React.MutableRefObject<number>;
  label: string;
  disabled?: boolean;
} & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'onPointerDown' | 'onPointerUp' | 'onPointerCancel' | 'onKeyDown' | 'onKeyUp'> & { [k: `data-${string}`]: string }) {
  const teal = tone === 'teal';
  const main = teal ? '#2dd4bf' : 'var(--accent-color)';
  const dim = teal ? 'rgba(45,212,191,0.14)' : 'var(--accent-dim)';
  const glow = teal ? 'rgba(45,212,191,0.38)' : 'var(--accent-glow)';
  const filled = look === 'ready';
  const style: React.CSSProperties = {
    ...ROUND,
    width: 60,
    height: 60,
    background: filled
      ? teal
        ? 'radial-gradient(circle at 35% 30%, #99f6e4, #2dd4bf 55%, #14b8a6)'
        : 'radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--accent-color) 55%, white), var(--accent-color) 55%, color-mix(in srgb, var(--accent-color) 80%, black))'
      : '#14131d',
    color: filled ? (teal ? '#042f2e' : '#14091f') : look === 'speaking' ? '#ede9fe' : main,
    boxShadow: filled
      ? `0 0 0 6px ${dim}, 0 6px 22px ${glow}`
      : look === 'listening'
        ? `0 0 0 2px ${main}, 0 0 0 9px ${dim}, 0 0 26px ${glow}`
        : `0 0 0 2px ${teal ? 'rgba(45,212,191,0.4)' : 'var(--accent-border)'}, 0 0 0 9px ${dim}`,
  };
  return (
    <button
      type="button"
      {...handlers}
      disabled={disabled}
      aria-label={label}
      title={label}
      style={style}
      className="relative flex items-center justify-center select-none cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-[transform,box-shadow,background] duration-150 enabled:hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-default"
    >
      {look === 'listening' ? (
        <Bars level={level} color={main} />
      ) : look === 'speaking' ? (
        <span style={{ display: 'block', width: 18, height: 18, borderRadius: 4, background: 'currentColor' }} aria-hidden="true" />
      ) : look === 'thinking' ? (
        <span className="flex items-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => <i key={i} className="qc-talk-dot" style={{ display: 'block', width: 6, height: 6, ...ROUND, background: main, animationDelay: `${i * 0.18}s` }} />)}
        </span>
      ) : (
        <SmoothMic className="w-[26px] h-[26px]" />
      )}
    </button>
  );
}

export type VoiceOption = { id: string; name: string; note: string };

/**
 * How Talk sounds, in one chip: the game's narrator (Immersive) or one of the voices. The narrator is the menu's first
 * choice (owner, Dec 3 2026: one control instead of an Immersive switch beside a voice list).
 */
export function VoiceChip({
  immersive,
  voice,
  voices,
  labels,
  onPick,
  onSample,
}: {
  immersive: boolean;
  voice: string;
  voices: VoiceOption[];
  labels: { narrator: string; narratorNote: string; voices: string; title: string; hear?: string; stopHearing?: string };
  onPick: (p: { immersive: boolean; voice?: string }) => void;
  /** Play a sample of a choice (owner, Dec 8 2026), calling onEnd when it's over; returns how to stop it. */
  onSample?: (p: { immersive: boolean; voice?: string }, onEnd: () => void) => { stop: () => void };
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The choice whose sample is playing ('narrator' or a voice id), and how to stop it.
  const [hearing, setHearing] = useState<string | null>(null);
  const sampleRef = useRef<{ stop: () => void } | null>(null);
  const stopSample = () => { const s = sampleRef.current; sampleRef.current = null; s?.stop(); setHearing(null); };
  useEffect(() => { if (!open) stopSample(); }, [open]);
  useEffect(() => () => sampleRef.current?.stop(), []);
  const hear = (key: string, p: { immersive: boolean; voice?: string }) => {
    if (!onSample) return;
    const was = hearing;
    stopSample();
    if (was === key) return;
    setHearing(key);
    const s = onSample(p, () => { if (sampleRef.current === s) { sampleRef.current = null; setHearing(null); } });
    sampleRef.current = s;
  };
  const hearBtn = (key: string, p: { immersive: boolean; voice?: string }, name: string) => {
    if (!onSample) return null;
    const label = hearing === key ? labels.stopHearing || 'Stop' : `${labels.hear || 'Hear'} ${name}`;
    return (
      <button
        type="button"
        data-qc-voice-sample={key}
        onClick={(e) => { e.stopPropagation(); hear(key, p); }}
        title={label}
        aria-label={label}
        className={`flex-shrink-0 w-7 h-7 rounded-md flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors ${hearing === key ? 'text-[var(--accent-color)] bg-[var(--accent-dim)]' : 'text-zinc-500 hover:text-white hover:bg-white/[0.07]'}`}
      >
        {hearing === key ? <Square className="w-3 h-3" /> : <Play className="w-3.5 h-3.5" />}
      </button>
    );
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const current = voices.find((v) => v.id === (voice || 'device')) || voices[0];
  const pick = (p: { immersive: boolean; voice?: string }) => { stopSample(); setOpen(false); onPick(p); };
  const item = 'w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-[12.5px] text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer';
  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        data-qc-talk-voicechip=""
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={labels.title}
        className={`max-w-full h-7 pl-2.5 pr-2 rounded-full border text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors ${
          immersive ? 'border-[var(--accent-border)] bg-[var(--accent-dim)] text-violet-100' : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:text-white hover:bg-white/[0.07]'
        }`}
      >
        {immersive ? <NarratorMask className="w-3.5 h-3.5 flex-shrink-0" /> : <VoiceWave className="w-3.5 h-3.5 flex-shrink-0" />}
        <span className="truncate">{immersive ? labels.narrator : current.name}</span>
        <ChevronDown className="w-3 h-3 opacity-70 flex-shrink-0" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 bottom-full mb-1.5 z-50 w-72 rounded-lg border border-[var(--accent-border)] bg-[#151522] p-1.5 shadow-2xl">
          <div className="flex items-center gap-1">
            <button type="button" role="menuitemradio" aria-checked={immersive} data-qc-talk-immersive="" onClick={() => pick({ immersive: true })} className={`${item} min-w-0 ${immersive ? 'bg-[var(--accent-dim)]' : ''}`}>
              <NarratorMask className="w-4 h-4 text-[var(--accent-color)] flex-shrink-0" />
              <span className="min-w-0">
                <span className="block font-semibold">{labels.narrator}</span>
                <span className="block text-[11.5px] leading-snug mt-0.5 text-zinc-300">{labels.narratorNote}</span>
              </span>
              {immersive && <Check className="w-3.5 h-3.5 ml-auto text-[var(--accent-color)] flex-shrink-0" />}
            </button>
            {hearBtn('narrator', { immersive: true }, labels.narrator)}
          </div>
          <div className="h-px bg-white/[0.08] my-1.5 mx-0.5" />
          <div className="px-2 pt-0.5 pb-1 text-[10px] font-bold tracking-[0.12em] uppercase text-zinc-500">{labels.voices}</div>
          {voices.map((v) => {
            const on = !immersive && v.id === current.id;
            return (
              <div key={v.id} className="flex items-center gap-1">
                <button type="button" role="menuitemradio" aria-checked={on} data-qc-talk-voice={v.id} onClick={() => pick({ immersive: false, voice: v.id })} className={`${item} min-w-0 ${on ? 'bg-[var(--accent-dim)]' : ''}`}>
                  <span className="min-w-0 truncate">{v.name} {v.note && <span className="text-[11.5px] text-zinc-400 font-normal">{v.note}</span>}</span>
                  {on && <Check className="w-3.5 h-3.5 ml-auto text-[var(--accent-color)] flex-shrink-0" />}
                </button>
                {hearBtn(v.id, { immersive: false, voice: v.id }, v.name)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
