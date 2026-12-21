import {Shot,rememberShot,clearShots,noteMiss,getShot} from '../components/PrecisionShot';
import {useAskFocus} from '../components/AskFocus';
import {collection,focusText} from '../utils/askFocus';
/**
 * The new web app (owner, Nov 25 2026: "It is just the desktop app stuck on the web. We need to redesign it from scratch
 * and then maybe we can use that as a pilot for a mobile app"). Phone first: pick the game you're playing (any game on
 * any platform), ask by typing, a photo of the screen or your voice, and read one clear answer at a time. Part 1: Start,
 * Ask and Answer. Behind a switch (main.tsx: ?new=1) until it replaces the old screens.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, ArrowUp, BookOpen, Camera, MapPin, Mic, Search, X, MessageCircle, ScrollText, UserRound, AudioLines, Volume2, Square, ThumbsUp, ThumbsDown, Copy, Check, Trash2, Image as ImageIcon, Plus, Sparkles, Zap } from 'lucide-react';
import { readAloud, type Reading } from '../utils/readAloud';
import { audioAfterMic, audioForMic, unlockAudio } from '../utils/ttsPlayer';
import { wordsMeter } from '../utils/voiceEnd';
import { linesOfMessages, linesOfTurns, sharedHistory } from '../utils/sharedHistory';
import { getApiBaseUrl } from '../utils/api';
import './web.css';
import { ask, fetchVisual, searchGames, sendVisualEvent, sendVote, storyConn, talkAsk, userStatus, voiceToken, watchWho, type Game, type Place, type Status, type Turn, type Who } from './webApi';
import { forgetGame, gameId, loadGame, loadTalk, rememberGame, recentGames, saveGame, saveTalk } from './webStore';
import { eraseOnAccount, flushErases } from '../utils/erasePlaythrough';
import { addTurn, cloudAccount, erasedAt, placeOf, removeTurnCloud, saveTalkCloud, tabFor, talkOf, turnsOf } from './webCloud';
import { TALK_VOICES, TalkView } from '../components/TalkView';
import { VoiceChip } from '../components/TalkMic';
import { playVoiceSample } from '../utils/voiceSample';
import { auth } from '../lib/firebase';
import { mergeTalk } from '../hooks/tabMerge';
import type { ChatMessage } from '../types';
import { addEntries, emptyPlaythrough, erasePlayHere, fetchSaveState, loadPlay, savePlay, setState as setPlayState, type Playthrough } from './webPlay';
import { playthroughForRequest } from '../utils/playthrough';
import { StoryCard } from './StoryCard';
import { PlayView } from './PlayView';
import { goalOf } from './webGoal';
import { ContinueCard, CoverArt, GameGrid, useWithArt, type ShownGame } from './GameCovers';
import { useWorthHere } from '../hooks/useWorthHere';
import { ONE_TAB } from '../utils/oneTab';
import { modelLabel } from '../utils/answerModel';
import { LogFacts } from '../components/LogFacts';
import { setEntryDone } from '../utils/guideProgress';
import { GuideView } from './GuideView';
import { MeView, type AnswerStyle } from './MeView';
import type { GameTab } from '../types';
import { SourceLinks } from '../components/SourceLinks';
import { VisualCard } from '../components/VisualCard';
import { GetAppCard, getAppDue } from '../components/GetAppCard';
import { useGuideIndex, type GuideIndexGame } from '../utils/guideIndex';
import { quickChips, quickLabelKey, type QuickId } from '../utils/quickQuestions';
import { LOCALES, detectLocale, useT, type Locale } from '../i18n';
import { isPhone } from '../utils/source';
import { markAsked } from '../utils/newVersionReload';
import { funnelOpened, funnelStep } from '../utils/funnel';
import { mergeTurns } from './mergeTurns';
import { parseAskLink } from './askLink';
import { makeTurnSync, releaseRecording, retryOf } from './turnSync';

const SITE = 'https://questcompendium.com';
const screenHint:Record<string,string>={
  en:'I can’t see your game from this browser. Tell me where you are or add a photo of your screen.',
  es:'No puedo ver tu partida desde el navegador. Dime dónde estás o añade una foto de la pantalla.',
  pt:'Não vejo seu jogo pelo navegador. Diga onde está ou envie uma foto da tela.',
  fr:'Je ne vois pas votre jeu depuis le navigateur. Précisez où vous êtes ou ajoutez une photo de votre écran.',
  de:'Im Browser sehe ich dein Spiel nicht. Nenne deinen Standort oder füge ein Foto des Bildschirms hinzu.',
  ru:'Из браузера я не вижу игру. Укажите, где вы сейчас, или добавьте фото экрана.',
  ja:'ブラウザからはゲーム画面が見えません。現在地を教えるか、画面の写真を追加してください。',
  ko:'브라우저에서는 게임 화면을 볼 수 없어요. 현재 위치를 알려 주거나 화면 사진을 추가하세요.',
  zh:'我无法从浏览器看到你的游戏。请告诉我你在哪里，或上传一张屏幕照片。'
};
const MD_PLUGINS = [remarkGfm];
const Link = (p: any) => <a {...p} target="_blank" rel="noopener noreferrer" />;
const norm = (s: string) => s.toLowerCase().replace(/[™®©:'’.\-]/g, '').replace(/\s+/g, ' ').trim();

const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xv: '15', xvi: '16' };
/** A name for matching a game to its guide: no marks or editions, roman numerals as digits. */
const gkey = (s: string) => norm(s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')).replace(/\b(complete|definitive|enhanced|remastered|game of the year|goty|deluxe|ultimate|legendary) edition\b/g, '').split(' ').map((w) => ROMAN[w] || w).join(' ').trim();
const LS = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } };
const fromTab = (t: GameTab): Game & { placeName?: string; lastQ?: string } => ({
  name: t.name,
  appId: Number(t.activeSteamGame?.appId) || 0,
  ...(t.activeSteamGame?.headerImage ? { art: t.activeSteamGame.headerImage } : {}),
  ...(t.guideKey ? { guideKey: t.guideKey } : {}),
  ...(t.place?.name ? { placeName: t.place.name } : {}),
  // The last question asked (Continue shows it).
  ...(() => { const q = [...(t.messages || [])].reverse().find((m) => m.role === 'user' && !m.aside && String(m.text || '').trim() && !String(m.text).startsWith('🎤')); return q ? { lastQ: String(q.text).trim().slice(0, 140) } : {}; })(),
});

/** A photo or screenshot, made small enough to send (longest side 1600 px), and a preview copy. */
function shrink(file: Blob): Promise<{ full: string; thumb: string } | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const draw = (max: number, q: number) => {
          const s = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * s);
          c.height = Math.round(img.height * s);
          c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
          return c.toDataURL('image/jpeg', q);
        };
        resolve({ full: draw(1600, 0.85), thumb: draw(320, 0.7) });
      };
      img.onerror = () => resolve(null);
      img.src = String(reader.result || '');
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------- account

function AccountButton({ who, onOpen }: { who: Who; onOpen: () => void }) {
  const initial = (who.user?.displayName || who.user?.email || '?').trim().charAt(0).toUpperCase();
  return who.user ? (
    <button className="w-icon-btn" onClick={onOpen} aria-label="Your account" style={{ borderRadius: 999, background: 'var(--w-acc-dim)', color: 'var(--w-acc)', fontWeight: 700 }}>{initial}</button>
  ) : null;
}

/**
 * Front and center (owner, Dec 4 2026: "Guests need front and center on all apps a button to sign up and sign in and
 * people who have signed in and not subscribed need a subscribe button"): in the game list's top bar and in every game's.
 */
