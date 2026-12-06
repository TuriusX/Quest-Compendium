/**
 * Playthrough: what Quest Compendium knows about this save, out of the menu and in its own place (owner-approved
 * redesign, Nov 25 2026). Where the player is, who they are, the party, the story so far, what's still open, choices
 * made and key items. Every line can be changed or removed; answers use it. The same record as the desktop app's.
 */
import React, { useState } from 'react';
import { MapPin, Pencil, Trash2, Check, X, BookOpen, Crosshair, AlertTriangle, Undo2, HelpCircle } from 'lucide-react';
import type { Place } from './webApi';
import { clearPlaythrough, editState, removeEntry, type Playthrough } from './webPlay';
import type { Goal } from './webGoal';

/**
 * Now, Next and Watch out (round 2 of the web app's improvements, owner Dec 4 2026: "closer to the desktop and decky
 * apps"): the latest answer with steps is the goal by itself, like the desktop's quest log. Done moves Now on; Back
 * undoes it; "How do I…" asks about the step.
 */
function GoalCard({ goal, onMoveOn, onAsk }: { goal: Goal; onMoveOn: (by: 1 | -1) => void; onAsk: (q: string, next?: boolean) => void }) {
  return (
    <section className="w-card w-goal" aria-label="Your goal">
      <div className="w-label" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <span>Now</span>
        <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>{goal.title}{goal.now ? ` · ${goal.at + 1} of ${goal.total}` : ''}</span>
      </div>
      {goal.now ? (
        <>
          <div style={{ display: 'grid', gap: 4 }}>
            <div className="w-goal-now">{goal.now.text}</div>
            {goal.now.sub && <div style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--w-dim)', fontSize: 13.5 }}><MapPin size={13} style={{ flex: 'none' }} />{goal.now.sub}</div>}
            {goal.now.detail && <div style={{ color: 'var(--w-dim)', fontSize: 14 }}>{goal.now.detail}</div>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="w-btn primary" style={{ padding: '9px 14px' }} onClick={() => onMoveOn(1)}><Check size={16} /> Done</button>
            <button className="w-chip" onClick={() => onAsk(`How do I ${goal.now!.text.replace(/[.!?]+$/, '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}?`)}><HelpCircle size={14} /> How do I do this?</button>
            {goal.at > 0 && <button className="w-chip" onClick={() => onMoveOn(-1)}><Undo2 size={14} /> Back a step</button>}
          </div>
        </>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 15 }}>Every step done.</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="w-btn primary" style={{ padding: '9px 14px' }} onClick={() => onAsk('What should I do next?', true)}>What's next?</button>
            <button className="w-chip" onClick={() => onMoveOn(-1)}><Undo2 size={14} /> Back a step</button>
          </div>
        </div>
      )}
      {goal.next.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <div className="w-label">Next</div>
          <ol className="w-goal-next">
            {goal.next.map((s, i) => <li key={`${i}-${s.text}`}>{s.text}{s.sub ? <span style={{ color: 'var(--w-faint)' }}> · {s.sub}</span> : null}</li>)}
          </ol>
        </div>
      )}
      {goal.watch && goal.now && (
        <div className="w-goal-watch" role="note">
          <AlertTriangle size={15} style={{ flex: 'none', marginTop: 2 }} />
          <div><b>Watch out:</b> {goal.watch.text}{goal.watch.why ? <div style={{ color: 'var(--w-dim)', fontSize: 13.5, marginTop: 2 }}>{goal.watch.why}</div> : null}</div>
        </div>
      )}
    </section>
  );
}

