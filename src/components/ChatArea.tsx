import {Shot,getShot} from './PrecisionShot';
import {completedAnswer,focusText} from '../utils/askFocus';
import { chatPage } from '../utils/chatPage';
import { spokenAnswer, speechChunks } from '../utils/spokenAnswer';
import { useFolio, ModeGlyph, Research } from '../Folio';
import { FirstAsk } from './FirstAsk';
import { isFirstAsk } from '../utils/firstAsk';
import React, { useState, useRef, useEffect, useCallback, useImperativeHandle, forwardRef } from 'react';
import { NextQuestionsLine } from './QuestionsPill';
import { AnswerMeter } from './AnswerMeter';
import { createPortal } from 'react-dom';
import { balancesOf, modelLabel, readAnswerModel, saveAnswerModel, startingModel, type AnswerModel } from '../utils/answerModel';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ONE_TAB } from '../utils/oneTab';
import {
  BookOpenText,
  Send,
  Camera, 
  Upload, 
  Mic, 
  MicOff, 
  Volume2, 
  Square, 
  Loader2,
  X, 
  Sparkles, 
  BookmarkPlus, 
  Copy, 
  Check, 
  Eye, 
  Maximize2,
  ChevronDown,
  Layers,
  Bot,
  User,
  ExternalLink,
  Flame,
  Info,
  AlertTriangle,
  AlertCircle,
  BookOpen,
  MapPin,
  Flag,
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  NotebookPen,
  Search,
  Trash2,
} from './icons';
import { AnnotatedShot, MarkerBadge, withMarkerBadges, markerMentions, NotOnScreen } from './ScreenPointers';
import { VisualCard, type VisualEvent } from './VisualCard';
import { DrawnCard } from './DrawnCard';
import { areaFindsFor, markersActiveFor } from './pointerStore';
import { ChatMessage, GameTab, AiMode, SteamGameData } from '../types';
import { getApiBaseUrl, DEFAULT_PREVIEW_URL } from '../utils/api';
import { auth } from '../lib/firebase';
import { playSnapSound, playChimeSound, playBlipSound } from '../utils/audio';
import { useLocale, useT } from '../i18n';
import { QuestLogo } from './QuestLogo';
import { ReportAnswerModal, type ReportTarget } from './ReportAnswerModal';
import { PlaceBar } from './PlaceBar';
import { QcGuidesView } from './QcGuidesView';
import { GuidesBrowser } from './GuidesBrowser';
import { SourceLinks } from './SourceLinks';
import { GlainIcon } from './GlainIcon';
import { Walkthrough, walkthroughDone, OPEN_TOUR_EVENT } from './Walkthrough';
import { SignInCard } from './SignInCard';
import { GetAppCard } from './GetAppCard';
import { PremiumCard } from './PremiumCard';
import { isPhone } from '../utils/source';
import { quickChips, quickLabelKey, type QuickId } from '../utils/quickQuestions';
import { displayGameName } from '../utils/gameName';
import { showFirstRunHints } from '../utils/sessions';
import { ENTRY_ICON_PATHS, ENTRY_COLORS, type EntryKind } from '../utils/entryKind';
import { doSteps, isGoalAnswer } from '../utils/questLogView';
import { isCompanion } from '../utils/companion';
import { TtsPlayer, audioAfterMic, audioForMic, loudness, type VoiceTap } from '../utils/ttsPlayer';
import { voiceEnd, rmsOf, wordsMeter, voiceRoute } from '../utils/voiceEnd';
import type { Detection } from './DetectionLine';
import { padClicking } from '../utils/padClick';
import { TalkView, TALK_VOICES, type TalkAsk } from './TalkView';
import { VoiceChip } from './TalkMic';
import { playVoiceSample, stopVoiceSample } from '../utils/voiceSample';
import { quickFace } from '../utils/quickFace';
import { live } from '../utils/liveSession';
declare const __APP_BUILD__: { version: string } | undefined;
const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : { version: 'dev' };

/** What a 👎 can say was wrong (optional). */
const VOTE_REASONS = ['place', 'info', 'marker', 'unhelpful'] as const;

interface ChatAreaProps {
  installment?:string;
  changeInstallment?:()=>void;
  /** A collection with no game picked: opens the choice. Never needed before asking. */
  pickInstallment?:()=>void;
  /** A game was just picked: the last answer may be about another one, so no follow-ups to it. */
  newInstallment?:boolean;
  /** The player's questions left (the user status): Pro and Fast counts for the switch next to the send button. */
  quota?: any;
  /** A guest: the sign-in card can show under their last answer of the day (onSignIn opens sign-in). */
  isGuest?: boolean;
  onSignIn?: () => void;
  /** On-screen markers (Settings, on by default): off, answers show no markers card, checklist or marker badges. */
  markersOn?: boolean;
  /** The screenshot shortcut from Settings, ready to show ("Ctrl + Shift + S"). */
  screenshotKeys?: string;
  /** The show/hide shortcut ("Ctrl+\"), for the quick tour's "free your mouse" step. */
  hideKeys?: string;
  /** The quest log's tick and cycle shortcuts, for the quick tour. */
  tickKeys?: string;
  nextKeys?: string;
  /**
   * What the guide marks missable in the area the player is in and they haven't ticked (the quest log's "Missable
   * here"; ids are the log's g:<area>:<entry>): listed under the latest answer about that area.
   */
  missablesHere?: { area: string; items: { id: string; label: string; why?: string; where?: string }[] } | null;
  /** Immersive mode: hold-to-talk answers are read aloud (Settings; default on). */
  immersiveReadAloud?: boolean;
  /** Desktop: show an answer's markers in the on-screen objectives tracker (hides the panel). */
  onTrackOnScreen?: (msgId: string) => void;
  /** Desktop (markers v2): find an answer's markers again on the screen as it is now (Find again, and Show). */
  onFindMarkers?: (msgId: string) => void;
  /** "Next turn" under a combat answer: a fresh screenshot and a short question for whoever acts now (desktop). */
  onNextTurn?: () => void;
  /** Desktop: how long markers stay on screen, in seconds (0 = always). */
  markerLifetime?: number;
  onChangeMarkerLifetime?: (seconds: number) => void;
  /** The microphone for voice questions (Settings; empty: Windows' default). */
  micDeviceId?: string;
  /** A free player out of questions: See Premium on the card under the limit message. */
  onOpenPremium?: () => void;
  /** The quest log is attached and showing: the controller's LB / RB reach it between Ask and Guide. */
  logAttached?: boolean;
  /**
   * The quest log (owner, Oct 30 2026): the answer set as Now, the pinned answers and closed offers (tab.questLog).
   * The latest answer about a goal offers "Set as Now" with its steps; any answer can be pinned.
   */
  questLog?: { now?: string; pins?: string[]; hidden?: string[] };
  logInView?: boolean;
  onSetNow?: (msgId: string) => void;
  /** A question just set this answer as the quest log's Now by itself: Undo, for a few seconds. */
  nowUndo?: { msgId?: string; onUndo: () => void } | null;
  onPinAnswer?: (msgId: string) => void;
  onDismissOffer?: (msgId: string) => void;
  /** Find an answer again (Nov 20 2026): the magnifier opens it; the panel (AnswerSearch) shows under the Ask | Guide row. */
  onOpenSearch?: () => void;
  searchPanel?: React.ReactNode;
  /** Delete a question and its answer (the answer's ⋯ menu), and the Undo line for a few seconds after. */
  onDeleteAnswer?: (msgId: string) => void;
  deletedNote?: { text: string; onUndo: () => void } | null;
  /** The player picked where they are (one tap or voice): remember it for this game. */
  onSetPlace?: (name: string) => void;
  /** "Locate me" in the PlaceBar (desktop, games with a guide). */
  onLocate?: () => void;
  locating?: boolean;
  locateNote?: string;
  /** The player picked where they are in the story: remember it for this game. */
  onSetStory?: (story: string) => void;
  /** Update fields of one message (e.g. which markers were checked off). */
  onUpdateMessage?: (msgId: string, patch: Partial<ChatMessage>) => void;
  /** A side question filed in its game's compendium: "Answered in X →" opens it (Nov 19 2026). */
  onOpenTab?: (tabId: string) => void;
  activeTab: GameTab | null;
  onSendMessage: (text: string, imageBase64?: string, audioBase64?: string, preferredModel?: 'pro' | 'flash', quick?: QuickId, opts?: { noChat?: boolean }) => Promise<void>;
  isLoading: boolean;
  /** The answer being written, shown as it comes (Dec 1 2026); the finished answer replaces it. */
  answerSoFar?: string;
  /** What the answer is doing before it's written (a thought headline, Dec 1 2026), under "Consulting the tomes". */
  answerStep?: string;
  /** Talk from the orb's quick menu (owner, Nov 30 2026): the recorded words, sent as a Talk message. */
  onTalkSpoken?: (audioBase64: string) => void;
  /** The Talk tab (owner, Nov 30 2026; TalkView.tsx): a short spoken or typed conversation, apart from Ask. */
  onTalkAsk?: TalkAsk;
  onTalkAdd?: (tabId: string, msgs: ChatMessage[]) => void;
  onTalkClear?: (tabId: string) => void;
  /** The Talk tab's voice: Immersive (the game's narrator, in character), else the picked voice. */
  talkImmersive?: boolean;
  /** Talk listens again by itself after a reply (Settings, off unless turned on). */
  talkRelisten?: boolean;
  talkVoice?: string;
  onTalkSettings?: (p: { talkImmersive?: boolean; talkVoice?: string; talkNarrator?: boolean }) => void;
  /** Quick replies spoken by the game's narrator (Quick's voice chip, Dec 8 2026); not given: as talkImmersive. */
  talkNarrator?: boolean;
  /** The same exclusive choice controls the writing and the read-aloud voice. */
  onFullVoice?: (p: { immersive: boolean; voice?: string }) => void;
  aiMode: AiMode;
  activeGame: SteamGameData | null;
  soundEnabled: boolean;
  onAppendToNotes: (text: string) => void;
  onOpenScreenModal: (imageUrl: string) => void;
  ttsVoice: string;
  customApiKey?: string;
  openAiApiKey?: string;
  steamName?: string;
  steamAvatar?: string;
}

/**
 * The question box keeps its own text: typing re-renders only this box, never the conversation above it (with a long
 * conversation, re-rendering every message's markdown on each key made typing lag by most of a second). ChatArea reads
 * and sets the text through the ref, and hears only when it goes from empty to not (for the send button).
 */