function AccountCta({ who, status, onSignIn, onSubscribe }: { who: Who; status: Status | null; onSignIn: () => void; onSubscribe: () => void }) {
  const look: React.CSSProperties = { padding: '7px 13px', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', borderRadius: 10, background: 'var(--w-acc)', color: '#111', flexShrink: 0 };
  if (!who.user) return <button className="w-btn" style={look} onClick={onSignIn} title="Free account: more questions each day, and your games on all your devices">Sign up / Sign in</button>;
  if (status && status.isPremium !== true) return <button className="w-btn" style={look} onClick={onSubscribe} title="Premium: more questions every day">✦ Subscribe</button>;
  return null;
}

// ---------------------------------------------------------------- start

function Start({ who, onPick, onAccount, cta }: { who: Who; onPick: (g: Game) => void; onAccount: () => void; cta: React.ReactNode }) {
  // Signed in: the account's games too (the desktop app's spaces), newest first, then this device's.
  const [cloud, setCloud] = useState<ShownGame[]>([]);
  // Games deleted on another device since they were picked here leave this device's list too (Delete this playthrough).
  const [erased, setErased] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!who.user) { setCloud([]); return; }
    let alive = true;
    const uid = who.user.uid;
    // A playthrough deleted here while offline: taken off the account first.
    flushErases(storyConn(who), uid).finally(() => cloudAccount(uid).then(({ tabs, erased: gone }) => {
      if (!alive) return;
      setCloud(tabs.filter((t) => (t.messages || []).length).map(fromTab));
      setErased(gone);
    }));
    return () => { alive = false; };
  }, [who.user?.uid]);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Game[] | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef('');
  const { games: guides } = useGuideIndex() as { games: GuideIndexGame[] | null };
  const recentAll = useMemo<ShownGame[]>(() => {
    const seen = new Set<string>();
    const here = recentGames().filter((g) => {
      if (erasedAt(erased, g) <= (Number((g as any).seenAt) || 0)) return true;
      forgetGame(g);
      return false;
    });
    return [...cloud, ...here].filter((g) => { const k = gkey(g.name); if (seen.has(k)) return false; seen.add(k); return true; }).map((g: ShownGame) => {
      // This device's place and last question for games the account doesn't have (or newer here).
      const mine = loadGame(g);
      const lastLocal = [...mine.turns].reverse().find((x) => x.q && x.q !== 'About your screenshot');
      return { ...g, placeName: g.placeName || (mine.place?.name ? String(mine.place.name) : undefined), lastQ: g.lastQ || (lastLocal ? (lastLocal.heard || lastLocal.q) : undefined) };
    });
  }, [cloud, erased]);
  // Every game with its box art (looked up by name when it has none).
  const recent = useWithArt(who, recentAll.slice(0, 10));
  const [allGames, setAllGames] = useState(false);
  const popular = useMemo(() => (guides || []).slice().sort((a, b) => (b.players || 0) - (a.players || 0) || (b.checked || 0) - (a.checked || 0)).slice(0, 8), [guides]);

  useEffect(() => {
    const term = q.trim();
    latest.current = term;
    if (term.length < 2) { setHits(null); setBusy(false); return; }
    setBusy(true);
    const id = setTimeout(async () => {
      const r = await searchGames(who, term);
      if (latest.current !== term) return;
      setHits(r);
      setBusy(false);
    }, 300);
    return () => clearTimeout(id);
  }, [q, who]);

  const fromGuide = (g: GuideIndexGame): Game => ({ name: g.game.replace(/[™®]/g, ''), appId: 0, art: g.art, guide: true, guideKey: g.key });

  return (
    <div className="w-col" style={{ paddingTop: 18, paddingBottom: 48, display: 'grid', gap: 26 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <img src="/icon.svg" alt="" width={26} height={26} style={{ width: 26, height: 26, flex: 'none' }} />
          <div className="w-head" style={{ fontSize: 15, whiteSpace: 'nowrap' }}>Quest Compendium</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {cta}
          <AccountButton who={who} onOpen={onAccount} />
        </div>
      </header>
      <a href="/?companion=1" style={{color:'var(--w-accent,#cbb6ff)',fontSize:14}}>Phone companion · English →</a>
      <section style={{ display: 'grid', gap: 14 }}>
        <h1 className="w-head" style={{ fontSize: 'clamp(26px, 7vw, 34px)', margin: 0 }}>What are you playing?</h1>
        <div style={{ position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--w-faint)' }} />
          <input id="qcw-game-search" className="w-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search any game" autoComplete="off" enterKeyHint="search" />
        </div>
        {q.trim().length >= 2 && (
          <div className="w-card" style={{ padding: 6 }}>
            {busy && !hits && <div style={{ padding: 12, color: 'var(--w-dim)', fontSize: 14 }}>Searching…</div>}
            {(hits || []).slice(0, 8).map((g) => (
              <button key={`${g.appId}-${g.name}`} className="w-row" onClick={() => onPick(g)}>
                <CoverArt game={g} className="w-art-sm" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--w-dim)' }}>{g.platforms}</div>
                </div>
                {g.guide && <span className="w-guide">✓ guide</span>}
              </button>
            ))}
            {hits && !hits.some((g) => norm(g.name) === norm(q)) && (
              <button className="w-row" onClick={() => onPick({ name: q.trim(), appId: 0 })}>
                <div className="w-cover" style={{ width: 42, height: 42, display: 'grid', placeItems: 'center', color: 'var(--w-acc)' }}><MessageCircle size={18} /></div>
                <div style={{ fontSize: 14 }}>{hits.length ? 'Not listed?' : 'Nothing found.'} <span style={{ color: 'var(--w-acc)', fontWeight: 600 }}>Ask about “{q.trim()}” anyway</span></div>
              </button>
            )}
          </div>
        )}
      </section>
      {/* The game played last, big; the others as covers (owner, Dec 4 2026: "rethink this page"). */}
      {q.trim().length < 2 && recent.length > 0 && <ContinueCard game={recent[0]} onPick={() => onPick(recent[0])} />}
      {q.trim().length < 2 && recent.length > 1 && (
        <section style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div className="w-label">Your games</div>
            {recent.length > 7 && <button className="w-link" onClick={() => setAllGames((v) => !v)}>{allGames ? 'Fewer' : `All ${recent.length - 1}`}</button>}
          </div>
          <GameGrid games={recent.slice(1, allGames ? undefined : 7)} onPick={onPick} />
        </section>
      )}
      {q.trim().length < 2 && popular.length > 0 && (
        <section style={{ display: 'grid', gap: 10 }}>
          <div className="w-label">{recent.length ? 'Games with a full guide' : 'Popular, with a full guide'}</div>
          <div className="w-guides-row">
            {popular.map((g) => (
              <button key={g.key} onClick={() => onPick(fromGuide(g))} style={{ display: 'grid', gap: 6, textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
                {g.art ? <img src={g.art} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: 10, background: 'var(--w-panel)' }} /> : <div style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 10, background: 'var(--w-panel)' }} />}
                <span style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3 }}>{g.game.replace(/[™®]/g, '')}</span>
              </button>
            ))}
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--w-faint)' }}>Any game works. These also have a checked guide.</p>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- one question and its answer

function Waiting({ step = '', onStop }: { step?: string; onStop?: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(id); }, []);
  return (
    <div className="w-card" style={{ padding: 16, display: 'grid', gap: 8 }} aria-live="polite">
      <div className="w-dots" aria-label="Looking it up"><span /><span /><span /></div>
      {/* What it's doing before it writes (Dec 1 2026): "Tracking Barcus's travels…". */}
      <div key={step} className={step ? 'w-step-in' : undefined} style={{ fontSize: 13.5, color: 'var(--w-dim)' }}>{step ? `${step}…` : slow ? 'Checking it against sources. Good answers take up to half a minute.' : 'Looking it up…'}</div>
      {onStop && <div><button className="w-chip w-chip-sm" onClick={onStop}><Square size={11} /> Stop</button></div>}
    </div>
  );
}

/** When more questions arrive, said simply ("at 12:00 AM", or "tomorrow at 12:00 AM"). */
function resetLine(at?: number): string {
  if (!at || !Number.isFinite(at)) return '';
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `More questions at ${time}.` : `More questions tomorrow at ${time}.`;
}

const VOTE_REASONS: { id: string; label: string }[] = [
  { id: 'place', label: 'Wrong place' },
  { id: 'info', label: 'Wrong info' },
  { id: 'unhelpful', label: 'Not helpful' },
];

type TurnActions = {
  reading: boolean;
  onRead: () => void;
  onVote: (v: 'up' | 'down' | undefined, reason?: string) => void;
  onDelete: () => void;
  onRetry: () => void;
  /** A quick reply's question, asked for the whole answer (one question tab). */
  onFull?: () => void;
  onSubscribe: () => void;
  onStop: () => void;
  /** The video was played, the page or picture opened, or "Not right" (counted; Not right hides it). */
  onVisual: (type: 'played' | 'opened' | 'wrong') => void;
  /** A guide link under the answer: the page in the Guide tab (not the website). */
  onOpenGuide?: (r: { key: string; slug: string }) => void;
};