/** Where the player is: change it by typing, or find it from a screenshot (Locate me). */
function PlaceCard({ place, hasGuide, onOpenGuide, onSetPlace, onLocate }: { place: Place | null; hasGuide: boolean; onOpenGuide: () => void; onSetPlace: (name: string) => void; onLocate: () => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState('');
  const name = place?.name ? String(place.name) : '';
  const save = () => { const n = v.trim(); if (n) onSetPlace(n); setEditing(false); };
  return (
    <section className="w-card" style={{ padding: 16, display: 'grid', gap: 8 }}>
      <div className="w-label">You are here</div>
      {editing ? (
        <form style={{ display: 'flex', gap: 6 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input value={v} onChange={(e) => setV(e.target.value)} autoFocus aria-label="Where you are" placeholder="The area, town or dungeon"
            style={{ flex: 1, minWidth: 0, background: 'var(--w-panel-2)', border: '1px solid var(--w-acc-line)', borderRadius: 10, color: 'var(--w-ink)', font: 'inherit', fontSize: 16, padding: '8px 10px' }} />
          <button type="submit" className="w-icon-btn w-send" aria-label="Save"><Check size={18} /></button>
          <button type="button" className="w-icon-btn" aria-label="Cancel" onClick={() => setEditing(false)}><X size={18} /></button>
        </form>
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <MapPin size={16} style={{ color: 'var(--w-acc)', flex: 'none' }} />
          <span style={{ fontWeight: 700, fontSize: 16, flex: 1, minWidth: 0 }}>{name || 'Not known yet'}</span>
          <button className="w-chip w-chip-sm" onClick={() => { setV(name); setEditing(true); }}><Pencil size={12} /> {name ? 'Change' : 'Set'}</button>
        </div>
      )}
      {!editing && place?.story ? <div style={{ color: 'var(--w-dim)', fontSize: 14 }}>{String(place.story)}</div> : null}
      {!editing && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
          <button className="w-chip" onClick={onLocate}><Crosshair size={14} /> Locate me from a screenshot</button>
          {hasGuide && name ? <button className="w-chip" onClick={onOpenGuide}><BookOpen size={14} /> This place in the guide</button> : null}
        </div>
      )}
    </section>
  );
}

function Line({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (v: string) => void; placeholder: string }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div className="w-label">{label}</div>
      {editing ? (
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          <textarea value={v} onChange={(e) => setV(e.target.value)} rows={2} autoFocus
            style={{ flex: 1, minWidth: 0, resize: 'vertical', background: 'var(--w-panel-2)', border: '1px solid var(--w-acc-line)', borderRadius: 10, color: 'var(--w-ink)', font: 'inherit', fontSize: 15, padding: '8px 10px' }} />
          <button className="w-icon-btn w-send" aria-label="Save" onClick={() => { onSave(v.trim()); setEditing(false); }}><Check size={18} /></button>
          <button className="w-icon-btn" aria-label="Cancel" onClick={() => { setV(value); setEditing(false); }}><X size={18} /></button>
        </div>
      ) : (
        <button onClick={() => { setV(value); setEditing(true); }} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: value ? 'var(--w-ink)' : 'var(--w-faint)' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{value || placeholder}</span>
          <Pencil size={14} style={{ marginTop: 4, color: 'var(--w-faint)', flex: 'none' }} />
        </button>
      )}
    </div>
  );
}

/**
 * Delete this playthrough (owner, Dec 6 2026: "a way to easily delete playthroughs that erase it everywhere but with an
 * are you sure you want to delete this playthrough warning"): asks first, in the page.
 */
function DeletePlay({ game, onDelete }: { game: string; onDelete: () => Promise<boolean> }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!ask) return <div><button className="w-chip danger" onClick={() => setAsk(true)}><Trash2 size={14} /> Delete this playthrough</button></div>;
  return (
    <div className="w-card" role="alertdialog" aria-labelledby="w-del-title" style={{ padding: 16, display: 'grid', gap: 10, borderColor: 'rgba(248, 113, 113, 0.45)' }}>
      <div id="w-del-title" style={{ fontWeight: 700, fontSize: 16 }}>Delete this playthrough?</div>
      <div style={{ fontSize: 14.5, color: 'var(--w-dim)' }}>Are you sure you want to delete this playthrough? {game} is erased on all your devices: its questions, Talk, playthrough record and story. This can't be undone.</div>
      {failed && <div style={{ fontSize: 14, color: 'var(--w-bad)' }}>It's gone from this device. Your account couldn't be reached; it's deleted there the next time you open the app.</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="w-btn danger" disabled={busy} onClick={async () => { setBusy(true); setFailed(!(await onDelete())); setBusy(false); }}><Trash2 size={15} /> {busy ? 'Deleting…' : 'Delete'}</button>
        <button className="w-btn ghost" disabled={busy} autoFocus onClick={() => setAsk(false)}>Keep it</button>
      </div>
    </div>
  );
}

export function PlayView({ game, place, play, onChange, onOpenGuide, hasGuide, goal, onMoveOn, onAsk, onSetPlace, onLocate, facts, story, onDelete }: {
  game: string;
  place: Place | null;
  play: Playthrough;
  onChange: (p: Playthrough) => void;
  onOpenGuide: () => void;
  hasGuide: boolean;
  goal: Goal | null;
  onMoveOn: (by: 1 | -1) => void;
  /** A question about the goal (next: the quick "What's next?"). */
  onAsk: (q: string, next?: boolean) => void;
  onSetPlace: (name: string) => void;
  onLocate: () => void;
  /** Worth getting here and achievements for the area (the desktop's LogFacts), when there are any. */
  facts?: React.ReactNode;
  /** Your story (the Chronicle's chapters), when there is one. */
  story?: React.ReactNode;
  /** Delete this playthrough everywhere (after the page asks); false when the account couldn't be reached. */
  onDelete?: () => Promise<boolean>;
}) {
  const st = play.state;
  const choices = play.entries.filter((e) => e.kind === 'choice');
  const found = play.entries.filter((e) => e.kind === 'found');
  const [confirmClear, setConfirmClear] = useState(false);
  const empty = !st && !play.entries.length;

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div>
        <h1 className="w-head" style={{ fontSize: 24, margin: '6px 0 4px' }}>Your playthrough</h1>
        <p style={{ margin: 0, color: 'var(--w-dim)', fontSize: 14 }}>What Quest Compendium knows about your {game} save, so answers fit it. Change or remove anything that's wrong.</p>
      </div>

      {goal && <GoalCard goal={goal} onMoveOn={onMoveOn} onAsk={onAsk} />}
      <PlaceCard place={place} hasGuide={hasGuide} onOpenGuide={onOpenGuide} onSetPlace={onSetPlace} onLocate={onLocate} />
      {story}
      {facts ? <section className="w-card w-facts" style={{ padding: 16 }}>{facts}</section> : null}

      {empty ? (
        !goal && <div className="w-card" style={{ padding: 16, color: 'var(--w-dim)', fontSize: 14.5 }}>Nothing else yet. Ask what to do next, and your goal, party and story fill in by themselves.</div>
      ) : (
        <>

          <section className="w-card" style={{ padding: 16, display: 'grid', gap: 14 }}>
            <Line label="You" value={st?.who || ''} placeholder="Your character, class, difficulty…" onSave={(v) => onChange(editState(play, { who: v }))} />
            <Line label="Party" value={st?.party || ''} placeholder="Who travels with you" onSave={(v) => onChange(editState(play, { party: v }))} />
            <Line label="Story so far" value={st?.story || ''} placeholder="Where you are in the story" onSave={(v) => onChange(editState(play, { story: v }))} />
          </section>

          {st?.open?.length ? (
            <section className="w-card" style={{ padding: 16, display: 'grid', gap: 8 }}>
              <div className="w-label">Still open</div>
              {st.open.map((o, i) => (
                <div key={`${i}-${o}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <span style={{ flex: 1, fontSize: 15 }}>{o}</span>
                  <button className="w-icon-btn" style={{ width: 32, height: 32, background: 'none' }} aria-label={`Remove: ${o}`} onClick={() => onChange(editState(play, { open: st.open.filter((_, j) => j !== i) }))}><Trash2 size={15} /></button>
                </div>
              ))}
            </section>
          ) : null}

          {[{ label: 'Choices you made', list: choices }, { label: 'Key items', list: found }].map(({ label, list }) => list.length ? (
            <section key={label} className="w-card" style={{ padding: 16, display: 'grid', gap: 8 }}>
              <div className="w-label">{label}</div>
              {list.map((e) => (
                <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <span style={{ flex: 1, fontSize: 15 }}>{e.text}</span>
                  <button className="w-icon-btn" style={{ width: 32, height: 32, background: 'none' }} aria-label={`Remove: ${e.text}`} onClick={() => onChange(removeEntry(play, e.id))}><Trash2 size={15} /></button>
                </div>
              ))}
            </section>
          ) : null)}

          <div>
            {confirmClear ? (
              <div className="w-card" style={{ padding: 14, display: 'grid', gap: 10 }}>
                <div style={{ fontSize: 14.5 }}>Clear everything noted about this game? It's cleared on all your devices.</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="w-btn primary" onClick={() => { onChange(clearPlaythrough(play)); setConfirmClear(false); }}>Clear this game</button>
                  <button className="w-btn ghost" onClick={() => setConfirmClear(false)}>Keep it</button>
                </div>
              </div>
            ) : (
              <button className="w-chip" onClick={() => setConfirmClear(true)}><Trash2 size={14} /> Clear this game</button>
            )}
          </div>
        </>
      )}
      {onDelete && <DeletePlay game={game} onDelete={onDelete} />}
    </div>
  );
}