type AskTextareaHandle = { get: () => string; set: (text: string) => void };
type AskTextareaProps = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'defaultValue'> & {
  onHasTextChange: (hasText: boolean) => void;
  onEnter: () => void;
  /** Text set before the box was on screen (a prefilled question while the guide was showing). */
  takeInitial: () => string;
};
const AskTextarea = forwardRef<AskTextareaHandle, AskTextareaProps>(function AskTextarea({ onHasTextChange, onEnter, takeInitial, ...rest }, ref) {
  const [value, setValue] = useState(takeInitial);
  const valueRef = useRef(value);
  const had = useRef(!!value.trim());
  const report = (v: string) => {
    const h = !!v.trim();
    if (h !== had.current) {
      had.current = h;
      onHasTextChange(h);
    }
  };
  useEffect(() => {
    onHasTextChange(had.current);
  }, []);
  useImperativeHandle(ref, () => ({
    get: () => valueRef.current,
    set: (v: string) => {
      valueRef.current = v;
      setValue(v);
      report(v);
    },
  }), []);
  return (
    <textarea
      {...rest}
      data-qc-ask-input
      value={value}
      onChange={(e) => {
        valueRef.current = e.target.value;
        setValue(e.target.value);
        report(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
});

/**
 * Whether the question box has text, kept here rather than in ChatArea: the send button follows it without the
 * conversation re-rendering when the box goes from empty to not (the first key of every question).
 */
type HasTextHandle = { set: (hasText: boolean) => void };
const HasTextGate = forwardRef<HasTextHandle, { children: (hasText: boolean) => React.ReactNode }>(function HasTextGate({ children }, ref) {
  const [hasText, setHasText] = useState(false);
  useImperativeHandle(ref, () => ({ set: setHasText }), []);
  return <>{children(hasText)}</>;
});

const REMARK_PLUGINS = [remarkGfm];
/** An answer's text: the finished answers and the one being written look the same. */
const ANSWER_MD_CLASS = 'qc-md leading-relaxed break-words space-y-2.5 [&_p]:mb-2.5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:mb-1 [&_strong]:text-white [&_strong]:font-semibold [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-[var(--accent-color)] [&_h1]:border-b [&_h1]:border-white/10 [&_h1]:pb-1 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[var(--accent-color)] [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-white [&_code]:bg-black/60 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:text-purple-300 [&_code]:font-code [&_code]:text-xs [&_pre]:bg-black/80 [&_pre]:border [&_pre]:border-white/10 [&_pre]:p-3.5 [&_pre]:rounded-xl [&_pre]:overflow-x-auto [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_th]:border [&_th]:border-white/15 [&_th]:p-2 [&_th]:bg-white/[0.06] [&_th]:font-semibold [&_th]:text-xs [&_td]:border [&_td]:border-white/10 [&_td]:p-2 [&_td]:text-xs [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--accent-color)] [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-zinc-400';
/** The links in an answer being written: plain links (marker badges come with the finished answer). */
const soFarLink = ({ href, children, node: _n, ...rest }: any) => <a href={href} {...rest} target="_blank" rel="noreferrer">{children}</a>;
/**
 * A message's markdown, parsed again only when its text or its marker badges change (not on every render of the
 * conversation: a tick, a streamed answer, a panel resize).
 */
const MessageMarkdown = React.memo(
  function MessageMarkdown({ text, link }: { text: string; link: (props: any) => React.ReactNode; markerKey: string }) {
    return (
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={{ a: link as any }}>
        {text}
      </ReactMarkdown>
    );
  },
  (a, b) => a.text === b.text && a.markerKey === b.markerKey,
);

/** A Pro answer takes about half a minute: after a few seconds, a word on why. */
function ProPatience() {
  const t = useT();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShow(true), 8000);
    return () => clearTimeout(id);
  }, []);
  return show ? <span className="pl-8 min-w-0 text-[12.5px] leading-snug text-zinc-400 qc-step-in break-words">{t('chat.proChecking')}</span> : null;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  markersOn = true,
  quota,
  isGuest = false,
  onSignIn,
  activeTab,
  onSendMessage, installment, changeInstallment, pickInstallment, newInstallment,
  isLoading,
  answerSoFar = '',
  answerStep = '',
  aiMode,
  activeGame,
  screenshotKeys,
  hideKeys,
  tickKeys,
  nextKeys,
  missablesHere,
  immersiveReadAloud = true,
  onTrackOnScreen,
  onFindMarkers,
  onNextTurn,
  soundEnabled,
  onAppendToNotes,
  onOpenScreenModal,
  ttsVoice,
  customApiKey,
  openAiApiKey,
  steamName,
  steamAvatar,
  onUpdateMessage,
  onOpenTab,
  markerLifetime,
  onChangeMarkerLifetime,
  micDeviceId = '',
  onOpenPremium,
  logAttached = false,
  questLog,
  onSetNow, logInView,
  nowUndo,
  onPinAnswer,
  onDismissOffer,
  onOpenSearch,
  searchPanel,
  onDeleteAnswer,
  deletedNote,
  onSetPlace,
  onLocate,
  locating,
  locateNote,
  onSetStory,
  onTalkAsk,
  onTalkAdd,
  onTalkClear,
  talkImmersive = false,
  talkRelisten = false,
  talkVoice,
  onTalkSettings,
  onTalkSpoken,
  onFullVoice,
  talkNarrator,
}) => {
  const uiLocale = useLocale();
  const t = useT();
  // (Read aloud's voice and style, as set: a Talk reply on the card uses Talk's instead, handlePlayTTS.)
  const ttsVoiceSetting = ttsVoice;
  const fullNarrator = aiMode === 'roleplay';
  // (immersive here is the voice: Quick replies on the card spoken by the game's narrator.)
  const talkPrefsRef = useRef({ voice: talkVoice || ttsVoice, immersive: talkNarrator ?? talkImmersive });
  talkPrefsRef.current = { voice: talkVoice || ttsVoice, immersive: talkNarrator ?? talkImmersive };
  const onTalkSpokenRef = useRef(onTalkSpoken);
  onTalkSpokenRef.current = onTalkSpoken;
  // The latest finished answer: only it offers "Set as Now" (older answers keep Save).
  const latestAnswerId = (() => {
    const ms = activeTab?.messages || [];
    for (let i = ms.length - 1; i >= 0; i--) if (ms[i].role === 'assistant' && !ms[i].isStreaming) return ms[i].id;
    return '';
  })();
  // A new answer offering "Set as Now" with the controller in use: the controller's focus goes there (one press of A).
  useEffect(() => {
    if (!latestAnswerId || !document.documentElement.classList.contains('qc-pad')) return;
    const id = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-qc-offer="${CSS.escape(latestAnswerId)}"] [data-qc-set-now]`);
      if (el) window.dispatchEvent(new CustomEvent('qc-pad-focus', { detail: { el } }));
    }, 150);
    return () => clearTimeout(id);
  }, [latestAnswerId]);
  // Only the display is paged. Search, account sync, screenshots and model context
  // continue to use the entire original conversation.
  const [selected, selectPage] = useState<{turn: string; id: string} | null>(null);
  const scrollTarget = useRef('');
  // A saved answer picked on the quest log, or an answer found by the search: the conversation (the Ask tab) scrolls to
  // it and it flashes. (A game just opened draws first: it's looked for over a few frames.)
  useEffect(() => {
    const on = (e: Event) => {
      const id = String((e as CustomEvent).detail?.id || '');
      if (!id) return;
      setMode('ask');
      scrollTarget.current = id;
      let tries = 0;
      const look = () => {
        if (scrollTarget.current !== id) return;
        const el = document.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(id)}"]`);
        if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.classList.add('qc-flash'); setTimeout(() => el.classList.remove('qc-flash'), 1600); }
        else if (tries++ < 20) {
          const tab = activeTabRef.current;
          if (tab?.messages.some(m => m.id === id)) {
            const last = tab.messages.at(-1);
            const turn = tab.id + '/' + (last?.id || '') + '/' + (last?.role || '');
            selectPage(prev => prev?.turn === turn && prev.id === id ? prev : {turn, id});
          }
          requestAnimationFrame(look);
        }
      };
      requestAnimationFrame(look);
    };
    window.addEventListener('qc-scroll-to-msg', on);
    return () => { scrollTarget.current = ''; window.removeEventListener('qc-scroll-to-msg', on); };
  }, []);
  // The question box's text lives in AskTextarea (typing never re-renders the conversation); this reads and sets it.
  const askRef = useRef<AskTextareaHandle>(null);
  // Enter in the box submits with the latest handleSubmit (updated every render).
  const submitRef = useRef<() => void>(() => {});
  // The answer whose 👎 is asking "What was wrong?".
  const [voteAsk, setVoteAsk] = useState<string | null>(null);
  // "More" under the suggestions: the other quick questions, in a small menu.
  const [showMoreQuick, setShowMoreQuick] = useState(false);
  const moreQuickRef = useRef<HTMLDivElement>(null);
  const moreQuickBtnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (showMoreQuick) setTimeout(() => moreQuickRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }), 0);
  }, [showMoreQuick]);
  // The screenshot shortcut hint under the question box: first five sessions only.
  const [firstRunHint] = useState(showFirstRunHints);
  const pendingText = useRef('');
  const hasTextRef = useRef<HasTextHandle>(null);
  const [blockedStarter, setBlockedStarter] = useState<string | null>(null);
  const setHasText = useCallback((h: boolean) => {
    hasTextRef.current?.set(h);
    if (!h) setBlockedStarter(null);
  }, []);
  const getInputQuestion = () => askRef.current?.get() ?? pendingText.current;
  const setInputQuestion = useCallback((v: string) => {
    if (askRef.current) askRef.current.set(v);
    else {
      pendingText.current = v;
      setHasText(!!v.trim());
    }
  }, []);
  const takeInitialText = useCallback(() => {
    const v = pendingText.current;
    pendingText.current = '';
    return v;
  }, []);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  // Ask (the conversation) or Guide (the game's guide, open at where you are). The question box works in both; asking
  // switches back to the answer. The guide stays loaded once opened, so switching back and forth keeps your place.
  // The status strip: where you are and the Ask/Guide switch.
  // (The tour teaches the desktop's shortcuts and screenshots: not in the companion app.)
  const folio = useFolio();
  const [showTour, setShowTour] = useState(() => !folio && !walkthroughDone() && !isCompanion());
  // The ⋯ menu's "Quick tour" opens it again.
  useEffect(() => {
    const open = () => setShowTour(true);
    window.addEventListener(OPEN_TOUR_EVENT, open);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, open);
  }, []);
  const [mode, setModeState] = useState<'ask' | 'talk' | 'guide'>(() => {
    try {
      const m = localStorage.getItem('qc-main-mode');
      // (One question tab, Dec 13 2026: no Quick tab; a remembered 'talk' opens Ask. Talk's view is only Live's now.)
      return m === 'guide' ? 'guide' : 'ask';
    } catch {
      return 'ask';
    }
  });
  const [guideLoaded, setGuideLoaded] = useState(mode === 'guide');
  const setMode = (m: 'ask' | 'talk' | 'guide') => {
    setModeState(m);
    if (m === 'guide') setGuideLoaded(true);
    try {
      localStorage.setItem('qc-main-mode', m);
    } catch {}
  };
  // "In the guide" from the achievements drawer, or "Open in guide" on a tracker entry: switch to the Guide at that
  // area (and that entry, shown and highlighted).
  const [guideOpenReq, setGuideOpenReq] = useState<{ slug: string; entry?: string; entity?: boolean; n: number } | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d?.slug) return;
      setMode('guide');
      setGuideOpenReq({ slug: d.slug, entry: typeof d.entry === 'string' ? d.entry : undefined, entity: !!d.entity, n: Date.now() });
    };
    window.addEventListener('qc-open-guide', onOpen);
    // "Browse all guides" in the game menu: the Guides tab.
    const onGuides = () => setMode('guide');
    window.addEventListener('qc-open-guides-tab', onGuides);
    return () => {
      window.removeEventListener('qc-open-guide', onOpen);
      window.removeEventListener('qc-open-guides-tab', onGuides);
    };
  }, []);
  /** "That's right" on an answer that corrected the guide: tell the server the player confirmed that area (best effort). */
  const confirmCorrectionsPlace = async (ids: string[]) => {
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) return;
      await fetch(`${getApiBaseUrl()}/api/corrections/confirm-place`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids }),
      });
    } catch {
      /* not important enough to bother the player */
    }
  };
  // "Ask about this" on a tracker entry: the question goes in the box, ready to edit or send (not sent).
  useEffect(() => {
    const onPrefill = (e: Event) => {
      const text = (e as CustomEvent).detail?.text;
      if (typeof text !== 'string' || !text.trim()) return;
      setMode('ask');
      setInputQuestion(text);
      setTimeout(() => {
        const box = document.querySelector<HTMLTextAreaElement>('[data-qc-ask-input]');
        if (!box) return;
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }, 250);
    };
    window.addEventListener('qc-prefill-question', onPrefill);
    return () => window.removeEventListener('qc-prefill-question', onPrefill);
  }, []);
  // Ctrl+G switches between Ask and Guide.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setMode(mode === 'guide' ? 'ask' : 'guide');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);
  // Pro / Fast next to the send button: the player's remembered choice when it has questions left, else the other one.
  const bal = balancesOf(quota);
  // The answer whose ⋯ menu (save, copy, report) is open.
  const [actionMenu, setActionMenu] = useState<string | null>(null);
  // One ask button (owner, Nov 21 2026): no Pro / Fast choice any more. Best answers (the Pro allowance) first, quick
  // ones (Fast) when they run out; an old saved "fast" choice is ignored.
  const [answerModel, setAnswerModel] = useState<AnswerModel>(() => startingModel('pro', bal));
  const [modelNote, setModelNote] = useState('');
  // Pro / Fast is drawn in the top bar's slot (owner, Nov 6 2026); where there's no top bar, by the send button as before.
  const [modelSlot, setModelSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setModelSlot(document.getElementById('qc-model-slot')); }, []);
  // Ask | Guides (and search) as a small switch in the top bar (owner, Nov 24 2026, overlay audit: one bar instead of
  // three); where there's no top bar, the full-width row as before.
  const [viewSlot, setViewSlot] = useState<HTMLElement | null>(null);
  // Keep full-width tabs on small panels. Re-evaluate only when crossing the breakpoint.
  useEffect(() => {
    const wide=window.matchMedia('(min-width: 780px)');
    const sync=()=>setViewSlot(document.getElementById(folio && wide.matches ? 'playing-tabs' : 'qc-view-slot'));
    sync();
    wide.addEventListener('change',sync);
    return ()=>wide.removeEventListener('change',sync);
  }, [folio]);
  const preferredModel: 'pro' | 'flash' = answerModel === 'fast' ? 'flash' : 'pro';
  // Switching between the server's two models is silent (owner, Nov 22 2026): players only see questions left.
  const noteSwitch = (_to: AnswerModel) => {};
  const chooseModel = (m: AnswerModel) => {
    setAnswerModel(m);
    saveAnswerModel(m);
    setModelNote('');
  };
  // The chosen model ran out (the counts came back from an answer or the status): switch to the other, and say so.
  useEffect(() => {
    if (!quota) return;
    // Best answers are back (a new day): back to them.
    const saved: AnswerModel = 'pro';
    if (answerModel !== saved && (saved === 'pro' ? bal.pro : bal.fast) > 0) {
      setAnswerModel(saved);
      return;
    }
    const left = answerModel === 'pro' ? bal.pro : bal.fast;
    const other: AnswerModel = answerModel === 'pro' ? 'fast' : 'pro';
    if (left === 0 && (other === 'pro' ? bal.pro : bal.fast) > 0) {
      setAnswerModel(other);
      noteSwitch(other);
    }
  }, [bal.pro, bal.fast]);
  // The server answered with the other model (the chosen one was used up), or a controller's R3 switched.
  useEffect(() => {
    const switched = (e: Event) => {
      if ((e as CustomEvent).detail?.monthCap) return;
      const to = (e as CustomEvent).detail?.to === 'fast' ? 'fast' : 'pro';
      setAnswerModel(to);
      noteSwitch(to);
    };
    // A controller's R3 used to switch Pro / Fast: there is nothing to switch now.
    const toggle = () => {};
    window.addEventListener('qc-answer-model-switched', switched);
    window.addEventListener('qc-toggle-answer-model', toggle);
    return () => {
      window.removeEventListener('qc-answer-model-switched', switched);
      window.removeEventListener('qc-toggle-answer-model', toggle);
    };
  }, []);
  const attachedImageRef = useRef<string | null>(null);

  useEffect(() => {
    attachedImageRef.current = attachedImage;
  }, [attachedImage]);
  const [isRecording, setIsRecording] = useState(false);
  // The controller layer listens: while recording, A sends the voice question.
  useEffect(() => { window.dispatchEvent(new CustomEvent('qc-recording', { detail: { on: isRecording } })); }, [isRecording]);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  // "Report this answer" (Store policy 11.16): the answer the dialog is open for.
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [savedNoteMessageId, setSavedNoteMessageId] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioLoadingId, setAudioLoadingId] = useState<string | null>(null);
  const [isCapturingScreen, setIsCapturingScreen] = useState(false);
  const [showIframeCaptureNotice, setShowIframeCaptureNotice] = useState(false);
  const [ttsStatusError, setTtsStatusError] = useState<{ msgId: string; error: string } | null>(null);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  // The spoken answer's player (utils/ttsPlayer.ts): its pieces scheduled back to back, seamlessly.
  const ttsPlayerRef = useRef<TtsPlayer | null>(null);
  const ttsCacheRef = useRef<Map<string, string[]>>(new Map());
  const ttsAbortControllerRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceSessionRef = useRef<{ cancelled: boolean } | null>(null);

  // Auto-scroll to bottom on new messages. An answer that was shown as it came is left where the player is reading it.
  const soFarShownRef = useRef(false);
  const firstAsk = folio && !!activeTab && !isCompanion() && !isLoading && isFirstAsk(activeTab.messages ?? []);
  const starterDraft = useRef<{ tab: string; text: string } | null>(null);
  const chooseStarter = (text: string) => {
    if (!activeTab) return;
    const draft = getInputQuestion();
    const last = starterDraft.current;
    const canReplace = !draft.trim() || (last?.tab === activeTab.id && draft === last.text);
    setBlockedStarter(canReplace ? null : activeTab.id);
    if (canReplace) {
      starterDraft.current = { tab: activeTab.id, text };
      setInputQuestion(text);
    }
    const box = document.querySelector<HTMLTextAreaElement>('[data-qc-ask-input]');
    box?.focus();
    if (canReplace) requestAnimationFrame(() => box?.setSelectionRange(text.length, text.length));
  };
  const lastSeen = useRef('');
  // A late video, a vote or a step check updates the same turn. Leave the reader where they are.
  const tail = activeTab?.messages?.at(-1);
  const turnKey = activeTab?.id + '/' + (tail?.id || '') + '/' + (tail?.role || '');
  useEffect(() => {
    const changed = lastSeen.current !== turnKey;
    lastSeen.current = turnKey;
    if (folio && !isLoading && chatContainerRef.current) {
      soFarShownRef.current = false;
      if (!changed) return;
      if (firstAsk) { chatContainerRef.current.scrollTop = 0; return; }
      if (tail?.role === 'assistant') {
        const c = chatContainerRef.current;
        const rows = c.querySelectorAll<HTMLElement>('[data-folio-author=player]');
        const q = rows[rows.length-1];
        if (q) {
          const anchor = q.offsetHeight > c.clientHeight * .4 ? c.querySelectorAll<HTMLElement>('[data-folio-author=answer]') : null;
          const start = anchor?.[anchor.length-1] || q;
          c.scrollTop += start.getBoundingClientRect().top - c.getBoundingClientRect().top - 16;
          return;
        }
      }
    }
    if (soFarShownRef.current && !isLoading) { soFarShownRef.current = false; return; }
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [activeTab?.messages, isLoading,turnKey]);
  // The answer as it's written: followed down until its start reaches the top, so it's read from its beginning.
  useEffect(() => {
    const c = chatContainerRef.current;
    if (!answerSoFar || !c) return;
    soFarShownRef.current = true;
    const bubble = c.querySelector('[data-qc-so-far]') as HTMLElement | null;
    if (!bubble) return;
    const top = bubble.getBoundingClientRect().top - c.getBoundingClientRect().top;
    const target = Math.min(c.scrollHeight - c.clientHeight, c.scrollTop + top - 12);
    if (target > c.scrollTop) c.scrollTop = target;
  }, [answerSoFar]);

  // Global Paste Handler for Game Screenshots (Ctrl+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              if (event.target?.result) {
                setAttachedImage(event.target.result as string);
                playSnapSound(soundEnabled);
              }
            };
            reader.readAsDataURL(file);
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [soundEnabled]);

  // Cleanup media recorder & audio on unmount
  useEffect(() => {
    return () => {
      if (voiceSessionRef.current) voiceSessionRef.current.cancelled = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      if (ttsAbortControllerRef.current) {
        ttsAbortControllerRef.current.abort();
        ttsAbortControllerRef.current = null;
      }
      ttsPlayerRef.current?.stop();
      ttsPlayerRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Hold to talk (controller button or the held voice shortcut): immersive mode. Letting go sends the question with a
  // fresh screenshot, the panel steps aside, and the answer is read aloud (immersiveReadAloud).
  const readAloudPendingRef = useRef(false);
  const voiceDone = (state: 'end' | 'cancel') => (window as any).electronAPI?.voiceDone?.(state);
  // The orb moves with the voices (Dec 1 2026, owner: "the orb feeling sentient"): the player's while Talk listens, the
  // narrator's while the card's answer is read. Levels 0-1, 20 a second, only while one of them is going.
  const micLevelRef = useRef<(() => number) | null>(null);
  // (The fan's Go deeper reads the game's Talk as it is now.)
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  // Go deeper while an answer is still being written: its question, asked once that's done.
  const pendingDeeperRef = useRef('');
  // Nothing heard (owner, Dec 6 2026: never count a question that heard no words): nothing is sent, and the player is
  // told: on the card over the game (main.cjs voice-nothing), or beside the mic with the panel up.
  const [notHeard, setNotHeard] = useState(false);
  const notHeardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heardNothing = () => {
    (window as any).electronAPI?.voiceNothing?.();
    setNotHeard(true);
    if (notHeardTimer.current) clearTimeout(notHeardTimer.current);
    notHeardTimer.current = setTimeout(() => setNotHeard(false), 4000);
  };
  // Talk over the game (Dec 1 2026): the orb is green while its microphone is open.
  const recordVoice = async ({ auto, orb, talkOnly, immersive }: ReturnType<typeof voiceRoute>) => {
    if (voiceSessionRef.current) return;
    // Reserve the mic before asking Windows for access. Release can arrive before that promise resolves.
    const session = { cancelled: false };
    voiceSessionRef.current = session;
    let stream: MediaStream | undefined;
    let words: ReturnType<typeof wordsMeter> | undefined;
    let stopAuto: (() => void) | undefined;
    let stopMeter: (() => void) | undefined;
    const finish = () => {
      stopAuto?.();
      stopMeter?.();
      words?.stop();
      stream?.getTracks().forEach(track => track.stop());
      audioAfterMic();
      mediaRecorderRef.current = null;
      voiceSessionRef.current = null;
      setIsRecording(false);
      if (orb) (window as any).electronAPI?.talkListening?.(false);
    };
    if (talkOnly) quickFace.wake();
    playBlipSound(soundEnabled);
    try {
      // The microphone picked in Settings, else Windows' default (also when the picked one is unplugged). An iPhone
      // asked for playback only can't record: Safari chooses while recording (utils/ttsPlayer audioForMic).
      audioForMic();
      stream = await (micDeviceId
        ? navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: micDeviceId } } }).catch(() => navigator.mediaDevices.getUserMedia({ audio: true }))
        : navigator.mediaDevices.getUserMedia({ audio: true }));
      if (session.cancelled) { finish(); quickFace.quiet(); return; }
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      words = wordsMeter(stream);
      // Talk (Dec 1 2026): the orb ripples with the player's voice while it listens.
      if (orb) {
        try {
          const mctx = new AudioContext();
          const an = mctx.createAnalyser();
          an.fftSize = 512;
          mctx.createMediaStreamSource(stream).connect(an);
          const mbuf = new Float32Array(an.fftSize);
          micLevelRef.current = () => { an.getFloatTimeDomainData(mbuf); let s = 0; for (const v of mbuf) s += v * v; return loudness(Math.sqrt(s / mbuf.length)); };
          stopMeter = () => { micLevelRef.current = null; void mctx.close().catch(() => {}); };
        } catch { /* no meter: the orb still turns green */ }
      }
      const chunks: BlobPart[] = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const heardWords = words?.heard();
        finish();
        if (session.cancelled) { quickFace.quiet(); return; }
        // No words in it (silence, a cough, the game): thrown away, no question used.
        if (!heardWords) {
          if (talkOnly) quickFace.quiet();
          heardNothing();
          return;
        }
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        // Talk (the orb's quick menu): the words only, sent as a Talk message.
        if (talkOnly) {
          // Let go almost at once (push-to-talk, Dec 1 2026): nothing to send.
          if (audioBlob.size < 3000) {
            quickFace.quiet();
            return;
          }
          reader.onloadend = () => { onTalkSpokenRef.current?.(String(reader.result || '')); };
          reader.readAsDataURL(audioBlob);
          return;
        }
        
        // Auto-capture screenshot if one isn't already attached
        let finalImage = attachedImageRef.current;
        const api = (window as any).electronAPI;
        if (immersive && api?.captureFresh) {
          // Immersive: the panel steps aside first, so the screenshot is the game as it is now.
          api.hidePanel?.();
          await new Promise((r) => setTimeout(r, 250));
          finalImage = (await api.captureFresh().catch(() => null)) || finalImage;
        }
        if (!finalImage) {
          finalImage = await captureGameScreen();
        }
        if (immersive && immersiveReadAloud) readAloudPendingRef.current = true;

        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64Audio = reader.result as string;
          // Automatically send the voice note
          onSendMessage(t('chat.voiceMessage'), finalImage || undefined, base64Audio);
          setAttachedImage(null);
          attachedImageRef.current = null;
          setInputQuestion('');
        };
      };

      mediaRecorder.start();
      setIsRecording(true);
      if (orb) (window as any).electronAPI?.talkListening?.(true);
      if (auto) {
        // From the quick menu: the microphone's loudness every 50 ms; quiet for a moment after speaking, it sends (and
        // the menu closes); nothing said in time, it stops without sending.
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const decide = voiceEnd();
        const t0 = performance.now();
        const iv = setInterval(() => {
          if (mediaRecorder.state !== 'recording') return;
          analyser.getFloatTimeDomainData(buf);
          const state = decide(rmsOf(buf), performance.now() - t0);
          if (state === 'listen') return;
          if (state === 'nothing') session.cancelled = true;
          playBlipSound(soundEnabled);
          mediaRecorder.stop();
          setIsRecording(false);
          voiceDone(state === 'end' ? 'end' : 'cancel');
        }, 50);
        stopAuto = () => { clearInterval(iv); void ctx.close().catch(() => {}); };
      }
    } catch (err: any) {
      console.warn('Microphone access warning:', err?.message || err);
      if (mediaRecorderRef.current) mediaRecorderRef.current.onstop = null;
      finish();
      if (talkOnly) quickFace.quiet();
      if (auto) voiceDone('cancel');
    }
  };

  const startVoiceRecording = () => recordVoice(voiceRoute('panel', ONE_TAB));
  const stopVoiceRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder?.state === 'recording') {
      playBlipSound(soundEnabled);
      recorder.stop();
    } else if (!recorder && voiceSessionRef.current) {
      voiceSessionRef.current.cancelled = true;
    }
  };

  // The voice shortcut and the mic buttons (owner, Nov 20 2026): listening sends by itself once the player stops talking,
  // as Voice in the quick menu does; pressing again sends sooner. The screenshot is taken as it's sent (onstop).
  const toggleVoiceRecording = () => {
    if (isRecording) stopVoiceRecording();
    else void recordVoice({ ...voiceRoute('panel', ONE_TAB), auto: true });
  };

  /** Hold to talk: 'start' while held, 'end' when let go. */
  const handleTalk = (e: Event) => {
    const state = (e as CustomEvent).detail?.state;
    // Live mode on (alpha, Dec 3 2026): every way of talking (the Quest Compendium button held, the voice shortcut,
    // the orb, the quick menu's Talk) talks to Live instead.
    if (live.running() && ['start', 'auto', 'tstart', 'tauto', 'end', 'cancel'].includes(String(state))) {
      live.talk(String(state));
      return;
    }
    // 'auto': Voice from the quick menu, which ends by itself once the player stops talking.
    // The fan's Talk items over the game (Dec 1 2026, step 2). Go deeper: the last thing said in Talk, asked as a full
    // answer (with a screenshot, as any question over the game; the answer goes on the card). Mute: Talk's voice off
    // or back on (the Talk tab's speaker button, the same switch).
    if (state === 'deeper') {
      // (The question itself when Talk wrote it out: "go deeper" said out loud, Dec 2 2026.)
      // (The caption's question since Dec 6 2026; "Spoken question" isn't one.)
      const given = (e as CustomEvent).detail?.question;
      const talk = activeTabRef.current?.talk || [];
      let q = typeof given === 'string' ? given.trim() : '';
      if (q === t('talk.spoken')) q = '';
      if (!q) for (let i = talk.length - 1; i >= 0; i--) if (talk[i].role === 'user' && typeof talk[i].text === 'string') { q = talk[i].text.trim(); break; }
      if (!q) return;
      // Never lost without a word (owner, Dec 6 2026: Go deeper on the card "does nothing"). Talk listening again
      // (back and forth): that listen is dropped, so its "Didn't catch that" can't take this answer's card. An answer
      // still being written: this one is asked the moment it's done.
      if (voiceSessionRef.current) {
        voiceSessionRef.current.cancelled = true;
        stopVoiceRecording();
      }
      if (isLoading) pendingDeeperRef.current = q;
      else void handleSubmit(undefined, q, undefined, undefined, true);
      return;
    }
    if (state === 'mute') {
      try { localStorage.setItem('qc_talk_muted', localStorage.getItem('qc_talk_muted') === '1' ? '0' : '1'); } catch { /* */ }
      window.dispatchEvent(new CustomEvent('qc-talk-muted'));
      return;
    }
    // One question tab (owner, Dec 13 2026): talking to the orb, holding the Quest Compendium button or the wheel's Ask
    // is a question like any other (with a screenshot over the game); the server picks the quick reply or a real answer.
    if (state === 'tauto' || state === 'tstart' || state === 'start' || state === 'auto') {
      const route = voiceRoute(state, ONE_TAB);
      if (voiceSessionRef.current || (isLoading && !route.talkOnly)) {
        if (route.auto) voiceDone('cancel');
        return;
      }
      if (route.immersive && mode !== 'ask') setMode('ask');
      // A face for Quick (Dec 7 2026, owner-only test) remains specific to the separate Talk route.
      void recordVoice(route);
    } else if (state === 'end' || state === 'cancel') {
      if (state === 'cancel' && voiceSessionRef.current) voiceSessionRef.current.cancelled = true;
      stopVoiceRecording();
    }
  };

  /**
   * Bumpers (controller): along Quest log ◂ Ask ▸ Guide, stopping at the ends (controller mode step 4: games are
   * switched in the quick menu, not by running off the end).
   */
  const handlePadMode = (e: Event) => {
    const dir = Number((e as CustomEvent).detail?.dir) || 0;
    const fromLog = !!(e as CustomEvent).detail?.fromLog;
    // With the quest log attached: Ask -> the quest log -> Guide (RB), and back (LB).
    if (fromLog) {
      if (dir > 0) setMode('ask');
      return;
    }
    // LB from Ask: into the quest log (when it's attached); from Guide: back to Ask. RB: Ask -> Guide.
    if (dir < 0 && mode === 'ask') {
      if (logAttached) window.dispatchEvent(new CustomEvent('qc-log-focus'));
      return;
    }
    // (Ask ▸ Talk ▸ Guide when there's a Talk tab.)
    const order = onTalkAsk && !ONE_TAB ? (['ask', 'talk', 'guide'] as const) : (['ask', 'guide'] as const);
    const at = (order as readonly string[]).indexOf(mode);
    const next = order[at + (dir > 0 ? 1 : -1)];
    if (next) setMode(next);
  };

  // Controller: a question picked from the quick-questions list or typed on the on-screen keyboard.
  const handleControllerAsk = (e: Event) => {
    const { text, quick } = (e as CustomEvent).detail || {};
    if (typeof text === 'string' && text.trim() && !isLoading && !padClicking()) {
      setInputQuestion('');
      handleSubmit(undefined, text.trim(), undefined, quick);
    }
  };
  const handleControllerInput = (e: Event) => {
    const text = (e as CustomEvent).detail?.text;
    if (typeof text === 'string') setInputQuestion(text);
  };

  const handleAutoScreenshotSubmit = async () => {
    if (isLoading) return;
    // Overriding the question to prompt the AI to examine the picture
    // And leaving the image undefined will trigger the auto-screenshot flow in handleSubmit
    await handleSubmit(undefined, t('chat.referencePicture'), undefined);
  };

  useEffect(() => {
    window.addEventListener('trigger-voice-start', startVoiceRecording);
    window.addEventListener('trigger-voice-stop', stopVoiceRecording);
    window.addEventListener('trigger-voice-record', toggleVoiceRecording);
    window.addEventListener('qc-talk', handleTalk);
    window.addEventListener('qc-pad-mode', handlePadMode);
    window.addEventListener('trigger-auto-screenshot-submit', handleAutoScreenshotSubmit);
    window.addEventListener('qc-ask', handleControllerAsk);
    window.addEventListener('qc-set-input', handleControllerInput);
    return () => {
      window.removeEventListener('trigger-voice-start', startVoiceRecording);
      window.removeEventListener('trigger-voice-stop', stopVoiceRecording);
      window.removeEventListener('trigger-voice-record', toggleVoiceRecording);
      window.removeEventListener('qc-talk', handleTalk);
      window.removeEventListener('qc-pad-mode', handlePadMode);
      window.removeEventListener('trigger-auto-screenshot-submit', handleAutoScreenshotSubmit);
      window.removeEventListener('qc-ask', handleControllerAsk);
      window.removeEventListener('qc-set-input', handleControllerInput);
    };
  }, [isRecording, soundEnabled, attachedImage, onSendMessage, isLoading, mode, immersiveReadAloud]);

  // Live Screen Capture from Game Window (WebRTC DisplayMedia or File Upload Fallback)
  const captureGameScreen = async (): Promise<string | null> => {
    // The companion app: the game is on the PC, not on this screen (the PC takes the screenshot once it's linked).
    if (isCompanion()) return null;
    try {
      setIsCapturingScreen(true);
      playSnapSound(soundEnabled);

      // Mobile check - if on a mobile device, trigger the native camera instead of screen sharing
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
      if (isMobile) {
        setIsCapturingScreen(false);
        cameraInputRef.current?.click();
        return null;
      }

      if ((window as any).electronAPI?.takeScreenshot) {
        const dataUrl = await (window as any).electronAPI.takeScreenshot();
        if (dataUrl) {
          setAttachedImage(dataUrl);
          playChimeSound(soundEnabled);
        }
        setIsCapturingScreen(false);
        return dataUrl || null;
      }

      if (!navigator?.mediaDevices?.getDisplayMedia) {
        setIsCapturingScreen(false);
        fileInputRef.current?.click();
        return null;
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });

      const video = document.createElement('video');
      video.style.position = 'fixed';
      video.style.top = '-9999px';
      video.style.opacity = '0';
      document.body.appendChild(video);
      video.srcObject = stream;
      video.autoplay = true;
      video.muted = true;
      video.play();
      await new Promise((resolve) => {
        video.onloadeddata = () => resolve(null);
      });
      await new Promise(r => setTimeout(r, 300));
      
      let dataUrl = null;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (ctx && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setAttachedImage(dataUrl);
        playChimeSound(soundEnabled);
      }

      if (video.parentNode) video.parentNode.removeChild(video);
      setIsCapturingScreen(false);
      return dataUrl;
    } catch (err: any) {
      setIsCapturingScreen(false);
      const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
      if (err?.name === 'NotAllowedError' && (err?.message?.includes('permissions policy') || err?.message?.includes('disallowed') || isEmbedded)) {
        setShowIframeCaptureNotice(true);
      } else if (err?.name === 'NotAllowedError' && (err?.message?.includes('permissions policy') || err?.message?.includes('disallowed'))) {
        fileInputRef.current?.click();
      } else {
        console.warn('Screen capture not completed or cancelled:', err?.message || err);
      }
      return null;
    }
  };

  const processAndCompressImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const MAX_DIMENSION = 1600;

          if (width > height) {
            if (width > MAX_DIMENSION) {
              height *= MAX_DIMENSION / width;
              width = MAX_DIMENSION;
            }
          } else {
            if (height > MAX_DIMENSION) {
              width *= MAX_DIMENSION / height;
              height = MAX_DIMENSION;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            setAttachedImage(dataUrl);
            playSnapSound(soundEnabled);
          }
        };
        img.src = event.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processAndCompressImage(file);
    }
    // Clear input so same file can be selected again
    if (e.target) e.target.value = '';
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    let handled = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        handled = true;
        const file = items[i].getAsFile();
        if (file) {
          processAndCompressImage(file);
        }
      }
    }
    if (handled) {
      e.preventDefault();
    }
  };

  // A quick question (a chip): its label is the question, and the id tells the server what it asks for.
  const handleSubmit = async (e?: React.FormEvent, overrideText?: string, overrideImage?: string, quick?: QuickId, noChat?: boolean) => {
    if (e) e.preventDefault();
    // The controller's A on a button never asks (utils/padClick; owner, Nov 23 2026: only the quick menu asks).
    if (isLoading || padClicking()) return;
    if (mode !== 'ask') setMode('ask'); // show the answer

    // In electron, we auto-capture if no image is attached
    const isElectron = !!(typeof window !== 'undefined' && (window as any).electronAPI);
    let finalImage = overrideImage !== undefined ? overrideImage : attachedImage;
    let finalQuestion = overrideText !== undefined ? overrideText : getInputQuestion().trim();
    
    // We only block submission if it's empty AND we can't auto-capture
    if (!finalQuestion && !finalImage && !isElectron) return;

    if (isElectron && !finalImage) {
      setIsCapturingScreen(true);
      playSnapSound(soundEnabled);
      try {
        const screenshotPromise = (window as any).electronAPI.takeScreenshot();
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
        const dataUrl = await Promise.race([screenshotPromise, timeoutPromise]);
        if (dataUrl) {
          finalImage = dataUrl;
        }
      } catch (err) {
        console.error("Auto-screenshot failed", err);
      } finally {
        setIsCapturingScreen(false);
      }
    } else if (!finalImage) {
       playSnapSound(soundEnabled);
    } else {
       playSnapSound(soundEnabled); // Play snap even if they pasted
    }

    // Default question if they submitted an image without any text
    if (!finalQuestion && finalImage) {
      finalQuestion = t('chat.defaultShotQ');
    } else if (!finalQuestion) {
      finalQuestion = t('chat.defaultQ');
    }

    setInputQuestion('');
    setAttachedImage(null);
    attachedImageRef.current = null;

    setModelNote('');
    await onSendMessage(finalQuestion, finalImage || undefined, undefined, preferredModel, quick, noChat ? { noChat: true } : undefined);
    playChimeSound(soundEnabled);
  };
  useEffect(() => {
    if (isLoading || !pendingDeeperRef.current) return;
    const q = pendingDeeperRef.current;
    pendingDeeperRef.current = '';
    void handleSubmit(undefined, q, undefined, undefined, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  /** A 👍 / 👎 (or 'none': taken back) on an answer, with what it was about, for the Quality numbers. */
  /** Visual answers: played, opened (counted for /stats) or "Not right" (that visual isn't picked for this question again). */
  const sendVisualEvent = async (type: VisualEvent | 'drawnWrong', ref?: string) => {
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
      await fetch(`${getApiBaseUrl()}/api/visual/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ type, ...(ref ? { ref } : {}) }),
      });
    } catch {
      /* counting only */
    }
  };

  const sendVote = async (msg: ChatMessage, vote: 'up' | 'down' | 'none', reason?: string) => {
    try {
      const msgs = activeTab?.messages ?? [];
      const idx = msgs.findIndex((m) => m.id === msg.id);
      let question = '';
      for (let j = idx - 1; j >= 0; j--) if (msgs[j].role === 'user') { question = msgs[j].text; break; }
      const token = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null;
      await fetch(`${getApiBaseUrl()}/api/answer-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          messageId: msg.id, vote, ...(reason ? { reason } : {}), qtype: msg.qtype, model: msg.modelUsed,
          game: activeTab?.activeSteamGame?.name || activeGame?.name || activeTab?.name || '',
          markers: !!(markersOn && msg.points && msg.points.length), question, answer: msg.text,
          client: isDesktopApp ? 'desktop' : 'web', appVersion: BUILD.version,
          ...(msg.kind ? { kind: msg.kind } : {}),
          // The saved visual the answer showed: the vote raises or lowers it for its subject (living database step 2).
          ...(msg.visualRef ? { visualRef: msg.visualRef } : {}),
        }),
      });
    } catch {
      /* a vote that didn't send is just not counted */
    }
  };

  const handleCopyMessage = (msgId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedMessageId(msgId);
    playBlipSound(soundEnabled);
    setTimeout(() => setCopiedMessageId(null), 2000);
  };

  const handleSaveToNotes = (msgId: string, text: string) => {
    playBlipSound(soundEnabled);
    onAppendToNotes(text);
    setSavedNoteMessageId(msgId);
    setTimeout(() => setSavedNoteMessageId(null), 2000);
  };

  // Controller mode's Actions menu (ControllerLayer): the answer's ⋯ menu items without opening the menu.
  const answerActionRef = useRef<(id: string, action: string) => void>(() => {});
  answerActionRef.current = (id, action) => {
    const idx = activeTab.messages.findIndex((m) => m.id === id);
    const msg = activeTab.messages[idx];
    if (!msg) return;
    if (action === 'copy') handleCopyMessage(id, msg.text);
    else if (action === 'save') handleSaveToNotes(id, msg.text);
    else if (action === 'report') {
      let question = '';
      for (let j = idx - 1; j >= 0; j--) if (activeTab.messages[j].role === 'user') { question = activeTab.messages[j].text; break; }
      setReportTarget({
        messageId: msg.id, answer: msg.text, question,
        game: activeTab.activeSteamGame?.name || activeGame?.name || activeTab.name,
        place: msg.placeChosen || msg.place?.name || activeTab.place?.name,
        model: msg.modelUsed,
      });
    }
  };
  useEffect(() => {
    const on = (e: Event) => {
      const d = ((e as CustomEvent).detail || {}) as { id?: string; action?: string };
      answerActionRef.current(String(d.id || ''), String(d.action || ''));
    };
    window.addEventListener('qc-answer-action', on);
    return () => window.removeEventListener('qc-answer-action', on);
  }, []);

  const stopAllAudio = () => {
    // 1. Abort any in-flight TTS generation network request
    if (ttsAbortControllerRef.current) {
      ttsAbortControllerRef.current.abort();
      ttsAbortControllerRef.current = null;
    }
    // 2. Stop the spoken answer (everything scheduled, and what's still coming)
    ttsPlayerRef.current?.stop();
    ttsPlayerRef.current = null;
    // 4. Cancel any native browser speech synthesis queue
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingAudioId(null);
    setAudioLoadingId(null);
  };

  // A new spoken answer: its pieces go into one player, which ends the "playing" state when the last has played.
  // tap: a face speaks it (Quick over the game, Dec 7 2026; utils/quickFace.ts).
  const startTtsPlayer = (msgId: string, tap?: VoiceTap): TtsPlayer => {
    ttsPlayerRef.current?.stop();
    const player = new TtsPlayer(() => {
      if (ttsPlayerRef.current === player) {
        ttsPlayerRef.current = null;
        setPlayingAudioId(null);
        setAudioLoadingId(null);
      }
    }, undefined, tap);
    ttsPlayerRef.current = player;
    setPlayingAudioId(msgId);
    return player;
  };

  // voiceOf: a Talk reply's own voice (Talk's voice, or Immersive's narrator) instead of Read aloud's.
  // face: a Quick reply over the game, spoken by the face in the orb when one is picked (Dec 7 2026, owner-only test):
  // a realistic face's own voice and accent (/api/tts style 'face'), whatever Talk's voice is.
  const handlePlayTTS = async (msgId: string, text: string, voiceOf?: { voice?: string; immersive?: boolean; face?: boolean }) => {
    const faceId = voiceOf?.face ? quickFace.realFace() : '';
    const faceOn = !!voiceOf?.face && quickFace.on();
    const ttsVoice = faceId ? 'puck' : voiceOf?.voice || ttsVoiceSetting;
    const immersive = voiceOf ? !!voiceOf.immersive : fullNarrator;
    const narrationGame = gameLabel || activeTab?.name || '';
    text = spokenAnswer(text);
    if (!text) return;
    const faceTap = () => (faceOn ? quickFace.tap() : undefined);
    playBlipSound(soundEnabled);

    // If currently playing or loading this exact message, immediately STOP
    if (playingAudioId === msgId) {
      stopAllAudio();
      return;
    }

    // Stop any existing audio before starting new playback
    stopAllAudio();

    const cacheKey = JSON.stringify([faceId, immersive, immersive ? narrationGame : ttsVoice, text]);
    if (ttsCacheRef.current.has(cacheKey)) {
      const cached = [...ttsCacheRef.current.get(cacheKey)!];
      if (cached.length > 0) {
        setAudioLoadingId(null);
        const player = startTtsPlayer(msgId, faceTap());
        for (const src of cached) player.enqueue(src);
        player.finish();
        return;
      }
    }

    
    // Global array to prevent Chrome garbage collection of utterances
    // `failed`: a Gemini voice was picked but didn't answer; the player is told it's the built-in voice instead of
    // hearing it with no word why (owner, Nov 6 2026).
    const fallbackToBrowserTTS = (reason: string, failed = true) => {
      console.warn('[TTS] Falling back to browser native TTS:', reason);
      if (faceOn) quickFace.quiet();
      if (!('speechSynthesis' in window)) {
        setTtsStatusError({ msgId, error: t('err.voice') });
        setPlayingAudioId(null);
        setAudioLoadingId(null);
        return;
      }
      setTtsStatusError(failed ? { msgId, error: t('err.voiceFallback') } : null);
      setAudioLoadingId(null);
      
      window.speechSynthesis.cancel();
      
      const sentences = speechChunks(text).flatMap(chunk => chunk.split(/(?<=[.!?。！？])\s+/));

      const voiceKey = immersive ? 'device' : (ttsVoice || 'puck').toLowerCase();
      
      let utterancesFinished = 0;
      
      // We must store utterances globally to prevent garbage collection stopping playback mid-way
      (window as any)._ttsUtterances = []; 
      
      if (sentences.length === 0) {
        setPlayingAudioId(null);
        return;
      }
      
      sentences.forEach((sentence, index) => {
        if (!sentence) {
          utterancesFinished++;
          if (utterancesFinished === sentences.length) setPlayingAudioId(null);
          return;
        }
        
        const utterance = new SpeechSynthesisUtterance(sentence);
        (window as any)._ttsUtterances.push(utterance);
        
        if (voiceKey === 'device') utterance.pitch = 1;
        else if (['puck', 'charon', 'fenrir'].includes(voiceKey)) {
          utterance.pitch = 0.8;
        } else {
          utterance.pitch = 1.2;
        }
        
        utterance.onend = () => {
          utterancesFinished++;
          if (utterancesFinished === sentences.length) {
            setPlayingAudioId(null);
            (window as any)._ttsUtterances = []; // Clean up
          }
        };
        
        utterance.onerror = () => {
          utterancesFinished++;
          if (utterancesFinished === sentences.length) {
            setPlayingAudioId(null);
            (window as any)._ttsUtterances = [];
          }
        };
        
        window.speechSynthesis.speak(utterance);
      });
    };

    // The device's built-in voice (the default, and free): no server call.
    if ((ttsVoice || '').toLowerCase() === 'device' && !immersive) {
      setPlayingAudioId(msgId);
      fallbackToBrowserTTS('built-in voice selected', false);
      return;
    }

    const abortController = new AbortController();
    ttsAbortControllerRef.current = abortController;

    try {
      setPlayingAudioId(msgId);
      setAudioLoadingId(msgId);
      
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;

      const targetBaseUrl = getApiBaseUrl();
      console.log(`[TTS] Requesting voice "${ttsVoice || 'puck'}" from endpoint: ${targetBaseUrl || '(relative)'}/api/tts`);

      // Call server TTS endpoint with stream: true for fast first-chunk playback
      const res = await fetch(`${targetBaseUrl}/api/tts`, {
        method: 'POST',
        signal: abortController.signal,
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/x-ndjson, application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        // Immersive mode (Nov 20 2026): the same voice, read in character as a storyteller from the game's world.
        body: JSON.stringify({ text, voice: immersive ? 'puck' : ttsVoice || 'puck', stream: true, ...(faceId ? { style: 'face', face: faceId } : immersive ? { style: 'immersive', game: narrationGame } : {}) }),
      });

      if (abortController.signal.aborted) return;

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';

        // If streaming NDJSON (progressive chunks)
        if (contentType.includes('application/x-ndjson') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const collectedChunks: string[] = [];
          let expectedChunks = 0;
          let firstChunkPlayed = false;
          let player: TtsPlayer | null = null;

          while (true) {
            const { value, done } = await reader.read();
            if (abortController.signal.aborted) break;

            if (value) {
              buffer += decoder.decode(value, { stream: !done });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                try {
                  const chunkData = JSON.parse(trimmed);
                  if (chunkData.audioBase64) {
                    const mime = chunkData.mimeType || 'audio/wav';
                    const audioSrc = `data:${mime};base64,${chunkData.audioBase64}`;
                    expectedChunks = Number(chunkData.totalChunks);
                    collectedChunks.push(audioSrc);

                    // Each piece is decoded now and scheduled to start the moment the one before it ends.
                    if (!firstChunkPlayed) {
                      firstChunkPlayed = true;
                      setAudioLoadingId(null);
                      setTtsStatusError(null);
                      player = startTtsPlayer(msgId, faceTap());
                    }
                    player?.enqueue(audioSrc);
                  }
                } catch (e) {
                  // Ignore JSON parse errors for incomplete chunks
                }
              }
            }

            if (done) break;
          }

          // A stopped or incomplete reading should never replace the full answer on replay.
          if (!abortController.signal.aborted && expectedChunks > 0 && collectedChunks.length === expectedChunks) {
            ttsCacheRef.current.set(cacheKey, collectedChunks);
          }
          // Stopped midway: the player is already gone; otherwise it ends after the last piece.
          if (abortController.signal.aborted) return;
          if (firstChunkPlayed) { player?.finish(); return; }
          fallbackToBrowserTTS('TTS Rate limit exceeded (100 requests/day for gemini-3.1-flash-tts). Using local fallback.'); return;
        } else if (contentType.includes('application/json')) {
          // Standard JSON payload fallback
          const data = await res.json();
          if (abortController.signal.aborted) return;

          if (data.audioBase64) {
            setAudioLoadingId(null);
            setTtsStatusError(null);
            const mime = data.mimeType || 'audio/wav';
            const audioSrc = `data:${mime};base64,${data.audioBase64}`;
            ttsCacheRef.current.set(cacheKey, [audioSrc]);
            const player = startTtsPlayer(msgId, faceTap());
            player.enqueue(audioSrc);
            player.finish();
            return;
          }
        }
      }

      // If server returned non-200 OK
      let errMsg = `Server HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        errMsg = errJson.error || errMsg;
      } catch (e) {
        // non-JSON
      }

      const helpfulError = res.status === 404
        ? `Cloud Backend not found at ${targetBaseUrl || window.location.origin}. Please ensure your AI Studio app is published.`
        : res.status === 401
        ? `Authentication required for Gemini Voice. Please sign in or reconnect to your cloud server.`
        : `Gemini Voice generation error: ${errMsg}`;

      fallbackToBrowserTTS(helpfulError);

    } catch (err: any) {
      if (err?.name === 'AbortError') {
        // User deliberately stopped playback
        return;
      }
      const networkHelp = `Cannot connect to server at ${getApiBaseUrl() || window.location.origin}.`;
      fallbackToBrowserTTS(networkHelp);
    }
  };

  const askQuick = (id: QuickId, image?: string) => {
    playBlipSound(soundEnabled);
    handleSubmit(undefined, t(quickLabelKey(id)), image, id);
  };

  // Immersive mode: a hold-to-talk question's answer is read aloud as soon as it arrives.
  useEffect(() => {
    if (isLoading || !readAloudPendingRef.current) return;
    const msgs = activeTab?.messages ?? [];
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'assistant') return;
    // Its pop-up summary is still being made (a second or two): wait for it.
    if (last.summaryPending) return;
    readAloudPendingRef.current = false;
    // An answer with a pop-up summary: the card reads the summary instead (or nothing, when it's muted). On the desktop
    // the card reads every new answer (owner, Nov 20 2026: its summary, else the answer's start), so not here too.
    if (last.summary || (window as any).electronAPI?.answerArrived) return;
    void handlePlayTTS(last.id, last.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, activeTab?.messages?.length, activeTab?.messages?.[activeTab.messages.length - 1]?.summaryPending]);

  // The pop-up's summary read aloud (Nov 19 2026; electron/answerCard.cjs asks, unless it's muted), in the player's
  // voice; the card waits while it's read. null: stop reading it (the card closed or was muted).
  const cardAudioId = useRef<string | null>(null);
  const playTtsRef = useRef(handlePlayTTS);
  playTtsRef.current = handlePlayTTS;
  const stopAudioRef = useRef(stopAllAudio);
  stopAudioRef.current = stopAllAudio;
  useEffect(() => {
    (window as any).electronAPI?.onCardSpeak?.((s: { id: string; text: string } | null) => {
      if (!s) {
        if (cardAudioId.current) stopAudioRef.current();
        return;
      }
      if (!s.text.trim()) return;
      cardAudioId.current = `card:${s.id}`;
      stopAudioRef.current();
      const talkReply = /^k\d+-a$/.test(s.id);
      // "Previously on…" (App.tsx, Dec 5 2026): the story is written in the game's narrator voice, so it's read in it.
      const storyRecap = /^prev-/.test(s.id);
      void playTtsRef.current(cardAudioId.current, s.text, talkReply ? { ...talkPrefsRef.current, face: true } : storyRecap ? { immersive: true } : undefined);
    });
  }, []);
  const cardSpeakingRef = useRef(false);
  useEffect(() => {
    const on = !!cardAudioId.current && playingAudioId === cardAudioId.current;
    if (on === cardSpeakingRef.current) return;
    cardSpeakingRef.current = on;
    (window as any).electronAPI?.cardSpeaking?.(on);
    if (!on) cardAudioId.current = null;
  }, [playingAudioId]);
  // The levels to the orb (see micLevelRef): the microphone while Talk listens, else the voice reading the card.
  const talkListeningNow = isRecording && !!micLevelRef.current;
  const cardReadingNow = !!cardAudioId.current && playingAudioId === cardAudioId.current;
  useEffect(() => {
    const api = (window as any).electronAPI;
    if (!api?.orbLevel || (!talkListeningNow && !cardReadingNow)) return;
    const iv = window.setInterval(() => {
      let v = 0;
      if (micLevelRef.current) v = micLevelRef.current();
      else if (ttsPlayerRef.current) v = ttsPlayerRef.current.level();
      // The device's own voice can't be measured: a gentle syllable-like flutter while it speaks.
      else if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking) v = 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 95));
      api.orbLevel(v);
    }, 50);
    return () => { window.clearInterval(iv); api.orbLevel(0); };
  }, [talkListeningNow, cardReadingNow]);
  const lastAssistantId = (() => {
    const msgs = activeTab?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'assistant') return msgs[i].id;
    return null;
  })();
  const isDesktopApp = typeof window !== 'undefined' && !!(window as any).electronAPI;
  const historyRows = activeTab?.messages ?? [];
  const paged = isDesktopApp && !isCompanion() && historyRows.length > 2 && !firstAsk;
  const page = paged ? chatPage(historyRows, selected?.turn === turnKey ? selected.id : undefined)
    : { start: 0, end: historyRows.length };
  const atLatest = page.end === historyRows.length;
  const showPage = (index: number) => {
    scrollTarget.current = '';
    selectPage({turn: turnKey, id: historyRows[index].id});
    requestAnimationFrame(() => {
      const list = chatContainerRef.current;
      if (!list) return;
      const stop = list.querySelector<HTMLElement>('[data-pad-stop="answer"]');
      if (stop) window.dispatchEvent(new CustomEvent('qc-pad-focus', {detail: {el: stop}}));
      list.scrollTop = 0;
    });
  };
  const gameLabel = displayGameName(activeGame?.name || activeTab?.activeSteamGame?.name);

  submitRef.current = () => {
    void handleSubmit();
  };

  const askForm = (
      <form data-folio-compose=""
        onSubmit={handleSubmit}
        className="p-3 sm:p-4 bg-[#0a0b10]/90 border-t border-white/[0.08] backdrop-blur-2xl"
      >
        {/* Suggestions, one set at a time on one line: the starter questions in an empty conversation, the follow-ups
            after an answer ("Show me where on screen" only with markers on and an answer about a screenshot: the web
            app sends that screenshot again, the desktop app takes a fresh one). The rest are under "More". */}
        {(() => {
          const msgs = activeTab?.messages ?? [];
          const asked = !isLoading&&completedAnswer(msgs.at(-1))&&!newInstallment;
          let shot: string | undefined;
          if (asked) {
            const last = msgs.map((m) => m.id).lastIndexOf(lastAssistantId ?? '');
            for (let i = last - 1; i >= 0; i--) if (msgs[i].role === 'user') { shot = msgs[i].imageUrl; break; }
          }
          const lastAnswer = lastAssistantId ? msgs.find((m) => m.id === lastAssistantId) : undefined;
          const chips = quickChips({ asked: asked && !!lastAssistantId, combat: !!lastAnswer?.combat, canShowWhere: !!shot && !getShot(lastAssistantId||'') });
          const { shown, extra } = firstAsk ? { shown: [], extra: [...chips.shown, ...chips.extra] } : chips;
          const ask = (id: QuickId) => {
            setShowMoreQuick(false);
            askQuick(id, id === 'where' && !isDesktopApp ? shot : undefined);
          };
          return (
            <div className="relative mb-2 flex items-center gap-1.5">
              {installment?<button type="button" className="truncate max-w-[36%] text-xs text-violet-300" onClick={changeInstallment}>{installment} ×</button>
                :pickInstallment&&<button type="button" className="shrink-0 text-xs text-violet-300" onClick={pickInstallment}>{focusText(uiLocale).game}</button>}
              {firstAsk && <button type="button" data-pad-stop="quick" className="rounded-full cursor-pointer mr-auto" onClick={() => setShowTour(true)}>{t('tour.title')}</button>}
              {!firstAsk && <div role="group" aria-label={t('quick.label')} className="min-w-0 flex flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {shown.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-pad-stop="quick"
                    disabled={isLoading}
                    onClick={() => ask(id)}
                    className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11.5px] font-medium text-zinc-300 hover:text-white hover:border-[var(--accent-border)] hover:bg-[var(--accent-dim)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
                  >
                    {t(quickLabelKey(id))}
                  </button>
                ))}
              </div>}
              <button
                ref={moreQuickBtnRef}
                type="button"
                data-pad-stop="quick"
                aria-haspopup="menu"
                aria-expanded={showMoreQuick}
                disabled={isLoading}
                onClick={() => {
                  playBlipSound(soundEnabled);
                  setShowMoreQuick((v) => !v);
                }}
                className="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-full border border-[var(--accent-border)] text-[11.5px] font-semibold text-[var(--accent-color)] hover:bg-[var(--accent-dim)] transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-50 disabled:cursor-default"
              >
                {t('quick.more')}
                <ChevronDown className={`w-3 h-3 transition-transform ${showMoreQuick ? '' : 'rotate-180'}`} />
              </button>
              {showMoreQuick && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowMoreQuick(false)} aria-hidden="true" />
                  <div
                    ref={moreQuickRef}
                    role="menu"
                    aria-label={t('quick.label')}
                    onKeyDown={(e) => {
                      const items = Array.from(moreQuickRef.current?.querySelectorAll<HTMLElement>('button') || []);
                      const i = items.indexOf(document.activeElement as HTMLElement);
                      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
                      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
                      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setShowMoreQuick(false); moreQuickBtnRef.current?.focus(); }
                    }}
                    className="absolute right-0 bottom-full mb-1.5 z-50 w-max max-w-[min(20rem,calc(100vw-2rem))] py-1.5 rounded-xl bg-[#161620] border border-white/15 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
                  >
                    {extra.map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="menuitem"
                        onClick={() => ask(id)}
                        className="w-full px-3 py-1.5 text-left text-[12.5px] text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer"
                      >
                        {t(quickLabelKey(id))}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })()}
        {bal.pro + bal.fast === 0 && bal.resetAt ? <NextQuestionsLine resetAt={bal.resetAt} /> : null}
        <div className={`relative flex items-center rounded-2xl bg-[#13141d] border border-white/15 focus-within:border-[var(--accent-color)] focus-within:shadow-[0_0_20px_var(--accent-glow)] transition-all shadow-lg`}>
          <AskTextarea
            ref={askRef}
            takeInitial={takeInitialText}
            onHasTextChange={setHasText}
            onEnter={() => submitRef.current()}
            onPaste={handleTextareaPaste}
            placeholder={
              isRecording 
                ? t('chat.listening') 
                : attachedImage 
                  ? t('chat.askShot') 
                  : gameLabel
                    ? t('chat.askGame', { game: gameLabel })
                    : t('chat.ask')
            }
            rows={1}
            className="flex-1 bg-transparent text-white outline-none resize-none max-h-48 min-h-[72px] py-4 pl-4 pr-4 sm:pr-4 pb-14"
          />

          {/* How Full answers sound (owner, Dec 8 2026: "on full I don't think you can choose your own voice"): the same
              chip as Quick's, with its own choice, each voice with a sample to hear. */}
          {onFullVoice && (
            <div data-qc-ask-tools="" data-qc-full-voice="" className="absolute left-2.5 bottom-3 max-w-[45%]">
              <VoiceChip
                immersive={fullNarrator}
                voice={ttsVoiceSetting || 'device'}
                voices={TALK_VOICES.map((v) => ({ id: v.id, name: v.name || t('talk.voiceDevice'), note: v.label ? t(v.label) : '' }))}
                labels={{ narrator: t('set.answerStyle.immersive'), narratorNote: t('talk.narrator') + ' · ' + t('talk.narratorNote'), voices: t('talk.voices'), title: t('chat.voiceChip'), hear: t('talk.hear'), stopHearing: t('talk.stopHearing') }}
                onSample={(p, onEnd) => {
                  stopAllAudio();
                  return playVoiceSample({
                    voice: p.voice || ttsVoiceSetting || 'device',
                    narrator: p.immersive,
                    game: gameLabel || activeTab?.name || '',
                    apiBase: getApiBaseUrl(),
                    token: async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null),
                    onEnd,
                  });
                }}
                onPick={(p) => {
                  playBlipSound(soundEnabled);
                  stopVoiceSample();
                  stopAllAudio();
                  onFullVoice(p);
                }}
              />
            </div>
          )}

          {/* Action Buttons inside Input Bar (hidden in controller mode: X speaks, Y asks a quick question, A types) */}
          <div data-qc-ask-tools="" className="absolute flex items-center gap-1.5 right-2.5 bottom-2.5">

            {/* Hidden file input for manual upload */}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileUpload}
            />

            {/* Hidden file input for mobile camera capture */}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              ref={cameraInputRef}
              onChange={handleFileUpload}
            />

            {/* Attach Screenshot / Game Screen (not in the companion app: the game isn't on this screen) */}
            {!isCompanion() && <button
              type="button"
              onClick={() => {
                playBlipSound(soundEnabled);
                captureGameScreen();
              }}
              disabled={isLoading || isCapturingScreen}
              aria-label={t('chat.attachShot')}
              title={
                typeof window !== 'undefined' && (window as any).electronAPI
                  ? t('chat.snapTitle')
                  : t('chat.attachTitle')
              }
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isCapturingScreen
                  ? 'bg-[var(--accent-dim)] text-[var(--accent-color)] border border-[var(--accent-border)] animate-pulse shadow-[0_0_12px_var(--accent-glow)]'
                  : attachedImage
                    ? 'text-[var(--accent-color)] bg-[var(--accent-dim)]'
                    : 'text-zinc-400 hover:text-[var(--accent-color)] hover:bg-white/10'
              }`}
            >
              {isCapturingScreen ? (
                <div className="w-4 h-4 border-2 border-[var(--accent-color)] border-t-transparent rounded-full animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </button>}

            {/* Push to Talk / Voice Dictation */}
            <button
              type="button"
              onClick={toggleVoiceRecording}
              title={isRecording ? t('chat.stopVoice') : t('chat.voice')}
              data-playing-mic={isRecording ? "listening" : "idle"}
              aria-label={isRecording ? t('chat.stopVoice') : t('chat.voice')}
              className={`relative p-2 rounded-xl transition-all cursor-pointer ${
                isRecording
                  ? 'bg-red-500/25 text-red-300 border border-red-500/40 animate-pulse shadow-[0_0_14px_rgba(239,68,68,0.5)]'
                  : 'text-zinc-400 hover:text-[var(--accent-color)] hover:bg-white/10'
              }`}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {notHeard && !isRecording && (
                <span role="status" className="absolute bottom-full right-0 mb-2 w-max max-w-[16rem] rounded-lg bg-zinc-900/95 border border-white/10 px-2.5 py-1.5 text-[11px] leading-snug text-left text-zinc-200 shadow-lg pointer-events-none">
                  {t('talk.notHeard')}
                </span>
              )}
            </button>

            {/* Pro / Fast: in the top bar, or here when there's none */}
            {(() => {
              const toggle = <AnswerMeter balances={bal} quota={quota} guest={isGuest} onSignIn={onSignIn} />;
              return modelSlot ? createPortal(toggle, modelSlot) : toggle;
            })()}

            {/* Submit Send Button (follows whether the box has text without re-rendering the conversation) */}
            <HasTextGate ref={hasTextRef}>{(hasText) => (
            <button
              type="submit"
              data-qc-send=""
              aria-label={t('chat.send')}
              disabled={
                (!hasText && !attachedImage && !(typeof window !== 'undefined' && (window as any).electronAPI)) ||
                isLoading ||
                isCapturingScreen
              }
              title={
                isCapturingScreen
                  ? t('chat.snapping')
                  : !hasText && !attachedImage && typeof window !== 'undefined' && (window as any).electronAPI
                    ? t('chat.snapSend')
                    : t('chat.send')
              }
              className="qc-px-bevel p-2.5 rounded-xl bg-[var(--accent-color)] text-black font-bold disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-90 hover:scale-105 active:scale-95 transition-all cursor-pointer shadow-[0_0_12px_var(--accent-glow)] flex items-center justify-center"
            >
              {isCapturingScreen ? (
                <Camera className="w-4 h-4 animate-pulse text-black" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
            )}</HasTextGate>
          </div>
        </div>
        {(() => {
          // (No "Ctrl + V" hint on a phone or tablet, which has no keyboard shortcut to paste with: Nov 24 2026.)
          const touchOnly = !isDesktopApp && typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
          const note = modelNote || (firstRunHint && !isCompanion() && !touchOnly ? (isDesktopApp ? t('chat.hintDesktop') : t('chat.hintWeb')) : '');
          return (
            <div role="status" aria-live="polite" {...(!modelNote ? { 'data-qc-keyhints': '' } : {})} className={`${note ? 'mt-2' : ''} text-center text-[12px] ${modelNote ? 'text-[var(--accent-color)]' : 'text-zinc-400'}`}>
              {note}
            </div>
          );
        })()}
      </form>
  );

  // Live asked for from anywhere (Dec 3 2026: the quick menu, the orb's menu, the title bar): the Talk tab, where Live
  // runs (TalkView takes the request).
  useEffect(() => {
    if (!onTalkAsk) return;
    const toTalk = () => setMode('talk');
    window.addEventListener('qc-live-request', toTalk);
    return () => window.removeEventListener('qc-live-request', toTalk);
  }, [!!onTalkAsk]);

  return (
    <div className="folio-chat flex-1 flex flex-col h-full overflow-hidden bg-gradient-to-b from-[#0d0e14] via-[#090a0f] to-[#07070b] relative crt-grid">
      {/* (Find an answer is in the top bar's ⋯ menu and on Ctrl+F when the switch is up there: no room for its icon.) */}
      {activeTab && viewSlot && createPortal(
        <div role="tablist" data-qc-tabs="" aria-label={t('main.modeLabel')} title={t('main.modeHint')} className="qc-viewseg flex items-center p-[3px] rounded-lg bg-white/[0.05] border border-white/[0.08]">
          {(onTalkAsk && !ONE_TAB ? (['ask', 'talk', 'guide'] as const) : (['ask', 'guide'] as const)).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`h-[26px] px-2 rounded-md text-[12.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white ${
                mode === m ? 'bg-[var(--accent-dim)] text-white shadow-[inset_0_0_0_1px_var(--accent-border)]' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {folio && <ModeGlyph tab={m}/>}
              {t(m === 'ask' ? (ONE_TAB ? 'main.one' : 'main.ask') : m === 'talk' ? 'main.talk' : 'main.guide')}
            </button>
          ))}
        </div>,
        viewSlot,
      )}
      {activeTab && !viewSlot && (
        <div className="folio-nav flex-shrink-0 h-10 flex items-stretch min-w-0 border-b border-white/[0.08] bg-black/15">
          {/* Ask | Guide, the full width (owner, Nov 5 2026) */}
          <div role="tablist" data-qc-tabs="" aria-label={t('main.modeLabel')} className="flex-1 min-w-0 flex items-stretch" title={t('main.modeHint')}>
            {(onTalkAsk && !ONE_TAB ? (['ask', 'talk', 'guide'] as const) : (['ask', 'guide'] as const)).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`flex-1 -mb-px border-b-2 text-[13.5px] font-semibold transition-colors cursor-pointer outline-none focus-visible:bg-white/[0.06] ${
                  mode === m ? 'text-white border-[var(--accent-color)]' : 'text-zinc-400 hover:text-zinc-200 border-transparent'
                }`}
              >
                {folio&&<ModeGlyph tab={m}/>}{t(m === 'ask' ? (ONE_TAB ? 'main.one' : 'main.ask') : m === 'talk' ? 'main.talk' : 'main.guide')}
              </button>
            ))}
          </div>
          {/* (The "⚠ N missable" chip that sat here was removed: owner, Nov 15 2026, the app shouldn't be overfocused on
              missables; they show as badges in the quest log's Worth getting here and in its Watch out warning.) */}
          {onOpenSearch && (
            <button type="button" onClick={onOpenSearch} data-qc-open-search="" title={t('search.open')} aria-label={t('search.open')} aria-expanded={!!searchPanel}
              className={`flex-shrink-0 w-10 flex items-center justify-center border-l border-white/[0.08] transition-colors cursor-pointer outline-none focus-visible:bg-white/[0.06] ${searchPanel ? 'text-[var(--accent-color)]' : 'text-zinc-400 hover:text-white'}`}>
              <Search className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
      {activeTab && searchPanel}
      {/* What the mode gives, in one line (owner, Dec 7 2026: "The two modes need to be very clearly described to the
          player"; Talk became Quick and Ask became Full). */}
      {activeTab && !ONE_TAB && (mode === 'talk' || mode === 'ask') && (
        <div data-qc-mode-line={mode} className="flex-shrink-0 flex items-start gap-2 px-3.5 py-1.5 border-b border-white/[0.06] bg-white/[0.02] text-[11.5px] leading-snug">
          <span className={`mt-[5px] w-1.5 h-1.5 rounded-full flex-shrink-0 ${mode === 'talk' ? 'bg-teal-300' : 'bg-[var(--accent-color)]'}`} />
          <span className="min-w-0 text-zinc-400">
            <b className="font-semibold text-zinc-100">{t(mode === 'talk' ? 'main.talk' : 'main.ask')}:</b> {t(mode === 'talk' ? 'mode.quickLine' : 'mode.fullLine')}
          </span>
        </div>
      )}

      {activeTab && showTour && <Walkthrough isDesktop={isDesktopApp} screenshotKeys={screenshotKeys} hideKeys={hideKeys} tickKeys={tickKeys} nextKeys={nextKeys} onDone={() => setShowTour(false)} />}

      {activeTab && guideLoaded && (
        <div className={mode === 'guide' ? 'flex-1 flex flex-col min-h-0' : 'hidden'}>
          {/* The Guides tab: our guide (📖) first, then web tabs (owner, Nov 17 2026). */}
          <GuidesBrowser
            active={mode === 'guide'}
            game={activeTab.activeSteamGame?.name || activeGame?.name || activeTab.name || ''}
            steamAppId={Number(activeTab.activeSteamGame?.appId || activeGame?.appId) || 0}
            home={
          <QcGuidesView
            gameName={activeTab.activeSteamGame?.name || activeGame?.name || activeTab.name}
            gameAppId={Number(activeTab.activeSteamGame?.appId || activeGame?.appId) || 0}
            altName={activeTab.name}
            chosenKey={activeTab.guideKey}
            place={activeTab.place?.name || undefined}
            openRequest={guideOpenReq}
            achievements={activeGame?.achievements}
            onAsk={(q) => {
              setMode('ask');
              handleSubmit(undefined, q);
            }}
          />
            }
          />
        </div>
      )}

      {activeTab && mode === 'talk' && onTalkAsk && onTalkAdd && (
        <TalkView
          tab={activeTab}
          gameLabel={gameLabel}
          ttsVoice={talkVoice || ttsVoice}
          immersive={talkImmersive}
          narrator={talkNarrator}
          handsFreeOn={talkRelisten}
          onSettings={(p) => onTalkSettings?.(p)}
          micDeviceId={micDeviceId}
          soundEnabled={soundEnabled}
          onAsk={onTalkAsk}
          onAdd={onTalkAdd}
          onClear={() => onTalkClear?.(activeTab.id)}
          onGoDeeper={(q) => {
            if (!q) return;
            setMode('ask');
            void handleSubmit(undefined, q);
          }}
        />
      )}

      {paged && mode === 'ask' && !isLoading && (
        <div className="flex shrink-0 items-center gap-4 px-5 py-1 text-xs text-zinc-300 border-b border-white/10">
          {page.start > 0 && <button type="button" data-pad-stop="history" className="py-1 hover:text-white"
            onClick={() => showPage(page.start - 1)}>← {t('chat.older')}</button>}
          {!atLatest && <button type="button" data-pad-stop="history" className="py-1 hover:text-white"
            onClick={() => showPage(page.end)}>{t('chat.newer')} →</button>}
          {!atLatest && page.end < chatPage(historyRows).start && <button type="button" data-pad-stop="history"
            className="ml-auto py-1 text-[var(--accent-color)]" onClick={() => showPage(historyRows.length - 1)}>{t('chat.latest')}</button>}
        </div>
      )}
      {/* Messages List Area */}
      <div 
        ref={chatContainerRef}
        data-qc-scroll
        className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 ${activeTab && mode !== 'ask' ? 'hidden' : ''}`}
      >
        {firstAsk && activeTab ? (
          <FirstAsk key={activeTab.id} name={activeTab.activeSteamGame?.name || activeTab.name}
            appId={Number(activeTab.activeSteamGame?.appId) || 0}
            keys={screenshotKeys} busy={blockedStarter === activeTab.id} choose={chooseStarter} />
        ) : (!activeTab?.messages || activeTab.messages.length === 0) ? (
          <div className="folio-empty h-full flex flex-col items-center justify-center text-center p-4 sm:p-8 max-w-2xl mx-auto select-none my-auto">
            {/* Illuminated Center Crest */}
            <div className="relative mb-5 group">
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[var(--accent-dim)] to-black/60 border border-[var(--accent-border)] flex items-center justify-center shadow-[0_0_30px_var(--accent-glow)]">
                <QuestLogo size={48} className="animate-pulse" />
              </div>
              <div className="absolute -inset-1 rounded-2xl bg-[var(--accent-color)] opacity-20 blur-lg -z-10 group-hover:opacity-40 transition-opacity" />
            </div>

            <div className="space-y-2 mb-6">
              <h2 className="font-fantasy font-bold text-2xl sm:text-3xl text-white tracking-wide">
                QUEST COMPENDIUM <span className="text-[var(--accent-color)]">HUD</span>
              </h2>
              {/* Full's empty screen says what Full is (owner, Dec 7 2026: Quick and Full, clearly described). */}
              <p className="text-sm sm:text-base text-white font-semibold font-sans">
                {t(ONE_TAB ? 'one.emptyGame' : 'full.emptyGame', { game: activeGame?.name || activeTab?.name || t('chat.heroGameFallback') })}
              </p>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed max-w-lg mx-auto">{t(ONE_TAB ? 'one.emptyText' : 'full.emptyText')}</p>
              {onTalkAsk && !ONE_TAB && (
                <button type="button" data-qc-try-quick="" onClick={() => setMode('talk')}
                  className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/10 text-[11.5px] text-zinc-300 hover:text-white hover:border-teal-300/50 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-300" />{t('full.orQuick')}
                </button>
              )}
            </div>

            {/* Quick Pro-Tip Bar */}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-400 font-mono">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px]">
                <Camera className="w-3 h-3 text-[var(--accent-color)]" />
                {typeof window !== 'undefined' && (window as any).electronAPI ? (
                  <span>{t('chat.heroAuto')}</span>
                ) : isPhone() ? (
                  <span>{t('chat.heroPhone')}</span>
                ) : (
                  <span>{t('chat.heroPastePre')} <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-bold text-white">Ctrl + V</kbd> {t('chat.heroPastePost')}</span>
                )}
              </span>
            </div>
          </div>
        ) : (
          activeTab.messages.slice(page.start, page.end).map((msg, offset) => {
            const msgIndex = page.start + offset;
            const isUser = msg.role === 'user';
            const isAudioPlaying = playingAudioId === msg.id;
            const isNoteSaved = savedNoteMessageId === msg.id;
            // The markers card: on the web it sits above the answer with the screenshot (there's no overlay); in the
            // desktop app it's a compact footer after the answer, since the markers are already on the game screen and
            // the numbered checkboxes live in the text.
            const markerCard = (compact: boolean) => {
              if (isUser || !markersOn || !msg.points || msg.points.length === 0) return null;
                          const shotUrl = (() => {
                              // The screenshot this answer is about: the nearest earlier question that had one.
                              for (let i = msgIndex - 1; i >= 0; i--) {
                                const m = activeTab.messages[i];
                                if (m.role === 'user') return m.imageUrl;
                              }
                              return undefined;
                            })();
                          const points = msg.points;
                          const done = msg.donePoints ?? [];
                          const api = (window as any).electronAPI;
                          // Put this answer's markers on screen, skipping the ones checked off.
                          const startMarkers = (doneList: number[]) => {
                            const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim();
                            api?.showScreenPointers?.(points.filter((p) => !p.fromArea), accent, {
                              refImage: shotUrl,
                              sessionId: msg.id,
                              hidden: doneList,
                              watchNearby: !!msg.nearby?.some((n) => !n.found),
                              extra: areaFindsFor(msg.id),
                              combat: !!msg.combat,
                            });
                          };
                          const setDone = (next: number[]) => {
                            onUpdateMessage?.(msg.id, { donePoints: next });
                            if (!isDesktopApp) return;
                            if (next.length >= points.length) api?.hideScreenPointers?.();
                            else if (markersActiveFor(msg.id)) api?.setPointersHidden?.(msg.id, next);
                            // Shown again later: found on the screen as it is now (the screenshot is old by then).
                            else if (onFindMarkers && shotUrl) setTimeout(() => onFindMarkers(msg.id), 50);
                            else startMarkers(next);
                          };
                          return (
                            <AnnotatedShot
                              msgId={msg.id}
                              imageUrl={shotUrl}
                              points={points}
                              nearby={msg.nearby}
                              done={done}
                              isDesktop={isDesktopApp}
                              onToggle={(i) => setDone(done.includes(i) ? done.filter((d) => d !== i) : [...done, i].sort((x, y) => x - y))}
                              onShowAll={() => setDone([])}
                              onHideAll={() => setDone(points.map((_, i) => i))}
                              lifetime={markerLifetime ?? 120}
                              onChangeLifetime={onChangeMarkerLifetime}
                              removed={msg.removedMarkers}
                              removedPoints={msg.removedPoints}
                              unplaced={!!msg.markersUnplaced}
                              compact={compact}
                              referenced={compact ? markerMentions(msg.text, points) : undefined}
                              onTrack={compact && onTrackOnScreen ? () => onTrackOnScreen(msg.id) : undefined}
                              onFindAgain={compact && onFindMarkers && shotUrl ? () => onFindMarkers(msg.id) : undefined}
                              onHighlight={(i) => {
                                if (isDesktopApp && markersActiveFor(msg.id)) api?.highlightPointer?.(msg.id, i);
                              }}
                            />
              );
            };

            // A side question filed in its game's compendium (Nov 19 2026): one quiet line here.
            if (msg.asideMoved) {
              const am = msg.asideMoved;
              return (
                <div key={msg.id} data-msg-id={msg.id} className="flex justify-center max-w-full">
                  <button
                    type="button"
                    onClick={() => onOpenTab?.(am.tabId)}
                    className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-white/10 bg-white/[0.03] text-[11.5px] text-zinc-400 hover:text-white hover:border-white/25 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <span aria-hidden="true">↗</span>
                    <span>{t('aside.answeredIn', { game: am.name })}</span>
                    <span className="text-[var(--accent-color)] font-semibold">{t('aside.open')} →</span>
                  </button>
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                data-msg-id={msg.id} data-folio-author={isUser?"player":"answer"}
                // Controller mode: each answer is one stop (A goes into it).
                {...(!isUser ? { 'data-pad-stop': 'answer', tabIndex: -1 } : {})}
                className={`group/msg flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-full`}
              >
                {/* A side question's game, over its answer. (The question's PLAYER label, avatar and time, and the
                    answer's model and time line went with answers as pages, owner Nov 24 2026, overlay audit: the
                    question is a slim line, and the model and time are on the answer's bottom row.) */}
                {msg.aside && (
                  <div className={`flex items-center gap-2 mb-1 ${isUser ? 'justify-end' : ''}`}>
                    <span className="px-1.5 py-px rounded-full border border-[var(--accent-color)]/40 text-[var(--accent-color)] font-semibold text-[10.5px]">
                      {t('aside.about', { game: msg.aside })}
                    </span>
                  </div>
                )}

                {/* Message Bubble Card: the question a slim line, the answer a full-width page */}
                <div
                  {...(!isUser ? { 'data-qc-answer-card': '' } : {})}
                  title={isUser ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined}
                  className={`relative transition-all ${
                    isUser
                      ? 'w-full rounded-lg pl-3.5 pr-3 py-2 border-l-2 border-[var(--accent-color)] bg-white/[0.03] text-white text-[14px]'
                      : 'w-full flex flex-col rounded-2xl p-4 bg-[#11121a]/95 border border-white/[0.08] text-zinc-200 shadow-[0_6px_25px_rgba(0,0,0,0.5)]'
                  }`}
                >
                  {isUser && <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 mb-0.5">{t('chat.youAsked')}</div>}
                  {!isUser && msg.collapsed ? (
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      <Flag className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{t('report.hidden')}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateMessage?.(msg.id, { collapsed: false })}
                        className="text-[var(--accent-color)] hover:underline cursor-pointer"
                      >
                        {t('report.showAnyway')}
                      </button>
                    </div>
                  ) : (<>
                  {folio&&!isUser&&<Research msg={msg}/>}
                  {folio && msg.role==='assistant' && !msg.isStreaming && !msg.collapsed && msg.text && (() => {
                    const track = !msg.combat && onSetNow && doSteps(msg).length>0 && (!logInView || questLog?.now!==msg.id);
                    // Long answers retain instant narration and save without scrolling past the answer.
                    if (!track && msg.text.length < 480) return null;
                    const saved=!!questLog?.pins?.includes(msg.id);
                    return <div className="folio-tools">
                      {track && <button type="button" onClick={()=>onSetNow?.(msg.id)}><BookOpenText/>{t('tracker.logTitle')}</button>}
                      {msg.text.length>=480 && <>
                        <button type="button" onClick={()=>handlePlayTTS(msg.id,msg.text)}><Volume2/>{t(isAudioPlaying?'chat.stopNarration':'chat.readAloud')}</button>
                        {onPinAnswer && <button type="button" aria-pressed={saved} onClick={()=>onPinAnswer(msg.id)}><Bookmark/>{t(saved?'tracker.logPinnedAnswer':'tracker.logPin')}</button>}
                      </>}
                    </div>;
                  })()}
                  {/* The answer's title (the server's short name for it, as the quest log uses) over a longer answer that
                      doesn't start with its own heading (owner, Nov 24 2026, answers as pages). */}
                  {!isUser && msg.title && msg.text.length > 400 && !/^\s*#/.test(msg.text) && (
                    <h3 className="font-fantasy font-bold text-[19px] leading-tight text-white mb-2 text-balance">{msg.title}</h3>
                  )}
                  {!isUser && msg.bannerImageUrl && (
                    <div 
                      onClick={() => onOpenScreenModal(msg.bannerImageUrl!)}
                      title={t('chat.viewArt')}
                      className="mb-4 rounded-xl overflow-hidden border border-white/10 shadow-lg relative w-full bg-black/70 group cursor-pointer flex items-center justify-center min-h-[160px] max-h-[500px]"
                    >
                      {/* Ambient blurred backdrop for ultrawide bubbles */}
                      <img 
                        src={msg.bannerImageUrl} 
                        alt="" 
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none" 
                      />
                      {/* Full uncropped artwork */}
                      <img 
                        src={msg.bannerImageUrl} 
                        alt="Immersive Game Theme Banner" 
                        referrerPolicy="no-referrer"
                        className="relative z-10 w-full max-h-[480px] h-auto object-contain transition-transform duration-500 group-hover:scale-[1.01]" 
                      />
                      <div className="absolute top-2.5 right-2.5 z-20 opacity-0 group-hover:opacity-100 transition-opacity bg-black/75 hover:bg-black/90 backdrop-blur-md text-white text-[11px] font-medium px-2.5 py-1 rounded-lg border border-white/20 shadow-md flex items-center gap-1.5 pointer-events-none">
                        <Maximize2 className="w-3 h-3 text-purple-300" />
                        <span>{t('chat.viewArt')}</span>
                      </div>
                    </div>
                  )}
                  {msg.imageUrl && (
                    <div 
                      onClick={() => onOpenScreenModal(msg.imageUrl!)}
                      title={t('chat.inspectShot')}
                      className="mb-3 rounded-lg overflow-hidden border border-white/[0.06] shadow-md group relative cursor-pointer"
                    >
                      <img src={msg.imageUrl} alt="Attached" className="max-w-full h-auto rounded-lg max-h-60 object-contain transition-transform duration-300 group-hover:opacity-90" />
                      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/70 backdrop-blur-md text-white text-[10px] px-2 py-0.5 rounded border border-white/10 flex items-center gap-1">
                        <Maximize2 className="w-2.5 h-2.5 text-purple-300" />
                        <span>{t('chat.expand')}</span>
                      </div>
                    </div>
                  )}
                  {msg.audioBase64 && (
                    <div className="mb-3">
                      <audio controls src={msg.audioBase64} className="h-8 max-w-full w-[250px] outline-none" />
                    </div>
                  )}

                  {/* Message Body with Markdown */}
                  {!isUser && msg.place && (
                    <PlaceBar
                      msg={msg}
                      question={(() => {
                        const idx = activeTab.messages.findIndex((m) => m.id === msg.id);
                        for (let j = idx - 1; j >= 0; j--) if (activeTab.messages[j].role === 'user') return activeTab.messages[j];
                        return undefined;
                      })()}
                      confirmedPlace={activeTab.place?.confirmed ? activeTab.place.name : undefined}
                      confirmedStory={activeTab.place?.storyConfirmed ? activeTab.place.story : undefined}
                      onChoosePlace={(name) => {
                        onUpdateMessage?.(msg.id, { placeChosen: name });
                        onSetPlace?.(name);
                        // This answer corrected the guide: the player confirming where they are backs up the correction's area.
                        if (msg.correctionIds?.length) confirmCorrectionsPlace(msg.correctionIds);
                      }}
                      onChooseStory={(story) => {
                        onUpdateMessage?.(msg.id, { storyChosen: story });
                        onSetStory?.(story);
                      }}
                      onLocate={onLocate}
                      locating={locating}
                      locateNote={locateNote}
                      onReask={(name, story, q) => {
                        if (isLoading) return;
                        const where = story ? `${name} (${story})` : name;
                        onSendMessage(t('place.reaskQuestion', { place: where, question: q.text }), q.imageUrl || undefined);
                      }}
                    />
                  )}
                  {!isDesktopApp && markerCard(false)}
                  {!isUser&&<Shot id={msg.id} title={t('quick.where')} key={msg.id}/>}
                  <div style={{ fontFamily: folio && isUser ? 'var(--title)' : 'var(--chat-font-family)' }} className={ANSWER_MD_CLASS}>
                    <MessageMarkdown
                      markerKey={!isUser && markersOn && msg.points?.length ? `${msg.points.length}:${(msg.donePoints ?? []).join(',')}` : ''}
                      link={({ href, children, node, ...rest }: any) => {
                          const m = typeof href === 'string' ? href.match(/^#qc-marker-(\d+)$/) : null;
                          if (m && !isUser && msg.points) {
                            const i = Number(m[1]) - 1;
                            const done = msg.donePoints ?? [];
                            return (
                              <MarkerBadge
                                n={i + 1}
                                label={msg.points[i]?.label ?? ''}
                                checked={done.includes(i)}
                                onToggle={() => {
                                  const next = done.includes(i) ? done.filter((d) => d !== i) : [...done, i].sort((x, y) => x - y);
                                  onUpdateMessage?.(msg.id, { donePoints: next });
                                  const api = (window as any).electronAPI;
                                  if (!isDesktopApp) return;
                                  if (next.length >= msg.points.length) api?.hideScreenPointers?.();
                                  else if (markersActiveFor(msg.id)) api?.setPointersHidden?.(msg.id, next);
                                }}
                              />
                            );
                          }
                          return (
                            <a href={href} {...rest} target="_blank" rel="noreferrer">
                              {children}
                            </a>
                          );
                        }}
                      text={!isUser && markersOn && msg.points?.length ? withMarkerBadges(msg.text, msg.points) : msg.text}
                    />
                  </div>
                  {/* Drawn answers (Nov 18 2026): the answer drawn on a picture, or an illustration, first. */}
                  {!isUser && msg.drawn && !msg.drawnHidden && (
                    <DrawnCard drawn={msg.drawn} compact={isDesktopApp} onWrong={() => {
                      void sendVisualEvent('drawnWrong');
                      setTimeout(() => onUpdateMessage?.(msg.id, { drawnHidden: true }), 5000);
                    }} />
                  )}
                  {/* Visual answers (Nov 14 2026): the video or picture found for this answer, under its text. */}
                  {!isUser && msg.visual && !msg.visualHidden && (
                    <div className="folio-clip" tabIndex={-1}><VisualCard visual={msg.visual} compact={isDesktopApp} onEvent={(type) => {
                      void sendVisualEvent(type, msg.visualRef);
                      // "Not right": its thanks line shows for a few seconds, then the card is gone for good.
                      if (type === 'wrong') setTimeout(() => onUpdateMessage?.(msg.id, { visualHidden: true }), 5000);
                    }} /></div>
                  )}
                  {isDesktopApp && markerCard(true)}
                  {!folio && !isUser && onSetNow && (() => {
                    // The quest log: this answer is the current objective (its progress), or the latest answer about a goal
                    // offers to become it.
                    const steps = (msg.steps || []).map((st, i) => ({ st, i })).filter((x) => x.st.kind !== 'warning');
                    if (questLog?.now === msg.id && steps.length) {
                      return (
                        <div className="mt-2 flex items-center gap-1.5 text-[12px] text-zinc-400">
                          <span className="w-2 h-2 rounded-full border border-[var(--accent-color)] bg-[var(--accent-dim)]" />
                          {t('tracker.logCurrentPlain')}
                          {nowUndo?.msgId === msg.id && (
                            <button type="button" data-qc-now-undo="" onClick={nowUndo.onUndo}
                              className="ml-1 font-bold text-[var(--accent-color)] hover:underline outline-none focus-visible:ring-2 focus-visible:ring-white rounded">
                              {t('tracker.logUndo')}
                            </button>
                          )}
                        </div>
                      );
                    }
                    if (msg.id !== latestAnswerId || !isGoalAnswer(msg) || questLog?.hidden?.includes(`offer:${msg.id}`)) return null;
                    return (
                      <div data-qc-offer={msg.id} className="mt-3 -mx-1 flex flex-wrap items-center gap-2 rounded-md border border-[var(--accent-border)] bg-gradient-to-r from-[rgba(168,127,251,.16)] to-[rgba(168,127,251,.05)] px-3 py-2">
                        <span className="flex-1 min-w-[10rem] text-[12.5px] font-semibold text-zinc-100 font-sans">
                          {t('tracker.logOfferTitle')}
                          <span className="block font-medium text-[11.5px] text-zinc-400">{t('tracker.logOfferSub', { n: steps.length })}</span>
                        </span>
                        <button type="button" data-qc-set-now="" onClick={() => { playBlipSound(soundEnabled); onSetNow(msg.id); }}
                          className="px-2.5 py-1 rounded bg-[var(--accent-color)] text-black text-[12px] font-mono font-bold outline-none focus-visible:ring-2 focus-visible:ring-white">
                          {t('tracker.logSetNow')}
                        </button>
                        {onPinAnswer && (
                          <button type="button" onClick={() => onPinAnswer(msg.id)} aria-pressed={!!questLog?.pins?.includes(msg.id)}
                            className="px-2.5 py-1 rounded border border-white/15 bg-[#1b1a24] text-[12px] font-mono font-bold text-zinc-200 flex items-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-white">
                            <Bookmark className="w-3 h-3" fill={questLog?.pins?.includes(msg.id) ? 'currentColor' : 'none'} />
                            {questLog?.pins?.includes(msg.id) ? t('tracker.logPinnedAnswer') : t('tracker.logPin')}
                          </button>
                        )}
                        {onDismissOffer && (
                          <button type="button" onClick={() => onDismissOffer(msg.id)} title={t('tracker.logOfferClose')} aria-label={t('tracker.logOfferClose')}
                            className="text-zinc-500 hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white rounded"><X className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                    );
                  })()}

                  {/* Answer actions: the answer's bottom row, always showing (owner, Nov 24 2026, overlay audit: they only
                      appeared on hover, so 👍 👎 and Save went unseen), with the model and time on its left ("Gemini 4
                      Hydrogen (low) · 10:38", owner Nov 22 2026: show which model answered). Not on the app's own
                      welcome line. */}
                  {!isUser && msg.modelUsed !== 'app' && (
                    <div className="playing-answer-actions order-last mt-3 pt-2 border-t border-white/[0.06] flex items-center gap-2 text-xs text-zinc-400">
                      <span className="min-w-0 truncate text-[11px] text-zinc-400">
                        {[
                          msg.kind === 'spot' || msg.kind === 'help' ? msg.modelUsed : modelLabel(msg.modelUsed),
                          new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                        ].filter(Boolean).join(' · ')}
                      </span>
                      <div className="ml-auto flex-shrink-0 flex items-center gap-0.5">
                        {/* Audio TTS button with animated wave indicator / stop control */}
                        <button
                          onClick={() => handlePlayTTS(msg.id, msg.text)}
                          data-pad-action="read"
                          title={isAudioPlaying ? t('chat.stopNarration') : t('chat.readAloud')}
                          className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1.5 cursor-pointer text-xs font-medium ${
                            isAudioPlaying 
                              ? 'text-emerald-300 bg-emerald-500/20 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.3)] hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/40' 
                              : 'text-zinc-400 hover:text-white hover:bg-white/10'
                          }`}
                        >
                          {isAudioPlaying ? (
                            audioLoadingId === msg.id ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                                <span className="text-[10px] font-mono">{t('chat.generating')}</span>
                              </>
                            ) : (
                              <>
                                <Square className="w-3 h-3 fill-current text-emerald-400 group-hover:text-rose-400" />
                                <div className="flex items-center gap-0.5 h-3">
                                  <span className="w-0.5 bg-emerald-400 rounded-full animate-soundwave-1" />
                                  <span className="w-0.5 bg-emerald-400 rounded-full animate-soundwave-2" />
                                  <span className="w-0.5 bg-emerald-400 rounded-full animate-soundwave-3" />
                                  <span className="w-0.5 bg-emerald-400 rounded-full animate-soundwave-4" />
                                </div>
                                <span className="text-[10px] font-mono">{t('chat.stop')}</span>
                              </>
                            )
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" aria-label={t('chat.listen')} />
                              {folio && <span className="playing-action-label">{t("chat.readAloud")}</span>}
                            </>
                          )}
                        </button>

                        {/* 👍 / 👎: one tap; a 👎 then offers "What was wrong?" (optional) */}
                        {(['up', 'down'] as const).map((v) => {
                          const on = msg.vote === v;
                          const Icon = v === 'up' ? ThumbsUp : ThumbsDown;
                          return (
                            <button
                              key={v}
                              data-pad-action={`vote-${v}`}
                              onClick={() => {
                                playBlipSound(soundEnabled);
                                const next = on ? undefined : v;
                                onUpdateMessage?.(msg.id, { vote: next, voteReason: undefined });
                                if (next === 'down') setVoteAsk(msg.id);
                                else if (voteAsk === msg.id) setVoteAsk(null);
                                void sendVote(msg, next ?? 'none');
                              }}
                              title={t(v === 'up' ? 'vote.up' : 'vote.down')}
                              aria-label={t(v === 'up' ? 'vote.up' : 'vote.down')}
                              aria-pressed={on}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/10 ${on ? (v === 'up' ? 'text-emerald-300' : 'text-amber-300') : 'text-zinc-400 hover:text-white'}`}
                            >
                              <Icon className="w-3.5 h-3.5" fill={on ? 'currentColor' : 'none'} />
                            </button>
                          );
                        })}

                        {/* Save (a bookmark; Nov 20 2026, was 📌 Pin): in the quest log's Saved, and first in Find an answer */}
                        {onPinAnswer && (
                          <button
                            type="button"
                            data-pad-action="pin"
                            onClick={() => { playBlipSound(soundEnabled); onPinAnswer(msg.id); }}
                            title={questLog?.pins?.includes(msg.id) ? t('tracker.logUnpin') : t('tracker.logPin')}
                            aria-label={questLog?.pins?.includes(msg.id) ? t('tracker.logUnpin') : t('tracker.logPin')}
                            aria-pressed={!!questLog?.pins?.includes(msg.id)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/10 ${questLog?.pins?.includes(msg.id) ? 'text-[var(--accent-color)]' : 'text-zinc-400 hover:text-white'}`}
                          >
                            <Bookmark className="w-3.5 h-3.5" fill={questLog?.pins?.includes(msg.id) ? 'currentColor' : 'none'} />
                            {folio && <span className="playing-action-label">{t(questLog?.pins?.includes(msg.id)?'tracker.logPinnedAnswer':'tracker.logPin')}</span>}
                          </button>
                        )}

                        {/* ⋯: save to notes, copy, report */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setActionMenu(actionMenu === msg.id ? null : msg.id)}
                            aria-haspopup="menu"
                            aria-expanded={actionMenu === msg.id}
                            title={t('header.menu')}
                            aria-label={t('header.menu')}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-white/10 ${actionMenu === msg.id ? 'text-white bg-white/10' : 'text-zinc-400 hover:text-white'}`}
                          >
                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="3" cy="8" r="1.5" fill="currentColor" /><circle cx="8" cy="8" r="1.5" fill="currentColor" /><circle cx="13" cy="8" r="1.5" fill="currentColor" /></svg>
                          </button>
                          {actionMenu === msg.id && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => setActionMenu(null)} aria-hidden="true" />
                              <div
                                role="menu"
                                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setActionMenu(null); } }}
                                className="absolute right-0 bottom-9 z-50 w-52 py-1 rounded-xl bg-[#161620] border border-white/15 shadow-2xl"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  autoFocus
                                  onClick={() => { handleSaveToNotes(msg.id, msg.text); setActionMenu(null); }}
                                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer"
                                >
                                  <NotebookPen className="w-3.5 h-3.5 text-purple-300" />
                                  {t('chat.saveTitle')}
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => { handleCopyMessage(msg.id, msg.text); setActionMenu(null); }}
                                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5 text-zinc-400" />
                                  {t('chat.copy')}
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setActionMenu(null);
                                    const idx = activeTab.messages.findIndex((m) => m.id === msg.id);
                                    let question = '';
                                    for (let j = idx - 1; j >= 0; j--) if (activeTab.messages[j].role === 'user') { question = activeTab.messages[j].text; break; }
                                    setReportTarget({
                                      messageId: msg.id, answer: msg.text, question,
                                      game: activeTab.activeSteamGame?.name || activeGame?.name || activeTab.name,
                                      place: msg.placeChosen || msg.place?.name || activeTab.place?.name,
                                      model: msg.modelUsed,
                                    });
                                  }}
                                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[12.5px] hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer ${msg.reported ? 'text-rose-300' : 'text-zinc-200'}`}
                                >
                                  <Flag className="w-3.5 h-3.5 text-rose-300" fill={msg.reported ? 'currentColor' : 'none'} />
                                  {msg.reported ? t('report.reported') : t('report.tooltip')}
                                </button>
                                {onDeleteAnswer && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    data-qc-delete-qa=""
                                    onClick={() => { setActionMenu(null); onDeleteAnswer(msg.id); }}
                                    className="w-full flex items-center gap-2.5 px-3 py-1.5 mt-1 border-t border-white/[0.07] text-left text-[12.5px] text-zinc-200 hover:bg-red-500/10 focus:bg-red-500/10 outline-none cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-300" />
                                    {t('qa.delete')}
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                        {/* Saved or copied: a tick for a moment */}
                        {(isNoteSaved || copiedMessageId === msg.id) && <Check className="w-3.5 h-3.5 mx-1 text-green-400" aria-label={isNoteSaved ? t('chat.saved') : t('chat.copy')} />}
                      </div>
                    </div>
                  )}

                  {/* After a 👎: what was wrong (optional, one tap) */}
                  {!isUser && voteAsk === msg.id && msg.vote === 'down' && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]" role="group" aria-label={t('vote.whatWrong')}>
                      <span className="text-zinc-400 mr-0.5">{t('vote.whatWrong')}</span>
                      {/* "Marker off" only when the answer showed markers (or a Spot it result). */}
                      {VOTE_REASONS.filter((r) => r !== 'marker' || !!msg.points?.length || !!msg.removedMarkers?.length || msg.kind === 'spot').map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            playBlipSound(soundEnabled);
                            onUpdateMessage?.(msg.id, { voteReason: r });
                            setVoteAsk(null);
                            void sendVote(msg, 'down', r);
                          }}
                          className="qc-px-frame px-2 py-0.5 rounded-full border border-white/15 text-zinc-300 hover:text-white hover:border-[var(--accent-border)] cursor-pointer"
                        >
                          {t(`vote.reason.${r}`)}
                        </button>
                      ))}
                      <button type="button" onClick={() => setVoteAsk(null)} aria-label={t('vote.skip')} className="px-1 text-zinc-500 hover:text-white cursor-pointer">×</button>
                    </div>
                  )}

                  {/* Sources (owner, Nov 16 2026): the pages the answer read, or the wiki pages of what it's about; links to our
                      own guide aren't shown under answers any more (the Guide tab has it). */}
                  {!isUser && msg.sourceLinks && msg.sourceLinks.length > 0 && <SourceLinks links={msg.sourceLinks} skip={(msg.visual as any)?.page?.url} />}

                  {/* A quick reply (one question tab, Dec 13 2026: small talk and short follow-ups): its question asked
                      properly, for when the player wanted the whole answer. */}
                  {!isUser && msg.chat && !msg.isStreaming && (() => {
                    let q = '';
                    for (let i = msgIndex - 1; i >= 0; i--) if (activeTab.messages[i].role === 'user') { q = String(activeTab.messages[i].text || '').trim(); break; }
                    if (!q || q === t('chat.voiceMessage')) return null;
                    return (
                      <button type="button" data-qc-full-answer="" data-pad-action="" data-pad-label={t('one.fullAnswer')} disabled={isLoading}
                        onClick={() => void handleSubmit(undefined, q, undefined, undefined, true)}
                        className="mt-2 self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/10 text-[12px] font-semibold text-zinc-300 hover:text-white hover:border-[var(--accent-border)] disabled:opacity-40 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <BookOpenText className="w-3.5 h-3.5 text-[var(--accent-color)]" />{t('one.fullAnswer')}
                      </button>
                    );
                  })()}

                  {/* Every marker was dropped by the close-up check: what they were and where, in words */}
                  {!isUser && msg.removedMarkers && msg.removedMarkers.length > 0 && !(msg.points && msg.points.length) && (
                    <NotOnScreen
                      className="mt-2"
                      points={msg.removedPoints}
                      labels={msg.removedMarkers}
                      imageUrl={(() => {
                        // The screenshot this answer is about: the nearest earlier question that had one.
                        for (let i = msgIndex - 1; i >= 0; i--) if (activeTab.messages[i].role === 'user') return activeTab.messages[i].imageUrl;
                        return undefined;
                      })()}
                    />
                  )}

                  {/* TTS Error / Connection diagnostic notification if speech failed */}
                  {ttsStatusError && ttsStatusError.msgId === msg.id && (
                    <div className="mt-2 p-2 rounded-lg bg-red-500/10 border border-red-500/25 flex items-start gap-2 text-xs text-red-300 animate-fadeIn">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                      <div className="flex-1 text-[11px] leading-relaxed">
                        {ttsStatusError.error}
                      </div>
                      <button 
                        onClick={() => setTtsStatusError(null)}
                        className="text-zinc-400 hover:text-white p-0.5 text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                  </>)}
                </div>

                {/* (The "Missable in <area> (from the guide)" box that sat here was removed: owner, Nov 15 2026, it looked out of
                    place; the answer itself names a missable when it matters, and the quest log lists them.) */}

                {/* A fight: "Next turn" asks again with a fresh screenshot (a normal question) */}
                {!isUser && msg.combat && msg.id === lastAssistantId && !isLoading && onNextTurn && (
                  <button
                    type="button"
                    onClick={() => {
                      playBlipSound(soundEnabled);
                      onNextTurn();
                    }}
                    title={t('tracker.nextTurnHint')}
                    className="qc-px-frame mt-2.5 px-3.5 py-1.5 rounded-full border border-[var(--accent-color)] text-[12.5px] font-bold text-[var(--accent-color)] hover:bg-[var(--accent-color)] hover:text-black transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    ⟳ {t('tracker.nextTurn')}
                  </button>
                )}

              </div>
            );
          })
        )}

        {/* A guest's last question today: one card under it (what signing in gives), dismissible for the day. */}
        {atLatest && isGuest && onSignIn && !isLoading && activeTab?.messages?.length && activeTab.messages[activeTab.messages.length - 1].signInNudge ? (
          <SignInCard onSignIn={onSignIn} pro={quota?.signedInPro} fast={quota?.signedInFlash} />
        ) : null}
        {/* The web app: the desktop and Steam Deck card under an answer (GetAppCard.tsx). */}
        {atLatest && !isDesktopApp && !isLoading && activeTab?.messages?.length && activeTab.messages[activeTab.messages.length - 1].getAppNudge ? (
          <GetAppCard />
        ) : null}
        {/* A free player out of questions: the Premium card under the limit message (not a pop-up), dismissible for the day. */}
        {atLatest && !isGuest && onOpenPremium && !isLoading && quota?.isPremium !== true && activeTab?.messages?.length && activeTab.messages[activeTab.messages.length - 1].premiumNudge ? (
          <PremiumCard onSeePremium={onOpenPremium} />
        ) : null}

        {/* The answer as it's written (Dec 1 2026), in the finished answer's place and look. */}
        {isLoading && answerSoFar && (
          <div data-qc-so-far="" className="flex flex-col items-start max-w-full" aria-live="polite" aria-busy="true">
            <div className="w-full flex flex-col rounded-2xl p-4 bg-[#11121a]/95 border border-white/[0.08] text-zinc-200 shadow-[0_6px_25px_rgba(0,0,0,0.5)]">
              <div style={{ fontFamily: 'var(--chat-font-family)' }} className={ANSWER_MD_CLASS}>
                <MessageMarkdown markerKey="" link={soFarLink} text={answerSoFar} />
              </div>
            </div>
          </div>
        )}
        {/* Animated 3D Levitating Tome Loader */}
        {isLoading && !answerSoFar && (
          // What it's doing, on its own line under "Consulting the tomes" (owner, Dec 12 2026: "I like how the web app
          // tells the player what its doing as its searching for the answer"): the step, whole (it was a cut-off
          // fragment beside the heading), and with no step yet, after 8 s, that good answers take a moment.
          <div className="ml-4 mb-4 max-w-[calc(100%-1rem)] min-w-0 grid gap-1" data-qc-waiting="">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-5 h-5 shrink-0 flex items-center justify-center animate-magical-flip">
                <QuestLogo size={16} />
              </div>
              <span className="qc-keep-anim shrink-0 font-fantasy font-bold text-xs text-[var(--accent-color)] tracking-wide animate-pulse mt-1">
                {t('chat.consulting')}
              </span>
            </div>
            {answerStep ? (
              <span key={answerStep} data-qc-step="" className="pl-8 min-w-0 text-[12.5px] leading-snug text-zinc-300 qc-step-in break-words">
                {answerStep}…
              </span>
            ) : <ProPatience />}
          </div>
        )}
      </div>

      {/* Screenshot Upload / Attached Thumbnail Preview Bar */}
      {attachedImage && (
        <div className="px-4 py-2.5 bg-[#12131c]/95 border-t border-white/10 flex items-center justify-between backdrop-blur-2xl">
          <div className="flex items-center gap-3">
            <div className="relative rounded-lg overflow-hidden border border-[var(--accent-border)] w-12 h-12 flex-shrink-0 shadow-md">
              <img src={attachedImage} alt={t('chat.shotAlt')} className="w-full h-full object-cover" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                {t('chat.shotAttached')}
              </span>
              <span className="text-[11px] text-zinc-400">{t('chat.shotReady')}</span>
            </div>
          </div>

          <button
            onClick={() => setAttachedImage(null)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 transition-colors cursor-pointer"
            title={t('chat.removeShot')}
            aria-label={t('chat.removeShot')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* The ask box belongs to the Ask tab; the Guides tab gets the full height (owner, Nov 18 2026). */}
      {deletedNote && mode === 'ask' && (
        <div role="status" data-qc-deleted="" className="flex-shrink-0 flex items-center gap-3 px-4 py-2 border-t border-white/[0.08] bg-[#14141c] text-[12.5px] text-zinc-300">
          <Trash2 className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
          <span className="flex-1 min-w-0 truncate">{deletedNote.text}</span>
          <button type="button" onClick={deletedNote.onUndo} className="font-semibold text-[var(--accent-color)] hover:brightness-125 cursor-pointer outline-none focus-visible:underline">{t('qa.undo')}</button>
        </div>
      )}
      <div className={activeTab && mode !== 'ask' ? 'hidden' : 'contents'}>{askForm}</div>

      {/* Embedded Browser Screen Capture Guidance Modal */}
      <ReportAnswerModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSent={(reason) => {
          // An offensive or harmful answer is folded away for the player ("Show anyway" opens it).
          if (reportTarget) onUpdateMessage?.(reportTarget.messageId, { reported: reason, ...(reason === 'harmful' ? { collapsed: true } : {}) });
        }}
      />
      {showIframeCaptureNotice && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0e0e14] border border-amber-500/30 rounded-2xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>Screen Capture in Embedded Browser</span>
              </div>
              <button
                onClick={() => setShowIframeCaptureNotice(false)}
                className="text-zinc-500 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Browser security rules restrict embedded games (such as Itch.io iframes) from accessing screen capture APIs or selecting individual computer windows.
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed">
              To select and capture game windows directly on your computer, open the Standalone Web App or use the Desktop version. You can also upload a screenshot file below.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                onClick={() => {
                  setShowIframeCaptureNotice(false);
                  fileInputRef.current?.click();
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors cursor-pointer text-center"
              >
                Upload File
              </button>
              <a
                href={DEFAULT_PREVIEW_URL}
                target="_blank"
                rel="noreferrer"
                onClick={() => setShowIframeCaptureNotice(false)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[var(--accent-color)] text-black text-xs font-bold transition-colors flex items-center justify-center gap-1.5 hover:bg-white cursor-pointer text-center"
              >
                <span>Open Standalone App</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