function TurnView({ turn, busy, soFar = '', step = '', heard = '', onSignIn, act }: { turn: Turn; busy: boolean; soFar?: string; step?: string; heard?: string; onSignIn: () => void; act?: TurnActions }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [askWhy, setAskWhy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [bigShot, setBigShot] = useState(false);
  const shownQ = turn.voice ? (turn.heard || heard ? `“${turn.heard || heard}”` : 'Your voice question') : turn.q;
  // A long answer gets its heading, as on the desktop (not when the answer starts with its own).
  const title = turn.answer && turn.title && turn.answer.length > 400 && !/^\s*#/.test(turn.answer) ? turn.title : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(turn.answer || ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* not allowed */ }
  };
  return (
    <article id={turn.id} aria-label={shownQ} style={{ display: 'grid', gap: 10, scrollMarginTop: 80 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        {turn.thumb && (
          <button onClick={() => setBigShot(true)} aria-label="See your screenshot larger" style={{ border: 0, padding: 0, background: 'none', cursor: 'zoom-in', flex: 'none' }}>
            <img src={turn.thumb} alt="Your screenshot" style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
          </button>
        )}
        <h2 className="w-head" style={{ fontSize: 18, margin: 0, paddingTop: 2 }}>{shownQ}</h2>
      </div>
      {busy && !turn.answer && !turn.problem && !soFar && <Waiting step={step} onStop={act?.onStop} />}
      {/* The answer as it's written (Dec 1 2026); the finished answer replaces it. */}
      {busy && !turn.answer && !turn.problem && soFar && (
        <div className="w-card w-answer" style={{ padding: '14px 16px' }} aria-busy="true">
          <ReactMarkdown remarkPlugins={MD_PLUGINS} components={{ a: Link }}>{soFar}</ReactMarkdown>
          {act && <div style={{ marginTop: 8 }}><button className="w-chip w-chip-sm" onClick={act.onStop}><Square size={11} /> Stop</button></div>}
        </div>
      )}
      {turn.problem && (
        <div className="w-card" role="status" style={{ padding: 16, display: 'grid', gap: 12, borderColor: 'var(--w-acc-line)' }}>
          <div style={{ fontSize: 14.5 }}>{turn.problem.text}</div>
          {turn.problem.resetAt ? <div style={{ fontSize: 13, color: 'var(--w-dim)' }}>{resetLine(turn.problem.resetAt)}</div> : null}
          {(turn.problem.signIn || turn.problem.premium || turn.problem.retry) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {turn.problem.signIn && <button className="w-btn primary" onClick={onSignIn}>Sign in for more questions</button>}
              {turn.problem.premium && act && <button className="w-btn primary" onClick={act.onSubscribe}>Get Premium</button>}
              {turn.problem.retry && act && <button className="w-btn ghost" onClick={act.onRetry}>Ask again</button>}
            </div>
          )}
        </div>
      )}
      {turn.answer && <Shot id={turn.id} title={t('quick.where')} />}
      {turn.answer && (
        <div className="w-card w-answer" style={{ padding: '14px 16px' }} aria-live="polite">
          {title && <h3 className="w-head" style={{ fontSize: 19, margin: '0 0 8px' }}>{title}</h3>}
          <ReactMarkdown remarkPlugins={MD_PLUGINS} components={{ a: Link }}>{turn.answer}</ReactMarkdown>
        </div>
      )}
      {/* Which model answered, under the answer as on the desktop (owner, Dec 13 2026: the web app didn't say whether it
          was Hydrogen low or medium). */}
      {turn.answer && modelLabel(turn.model) && <div style={{ fontSize: 11.5, color: 'var(--w-dim)' }}>{modelLabel(turn.model)}</div>}
      {/* A quick answer because today's thorough ones are used (the server switched): said, as on the desktop. */}
      {turn.answer && turn.switched && turn.answeredWith === 'fast' && (
        <div style={{ fontSize: 12.5, color: 'var(--w-dim)' }}>{t('ask.lastBest')}</div>
      )}
      {/* A quick reply (one question tab, Dec 13 2026): its question asked properly, for the whole answer. */}
      {turn.answer && turn.chat && act?.onFull && !busy && (
        <button className="w-chip w-chip-sm" data-qc-full-answer="" style={{ justifySelf: 'start' }} onClick={act.onFull}><BookOpen size={13} /> {t('one.fullAnswer')}</button>
      )}
      {turn.answer && act && (
        <div className="w-actions" role="group" aria-label="This answer">
          {/* Read aloud (owner, Dec 4 2026: it wasn't in Ask): the Talk tab's voice, the game's narrator when Immersive is on. */}
          <button className="w-act" aria-pressed={act.reading} onClick={act.onRead}>
            {act.reading ? <><Square size={13} /> Stop</> : <><Volume2 size={15} /> Read aloud</>}
          </button>
          <button className={`w-act icon${turn.vote === 'up' ? ' on' : ''}`} aria-label="Good answer" aria-pressed={turn.vote === 'up'}
            onClick={() => { setAskWhy(false); act.onVote(turn.vote === 'up' ? undefined : 'up'); }}>
            <ThumbsUp size={15} fill={turn.vote === 'up' ? 'currentColor' : 'none'} />
          </button>
          <button className={`w-act icon${turn.vote === 'down' ? ' on warn' : ''}`} aria-label="Bad answer" aria-pressed={turn.vote === 'down'}
            onClick={() => { const next = turn.vote === 'down' ? undefined : 'down'; setAskWhy(next === 'down'); act.onVote(next); }}>
            <ThumbsDown size={15} fill={turn.vote === 'down' ? 'currentColor' : 'none'} />
          </button>
          <button className="w-act icon" aria-label={copied ? 'Copied' : 'Copy'} onClick={copy}>{copied ? <Check size={15} /> : <Copy size={15} />}</button>
          <button className="w-act icon" aria-label="Delete" onClick={() => setConfirmDelete((v) => !v)}><Trash2 size={15} /></button>
        </div>
      )}
      {act && askWhy && turn.vote === 'down' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--w-dim)' }}>What was wrong?</span>
          {VOTE_REASONS.map((r) => (
            <button key={r.id} className={`w-chip w-chip-sm${turn.voteReason === r.id ? ' on' : ''}`} onClick={() => { act.onVote('down', r.id); setAskWhy(false); }}>{r.label}</button>
          ))}
        </div>
      )}
      {act && confirmDelete && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: 'var(--w-dim)' }}>Delete this question and answer?</span>
          <button className="w-chip w-chip-sm warn" onClick={act.onDelete}>Delete</button>
          <button className="w-chip w-chip-sm" onClick={() => setConfirmDelete(false)}>Keep</button>
        </div>
      )}
      {bigShot && turn.thumb && (
        <div className="w-lightbox" role="dialog" aria-label="Your screenshot" onClick={() => setBigShot(false)} onKeyDown={(e) => { if (e.key === 'Escape') setBigShot(false); }}>
          <img src={turn.full || turn.thumb} alt="Your screenshot" />
          <button className="w-icon-btn" autoFocus aria-label="Close" style={{ position: 'fixed', top: 'calc(12px + env(safe-area-inset-top, 0px))', right: 12 }} onClick={() => setBigShot(false)}><X size={20} /></button>
        </div>
      )}
      {turn.visual && <VisualCard visual={turn.visual} onEvent={act?.onVisual} />}
      {(turn.guideRefs?.length || 0) > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {turn.guideRefs!.map((r) => (
            <a key={`${r.key}/${r.slug}/${r.name}`} className="w-chip" style={{ fontSize: 12.5, padding: '5px 11px', textDecoration: 'none' }} href={`${SITE}/guides/${r.key}/${r.slug}/`} target="_blank" rel="noopener noreferrer"
              onClick={(e) => { if (act?.onOpenGuide && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); act.onOpenGuide(r); } }}>
              <BookOpen size={13} /> {r.name}
            </a>
          ))}
        </div>
      )}
      {turn.sources?.length ? <SourceLinks links={turn.sources} skip={(turn.visual as any)?.page?.url} /> : null}
      {turn.getApp && <GetAppCard />}
    </article>
  );
}

// ---------------------------------------------------------------- the game: Ask, Guide, Playthrough, Me

// Talk first (owner, Nov 30 2026: "talk mode should also be the main feature tab of the web app").
type Tab = 'talk' | 'ask' | 'guide' | 'play' | 'me';

