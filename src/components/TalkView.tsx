/**
 * Talk (owner, Nov 30 2026): a conversation with the AI about the game, apart from the long answers in Ask. "You talk
 * and it talks back but also types it into the chat window. Player could also have the option of muting voice and just
 * having a conversation with the AI through typing."
 *
 * Tap the mic and speak: it stops listening when you pause (voiceEnd.ts), your words show as your message, and the reply
 * is typed in as it's written and spoken in the narrator voice, sentence by sentence (talkVoice.ts). When it has finished
 * speaking it listens again, hands-free, until you tap End or say nothing for a few seconds. Typing works any time.
 * Muted, it's a typed conversation. Replies are short (chatMode.ts on the server); Go deeper asks the question in Ask for
 * the full answer.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Send, ZoomIn, Trash2, MessageCircle } from './icons';
import { TalkMicButton, VoiceChip } from './TalkMic';
import type { ChatMessage, GameTab } from '../types';
import { useT } from '../i18n';
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from '../utils/api';
import { playBlipSound } from '../utils/audio';
import { readChatStream } from '../utils/chatStream';
import { TalkSpeaker } from '../utils/talkVoice';
import { playVoiceSample } from '../utils/voiceSample';
import { audioAfterMic, audioForMic, unlockAudio } from '../utils/ttsPlayer';
import { voiceEnd, rmsOf } from '../utils/voiceEnd';
import { live as liveMode, FACES_TABLED } from '../utils/liveSession';
import { useLive, useLiveAvailable, LiveControls, LiveFacePicker } from './LivePanel';

const MUTE_KEY = 'qc_talk_muted';
/** The voices to pick from when Immersive is off (the same as Settings, Voice). */
export const TALK_VOICES = [
  { id: 'device', name: '', label: '' },
  { id: 'puck', name: 'Puck', label: 'set.voicePuck' },
  { id: 'charon', name: 'Charon', label: 'set.voiceCharon' },
  { id: 'fenrir', name: 'Fenrir', label: 'set.voiceFenrir' },
  { id: 'kore', name: 'Kore', label: 'set.voiceKore' },
  { id: 'aoede', name: 'Aoede', label: 'set.voiceAoede' },
];

/** image: a screenshot of the game (Talk over the game, the desktop's orb: Dec 1 2026), read when the words are about it. */
export type TalkAsk = (q: { text?: string; audio?: string; image?: string; face?: string; history: { role: string; text: string }[] }, signal: AbortSignal) => Promise<Response>;

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

