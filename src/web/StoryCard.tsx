/**
 * Your story: the playthrough told as a story, one short entry per day played (Chronicle, server chronicle.ts; owner,
 * Dec 5 2026: "these should be written day by day so the player can click a 'previously on' button and then the play
 * through just builds itself"). "Previously on…" writes any days not written yet and shows the recap; the entries read
 * oldest first with the newest open. Signed in only, and only while the Chronicle is open to the account (the server
 * says so).
 */
import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Clapperboard, Square, Volume2 } from 'lucide-react';
import { fetchChronicle, previouslyOn, storyConn, type Chapter, type ChronicleState, type Game, type Who } from './webApi';
import { entryLabel, PREVIOUSLY_REASONS as REASONS, readRecap, voiceMuted } from '../utils/previously';
import { unlockAudio } from '../utils/ttsPlayer';
import type { Reading } from '../utils/readAloud';

export { entryLabel };
const SHOWN = 6;
const talkVoice = () => { try { return localStorage.getItem('qcw_talk_voice') || 'device'; } catch { return 'device'; } };

function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n{2,}|\n/).filter((p) => p.trim()).map((p, i) => <p key={i} style={{ margin: '0 0 10px', fontSize: 15.5, lineHeight: 1.6 }}>{p}</p>)}</>;
}

export function StoryCard({ who, game }: { who: Who; game: Pick<Game, 'name' | 'appId'> }) {
  const [st, setSt] = useState<ChronicleState | null>(null);
  const [writing, setWriting] = useState(false);
  const [recap, setRecap] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  // The recap read aloud (owner, Dec 5 2026: "I want previously on to read it out loud too unless player has that
  // muted"): Talk's mute keeps it quiet; the speaker button stops it or reads it again.
  const [speaking, setSpeaking] = useState(false);
  const readingRef = useRef<Reading | null>(null);
  const stopVoice = () => { readingRef.current?.stop(); readingRef.current = null; setSpeaking(false); };
  const speak = (text: string, force = false) => {
    stopVoice();
    const r = readRecap(game.name, text, { ...storyConn(who), voice: talkVoice(), force, onEnd: () => { if (readingRef.current === r) { readingRef.current = null; setSpeaking(false); } } });
    readingRef.current = r;
    setSpeaking(!!r);
  };
  useEffect(() => () => readingRef.current?.stop(), []);

  useEffect(() => {
    let alive = true;
    setSt(null);
    setRecap('');
    setNote('');
    setAll(false);
    stopVoice();
    fetchChronicle(who, game).then((s) => {
      if (!alive) return;
      setSt(s);
      setOpen(s?.chapters.length ? s.chapters[s.chapters.length - 1].id : null);
    });
    return () => { alive = false; };
  }, [who.user?.uid, game.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st?.on) return null;
  const chapters = st.chapters;
  if (!chapters.length && !st.pending) return null;
  const shown = all ? chapters : chapters.slice(-SHOWN);
  const hidden = chapters.length - shown.length;

  const press = async () => {
    unlockAudio(); // inside the tap, so the voice that comes later is heard on phones
    stopVoice();
    setWriting(true);
    setNote('');
    const r = await previouslyOn(who, game);
    setWriting(false);
    if (r.chapters) {
      const list = r.chapters;
      setSt((s) => (s ? { ...s, chapters: list, pending: r.reason ? s.pending : 0, recap: r.recap ?? s.recap } : s));
      if (r.wrote && list.length) setOpen(list[list.length - 1].id);
    }
    if (r.recap) {
      setRecap(r.recap);
      if (!voiceMuted()) speak(r.recap);
    }
    if (r.reason) setNote(REASONS[r.reason] || "Couldn't write it this time. Try again in a bit.");
    else if (!r.recap && !r.wrote) setNote('Nothing new since last time: your story is up to date.');
  };

  return (
    <section className="w-card w-story" aria-label="Your story" style={{ padding: 18, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <BookOpen size={18} style={{ color: 'var(--w-acc)' }} aria-hidden="true" />
        <div className="w-label" style={{ margin: 0 }}>Your story</div>
      </div>
      {!chapters.length && (
        <p style={{ margin: 0, color: 'var(--w-dim)', fontSize: 14.5 }}>
          Your {game.name} playthrough, told as a story a day at a time: written from what you've done, found and asked, in the game's own voice.
        </p>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button className="w-btn primary" onClick={press} disabled={writing}>
          <Clapperboard size={15} /> {writing ? (st.pending > 1 ? `Catching up on ${st.pending} days…` : 'Catching up…') : 'Previously on…'}
        </button>
        {!writing && st.pending > 0 && chapters.length > 0 && (
          <span style={{ fontSize: 13, color: 'var(--w-faint)' }}>{st.pending === 1 ? '1 new day to add' : `${st.pending} new days to add`}</span>
        )}
      </div>
      {recap && (
        <blockquote role="status" style={{ margin: 0, padding: '10px 14px', borderLeft: '3px solid var(--w-acc)', background: 'var(--w-panel-2)', borderRadius: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ flex: 1, fontSize: 12.5, color: 'var(--w-faint)' }}>Previously on {game.name}…</span>
            <button type="button" onClick={() => (speaking ? stopVoice() : speak(recap, true))} aria-label={speaking ? 'Stop reading' : 'Read it aloud'} title={speaking ? 'Stop reading' : 'Read it aloud'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'none', border: '1px solid var(--w-line)', borderRadius: 999, padding: '3px 9px', color: 'var(--w-dim)', font: 'inherit', fontSize: 12.5, cursor: 'pointer' }}>
              {speaking ? <><Square size={12} /> Stop</> : <><Volume2 size={13} /> Read it</>}
            </button>
          </div>
          <div style={{ fontSize: 15.5, lineHeight: 1.6, fontStyle: 'italic' }}>{recap}</div>
        </blockquote>
      )}
      {note && <div role="status" style={{ fontSize: 14, color: 'var(--w-dim)' }}>{note}</div>}
      {chapters.length > 0 && (
        <div style={{ display: 'grid', gap: 4, borderTop: '1px solid var(--w-line)', paddingTop: 10 }}>
          {hidden > 0 && (
            <button className="w-link" onClick={() => setAll(true)} style={{ justifySelf: 'start', background: 'none', border: 0, padding: '4px 0', color: 'var(--w-dim)', font: 'inherit', fontSize: 14, cursor: 'pointer' }}>
              Show {hidden === 1 ? 'the earlier day' : `${hidden} earlier days`}
            </button>
          )}
          {shown.map((c) => (
            <div key={c.id}>
              <button aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}
                style={{ display: 'flex', alignItems: 'baseline', gap: 6, background: 'none', border: 0, padding: '6px 0', color: 'var(--w-ink)', font: 'inherit', cursor: 'pointer', textAlign: 'left', width: '100%' }}>
                <span style={{ alignSelf: 'center', display: 'inline-flex' }}>{open === c.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</span>
                <span style={{ display: 'grid', gap: 1, minWidth: 0 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--w-faint)' }}>{entryLabel(c)}</span>
                  <span className="w-head" style={{ fontSize: 17 }}>{c.title}</span>
                </span>
              </button>
              {open === c.id && <div style={{ paddingLeft: 21, paddingTop: 4 }}><Paragraphs text={c.text} /></div>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
