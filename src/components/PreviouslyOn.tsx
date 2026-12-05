/**
 * "Previously on…" in the desktop app's quest log (owner, Dec 5 2026: "I want previously on to read it out loud too
 * unless player has that muted. I want it in all apps"). One tap writes the days of the playthrough not written yet
 * (the Chronicle, server chronicle.ts) and shows the recap, read aloud in the game's narrator voice unless Talk is
 * muted; "Your story" opens the day-by-day entries. Shown only while the Chronicle is open to the signed-in account.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Clapperboard, Square, Volume2, X } from './icons';
import { useT } from '../i18n';
import { getStory, previouslyOn, readRecap, voiceMuted, type StoryEntry, type StoryState } from '../utils/previously';
import { unlockAudio } from '../utils/ttsPlayer';
import type { Reading } from '../utils/readAloud';

type Props = {
  game: { name: string; appId?: number } | null;
  apiBase: string;
  token: () => Promise<string | null>;
  /** The player's reading voice ('device' or a narrator voice name), used when the game's narrator can't be had. */
  voice: string;
  /** The game's name as the app shows it (spoken: "Previously on …"). */
  display: string;
};

const REASON_KEYS: Record<string, string> = { little: 'prev.little', day: 'prev.limit', account: 'prev.limit', busy: 'prev.busy' };

export function PreviouslyOn(p: Props) {
  const t = useT();
  const [st, setSt] = useState<StoryState | null>(null);
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [recap, setRecap] = useState('');
  const [note, setNote] = useState('');
  const [story, setStory] = useState(false);
  const [entry, setEntry] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const readingRef = useRef<Reading | null>(null);
  const gameName = p.game?.name || '';

  const stopVoice = () => { readingRef.current?.stop(); readingRef.current = null; setSpeaking(false); };
  const speak = (text: string, force = false) => {
    stopVoice();
    const r = readRecap(p.display || gameName, text, { apiBase: p.apiBase, token: p.token, app: 'desktop', voice: p.voice, force, onEnd: () => { if (readingRef.current === r) { readingRef.current = null; setSpeaking(false); } } });
    readingRef.current = r;
    setSpeaking(!!r);
  };

  useEffect(() => {
    let alive = true;
    stopVoice();
    setSt(null); setOpen(false); setRecap(''); setNote(''); setStory(false);
    if (!gameName) return;
    getStory({ apiBase: p.apiBase, token: p.token, app: 'desktop' }, { name: gameName, appId: p.game?.appId }).then((s) => { if (alive) setSt(s); });
    return () => { alive = false; };
  }, [gameName]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => readingRef.current?.stop(), []);

  if (!st?.on || (!st.chapters.length && !st.pending)) return null;

  const press = async () => {
    unlockAudio();
    stopVoice();
    setOpen(true);
    setWriting(true);
    setNote('');
    const r = await previouslyOn({ apiBase: p.apiBase, token: p.token, app: 'desktop' }, { name: gameName, appId: p.game?.appId });
    setWriting(false);
    if (r.chapters) {
      const list = r.chapters;
      setSt((s) => (s ? { ...s, chapters: list, pending: r.reason ? s.pending : 0, recap: r.recap ?? s.recap } : s));
      if (list.length) setEntry(list[list.length - 1].id);
    }
    if (r.recap) {
      setRecap(r.recap);
      if (!voiceMuted()) speak(r.recap);
    }
    if (r.reason) setNote(t(REASON_KEYS[r.reason] || 'prev.failed'));
    else if (!r.recap) setNote(t('prev.upToDate'));
  };

  const dateOf = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
  const label = (c: StoryEntry) =>
    !c.day ? t('prev.storySoFar')
      : c.fromDay && c.fromDay !== c.day ? (c.fromN ? t('prev.days', { from: c.fromN, to: c.n, start: dateOf(c.fromDay), end: dateOf(c.day) }) : t('prev.storySoFar'))
        : t('prev.day', { n: c.n, date: dateOf(c.day) });

  const btn = 'outline-none focus-visible:ring-2 focus-visible:ring-white';
  return (
    <div className="px-3.5 pt-2.5" data-qc-previously="">
      {!open ? (
        <button type="button" onClick={press} className={`w-full flex items-center gap-2 rounded-md border border-white/10 hover:border-[var(--accent-border)] hover:bg-white/[0.04] px-2.5 py-1.5 text-left ${btn}`}>
          <Clapperboard className="w-4 h-4 flex-shrink-0 text-[var(--accent-color)]" />
          <span className="text-[13px] font-semibold text-zinc-100">{t('prev.button')}</span>
          {st.pending > 0 && st.chapters.length > 0 && <span className="ml-auto text-[11.5px] text-zinc-500">{st.pending === 1 ? t('prev.newDay') : t('prev.newDays', { n: st.pending })}</span>}
        </button>
      ) : (
        <div className="rounded-md border border-[var(--accent-border)] bg-[var(--accent-dim)]/30 px-2.5 py-2">
          <div className="flex items-center gap-1.5">
            <Clapperboard className="w-4 h-4 flex-shrink-0 text-[var(--accent-color)]" />
            <span className="flex-1 min-w-0 truncate text-[12px] text-zinc-400">{t('prev.title', { game: p.display || gameName })}</span>
            {recap && (
              <button type="button" onClick={() => (speaking ? stopVoice() : speak(recap, true))} title={speaking ? t('prev.stop') : t('prev.read')}
                className={`h-6 px-1.5 rounded border border-white/10 text-[11.5px] font-semibold text-zinc-300 hover:text-white flex items-center gap-1 ${btn}`}>
                {speaking ? <Square className="w-3 h-3" /> : <Volume2 className="w-3.5 h-3.5" />}{speaking ? t('prev.stop') : t('prev.read')}
              </button>
            )}
            <button type="button" onClick={() => { stopVoice(); setOpen(false); }} aria-label={t('prev.close')} title={t('prev.close')} className={`h-6 w-6 rounded flex items-center justify-center text-zinc-400 hover:text-white ${btn}`}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {writing && <div className="mt-1.5 text-[13px] text-zinc-400">{t('prev.writing')}</div>}
          {recap && !writing && <p className="mt-1.5 text-[13.5px] leading-relaxed italic text-zinc-100">{recap}</p>}
          {note && !writing && <div role="status" className="mt-1.5 text-[12.5px] text-zinc-400">{note}</div>}
          {!writing && st.chapters.length > 0 && (
            <button type="button" onClick={() => setStory((x) => !x)} aria-expanded={story} className={`mt-1.5 text-[12px] font-semibold text-[var(--accent-color)] hover:underline ${btn}`}>
              {story ? t('prev.hideStory') : t('prev.story')}
            </button>
          )}
          {story && !writing && (
            <div className="mt-1 max-h-[45vh] overflow-y-auto pr-1">
              {st.chapters.map((c) => (
                <div key={c.id}>
                  <button type="button" onClick={() => setEntry(entry === c.id ? null : c.id)} aria-expanded={entry === c.id} className={`w-full flex items-start gap-1 py-1 text-left ${btn}`}>
                    {entry === c.id ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-zinc-400" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-zinc-400" />}
                    <span className="min-w-0">
                      <span className="block text-[11px] text-zinc-500">{label(c)}</span>
                      <span className="block text-[13px] font-bold text-zinc-100">{c.title}</span>
                    </span>
                  </button>
                  {entry === c.id && (
                    <div className="pl-4 pb-1">
                      {c.text.split(/\n+/).filter((x) => x.trim()).map((x, i) => <p key={i} className="mb-1.5 text-[13px] leading-relaxed text-zinc-200">{x}</p>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