export function TalkView({
  tab,
  gameLabel,
  ttsVoice,
  immersive,
  narrator: narratorProp,
  onSettings,
  micDeviceId,
  soundEnabled,
  onAsk,
  onAdd,
  onClear,
  onGoDeeper,
  voiceToken,
  handsFreeOn = false,
}: {
  tab: GameTab;
  /** Listen again by itself after a reply (Settings "Answer back without pressing"; off unless turned on: owner, Dec 1
   *  2026, "it not automatically listen after you ask a talk question. You should have to click it again"). */
  handsFreeOn?: boolean;
  gameLabel: string;
  /** The voice when Immersive is off (device, or one of the Gemini voices). */
  ttsVoice: string;
  /** Immersive: answers in character, as someone from the game's world (the answers' style). */
  immersive: boolean;
  /** The game's narrator speaks the replies (the voice chip; owner, Dec 8 2026: apart from the style, "that way people
   *  have control over immersive mode in both questions"). Not given: as immersive. */
  narrator?: boolean;
  onSettings: (p: { talkImmersive?: boolean; talkVoice?: string; talkNarrator?: boolean }) => void;
  micDeviceId: string;
  soundEnabled: boolean;
  onAsk: TalkAsk;
  onAdd: (tabId: string, msgs: ChatMessage[]) => void;
  onClear: () => void;
  onGoDeeper: (question: string) => void;
  /** The narrator voice's sign-in (the web app's guests have no account token). Default: the signed-in account's. */
  voiceToken?: () => Promise<string | null>;
}) {
  const t = useT();
  const narrator = narratorProp ?? immersive;
  const msgs = tab.talk || [];
  const [phase, setPhase] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  const setP = (p: Phase) => { phaseRef.current = p; setPhase(p); };
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(false);
  const setHF = (v: boolean) => { handsFreeRef.current = v; setHandsFree(v); };
  const [muted, setMutedState] = useState(() => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } });
  const mutedRef = useRef(muted);
  // Muted or unmuted from the fan over the game (Dec 1 2026): the same switch, read again.
  useEffect(() => {
    const sync = () => { try { const m = localStorage.getItem(MUTE_KEY) === '1'; mutedRef.current = m; setMutedState(m); } catch { /* fine */ } };
    window.addEventListener('qc-talk-muted', sync);
    return () => window.removeEventListener('qc-talk-muted', sync);
  }, []);
  const [mine, setMine] = useState(''); // the player's message while its reply comes (spoken: what was heard)
  const [live, setLive] = useState('');
  const [note, setNote] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [text, setText] = useState('');
  const [left, setLeft] = useState<number | null>(null); // Talk replies left today (from the last reply)
  const speakerRef = useRef<TalkSpeaker | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const micLevel = useRef(0); // the voice's level while it listens (0 to 1), drawn in the round button
  const recRef = useRef<{ rec: MediaRecorder; stream: MediaStream; stopLevel: () => void; send: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const tabIdRef = useRef(tab.id);
  // Live mode (alpha, Dec 3 2026): offered on the owner's desktop; while it runs, the controls below are Live's and
  // each exchange is written into this conversation.
  const liveInfo = useLive();
  const liveOn = liveInfo.state !== 'off';
  const liveOffered = useLiveAvailable();
  const startLive = () => {
    stopAll();
    const forTab = tab.id;
    void liveMode.start({
      game: gameLabel,
      // Only a place the player confirmed (Dec 3 2026: a guessed Altus Plateau kept Live insisting on it while he stood
      // in Limgrave; then on a new game an automatic check, "sure", called the opening chapel the Academy of Raya Lucaria).
      place: tab.place?.name && tab.place.confirmed ? tab.place.name : '',
      // Where the player told Live they are (or an area banner showed): this game's place, confirmed (App).
      onPlace: (name) => window.dispatchEvent(new CustomEvent('qc-place-told', { detail: { tabId: forTab, name } })),
      language: document.documentElement.lang || '',
      immersive,
      voice: ttsVoice,
      micDeviceId,
      token: voiceToken || (async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null)),
      onTurn: (you, qc) => {
        const now = Date.now();
        onAdd(forTab, [
          ...(you ? [{ id: `v${now}-q`, role: 'user', text: you, timestamp: now }] : []),
          ...(qc ? [{ id: `v${now}-a`, role: 'assistant', text: qc, timestamp: now + 1, chat: true, modelUsed: 'Live (alpha)' }] : []),
        ] as ChatMessage[]);
      },
    });
  };

  // Live asked for from elsewhere (the quick menu, the orb's menu, the top bar: Dec 3 2026): started here, where the
  // game and the conversation are, once Live is known to be offered.
  const startLiveRef = useRef(startLive);
  startLiveRef.current = startLive;
  useEffect(() => {
    const take = () => { if (liveOffered && liveMode.info.state === 'off' && liveMode.takeStartRequest()) startLiveRef.current(); };
    take();
    window.addEventListener('qc-live-request', take);
    return () => window.removeEventListener('qc-live-request', take);
  }, [liveOffered]);

  // Another game: everything stops (a reply on its way is still saved to its own game).
  useEffect(() => {
    if (tabIdRef.current !== tab.id) { tabIdRef.current = tab.id; stopAll(); }
  }, [tab.id]);
  useEffect(() => () => stopAll(), []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs.length, live, mine, liveInfo.hearing, liveInfo.saying]);

  function stopSpeaking() {
    speakerRef.current?.stop();
    speakerRef.current = null;
  }
  function stopListening(send: boolean) {
    const r = recRef.current;
    if (!r) return;
    r.send = send;
    r.stopLevel();
    if (r.rec.state === 'recording') r.rec.stop();
  }
  function stopAll() {
    setHF(false);
    stopListening(false);
    stopSpeaking();
    if (phaseRef.current === 'speaking' || phaseRef.current === 'listening') setP('idle');
  }

  const setMuted = (m: boolean) => {
    mutedRef.current = m;
    setMutedState(m);
    try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* fine */ }
    if (m) {
      // Muted: a typed conversation (it stops speaking, and doesn't listen again by itself).
      stopSpeaking();
      setHF(false);
      if (phaseRef.current === 'speaking') setP('idle');
    }
  };

  /** After a reply: listen again (hands-free), or wait. */
  const afterReply = () => {
    speakerRef.current = null;
    if (recRef.current) return; // already listening
    if (handsFreeRef.current && !mutedRef.current && tabIdRef.current === tab.id) void listen();
    else setP('idle');
  };

  async function listen() {
    if (recRef.current || phaseRef.current === 'thinking') return;
    stopSpeaking();
    setNote('');
    let stream: MediaStream;
    audioForMic();
    try {
      stream = await (micDeviceId
        ? navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: micDeviceId } } }).catch(() => navigator.mediaDevices.getUserMedia({ audio: true }))
        : navigator.mediaDevices.getUserMedia({ audio: true }));
    } catch (e: any) {
      audioAfterMic();
      // Why, so the player knows what to do (owner, Dec 6 2026, iPhone Safari: "Why is this happening with the
      // microphone?"): blocked for the site (Safari: aA > Website Settings), no mic, or another app has it.
      const name = String(e?.name || '');
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      setNote(t(name === 'NotAllowedError' || name === 'SecurityError' ? (ios ? 'talk.micBlockedIos' : 'talk.micBlocked')
        : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'talk.micNone'
        : name === 'NotReadableError' || name === 'AbortError' ? 'talk.micBusy' : 'talk.micError') + (/^(NotAllowed|Security|NotFound|Overconstrained|NotReadable|Abort)Error$/.test(name) || !name ? '' : ` (${name})`));
      setHF(false);
      setP('idle');
      return;
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    // Stops by itself a moment after the player stops talking; nothing said in time: the conversation pauses.
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const decide = voiceEnd();
    const t0 = performance.now();
    let peak = 0;
    const iv = setInterval(() => {
      if (rec.state !== 'recording') return;
      analyser.getFloatTimeDomainData(buf);
      const rms = rmsOf(buf);
      if (rms > peak) peak = rms;
      micLevel.current = Math.min(1, Math.sqrt(rms) * 2.2);
      const s = decide(rms, performance.now() - t0);
      if (s === 'end') stopListening(true);
      else if (s === 'nothing') { setHF(false); stopListening(false); }
    }, 50);
    const entry = { rec, stream, send: false, stopLevel: () => { clearInterval(iv); void ctx.close().catch(() => {}); } };
    recRef.current = entry;
    rec.onstop = () => {
      entry.stopLevel();
      stream.getTracks().forEach((x) => x.stop());
      audioAfterMic();
      recRef.current = null;
      playBlipSound(soundEnabled);
      if (!entry.send || !chunks.length) { setP('idle'); return; }
      // Sent before any words (owner, Dec 6 2026: never count a question that heard no words): thrown away, no Talk
      // used. (A meter that never heard a sound at all doesn't block it.)
      if (peak > 0 && !decide.spoke()) { setNote(t('talk.notHeard')); setP('idle'); return; }
      const reader = new FileReader();
      reader.onloadend = () => void send({ audio: String(reader.result || '') });
      // The recording's own type: iPhones record MP4, not WebM (labelled WebM, the server couldn't read it).
      reader.readAsDataURL(new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] }));
    };
    rec.start();
    playBlipSound(soundEnabled);
    setP('listening');
  }

  async function send(q: { text?: string; audio?: string }) {
    const forTab = tab.id;
    setP('thinking');
    setNote('');
    setLive('');
    setMine(q.text || '');
    const now = Date.now();
    const speaker = mutedRef.current ? null : new TalkSpeaker({
      voice: ttsVoice || 'device',
      immersiveGame: narrator ? gameLabel || tab.name : undefined,
      apiBase: getApiBaseUrl(),
      token: voiceToken || (async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null)),
      onEnd: () => { if (speakerRef.current === speaker) afterReply(); },
    });
    speakerRef.current = speaker;
    const ac = new AbortController();
    abortRef.current = ac;
    let heard = '';
    try {
      const history = msgs.slice(-6).map((m) => ({ role: m.role, text: m.text }));
      const raw = await onAsk({ ...q, history }, ac.signal);
      const res = await readChatStream(
        raw,
        (so) => {
          setLive(so);
          if (so && phaseRef.current === 'thinking') setP(speaker ? 'speaking' : 'thinking');
          speakerRef.current === speaker && speaker?.feed(so);
        },
        undefined,
        (words) => { heard = words; setMine(words); },
      );
      const body: any = await res.json().catch(() => ({}));
      if (body?.userData) window.dispatchEvent(new CustomEvent('quest_quota_updated', { detail: body.userData }));
      if (typeof body?.talkLeft === 'number') setLeft(body.talkLeft);
      // The player told Talk where they are (Dec 4 2026, as Live's set_place): that game's place, confirmed.
      if (res.ok && typeof body?.told === 'string' && body.told.trim()) window.dispatchEvent(new CustomEvent('qc-place-told', { detail: { tabId: forTab, name: body.told.trim() } }));
      // "Go deeper" said (or typed) to Talk (owner, Dec 2 2026): the server hands back the question for the full answer,
      // which is asked as the Go deeper button asks it; the conversation notes it.
      const deeper = res.ok && typeof body?.deeper === 'string' ? body.deeper.trim() : '';
      if (deeper) {
        speaker?.stop();
        onAdd(forTab, [
          { id: `k${now}-q`, role: 'user', text: q.text || heard || body?.heard || t('talk.spoken'), timestamp: now },
          { id: `k${now}-a`, role: 'assistant', text: t('talk.deeperNote'), timestamp: now + 1, chat: true, modelUsed: String(body.modelUsed || '') } as ChatMessage,
        ]);
        setLive('');
        setMine('');
        setP('idle');
        if (tabIdRef.current === forTab) onGoDeeper(deeper);
        return;
      }
      const ok = res.ok && typeof body?.text === 'string' && body.text.trim();
      const reply = ok ? String(body.text).trim() : String(body?.text || body?.error || t('talk.error'));
      onAdd(forTab, [
        { id: `k${now}-q`, role: 'user', text: q.text || heard || body?.heard || t('talk.spoken'), timestamp: now },
        {
          id: `k${now}-a`, role: 'assistant', text: reply, timestamp: now + 1,
          ...(ok ? { chat: true, modelUsed: String(body.modelUsed || '') } : { modelUsed: body?.modelUsed === 'Limit Reached' ? 'Limit Reached' : 'Error' }),
          ...(ok && Array.isArray(body.sourceLinks) ? { sourceLinks: body.sourceLinks.slice(0, 3) } : {}),
        } as ChatMessage,
      ]);
      setLive('');
      setMine('');
      if (tabIdRef.current !== forTab) return;
      if (speaker && speakerRef.current === speaker && ok) {
        setP('speaking');
        speaker.feed(reply, true);
      } else {
        speaker?.stop();
        if (!ok) setHF(false);
        // (The player may have tapped the mic while the reply came: they're talking now.)
        if (phaseRef.current !== 'listening') afterReply();
      }
    } catch (e: any) {
      speaker?.stop();
      setLive('');
      setMine('');
      if (ac.signal.aborted) return;
      setNote(t('talk.error'));
      setHF(false);
      setP('idle');
    }
  }

  const micTap = () => {
    // Inside the tap: the reply that comes later may make sound (phones; Dec 4 2026).
    unlockAudio();
    if (phase === 'listening') { stopListening(true); return; }
    if (phase === 'thinking') return;
    setHF(handsFreeOn && !mutedRef.current);
    void listen();
  };
  const sendTyped = () => {
    const q = text.trim();
    if (!q || phase === 'thinking') return;
    unlockAudio();
    stopListening(false);
    stopSpeaking();
    setHF(false);
    setText('');
    void send({ text: q });
  };
  // The latest reply: its Go deeper is the big one.
  const lastAi = msgs.map((m) => m.role).lastIndexOf('assistant');
  const questionBefore = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (msgs[j].role === 'user') return msgs[j].text;
    return '';
  };
  const sayAgain = (m: ChatMessage) => {
    if (mutedRef.current || phase === 'thinking' || phase === 'listening') return;
    unlockAudio();
    stopSpeaking();
    const sp = new TalkSpeaker({
      voice: ttsVoice || 'device',
      immersiveGame: narrator ? gameLabel || tab.name : undefined,
      apiBase: getApiBaseUrl(),
      token: voiceToken || (async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null)),
      onEnd: () => { if (speakerRef.current === sp) { speakerRef.current = null; setP('idle'); } },
    });
    speakerRef.current = sp;
    setP('speaking');
    sp.feed(m.text, true);
  };

  const status = phase === 'listening' ? t('talk.listening') : phase === 'thinking' ? t('talk.thinking') : phase === 'speaking' ? t('talk.speaking') : '';
  const busy = phase === 'thinking';

  return (
    <div data-qc-talk="" className="flex-1 flex flex-col min-h-0">
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {msgs.length === 0 && !mine && !live ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 select-none">
            <MessageCircle className="w-8 h-8 text-[var(--accent-color)] mb-3" />
            <div className="text-[15px] font-semibold text-white">{gameLabel ? t('talk.emptyGame', { game: gameLabel }) : t('talk.empty')}</div>
            <div className="mt-1.5 text-[12.5px] text-zinc-400 max-w-xs leading-snug">{t('talk.emptyText')}</div>
          </div>
        ) : (
          <>
            {msgs.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => { if (confirmClear) { setConfirmClear(false); stopAll(); onClear(); } else { setConfirmClear(true); setTimeout(() => setConfirmClear(false), 4000); } }}
                  className={`text-[11.5px] flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white ${confirmClear ? 'text-rose-300 bg-rose-500/10' : 'text-zinc-500 hover:text-zinc-200'}`}
                >
                  <Trash2 className="w-3 h-3" />
                  {confirmClear ? t('talk.clearConfirm') : t('talk.clear')}
                </button>
              </div>
            )}
            {msgs.map((m, i) => (m.role === 'user' ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-md bg-[var(--accent-dim)] border border-[var(--accent-border)] text-[14px] text-white whitespace-pre-wrap break-words">{m.text}</div>
              </div>
            ) : (
              <div key={m.id} className="flex flex-col items-start">
                <div className={`max-w-[90%] px-3.5 py-2.5 rounded-2xl rounded-bl-md border text-[14px] leading-relaxed whitespace-pre-wrap break-words ${m.chat ? 'bg-white/[0.04] border-white/[0.08] text-zinc-100' : 'bg-amber-500/10 border-amber-500/20 text-amber-100'}`} style={{ fontFamily: 'var(--chat-font-family)' }}>
                  {/* Each reply says what it is (owner, Dec 7 2026: Quick and Full, so a player knows there's a fuller one). */}
                  {m.chat && m.text !== t('talk.deeperNote') && <span data-qc-quick-tag="" className="block mb-0.5 text-[11px] font-semibold text-teal-300/90">{t('talk.replyLabel')}</span>}
                  {m.text}
                </div>
                {/* Go deeper, front and center on the latest reply (owner, Dec 4 2026: "a prominent go deeper button ... I see
                    the talk and go deeper actions a core part of the app"): the full answer with steps, pictures and video,
                    and saying "tell me more" does the same (chatMode.ts DEEPER_RULE). Earlier replies keep the small link. */}
                {m.chat && i === lastAi && m.text !== t('talk.deeperNote') ? (
                  <div className="mt-2 w-full max-w-[90%] flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <button type="button" data-qc-go-deeper="" data-qc-go-deeper-main="" disabled={busy} onClick={() => { stopAll(); onGoDeeper(questionBefore(i)); }} title={t('talk.goDeeperTitle')}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--accent-color)] text-black hover:brightness-110 shadow-[0_0_10px_var(--accent-dim)] disabled:opacity-40 flex items-center gap-2.5 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <ZoomIn className="w-4 h-4 flex-shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-bold leading-tight">{t('talk.goDeeper')}</span>
                          <span className="block text-[11px] font-medium opacity-75 leading-tight">{t('talk.goDeeperSub')}</span>
                        </span>
                      </button>
                      {!muted && (
                        <button type="button" disabled={busy || phase === 'listening'} onClick={() => sayAgain(m)} title={t('talk.sayAgain')} aria-label={t('talk.sayAgain')}
                          className="p-2 rounded-lg border border-white/10 text-zinc-400 hover:text-white disabled:opacity-40 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                          <Volume2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="ml-1 text-[11px] text-zinc-500">{t('talk.sayMore')}</div>
                  </div>
                ) : m.chat && (
                  <div className="mt-1 ml-1 flex items-center gap-1">
                    <button type="button" data-qc-go-deeper="" disabled={busy} onClick={() => { stopAll(); onGoDeeper(questionBefore(i)); }} title={t('talk.goDeeperTitle')}
                      className="px-2 py-0.5 rounded-md flex items-center gap-1 text-[11.5px] font-semibold text-[var(--accent-color)] hover:bg-[var(--accent-dim)] disabled:opacity-40 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                      <ZoomIn className="w-3 h-3" />{t('talk.goDeeper')}
                    </button>
                    {!muted && (
                      <button type="button" disabled={busy || phase === 'listening'} onClick={() => sayAgain(m)} title={t('talk.sayAgain')} aria-label={t('talk.sayAgain')}
                        className="p-1 rounded-md text-zinc-500 hover:text-white disabled:opacity-40 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white">
                        <Volume2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )))}
            {(mine || (busy && !live)) && (
              <div className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-md bg-[var(--accent-dim)] border border-[var(--accent-border)] text-[14px] text-white whitespace-pre-wrap break-words">
                  {mine || <span className="text-zinc-300 italic">{t('talk.spoken')}</span>}
                </div>
              </div>
            )}
            {liveOn && liveInfo.hearing && (
              <div className="flex justify-end">
                <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-md bg-emerald-500/10 border border-emerald-400/30 text-[14px] text-white whitespace-pre-wrap break-words">{liveInfo.hearing}</div>
              </div>
            )}
            {liveOn && liveInfo.saying && (
              <div className="flex flex-col items-start">
                <div className="max-w-[90%] px-3.5 py-2.5 rounded-2xl rounded-bl-md bg-white/[0.04] border border-emerald-400/25 text-[14px] text-zinc-100 leading-relaxed whitespace-pre-wrap break-words" style={{ fontFamily: 'var(--chat-font-family)' }}>{liveInfo.saying}</div>
              </div>
            )}
            {live && (
              <div className="flex flex-col items-start" data-qc-talk-live="">
                <div className="max-w-[90%] px-3.5 py-2.5 rounded-2xl rounded-bl-md bg-white/[0.04] border border-white/[0.08] text-[14px] text-zinc-100 leading-relaxed whitespace-pre-wrap break-words" style={{ fontFamily: 'var(--chat-font-family)' }}>{live}</div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex-shrink-0 px-3 pt-2 pb-3 border-t border-white/[0.08] bg-[#0a0b10]/90">
        {liveOn ? <LiveControls info={liveInfo} /> : (<>
        {/* (Live has its own button in the title bar since Dec 3 2026, so it isn't offered down here.) How it sounds,
            in one chip (the game's narrator, or a voice), and mute, both small; the big round button in the middle. */}
        <div className="flex items-center gap-2 mb-1">
          <VoiceChip
            immersive={narrator}
            voice={ttsVoice}
            voices={TALK_VOICES.map((v) => ({ id: v.id, name: v.name || t('talk.voiceDevice'), note: v.label ? t(v.label) : '' }))}
            labels={{ narrator: t('talk.narrator'), narratorNote: t('talk.narratorNote'), voices: t('talk.voices'), title: t('talk.voiceChip'), hear: t('talk.hear'), stopHearing: t('talk.stopHearing') }}
            onSample={(p, onEnd) => {
              stopSpeaking();
              if (phaseRef.current === 'speaking') setP('idle');
              return playVoiceSample({
                voice: p.voice || ttsVoice || 'device',
                narrator: p.immersive,
                game: gameLabel || tab.name,
                apiBase: getApiBaseUrl(),
                token: voiceToken || (async () => (auth.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null)),
                onEnd,
              });
            }}
            onPick={(p) => {
              playBlipSound(soundEnabled);
              stopSpeaking();
              if (phaseRef.current === 'speaking') setP('idle');
              onSettings(p.immersive ? { talkNarrator: true } : { talkNarrator: false, talkVoice: p.voice });
            }}
          />
          <button
            type="button"
            onClick={() => { playBlipSound(soundEnabled); setMuted(!muted); }}
            aria-pressed={muted}
            title={muted ? t('talk.unmute') : t('talk.mute')}
            aria-label={muted ? t('talk.unmute') : t('talk.mute')}
            className={`ml-auto w-8 h-8 rounded-full flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors ${muted ? 'text-rose-300 bg-rose-500/10' : 'text-zinc-400 hover:text-white hover:bg-white/10'}`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
        {/* A face for Quick over the game (Dec 7 2026, owner-only test, like Live): the same pick as Live's. */}
        {liveOffered && !FACES_TABLED && <LiveFacePicker info={liveInfo} />}
        <div className="flex flex-col items-center gap-2 pt-1.5 pb-2.5">
          <TalkMicButton
            data-qc-talk-mic=""
            look={phase === 'idle' ? 'ready' : phase}
            level={micLevel}
            disabled={busy}
            label={phase === 'listening' ? t('talk.stopListening') : phase === 'speaking' ? t('talk.stopSpeaking') : t('talk.tapToTalk')}
            onClick={() => {
              // One button: talk, done talking, or stop it speaking (the stop button it replaces did the same).
              if (phase === 'speaking') { playBlipSound(soundEnabled); stopAll(); return; }
              micTap();
            }}
          />
          <div role="status" aria-live="polite" className="min-h-[18px] text-center text-[12px] text-zinc-400 px-2">
            {note ? (
              <span className="text-rose-300">{note}</span>
            ) : liveInfo.error ? (
              <span className="text-rose-300">{liveInfo.error}</span>
            ) : (
              <>
                <b className="font-semibold text-violet-100">{phase === 'idle' ? t('talk.tapToTalk') : status}</b>
                {phase === 'listening' ? ` · ${t('talk.tapDone')}` : phase === 'speaking' ? ` · ${t('talk.tapStop')}` : phase === 'idle' && left !== null ? ` · ${t('talk.left', { n: left })}` : ''}
              </>
            )}
          </div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); sendTyped(); }} className="flex items-center gap-2 rounded-2xl bg-[#13141d] border border-white/15 focus-within:border-[var(--accent-color)] pl-3.5 pr-1.5 py-1.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            data-qc-talk-input=""
            placeholder={gameLabel ? t('talk.typeGame', { game: gameLabel }) : t('talk.type')}
            className="flex-1 min-w-0 bg-transparent text-[14px] text-white outline-none placeholder:text-zinc-500"
          />
          <button type="submit" disabled={!text.trim() || busy} aria-label={t('chat.send')}
            className="p-2 rounded-xl bg-[var(--accent-color)] text-black disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
            <Send className="w-4 h-4" />
          </button>
        </form>
        </>)}
      </div>
    </div>
  );
}
