/**
 * Your story: the playthrough told as a story, a chapter at a time (Chronicle, server chronicle.ts; owner, Dec 5 2026:
 * "These writings need to be interesting and amusing. That means making a connection with the player based on the
 * conversation of the playthrough"). The newest chapter is shown whole; earlier ones open by title. A new chapter is
 * written on request once enough has happened since the last one. Signed in only, and only while the Chronicle is open
 * to the account (the server says so).
 */
import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Feather } from 'lucide-react';
import { fetchChronicle, writeChapter, type Chapter, type ChronicleState, type Game, type Who } from './webApi';

const REASONS: Record<string, string> = {
  little: 'Play a little more first: the next chapter needs a few more questions or steps.',
  day: "That's all the chapters for today. More tomorrow.",
  account: "That's all your chapters for today. More tomorrow.",
};

function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n{2,}|\n/).filter((p) => p.trim()).map((p, i) => <p key={i} style={{ margin: '0 0 10px', fontSize: 15.5, lineHeight: 1.6 }}>{p}</p>)}</>;
}

export function StoryCard({ who, game }: { who: Who; game: Pick<Game, 'name' | 'appId'> }) {
  const [st, setSt] = useState<ChronicleState | null>(null);
  const [writing, setWriting] = useState(false);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setSt(null);
    fetchChronicle(who, game).then((s) => alive && setSt(s));
    return () => { alive = false; };
  }, [who.user?.uid, game.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!st?.on) return null;
  const chapters = st.chapters;
  const latest = chapters[chapters.length - 1];
  const earlier = chapters.slice(0, -1).reverse();
  if (!latest && !st.canWrite) return null;

  const write = async () => {
    setWriting(true);
    setNote('');
    const r = await writeChapter(who, game);
    setWriting(false);
    if (r.chapter) setSt((s) => (s ? { ...s, chapters: [...s.chapters, r.chapter as Chapter], canWrite: false, newCount: 0 } : s));
    else setNote(REASONS[r.reason || ''] || "Couldn't write it this time. Try again in a bit.");
  };

  return (
    <section className="w-card w-story" aria-label="Your story" style={{ padding: 18, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <BookOpen size={18} style={{ color: 'var(--w-acc)' }} aria-hidden="true" />
        <div className="w-label" style={{ margin: 0 }}>Your story</div>
      </div>
      {latest ? (
        <article>
          <div style={{ fontSize: 12.5, color: 'var(--w-faint)', marginBottom: 2 }}>Chapter {latest.n}</div>
          <h2 className="w-head" style={{ fontSize: 20, margin: '0 0 10px' }}>{latest.title}</h2>
          <Paragraphs text={latest.text} />
        </article>
      ) : (
        <p style={{ margin: 0, color: 'var(--w-dim)', fontSize: 14.5 }}>
          Your {game.name} playthrough, told as a story: written from what you've done, found and asked, in the game's own voice.
        </p>
      )}
      {st.canWrite && (
        <button className={`w-btn ${latest ? 'ghost' : 'primary'}`} onClick={write} disabled={writing} style={{ justifySelf: 'start' }}>
          <Feather size={15} /> {writing ? 'Writing your chapter…' : latest ? `Write chapter ${latest.n + 1}` : 'Write chapter 1'}
        </button>
      )}
      {note && <div role="status" style={{ fontSize: 14, color: 'var(--w-dim)' }}>{note}</div>}
      {earlier.length > 0 && (
        <div style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--w-line)', paddingTop: 10 }}>
          <div className="w-label">Earlier chapters</div>
          {earlier.map((c) => (
            <div key={c.id}>
              <button className="w-link" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 0, padding: '6px 0', color: 'var(--w-ink)', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
                {open === c.id ? <ChevronDown size={15} /> : <ChevronRight size={15} />} <span style={{ color: 'var(--w-faint)' }}>{c.n}.</span> {c.title}
              </button>
              {open === c.id && <div style={{ paddingLeft: 22 }}><Paragraphs text={c.text} /></div>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