function GameView({ who, game, locale, language, style, onStyle, onAnswered, onBack, me, initialAsk, onInitialAsked, status, onSubscribe }: {
  /** The plan, for the top bar's Sign up / Sign in or Subscribe. */
  status: Status | null;
  onSubscribe: () => void;
  /** A question to ask on opening (a guide page's "Ask in the app" link, ?ask=). */
  initialAsk?: string | null;
  onInitialAsked?: () => void;
  who: Who;
  game: Game;
  locale: Locale;
  language: string;
  style: AnswerStyle;
  onStyle: (s: AnswerStyle) => void;
  onAnswered: () => void;
  onBack: () => void;
  me: React.ReactNode;
}) {
  const t = useT();
  // Full first (owner, Dec 7 2026: "Go with Quick and Full, start in Full"), then the one the player last used of the
  // two (qcw_mode); a question from a link (?ask=) always opens Full.
  // (One question tab, Dec 13 2026: Ask is the only question tab; a remembered Talk opens Ask.)
  const [tab, setTabState] = useState<Tab>(() => (initialAsk || ONE_TAB ? 'ask' : LS.get('qcw_mode') === 'talk' ? 'talk' : 'ask'));
  const setTab = (next: Tab) => { setTabState(next); if (next === 'ask' || next === 'talk') LS.set('qcw_mode', next); };
  const tabRef = useRef(tab);
  tabRef.current = tab;
  // A guide link under an answer, opened in the Guide tab.
  const [guideTarget, setGuideTarget] = useState<{ key: string; slug: string; n: number } | null>(null);
  const [moreChips, setMoreChips] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [state, setState] = useState(() => loadGame(game));
  // Talk: this device's conversation, merged with the account's when signed in.
  const [talk, setTalk] = useState<ChatMessage[]>(() => loadTalk(game));
  // Immersive on unless switched off (owner, Dec 1 2026).
  const [talkImmersive, setTalkImmersive] = useState(() => LS.get('qcw_talk_immersive') !== '0');
  const [talkVoice, setTalkVoice] = useState(() => LS.get('qcw_talk_voice') || 'device');
  // Read aloud in Ask: the answer being read, and how to stop it.
  const [readingId, setReadingId] = useState<string | null>(null);
  const readingRef = useRef<Reading | null>(null);
  const stopReading = () => { readingRef.current?.stop(); readingRef.current = null; setReadingId(null); };
  const toggleRead = (turn: Turn) => {
    if (readingId === turn.id) { stopReading(); return; }
    stopReading();
    if (!turn.answer) return;
    unlockAudio();
    const r = readAloud(turn.answer, {
      voice: talkVoice,
      immersiveGame: talkImmersive ? game.name : undefined,
      apiBase: getApiBaseUrl(),
      token: voiceToken(who),
      onEnd: () => { if (readingRef.current === r) { readingRef.current = null; setReadingId(null); } },
    });
    readingRef.current = r;
    setReadingId(turn.id);
  };
  // (For "asked out loud, answered out loud": the newest toggleRead.)
  const readRef = useRef(toggleRead);
  readRef.current = toggleRead;
  // Leaving the game (or the page) stops the reading.
  useEffect(() => () => readingRef.current?.stop(), []);
  const [play, setPlay] = useState<Playthrough>(emptyPlaythrough());
  const [text, setText] = useState('');
  const [shot, setShot] = useState<{ full: string; thumb: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [soFar, setSoFar] = useState(''); // the answer as it's written
  const [step, setStep] = useState(''); // what it's doing before it writes
  const [heard, setHeard] = useState(''); // a voice question's words, once heard
  const [note, setNote] = useState(''); // a problem with the mic or camera, said in the page (not an alert)
  const stopRef = useRef<AbortController | null>(null);
  const [recording, setRecording] = useState(false);
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; stream: MediaStream; cancel?: boolean } | null>(null);
  const turnSync = useRef(makeTurnSync());
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  // Locate me (Playthrough): the screenshot picked next is sent at once to find where the player is. Only for a few
  // minutes, so a picker closed without a photo doesn't turn a later screenshot into a Locate me.
  const locateAt = useRef(0);
  const picked = async (f: File | undefined) => {
    if (!f) return;
    const s = await shrink(f);
    if (!s) return;
    if (Date.now() - locateAt.current < 3 * 60_000) {
      locateAt.current = 0;
      void send({ question: 'Where am I right now?', shot: s });
    } else setShot(s);
  };
  const playRef = useRef(play);
  playRef.current = play;
  const { games: guides } = useGuideIndex() as { games: GuideIndexGame[] | null };
  const guide = useMemo(() => {
    if (game.guideKey) return (guides || []).find((g) => g.key === game.guideKey) || { key: game.guideKey, game: game.name, areas: 0 } as GuideIndexGame;
    return (guides || []).find((g) => gkey(g.game) === gkey(game.name));
  }, [guides, game.guideKey, game.name]);

  // Deleted (Delete this playthrough): nothing more is kept or sent for it from this page.
  const deletedRef = useRef(false);
  useEffect(() => { if (!deletedRef.current) saveGame(game, state); }, [game, state]);

  // Signed in: this game's space on the account (the desktop app's questions and answers, and where the player is).
  useEffect(() => {
    if (!who.user) return;
    let alive = true;
    const uid = who.user.uid;
    cloudAccount(uid).then(async ({ tabs, erased }) => {
      if (!alive || deletedRef.current) return;
      const tab = tabFor(tabs, game);
      const inCloud = new Set((tab?.messages || []).map((m) => m.id));
      // Deleted on another device (Delete this playthrough): what this device still has from before then goes.
      const gone = erasedAt(erased, game);
      if (gone) setState((s) => (s.turns.some((x) => x.at <= gone) ? { ...s, turns: s.turns.filter((x) => x.at > gone), ...(tab ? {} : { place: null, done: [], now: undefined }) } : s));
      // Talk: the account's and this device's, together; what only this device had goes up to the account.
      const cloudTalk = talkOf(tab);
      const localTalk = loadTalk(game).filter((m) => (Number(m.timestamp) || 0) > gone);
      setTalk(mergeTalk(cloudTalk, localTalk) || []);
      const ids = new Set(cloudTalk.map((m) => m.id));
      const missing = localTalk.filter((m) => !ids.has(m.id));
      if (missing.length) void saveTalkCloud(uid, game, missing);
      if (tab) {
        const fromCloud = turnsOf(tab);
        setState((s) => {
          // Each account answer once (mergeTurns.ts, audit B5). New conversation: what came before it stays on the account, not here.
          const turns = mergeTurns(fromCloud, s.turns, s.clearedAt || 0);
          return { ...s, turns, place: placeOf(tab) || s.place };
        });
      }
      // Questions asked on this device before they were saved to the account (or while it couldn't be reached): added
      // now, oldest first, so the desktop app gets them too. Each is added once (the merge skips a message it has).
      const behind = loadGame(game).turns.filter((x) => x.answer && x.at > gone && !x.id.startsWith('c-') && !inCloud.has(`w${x.id}-q`)).sort((a, b) => a.at - b.at);
      for (const x of behind) {
        if (!alive || deletedRef.current) return;
        await addTurn(uid, game, x, null);
      }
    });
    return () => { alive = false; };
  }, [who.user?.uid, game]);

  // Your playthrough: this device's copy merged with the account's.
  useEffect(() => {
    let alive = true;
    loadPlay(who, game.name).then((p) => { if (alive) setPlay(p); });
    return () => { alive = false; };
  }, [who.user?.uid, who.guestId, game.name]);
  const changePlay = (next: Playthrough | ((p: Playthrough) => Playthrough)) => {
    const p = typeof next === 'function' ? next(playRef.current) : next;
    playRef.current = p;
    setPlay(p);
    savePlay(who, game.name, p);
  };

  // A new question (and the last one on opening the game): its heading at the top, so the answer reads from its start.
  const lastId = state.turns[state.turns.length - 1]?.id;
  useEffect(() => { if (lastId && tab === 'ask') document.getElementById(lastId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [lastId, tab]);
  useEffect(() => { if (tab !== 'ask') window.scrollTo({ top: 0 }); }, [tab]);

  // A screenshot pasted anywhere on the page (PC): attached to the next question.
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      // Talk has its own box; a picture pasted there isn't a question for Ask.
      if (tabRef.current === 'talk') return;
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
      const f = item?.getAsFile();
      if (!f) return;
      e.preventDefault();
      setTab('ask');
      setShot(await shrink(f));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const update = (id: string, patch: Partial<Turn>) => setState((s) => ({ ...s, turns: s.turns.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  const focus=useAskFocus(gameId(game),locale,shrink);
  const submitting=useRef<symbol|null>(null);
  const latest=state.turns.at(-1);
  const canFollow=!!latest?.answer?.trim()&&!latest.problem&&!latest.chat&&!busy&&
    !focus.fresh;
  const send = async (o: { question: string; retry?:Turn; quick?: QuickId; audio?: string; shot?: { full: string; thumb: string } | null; noChat?: boolean }) => {
    if (busy||submitting.current||!mounted.current) return;
    const request=Symbol(); submitting.current=request;
    try {
    stopReading();
    setTab('ask');
    let pic = o.shot !== undefined ? o.shot : shot;
    const typed = !o.audio && !!o.question.trim();
    const question = o.question.trim() || (pic ? t('chat.defaultShotQ') : '');
    if (!question && !o.audio) return;
    const previous=o.retry&&state.turns[state.turns.findIndex(t=>t.id===o.retry!.id)-1];
    const retryAfter=!!previous?.answer?.trim()&&!previous.problem&&!previous.chat&&previous.installment===o.retry?.installment;
    const selection=await focus.choose({game:game.name, appId:game.appId, question, quick:o.quick,
      retry:o.retry,
      photo:!!pic, voice:!!o.audio, place:o.retry?.manualArea||state.place?.name, answered:o.retry?retryAfter:canFollow});
    if(!selection||!mounted.current||deletedRef.current)return;
    pic=selection.pic||pic;
    const image=pic?.full;
    const area=selection.area;
    const requestPlace=area?{name:area,confirmed:true,checkedAt:Date.now()}:selection.fresh||selection.generalAdvice?undefined:state.place;
    markAsked();
    funnelStep('question');
    // A screenshot asked about without words: the heading says so; the server still gets the full instruction.
    const turn: Turn = { quick:o.quick, manualArea:area, generalAdvice:selection.generalAdvice, installment:selection.installment, id: `t${Date.now()}`, q: typed ? question : image ? 'About your screenshot' : question, at: Date.now(), ...(pic ? { thumb: pic.thumb, full: pic.full, hadShot: true } : {}), ...(o.audio ? { voice: true } : {}) };
    const history = state.turns.filter(t=>(!o.retry||o.quick!=='after'||t.at<o.retry.at)&&
      (!selection.installment || (t.installment===selection.installment&&t.at>=selection.since!)));
    const askedAt = Date.now();
    setState((s) => ({ ...s, turns: [...s.turns.filter(t=>t.id!==o.retry?.id), turn] }));
    setText('');
    setShot(null);
    setBusy(true);
    setSoFar('');
    setStep('');
    setHeard('');
    setNote('');
    const stop = new AbortController();
    stopRef.current = stop;
    let words = '';
    const r = await ask(who, {
      immersive: talkImmersive,
      game, question: o.audio ? t('chat.voiceMessage') : question, image, audio: o.audio, quick: o.quick, history, talk: selection.installment?[]:linesOfMessages(talk), place: requestPlace, language,
      installment:selection.installment, generalAdvice:selection.generalAdvice,
      model: style, guideKey: guide?.key, playthrough: playthroughForRequest(playRef.current) || undefined, done: state.done,
      onText: setSoFar, onStep: setStep, onHeard: (h) => { words = h; setHeard(h); }, signal: stop.signal,
      ...(o.noChat ? { noChat: true } : {}),
    });
    if(!mounted.current||deletedRef.current)return;
    if (!words && r.heard) words = r.heard;
    stopRef.current = null;
    submitting.current=null;
    setBusy(false);
    setSoFar('');
    setStep('');
    setHeard('');
    if (r.problem) { update(turn.id, { problem: r.problem, ...(words ? { heard: words } : {}) }); return; }
    if(image && r.precision)rememberShot(turn.id,image,r.precision.targets);
    if(image && r.pointRequested && !getShot(turn.id))noteMiss(turn.id,t('spot.noMatch'));
    onAnswered();
    const kept = {
      answer: r.answer, sources: r.sources, guideRefs: r.guideRefs,
      ...(r.title ? { title: r.title } : {}), ...(r.steps ? { steps: r.steps } : {}), ...(r.answeredWith ? { answeredWith: r.answeredWith } : {}), ...(r.model ? { model: r.model } : {}),
      ...(r.switched ? { switched: true } : {}), ...(r.qtype ? { qtype: r.qtype } : {}), ...(words ? { heard: words } : {}),
      ...(r.chat ? { chat: true } : {}),
    };
    const done = { ...turn, ...kept };
    update(turn.id, { ...kept, ...(getAppDue() ? { getApp: true } : {}) });
    // Asked out loud, answered out loud (one question tab, Dec 13 2026: what Talk did).
    if (o.audio && r.answer) setTimeout(() => readRef.current?.(done as Turn), 0);
    const place = (r.place as Place | undefined) || requestPlace || null;
    if (r.worth) setTimeout(() => redeemWorthRef.current(r.worth), 0);
    setState((s) => ({ ...s, ...(area||r.place||selection.fresh ? { place } : {}), ...(r.done?.length ? { done: [...r.done, ...(s.done || [])].slice(0, 30) } : {}) }));
    // Your playthrough: what the answer noted, then the save record from this answer (its own small call).
    if (r.remember?.length) changePlay((p) => addEntries(p, r.remember!.map((x) => ({ kind: x.kind, text: x.text, source: 'answer' as const, msgId: turn.id }))));
    const [found, saved] = await Promise.all([
      // (A spoken question: its written-out words, so the video is picked for what was asked; Dec 13 2026.)
      fetchVisual(who, { game:selection.installment?{name:selection.installment,appId:0}:game, question: typed ? question : words || r.heard || question, answer: r.answer || '', shotOnly: !typed && !(words || r.heard) }),
      !selection.installment && !selection.generalAdvice && (r.answer || '').trim().length >= 40
        ? fetchSaveState(who, { game: game.name, question, answer: r.answer || '', image, place: String(place?.name || ''), story: String(place?.story || ''), done: state.done || [], play: playRef.current, guideKey: guide?.key })
        : Promise.resolve(null),
    ]);
    const visual = found ? { visual: found.visual, ...(found.ref ? { visualRef: found.ref } : {}) } : {};
    if (found) update(turn.id, visual);
    // Signed in: into this game's space on the account, so the desktop app has it too (with its picture or video,
    // which comes a moment after the answer; a page closed before then is caught up on the next visit).
    // (Not when it was deleted meanwhile: turnSync.ts, audit B6.)
    if (who.user) { const uid = who.user.uid; void turnSync.current.add(turn.id, () => addTurn(uid, game, { ...done, ...visual }, place || null)); }
    if (saved) changePlay((p) => setPlayState(p, saved, askedAt));
    } finally { if(submitting.current===request)submitting.current=null; }
  };

  const startVoice = async () => {
    if (recording) { rec.current?.r.stop(); return; }
    audioForMic();
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The page was left while the microphone was being allowed: let it go (audit B7).
      if (!mounted.current) { stream.getTracks().forEach((x) => x.stop()); audioAfterMic(); return; }
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const words = wordsMeter(stream);
      rec.current = { r, chunks, stream };
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const mic = stream;
      r.onstop = () => {
        mic.getTracks().forEach((x) => x.stop());
        audioAfterMic();
        setRecording(false);
        const cancelled = rec.current?.cancel;
        rec.current = null;
        const heard = words.heard();
        words.stop();
        if (cancelled || !chunks.length) return;
        // No words in it (owner, Dec 6 2026): thrown away, no question used.
        if (!heard) { setNote(t('talk.notHeard')); return; }
        const reader = new FileReader();
        reader.onloadend = () => void send({ question: '', audio: String(reader.result || '') });
        reader.readAsDataURL(new Blob(chunks, { type: r.mimeType || 'audio/webm' }));
      };
      r.start();
      setRecording(true);
    } catch {
      // (Allowed, but the recorder couldn't start: the microphone is turned off again.)
      stream?.getTracks().forEach((x) => x.stop());
      audioAfterMic();
      setNote('The microphone isn’t available. Check that this site may use the microphone, then try again.');
    }
  };
  const cancelVoice = () => { if (rec.current) { rec.current.cancel = true; rec.current.r.stop(); } };
  // Leaving the game (Back, or the phone's back gesture) while recording: nothing sent, the microphone off (audit B7).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    // Page exit ends an Ask. A visibility change alone (screen lock, app switch) does not.
    const leave=()=>stopRef.current?.abort();
    window.addEventListener('pagehide',leave);
    return () => { window.removeEventListener('pagehide',leave); mounted.current = false; leave(); releaseRecording(rec.current); };
  }, []);

  // Under each answer: stop, ask again, votes, delete.
  // Worth getting here (the desktop quest log's list, from the fact database): the player's area, any game. An answer
  // that settles where they are hands a ticket that fills an area with no list yet (signed in).
  const { here: worth, redeem: redeemWorth } = useWorthHere(game.name, state.place?.name ? String(state.place.name) : undefined,
    { appId: game.appId || undefined, guideKey: guide?.key || null, locale, english: locale === 'en', token: voiceToken(who) });
  const redeemWorthRef = useRef(redeemWorth);
  redeemWorthRef.current = redeemWorth;
  const worthFacts = worth.status === 'filling'
    ? <LogFacts facts={{ slug: worth.slug || '' }} game="" gameKey="" done={worth.done} onRemove={() => {}} finding />
    : worth.status === 'ready' && worth.key && worth.slug
      ? <LogFacts key={JSON.stringify([gameId(game), worth.key, worth.slug, locale])} scope={gameId(game)} facts={{ slug: worth.slug, worth: worth.worth, achievements: worth.achievements }} game={game.name} gameKey={worth.key} done={worth.done}
          onRemove={(id) => { const k = worth.key!, sl = worth.slug!; setEntryDone(k, sl, id.split(':').slice(2).join(':') || id, true); }} />
      : null;

  // The goal (Playthrough's Now): the latest answer with steps; Done moves on, Back undoes it.
  const goal = goalOf(state.turns, state.now);
  const moveOn = (by: 1 | -1) => {
    if (!goal) return;
    setState((s) => ({ ...s, now: { id: goal.id, at: Math.max(0, Math.min(goal.at + by, goal.total)) } }));
  };
  const setPlace = (name: string) => setState((s) => ({ ...s, place: { ...(s.place?.name === name ? s.place : {}), name, checkedAt: Date.now() } as Place }));
  const locate = () => { locateAt.current = Date.now(); fileRef.current?.click(); };

  const actionsFor = (turn: Turn) => ({
    reading: readingId === turn.id,
    onRead: () => toggleRead(turn),
    onStop: () => {if(window.confirm(focusText(locale).stopAsk))stopRef.current?.abort();},
    onSubscribe,
    onVote: (v: 'up' | 'down' | undefined, reason?: string) => {
      update(turn.id, { vote: v, voteReason: reason });
      void sendVote(who, { turn, game, vote: v ?? 'none', reason });
    },
    onDelete: () => {
      if (readingId === turn.id) stopReading();
      setState((s) => ({ ...s, turns: s.turns.filter((x) => x.id !== turn.id) }));
      // (After its account save, if that's still on its way: turnSync.ts, audit B6.)
      if (who.user) { const uid = who.user.uid; void turnSync.current.remove(turn.id, () => removeTurnCloud(uid, game, turn.id)); }
    },
    onOpenGuide: guide ? (r: { key: string; slug: string }) => { setGuideTarget({ key: r.key, slug: r.slug, n: Date.now() }); setTab('guide'); } : undefined,
    onVisual: (type: 'played' | 'opened' | 'wrong') => {
      void sendVisualEvent(who, type, turn.visualRef);
      // Not right: gone after a moment (as on the desktop), so the thanks shows first.
      if (type === 'wrong') setTimeout(() => update(turn.id, { visual: undefined, visualRef: undefined }), 5000);
    },
    onFull: turn.chat ? () => {
      const q = turn.voice ? turn.heard || '' : turn.q;
      if (q) void send({ question: q, noChat: true });
    } : undefined,
    onRetry: () => {
      // The question again, as asked: its words (a voice question: the words heard) and its own photo, never what's in
      // the box now (audit B11). The photo gone (the page was reloaded): the words go back in the box to add it again.
      const again = retryOf(turn);
      if ('missing' in again) {
        if (again.missing === 'photo') { if (again.question) setText(again.question); setNote('Add the screenshot again, then ask.'); }
        else setNote('Ask it again with the mic or the box below.');
        return;
      }
      void send({question:again.question,shot:again.shot,quick:turn.quick,retry:turn});
    },
  });

  // A question from a link (once, even when the page renders twice).
  const askedFromLink = useRef(false);
  useEffect(() => {
    if (!initialAsk || askedFromLink.current) return;
    askedFromLink.current = true;
    onInitialAsked?.();
    void send({ question: initialAsk });
  }, [initialAsk]);

  /**
   * Delete this playthrough (owner, Dec 6 2026: "a way to easily delete playthroughs that erase it everywhere but with an
   * are you sure you want to delete this playthrough warning"; the Playthrough tab asks first): off this device (Your
   * games, its questions, Talk, place and record) and, signed in, off the account, so every device (utils/erasePlaythrough;
   * offline, it's sent the next time). Then back to the game list. False: the account couldn't be reached yet.
   */
  const deletePlay = async (): Promise<boolean> => {
    deletedRef.current = true;
    stopReading();
    stopRef.current?.abort();
    erasePlayHere(who, game.name);
    forgetGame(game);
    const ok = who.user ? await eraseOnAccount(storyConn(who), who.user.uid, game) : true;
    if (ok) onBack();
    else setTimeout(onBack, 3500);
    return ok;
  };

  const addTalk = (msgs: ChatMessage[]) => {
    setTalk((cur) => {
      const next = [...cur, ...msgs].slice(-40);
      if (!deletedRef.current) saveTalk(game, next);
      return next;
    });
    if (who.user && !deletedRef.current) void saveTalkCloud(who.user.uid, game, msgs);
    onAnswered();
  };
  const clearTalk = () => {
    const ids = talk.map((m) => m.id);
    setTalk([]);
    saveTalk(game, []);
    if (who.user && ids.length) void saveTalkCloud(who.user.uid, game, [], ids);
  };
  // (The web app has no Settings for the style, so its voice chip's narrator is the style too, as before.)
  const talkSettings = (p: { talkImmersive?: boolean; talkVoice?: string; talkNarrator?: boolean }) => {
    if (typeof p.talkNarrator === 'boolean') p = { ...p, talkImmersive: p.talkNarrator };
    if (typeof p.talkImmersive === 'boolean') { setTalkImmersive(p.talkImmersive); LS.set('qcw_talk_immersive', p.talkImmersive ? '1' : '0'); }
    if (typeof p.talkVoice === 'string') { setTalkVoice(p.talkVoice); LS.set('qcw_talk_voice', p.talkVoice); }
  };

  const asked = state.turns.length > 0;
  const { shown: chips, extra: moreChipIds } = quickChips({ asked:canFollow });
  // New conversation: the questions here start again (signed in, they stay on the account and the desktop app).
  const newConversation = () => {
    focus.reset();
    stopReading();
    setConfirmNew(false);
    setMoreChips(false);
    setState((s) => ({ ...s, turns: [], now: undefined, clearedAt: Date.now() }));
  };
  const pro = Number(status?.proQueriesAvailable ?? NaN), fast = Number(status?.flashQueriesAvailable ?? NaN);
  const left = Number.isFinite(pro) && Number.isFinite(fast) ? pro + fast : null;
  const canSend = !busy && (!!text.trim() || !!shot);
  const tabBtn = (id: Tab, icon: React.ReactNode, label: string, disabled = false) => (
    <button className={`w-tab${tab === id ? ' on' : ''}`} aria-current={tab === id ? 'page' : undefined} disabled={disabled} title={disabled ? 'No guide for this game yet' : undefined}
      style={disabled ? { opacity: 0.45, cursor: 'default' } : undefined} onClick={() => setTab(id)}>{icon}{label}</button>
  );

  return (
    <div style={{ ...(tab === 'talk' ? { height: '100dvh' } : { minHeight: '100dvh' }), display: 'flex', flexDirection: 'column' }}>
      {focus.dialog}
      <header style={{ position: 'sticky', top: 0, zIndex: 15, background: 'rgba(12,13,20,0.94)', backdropFilter: 'blur(10px)', borderBottom: '1px solid var(--w-line)' }}>
        <div className="w-col" style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 10, paddingBottom: 10 }}>
          <button className="w-icon-btn" onClick={()=>{if(!busy||window.confirm(focusText(locale).stopAsk))onBack();}} aria-label="Your games" style={{ background: 'none' }}><ArrowLeft size={20} /></button>
          <CoverArt game={game} style={{ width: 30, height: 40, flex: 'none', borderRadius: 6, fontSize: 11 }} />
          <div style={{ minWidth: 0, flex: 1, display: 'grid', gap: 3 }}>
            <div style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{game.name}</div>
            {state.place?.name ? <div style={{ minWidth: 0, overflow: 'hidden' }}><button className="w-place" style={{ border: 0, cursor: 'pointer', font: 'inherit', fontSize: 12 }} onClick={() => setTab('play')}><MapPin size={12} /><span>{String(state.place.name)}</span></button></div> : null}
          </div>
          <AccountCta who={who} status={status} onSignIn={() => setTab('me')} onSubscribe={onSubscribe} />
        </div>
        {/* What the mode gives, in one line (owner, Dec 7 2026: Quick and Full "very clearly described to the player"). */}
        {!ONE_TAB && (tab === 'ask' || tab === 'talk') && (
          <div className="w-col" data-qc-mode-line={tab} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, paddingTop: 7, paddingBottom: 8, borderTop: '1px solid var(--w-line)', fontSize: 12.5, lineHeight: 1.4, color: 'var(--w-dim)' }}>
            <span style={{ width: 7, height: 7, borderRadius: 99, marginTop: 5, flex: 'none', background: tab === 'talk' ? '#5eead4' : 'var(--w-acc)' }} />
            <span style={{ minWidth: 0 }}><b style={{ color: 'var(--w-ink)', fontWeight: 600 }}>{t(tab === 'talk' ? 'main.talk' : 'main.ask')}:</b> {t(tab === 'talk' ? 'mode.quickLine' : 'mode.fullLine')}</span>
          </div>
        )}
      </header>

      {tab === 'talk' ? (
        // Talk: the conversation fills the screen above the tab bar, its mic and box at the thumb.
        <main className="w-col" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', paddingLeft: 0, paddingRight: 0, paddingBottom: 'calc(58px + env(safe-area-inset-bottom, 0px))' }}>
          <TalkView
            tab={{ id: gameId(game), name: game.name, messages: [], notes: '', talk } as any}
            gameLabel={game.name}
            ttsVoice={talkVoice}
            immersive={talkImmersive}
            onSettings={talkSettings}
            micDeviceId=""
            soundEnabled={false}
            voiceToken={voiceToken(who)}
            onAsk={(q, signal) => talkAsk(who, { game, text: q.text, audio: q.audio, history: sharedHistory(linesOfTurns(state.turns), linesOfMessages(talk)), place: state.place, language, guideKey: guide?.key, playthrough: playthroughForRequest(playRef.current) || undefined, done: state.done, immersive: talkImmersive }, signal)}
            onAdd={(_id, msgs) => addTalk(msgs)}
            onClear={clearTalk}
            onGoDeeper={(q) => { if (q) void send({ question: q }); }}
          />
        </main>
      ) : tab === 'ask' ? (
        <main className="w-col" style={{ flex: 1, display: 'grid', alignContent: 'start', gap: 28, paddingTop: 20, paddingBottom: 220 }}>
          {!asked && (
            <section style={{ display: 'grid', gap: 16, paddingTop: 12 }}>
              <h1 className="w-head" style={{ fontSize: 'clamp(24px, 6.5vw, 30px)', margin: 0 }}>{t(ONE_TAB ? 'one.emptyGame' : 'full.emptyGame', { game: game.name })}</h1>
              <p style={{ margin: 0, color: 'var(--w-dim)' }}>{screenHint[locale]||screenHint.en}</p>
              {!ONE_TAB && <button className="w-chip w-chip-sm" style={{ justifySelf: 'start', color: 'var(--w-dim)' }} onClick={() => setTab('talk')}><AudioLines size={13} /> {t('full.orQuick')}</button>}
              {guide && (
                <button className="w-card" onClick={() => setTab('guide')} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, textAlign: 'left', color: 'inherit', cursor: 'pointer' }}>
                  <BookOpen size={20} style={{ color: 'var(--w-acc)', flex: 'none' }} />
                  <span style={{ fontSize: 14 }}><b>The {String(guide.game).replace(/[™®]/g, '')} guide</b><br /><span style={{ color: 'var(--w-dim)' }}>Checked against sources, and answers use it too.</span></span>
                </button>
              )}
            </section>
          )}
          {state.turns.map((turn, i) => (
            <TurnView key={turn.id} turn={turn} busy={busy && i === state.turns.length - 1} soFar={busy && i === state.turns.length - 1 ? soFar : ''} step={busy && i === state.turns.length - 1 ? step : ''} heard={busy && i === state.turns.length - 1 ? heard : ''} onSignIn={() => setTab('me')} act={actionsFor(turn)} />
          ))}
          {!busy && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {focus.selected?<button className="w-chip" onClick={focus.reset}>{focus.selected} ×</button>
                :collection(game.name,game.appId)&&<button className="w-chip" onClick={()=>void focus.pick(game.name,game.appId)}>{focusText(locale).game}</button>}
              {[...chips, ...(moreChips ? moreChipIds : [])].map((id) => (
                <button key={id} className="w-chip" onClick={() => { setMoreChips(false); void send({ question: t(quickLabelKey(id)), quick: id }); }}>{t(quickLabelKey(id))}</button>
              ))}
              {!moreChips && moreChipIds.length > 0 && <button className="w-chip" style={{ color: 'var(--w-dim)' }} aria-expanded={false} onClick={() => setMoreChips(true)}>More…</button>}
            </div>
          )}
          {asked && !busy && (
            confirmNew ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: -12 }}>
                <span style={{ fontSize: 13, color: 'var(--w-dim)' }}>{who.user ? 'Start a new conversation? The questions so far stay on your account.' : 'Start a new conversation? The questions so far are cleared from this device.'}</span>
                <button className="w-chip w-chip-sm" onClick={newConversation}>Start new</button>
                <button className="w-chip w-chip-sm" onClick={() => setConfirmNew(false)}>Keep</button>
              </div>
            ) : (
              <button className="w-chip w-chip-sm" style={{ justifySelf: 'start', marginTop: -12, color: 'var(--w-dim)' }} onClick={() => setConfirmNew(true)}><Plus size={13} /> New conversation</button>
            )
          )}
        </main>
      ) : (
        <main className="w-col" style={{ flex: 1, paddingTop: 16, paddingBottom: 96 }}>
          {tab === 'guide' && (guide ? <GuideView guideKey={guide.key} lang={locale} place={state.place} target={guideTarget} onAsk={(q) => void send({ question: q })} /> : (
            <div className="w-card" style={{ padding: 16, display: 'grid', gap: 10 }}>
              <h1 className="w-head" style={{ fontSize: 20, margin: 0 }}>No guide for {game.name} yet</h1>
              <p style={{ margin: 0, color: 'var(--w-dim)', fontSize: 14.5 }}>You can still ask about this game. Quest Compendium checks other sources when needed.</p>
              <button className="w-chip" style={{ justifySelf: 'start' }} onClick={() => setTab('ask')}><MessageCircle size={14} /> Ask a question</button>
            </div>
          ))}
          {tab === 'play' && (
            <PlayView game={game.name} place={state.place} play={play} onChange={changePlay} hasGuide={!!guide} onOpenGuide={() => setTab('guide')}
              goal={goal} onMoveOn={moveOn} onSetPlace={setPlace} onLocate={locate} facts={worthFacts} story={<StoryCard who={who} game={game} />} onDelete={deletePlay}
              onAsk={(q, next) => void send(next ? { question: t(quickLabelKey('next')), quick: 'next' } : { question: q })} />
          )}
          {tab === 'me' && me}
        </main>
      )}

      {/* The photo pickers (outside the ask box, so Locate me works from Playthrough). */}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void picked(f); }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void picked(f); }} />

      {/* The ask box, at the thumb, above the tab bar (Ask only). */}
      {tab === 'ask' && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(58px + env(safe-area-inset-bottom, 0px))', zIndex: 18, background: 'linear-gradient(to top, var(--w-bg) 70%, transparent)', paddingTop: 14, pointerEvents: 'none' }}>
          <div className="w-col" style={{ pointerEvents: 'auto' }}>
            {note && (
              <div className="w-card" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, padding: '8px 10px', fontSize: 13.5 }}>
                <span style={{ flex: 1 }}>{note}</span>
                <button className="w-icon-btn" style={{ width: 30, height: 30, background: 'none' }} onClick={() => setNote('')} aria-label="Close"><X size={16} /></button>
              </div>
            )}
            {/* Full answers left today. (The Thorough / Quick switch that sat here went with Quick and Full, owner Dec 7
                2026: Full is always the thorough answer, and Quick is its own tab.) */}
            {/* One question tab (Dec 13 2026): how answers sound (the game's narrator, or a voice) moved here from Talk. */}
            {!recording && (left !== null || ONE_TAB) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12.5, color: 'var(--w-dim)' }}>
                {ONE_TAB && (
                  <VoiceChip
                    immersive={talkImmersive}
                    voice={talkVoice}
                    voices={TALK_VOICES.map((v) => ({ id: v.id, name: v.name || t('talk.voiceDevice'), note: v.label ? t(v.label) : '' }))}
                    labels={{ narrator: t('set.answerStyle.immersive'), narratorNote: t('talk.narrator') + ' · ' + t('talk.narratorNote'), voices: t('talk.voices'), title: t('talk.voiceChip'), hear: t('talk.hear'), stopHearing: t('talk.stopHearing') }}
                    onSample={(p, onEnd) => {
                      stopReading();
                      return playVoiceSample({
                        voice: p.voice || talkVoice || 'device',
                        narrator: p.immersive,
                        game: game.name,
                        apiBase: getApiBaseUrl(),
                        token: voiceToken(who) || (async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null)),
                        onEnd,
                      });
                    }}
                    onPick={(p) => { stopReading(); talkSettings(p.immersive ? { talkNarrator: true } : { talkNarrator: false, talkVoice: p.voice }); }}
                  />
                )}
                {left !== null && <span style={{ marginLeft: 'auto' }}>{left === 1 ? t('ask.pillLeftOne') : t('full.leftToday', { n: left })}</span>}
              </div>
            )}
            {/* A phone: take a photo of the screen, or choose a screenshot already on it (Switch, PlayStation captures). */}
            {photoMenu && (
              <div className="w-card" style={{ display: 'grid', gap: 2, marginBottom: 8, padding: 6, width: 'fit-content' }}>
                <button className="w-row" style={{ padding: '10px 12px' }} onClick={() => { setPhotoMenu(false); cameraRef.current?.click(); }}><Camera size={18} /> Take a photo of your screen</button>
                <button className="w-row" style={{ padding: '10px 12px' }} onClick={() => { setPhotoMenu(false); fileRef.current?.click(); }}><ImageIcon size={18} /> Choose a screenshot</button>
              </div>
            )}
            {shot && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8, background: 'var(--w-panel)', border: '1px solid var(--w-line)', borderRadius: 12, padding: 6 }}>
                <img src={shot.thumb} alt="Attached screenshot" style={{ width: 56, height: 40, objectFit: 'cover', borderRadius: 7 }} />
                <span style={{ fontSize: 13, color: 'var(--w-dim)' }}>Screenshot attached</span>
                <button className="w-icon-btn" style={{ width: 30, height: 30, background: 'none' }} onClick={() => setShot(null)} aria-label="Remove the screenshot"><X size={16} /></button>
              </div>
            )}
            {recording ? (
              <div className="w-card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderColor: 'var(--w-bad)' }}>
                <button className="w-icon-btn" onClick={cancelVoice} aria-label="Cancel"><X size={18} /></button>
                <div style={{ flex: 1, fontSize: 14.5 }}>Listening… tap send when you’re done</div>
                <button className="w-icon-btn w-send" onClick={() => rec.current?.r.stop()} aria-label="Send the voice question"><ArrowUp size={20} /></button>
              </div>
            ) : (
              <div className="w-card" style={{ display: 'flex', alignItems: 'flex-end', gap: 6, padding: 6 }}>
                <button className="w-icon-btn" onClick={() => { locateAt.current = 0; if (isPhone()) setPhotoMenu((v) => !v); else fileRef.current?.click(); }} aria-label={isPhone() ? 'Add a photo or screenshot' : 'Add a screenshot'} aria-expanded={isPhone() ? photoMenu : undefined} style={{ background: 'none' }}><Camera size={20} /></button>
                <textarea
                  id="qcw-question"
                  aria-label="Your question"
                  rows={1}
                  value={text}
                  onChange={(e) => { setText(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`; }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !isPhone()) { e.preventDefault(); if (canSend) void send({ question: text }); } }}
                  placeholder={shot ? 'Ask about this screenshot' : game.name.length <= 16 ? `Ask about ${game.name}` : 'Ask anything'}
                  style={{ flex: 1, minWidth: 0, resize: 'none', border: 0, outline: 'none', background: 'transparent', color: 'var(--w-ink)', font: 'inherit', fontSize: 16, padding: '9px 4px', maxHeight: 140 }}
                />
                {!text.trim() && !shot ? (
                  <button className="w-icon-btn" onClick={startVoice} disabled={busy} aria-label="Ask out loud" style={{ background: 'none' }}><Mic size={20} /></button>
                ) : (
                  <button className="w-icon-btn w-send" disabled={!canSend} onClick={() => void send({ question: text })} aria-label="Ask"><ArrowUp size={20} /></button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <nav className="w-tabs" aria-label="Sections">
        <div className="w-col" style={{ display: 'flex', paddingLeft: 0, paddingRight: 0 }}>
          {tabBtn('ask', <MessageCircle size={20} />, t(ONE_TAB ? 'main.one' : 'main.ask'))}
          {!ONE_TAB && tabBtn('talk', <AudioLines size={20} />, t('main.talk'))}
          {tabBtn('guide', <BookOpen size={20} />, 'Guide')}
          {tabBtn('play', <ScrollText size={20} />, 'Playthrough')}
          {tabBtn('me', <UserRound size={20} />, 'Me')}
        </div>
      </nav>
    </div>
  );
}

const PaywallModal = React.lazy(() => import('../components/PaywallModal').then((m) => ({ default: m.PaywallModal })));

// ---------------------------------------------------------------- root

export default function WebApp() {
  // From opening to first question (utils/funnel.ts).
  useEffect(() => { funnelOpened(); }, []);
  const [locale, setLocale] = useState<Locale>(() => (LOCALES.some((l) => l.id === LS.get('qcw_lang')) ? (LS.get('qcw_lang') as Locale) : detectLocale()));
  const language = useMemo(() => {
    const l = LOCALES.find((x) => x.id === locale) || LOCALES[0];
    document.documentElement.lang = l.htmlLang;
    return l.aiName;
  }, [locale]);
  // Always the thorough answer in Full (owner, Dec 7 2026: Quick and Full; the old Thorough / Quick choice is gone, and
  // a saved 'flash' from before is ignored).
  const [style, setStyle] = useState<AnswerStyle>('pro');
  const [who, setWho] = useState<Who | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(()=>clearShots(),[who?.user?.uid]);
  const [paywall, setPaywall] = useState(false);
  const [meOpen, setMeOpen] = useState(false);
  // Links into the app: a guide page's "Ask in the app" (?game=…&page=…&ask=question; older links ?ask=Game (Page):
  // question, askLink.ts), Premium (?premium=1, &plan=year),
  // and the way back from checkout or the billing portal (?upgrade=success, ?portal=done).
  const [link] = useState(() => {
    const out: { ask?: { game: string; question: string }; premium?: 'month' | 'year'; plan?: boolean } = {};
    try {
      const q = new URLSearchParams(location.search);
      const a = parseAskLink(q);
      if (a) out.ask = { game: a.game, question: a.question };
      if (q.get('premium') === '1') out.premium = q.get('plan') === 'year' ? 'year' : 'month';
      if (q.get('upgrade') === 'success' || q.get('portal') === 'done') out.plan = true;
      const had = ['ask', 'game', 'page', 'premium', 'plan', 'upgrade', 'portal', 'downgrade'].filter((k) => q.has(k));
      if (had.length) {
        had.forEach((k) => q.delete(k));
        const rest = q.toString();
        history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
      }
    } catch {
      /* no link */
    }
    return out;
  });
  const [pendingAsk, setPendingAsk] = useState<string | null>(link.ask?.question || null);
  const [game, setGame] = useState<Game | null>(() => {
    if (link.ask) return { name: link.ask.game, appId: 0 };
    try {
      const last = sessionStorage.getItem('qcw_open');
      return last ? (JSON.parse(last) as Game) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const prev = document.documentElement.dataset.ui;
    document.documentElement.dataset.ui = 'web';
    document.body.style.background = '#0c0d14';
    // index.html's <body> has overflow-hidden for the old full-screen app: with it the page only moved by code (jump to
    // the newest answer) and the player couldn't scroll back up through an answer (owner, Nov 25 2026).
    const hidden = document.body.classList.contains('overflow-hidden');
    document.body.classList.remove('overflow-hidden');
    return () => {
      if (prev) document.documentElement.dataset.ui = prev;
      if (hidden) document.body.classList.add('overflow-hidden');
    };
  }, []);
  useEffect(() => watchWho(setWho), []);
  // Questions left and the plan: on opening, on signing in or out, and after each answer.
  const refreshStatus = (fresh = false) => { if (who) void userStatus(who, fresh).then((s) => s && setStatus(s)); };
  useEffect(() => { refreshStatus(!!link.plan); }, [who?.user?.uid, who?.guestId]);
  useEffect(() => { if (link.premium) setPaywall(true); }, []);
  useEffect(() => {
    const on = () => refreshStatus(true);
    window.addEventListener('qc-refresh-plan', on);
    return () => window.removeEventListener('qc-refresh-plan', on);
  });
  useEffect(() => {
    try {
      if (game) sessionStorage.setItem('qcw_open', JSON.stringify(game));
      else sessionStorage.removeItem('qcw_open');
    } catch {
      /* fine */
    }
  }, [game]);
  // The phone's back button leaves the game for the game list rather than the site.
  useEffect(() => {
    if (!game) return;
    history.pushState({ qcw: 1 }, '');
    const onPop = () => setGame(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [game]);

  const pick = (g: Game) => {
    rememberGame(g);
    setMeOpen(false);
    setGame(g);
  };
  // Back to the game list: through the browser's history when the game added a step to it (so it doesn't pile up).
  const back = () => {
    if ((history.state as any)?.qcw) history.back();
    else setGame(null);
  };

  const me = who ? (
    <MeView
      who={who}
      status={status}
      style={style}
      onStyle={(s) => { setStyle(s); LS.set('qcw_style', s); }}
      locale={locale}
      onLocale={(l) => { setLocale(l); LS.set('qcw_lang', l); }}
      onPremium={() => setPaywall(true)}
      onOldApp={() => { location.href = '/?new=0'; }}
    />
  ) : null;

  return (
    <div className="qcw">
      {!who ? (
        <div style={{ minHeight: '100dvh' }} />
      ) : game ? (
        <GameView key={gameId(game)} who={who} game={game} locale={locale} language={language} style={style} onStyle={(s) => { setStyle(s); LS.set('qcw_style', s); }} onAnswered={() => refreshStatus()} onBack={back} me={me} initialAsk={pendingAsk} onInitialAsked={() => setPendingAsk(null)} status={status} onSubscribe={() => setPaywall(true)} />
      ) : meOpen ? (
        <div className="w-col" style={{ paddingTop: 14, paddingBottom: 48, display: 'grid', gap: 8 }}>
          <button className="w-chip" style={{ justifySelf: 'start' }} onClick={() => setMeOpen(false)}><ArrowLeft size={14} /> Your games</button>
          {me}
        </div>
      ) : (
        <Start who={who} onPick={pick} onAccount={() => setMeOpen(true)} cta={<AccountCta who={who} status={status} onSignIn={() => setMeOpen(true)} onSubscribe={() => setPaywall(true)} />} />
      )}
      {paywall && who && (
        <React.Suspense fallback={null}>
          <PaywallModal
            onClose={() => { setPaywall(false); refreshStatus(true); }}
            isGuest={!who.user}
            onSignIn={() => { setPaywall(false); setMeOpen(!game); }}
            isPremium={status?.isPremium === true}
            beta={status?.beta === true}
            premiumSource={status?.premiumSource as string | undefined}
            periodEnd={Number(status?.premiumPeriodEnd) || undefined}
            cancelAtPeriodEnd={status?.premiumCancelAtPeriodEnd === true}
            interval={status?.premiumInterval as string | undefined}
            initialInterval={link.premium === 'year' ? 'year' : 'month'}
          />
        </React.Suspense>
      )}
    </div>
  );
}
