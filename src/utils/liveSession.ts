/**
 * Live mode alpha, step 1: the voice core on the desktop (owner, Dec 3 2026). One Live session at a time, talking with
 * Gemini Live directly:
 *  - the server hands out a locked, short-lived key (liveMode.ts): model, instructions, voice and tools are fixed in it;
 *  - the player's voice goes up while push-to-talk is held (the Quest Compendium button, the voice shortcut, the orb, or
 *    the Live panel's button), or all the time with "open mic" (headphones: Live would hear itself through speakers);
 *  - one frame of the game's screen a second (768 wide, as tested), skipped while the screen hasn't changed; our own
 *    overlays are kept out of the capture while Live watches (main.cjs live-capture);
 *  - Live's voice is played as it arrives and stops the moment the player talks over it;
 *  - each reply is written into the Talk conversation and shown as a caption on the pop-up card;
 *  - it ends at the session limit (20 min), at the daily cap ($5), or when the player ends it; the cost comes from
 *    Live's own usage reports (liveCost.ts) and is reported to the server every 30 s and at the end.
 * Google closes a Live connection every few minutes (it says so first: goAway); the session carries on over a new one
 * with its resumption handle, which doesn't use up the key.
 */
import type { GoogleGenAI, LiveServerMessage, Session } from '@google/genai';
import { getApiBaseUrl } from './api';
import { liveCostOf, LIVE_SEARCH_USD } from './liveCost';

export type LiveLine = { id: string; who: 'you' | 'qc'; text: string; at: number };
export type MicMode = 'hold' | 'open';
export type LiveInfo = {
  state: 'off' | 'starting' | 'live' | 'ending';
  listening: boolean;
  speaking: boolean;
  seconds: number;
  usd: number;
  spentToday: number;
  dailyUsd: number;
  sessionMinutes: number;
  error: string;
  lines: LiveLine[];
  hearing: string;
  saying: string;
  micMode: MicMode;
  game: string;
  /** Live's face in the orb (Dec 7 2026, owner-only test): none, the drawn companion, or a realistic one. */
  face: LiveFace;
  /** What the realistic face last said went wrong, if anything. */
  faceNote: string;
};
export type LiveFace = 'off' | 'drawn' | 'real';
/**
 * Faces are tabled (owner, Dec 8 2026: "Using the faces is too expensive so let's table it altogether"): no face in
 * Live or Quick and no picker, whatever was picked before; the server gives no face sessions either (liveMode.ts
 * FACES). The code stays for when they come back.
 */
export const FACES_TABLED = true;
const FACE_KEY = 'qc-live-face';
/** How long a reply waits for the face's session to open before it's heard as usual. */
const FACE_WAIT_MS = 2500;
/** A realistic face's session closes this long after the last reply (Anam counts every open minute). */
const FACE_IDLE_MS = 10_000;
const AVATAR_KEY = 'qc-live-avatar';
export type LiveStart = {
  game: string;
  place?: string;
  language?: string;
  immersive?: boolean;
  voice?: string;
  micDeviceId?: string;
  token: () => Promise<string | null>;
  /** Each finished exchange (what the player said, what Live said), for the Talk conversation. */
  onTurn?: (you: string, qc: string) => void;
  /** Where the player is, as they told Live or as an area banner showed it (Live's set_place): the app's place, confirmed. */
  onPlace?: (place: string) => void;
};

const MIC_KEY = 'qc_live_mic';
const FRAME_W = 768;
const REPORT_MS = 30_000;
/** Without a change on screen, a frame still goes up this often (so "the latest frame" is never stale for long). */
const KEEPALIVE_FRAME_MS = 10_000;
/** How far ahead of now a reply's first piece of voice is played (room for the next pieces to arrive in time). */
const START_LEAD_S = 0.3;
/** Tap-to-talk (the orb, the quick menu): stops listening if nothing at all is heard for this long. */
const AUTO_SILENT_MS = 8_000;

const api = () => (typeof window !== 'undefined' ? (window as any).electronAPI : null);

function b64OfBytes(bytes: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH) as unknown as number[]);
  return btoa(s);
}
function pcm16b64(f32: Float32Array): string {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return b64OfBytes(new Uint8Array(out.buffer));
}

class LiveController {
  info: LiveInfo = {
    state: 'off', listening: false, speaking: false, seconds: 0, usd: 0, spentToday: 0, dailyUsd: 5, sessionMinutes: 20,
    error: '', lines: [], hearing: '', saying: '', micMode: (() => { try { return localStorage.getItem(MIC_KEY) === 'open' ? 'open' : 'hold'; } catch { return 'hold'; } })(), game: '',
    face: (() => { if (FACES_TABLED) return 'off'; try { const v = localStorage.getItem(FACE_KEY); return v === 'drawn' || v === 'real' ? v : 'off'; } catch { return 'off'; } })() as LiveFace, faceNote: '',
  };
  private subs = new Set<(i: LiveInfo) => void>();
  private ai: GoogleGenAI | null = null;
  private audioOnly: unknown[] = [];
  private search = true;
  private session: Session | null = null;
  private model = '';
  private sessionId = '';
  private tokenFn: (() => Promise<string | null>) | null = null;
  private onTurn: LiveStart['onTurn'];
  private handle = '';
  private swapping = false;
  private startedAt = 0;
  private tick: ReturnType<typeof setInterval> | null = null;
  private lastReport = 0;
  private reportedUsd = 0;
  private turns = 0;
  private searches = 0;
  /** Live's look_up and set_place this session (Dec 3 2026), and how many replies used a lookup. */
  private tools: any[] = [];
  private lookups = 0;
  private lookupReplies = 0;
  private lookedUpThisTurn = false;
  private places = 0;
  private place = '';
  private onPlace: LiveStart['onPlace'];
  private mic: { stream: MediaStream; ctx: AudioContext; node: ScriptProcessorNode; src: MediaStreamAudioSourceNode } | null = null;
  private micOpen = false;
  /** The connection was made for hold to talk (the player's button marks their turn). */
  private manual = false;
  /** Live cut off mid-reply this session (Google heard the player, or something it took for them). */
  private interrupts = 0;
  /** Tap to talk with the button marking turns: when the player was last heard (the end comes from a short quiet). */
  private lastLoud = 0;
  private autoTalk: { since: number; heard: boolean } | null = null;
  private screen: { stream: MediaStream; video: HTMLVideoElement; canvas: HTMLCanvasElement; small: HTMLCanvasElement; timer: ReturnType<typeof setInterval>; last: Float32Array | null; sentAt: number } | null = null;
  private out: { ctx: AudioContext; gain: GainNode; analyser: AnalyserNode; nextAt: number; sources: Set<AudioBufferSourceNode> } | null = null;
  private you = '';
  private qc = '';

  subscribe(fn: (i: LiveInfo) => void): () => void {
    this.subs.add(fn);
    fn(this.info);
    return () => { this.subs.delete(fn); };
  }
  private set(p: Partial<LiveInfo>) {
    this.info = { ...this.info, ...p };
    for (const f of this.subs) f(this.info);
    this.toOrb();
  }

  /**
   * The orb over the game shows Live (owner, Dec 3 2026: "you can't tell just by looking"): on, listening, speaking,
   * and the seconds left (it runs down in the last two minutes). Sent when any of them changes.
   */
  private orbWas = '';
  private toOrb() {
    const i = this.info;
    const on = i.state === 'live' || i.state === 'starting';
    const left = on ? Math.max(0, Math.round(i.sessionMinutes * 60 - i.seconds)) : 0;
    const o = { on, listening: on && i.listening, speaking: on && i.speaking, left };
    const key = JSON.stringify(o);
    if (key === this.orbWas) return;
    this.orbWas = key;
    api()?.liveOrb?.(o);
  }

  /**
   * Start or end Live from anywhere (the quick menu, the orb's menu, the top bar: Dec 3 2026). Starting needs the Talk
   * tab's game and conversation, so it's asked for here and the Talk tab starts it (ChatArea shows Talk, TalkView takes
   * the request).
   */
  private startAsked = false;
  request(action: 'start' | 'stop' | 'toggle') {
    const a = action === 'toggle' ? (this.info.state === 'off' ? 'start' : 'stop') : action;
    if (a === 'stop') return void this.stop('ended');
    if (this.info.state !== 'off') return;
    this.startAsked = true;
    window.dispatchEvent(new CustomEvent('qc-live-request'));
  }
  /** Whether a start was asked for (and not taken yet); taking it clears it. */
  takeStartRequest(): boolean {
    const r = this.startAsked;
    this.startAsked = false;
    return r;
  }
  running(): boolean {
    return this.info.state === 'live' || this.info.state === 'starting';
  }

  setMicMode(m: MicMode) {
    try { localStorage.setItem(MIC_KEY, m); } catch { /* fine */ }
    this.set({ micMode: m });
    if (this.info.state !== 'live') return;
    this.listen(false);
    // The other kind of turn-taking is set when connecting: carry the conversation on over a new connection.
    const manual = m !== 'open';
    if (manual !== this.manual) { this.manual = manual; void this.swap().then(() => this.listen(m === 'open')); }
    else this.listen(m === 'open');
  }

  async start(o: LiveStart): Promise<void> {
    if (this.info.state !== 'off') return;
    // The same game again within half an hour (a new voice or the narrator starts a new session: owner, Dec 3 2026, it
    // had forgotten his correction): the conversation carries over, on screen and for Live.
    const prev = this.info.lines;
    const carry = o.game && o.game === this.info.game && prev.length && Date.now() - prev[prev.length - 1].at < 30 * 60_000 ? prev : [];
    const earlier = carry.slice(-12).map((l) => `${l.who === 'you' ? 'Player' : 'You'}: ${l.text.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n').slice(-2400);
    this.set({ state: 'starting', error: '', lines: carry, hearing: '', saying: '', usd: 0, seconds: 0, game: o.game });
    this.tokenFn = o.token;
    this.onTurn = o.onTurn;
    this.handle = '';
    this.turns = 0;
    this.searches = 0;
    this.lookups = 0;
    this.lookupReplies = 0;
    this.lookedUpThisTurn = false;
    this.places = 0;
    this.place = o.place || '';
    this.onPlace = o.onPlace;
    this.reportedUsd = 0;
    try {
      const auth = await o.token();
      // A realistic face speaks with its own voice and as its own character (owner, Dec 7 2026: "avatar specific voices
      // and persona's"): both are fixed when the session starts.
      const prof = this.info.face === 'real' ? await this.faceProfile(auth).catch(() => null) : null;
      const res = await fetch(`${getApiBaseUrl()}/api/live/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify({ game: o.game, place: o.place || '', language: o.language || '', immersive: !!o.immersive, voice: prof?.voice || o.voice || '', persona: prof?.persona || '', tools: true, earlier }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) throw new Error(String(data?.error || 'Could not start Live mode.'));
      this.sessionId = String(data.sessionId);
      this.model = String(data.model);
      this.search = data.search === true;
      this.tools = Array.isArray(data.tools) ? data.tools : [];
      this.set({ spentToday: Number(data.spentToday) || 0, dailyUsd: Number(data.dailyUsd) || 5, sessionMinutes: Number(data.sessionMinutes) || 20 });
      // (Loaded only when Live starts: the app doesn't carry Google's library otherwise.)
      const genai = await import('@google/genai');
      this.audioOnly = [genai.Modality.AUDIO];
      this.ai = new genai.GoogleGenAI({ apiKey: String(data.token), httpOptions: { apiVersion: 'v1alpha' } });
      this.manual = this.info.micMode !== 'open';
      this.interrupts = 0;
      await this.connect();
      await this.startOutput();
      await this.startMic(o.micDeviceId);
      await this.startScreen(Number(data.fps) || 1);
      this.startedAt = Date.now();
      this.lastReport = Date.now();
      this.tick = setInterval(() => this.everySecond(), 1000);
      this.set({ state: 'live' });
      this.listen(this.info.micMode === 'open');
      void this.startFace();
      console.log(`[live] started: ${this.model}, session ${this.sessionId}`);
    } catch (err: any) {
      console.warn('[live] could not start:', err?.message || err);
      await this.stop('failed', String(err?.message || 'Could not start Live mode.'));
    }
  }

  /** One Live connection (a fresh one, or the same conversation carried on with the resumption handle). */
  private connect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let ready = false;
      const timeout = setTimeout(() => { if (!ready) reject(new Error('Live mode took too long to answer.')); }, 15_000);
      const ai = this.ai!;
      let mine: Session | null = null;
      ai.live
        .connect({
          model: this.model,
          // (The key fixes the setup; the resumption handle and the search tool are ours to give.)
          config: {
            responseModalities: this.audioOnly as any,
            sessionResumption: this.handle ? { handle: this.handle } : {},
            ...(this.search || this.tools.length ? { tools: [...(this.tools.length ? [{ functionDeclarations: this.tools }] : []), ...(this.search ? [{ googleSearch: {} }] : [])] } : {}),
            // Hold to talk: the player's button says when they start and stop, not Google's ear (Dec 3 2026 video: still
            // holding the button, a short pause let Live start answering, then a sound cut it off and it started the
            // same sentence again). Open mic keeps Google's ear.
            ...(this.manual ? { realtimeInputConfig: { automaticActivityDetection: { disabled: true } } } : {}),
          },
          callbacks: {
            onopen: () => {},
            onmessage: (m: LiveServerMessage) => {
              if ((m as any).setupComplete && !ready) {
                ready = true;
                clearTimeout(timeout);
                resolve();
              }
              this.onMessage(m);
            },
            onerror: (e: any) => console.warn('[live] error:', e?.message || e),
            onclose: (e: any) => {
              clearTimeout(timeout);
              if (!ready) return reject(new Error(e?.reason || 'Live mode closed the connection.'));
              // An old connection closing after the swap to a new one: nothing to do.
              if (mine !== this.session || this.swapping) return;
              if (this.info.state !== 'live') return;
              console.log(`[live] connection closed (${e?.code} ${e?.reason || ''}): carrying on`);
              void this.swap();
            },
          },
        })
        .then((s) => {
          mine = s;
          this.session = s;
        })
        .catch((err) => {
          clearTimeout(timeout);
          reject(err);
        });
    });
  }

  /** Carry the conversation on over a new connection (goAway, or the connection dropped). */
  private async swap() {
    if (this.swapping || this.info.state !== 'live') return;
    if (!this.handle) return void this.stop('lost', 'Live mode lost the connection.');
    this.swapping = true;
    const old = this.session;
    try {
      await this.connect();
      try { old?.close(); } catch { /* fine */ }
      console.log('[live] carried on over a new connection');
    } catch (err: any) {
      console.warn('[live] could not carry on:', err?.message || err);
      this.swapping = false;
      return void this.stop('lost', 'Live mode lost the connection.');
    }
    this.swapping = false;
  }

  private onMessage(m: LiveServerMessage) {
    const any = m as any;
    const r = any.sessionResumptionUpdate;
    if (r?.resumable && r.newHandle) this.handle = String(r.newHandle);
    if (any.goAway) void this.swap();
    if (any.toolCall?.functionCalls?.length) void this.answerTools(any.toolCall.functionCalls);
    const u = any.usageMetadata;
    if (u) this.set({ usd: this.info.usd + liveCostOf(u) });
    const sc = any.serverContent;
    if (!sc) return;
    if (sc.inputTranscription?.text) {
      this.wakeFace(); // (open mic: the player has started talking)
      this.you += sc.inputTranscription.text;
      if (this.autoTalk) this.autoTalk.heard = true;
      this.set({ hearing: this.you.trim() });
    }
    if (sc.outputTranscription?.text) {
      this.qc += sc.outputTranscription.text;
      this.set({ saying: this.qc.trim() });
    }
    const parts: any[] = sc.modelTurn?.parts || [];
    for (const p of parts) {
      const d = p?.inlineData;
      if (d?.data && String(d.mimeType || '').startsWith('audio/')) {
        // Live has started answering: a tap-to-talk stops listening now (it would hear its own voice otherwise).
        if (this.autoTalk) this.talk('end');
        this.play(String(d.data), Number(String(d.mimeType).match(/rate=(\d+)/)?.[1]) || 24000);
      }
    }
    const q = sc.groundingMetadata?.webSearchQueries;
    if (Array.isArray(q) && q.length) {
      this.searches += q.length;
      this.set({ usd: this.info.usd + q.length * LIVE_SEARCH_USD });
    }
    if (sc.turnComplete || sc.interrupted) {
      if (this.faceReady) api()?.liveFace?.({ type: sc.interrupted ? 'stop' : 'end' });
      if (sc.interrupted) this.facePending = [];
      this.faceSkipTurn = false;
      this.faceIdleLater();
    }
    if (sc.interrupted) {
      this.interrupts++;
      console.log(`[live] interrupted (listening: ${this.micOpen}, hold to talk: ${this.manual})`);
      this.silence();
    }
    if (sc.turnComplete || sc.interrupted) this.finishTurn();
  }

  /**
   * Live's tools (Dec 3 2026): look_up goes to the server (checked facts, then a quick sourced answer) and its answer
   * back to Live; set_place sets the app's place for this game, confirmed, and the lookups use it from then on.
   */
  private async answerTools(calls: any[]) {
    const responses = await Promise.all(calls.map(async (c) => {
      const args = c?.args || {};
      let result = '';
      if (c?.name === 'set_place') {
        const place = String(args.place || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (place) {
          this.place = place;
          this.places++;
          console.log(`[live] place set: ${place}`);
          try { this.onPlace?.(place); } catch { /* the place is a convenience */ }
        }
        result = place ? `Recorded: ${place}.` : 'No place given.';
      } else if (c?.name === 'look_up') {
        this.lookups++;
        this.lookedUpThisTurn = true;
        const t0 = Date.now();
        try {
          const auth = await this.tokenFn?.();
          const res = await fetch(`${getApiBaseUrl()}/api/live/lookup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
            body: JSON.stringify({ sessionId: this.sessionId, question: String(args.question || ''), place: this.place }),
          });
          const data: any = await res.json().catch(() => ({}));
          result = String(data?.text || data?.error || 'Nothing found.');
          if (Number(data?.usd) > 0) this.set({ usd: this.info.usd + Number(data.usd) });
          console.log(`[live] look_up (${((Date.now() - t0) / 1000).toFixed(1)} s): ${String(args.question || '').slice(0, 80)}`);
        } catch {
          result = 'The lookup failed: say you are not sure rather than guess.';
        }
      } else {
        result = 'Unknown tool.';
      }
      return { id: c?.id, name: c?.name, response: { result } };
    }));
    if (this.info.state !== 'live') return;
    // Live sometimes answers from memory while the lookup runs, then says it all again from the result (owner, Dec 3
    // 2026: "Why did you say that twice?"). What it already said goes back with the result.
    const said = this.qc.replace(/\s+/g, ' ').trim();
    if (said.length > 40) {
      for (const r of responses) {
        if (r.name !== 'look_up') continue;
        r.response.result += `\n\nYou already said to the player: "${said.slice(-600)}". Don't say it again. If this agrees, add nothing (or one missing detail in a few words); if it differs, correct yourself in one short sentence.`;
      }
    }
    try { (this.session as any)?.sendToolResponse({ functionResponses: responses }); } catch (e: any) { console.warn('[live] tool answer not sent:', e?.message || e); }
  }

  private finishTurn() {
    const you = this.you.trim();
    const qc = this.qc.trim();
    this.you = '';
    this.qc = '';
    if (!you && !qc) return;
    this.turns++;
    if (this.lookedUpThisTurn && qc) this.lookupReplies++;
    if (qc) this.lookedUpThisTurn = false;
    const at = Date.now();
    const lines = [...this.info.lines];
    if (you) lines.push({ id: `l${at}y`, who: 'you', text: you, at });
    if (qc) lines.push({ id: `l${at}q`, who: 'qc', text: qc, at: at + 1 });
    this.set({ lines: lines.slice(-40), hearing: '', saying: '' });
    try { this.onTurn?.(you, qc); } catch { /* the conversation is a convenience */ }
    // The caption over the game, as Talk's replies have (not read aloud: Live already said it).
    if (qc) api()?.answerArrived?.({ id: `live${at}`, question: you.slice(0, 200), title: '', text: qc.slice(0, 6000), steps: [], model: 'Live', place: '', combat: false, picture: null, immersive: false, talk: true, readAloud: false });
  }

  // ---- The player's voice ----------------------------------------------------------------------------------------

  private async startMic(deviceId?: string) {
    const want: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
    const stream = await (deviceId
      ? navigator.mediaDevices.getUserMedia({ audio: { ...want, deviceId: { exact: deviceId } } }).catch(() => navigator.mediaDevices.getUserMedia({ audio: want }))
      : navigator.mediaDevices.getUserMedia({ audio: want }));
    // Live wants 16 kHz, 16-bit mono: the audio context resamples the microphone for us.
    const ctx = new AudioContext({ sampleRate: 16000 });
    const src = ctx.createMediaStreamSource(stream);
    const node = ctx.createScriptProcessor(2048, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    node.onaudioprocess = (ev) => {
      if (!this.micOpen || !this.session || this.swapping) return;
      const f32 = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < f32.length; i += 4) sum += f32[i] * f32[i];
      const level = Math.sqrt(sum / (f32.length / 4));
      api()?.orbLevel?.(Math.min(1, level * 6));
      // A tap with the button marking turns: the player's turn ends after a short quiet once they've spoken, or
      // after a while with nothing said.
      if (this.manual && this.autoTalk) {
        const now = Date.now();
        if (level > 0.02) { this.lastLoud = now; this.autoTalk.heard = true; }
        if ((this.autoTalk.heard && now - this.lastLoud > 1200) || (!this.autoTalk.heard && now - this.autoTalk.since > 8000)) {
          const said = this.autoTalk.heard;
          setTimeout(() => this.talk(said ? 'end' : 'cancel'), 0);
        }
      }
      try { this.session.sendRealtimeInput({ audio: { data: pcm16b64(f32), mimeType: 'audio/pcm;rate=16000' } }); } catch { /* the connection is being swapped */ }
    };
    src.connect(node);
    node.connect(mute);
    mute.connect(ctx.destination);
    this.mic = { stream, ctx, node, src };
  }

  /** Listening on or off (the orb shows it). Off sends "the player stopped", so Live answers straight away. */
  private listen(on: boolean) {
    if (this.micOpen === on) return;
    this.micOpen = on;
    this.set({ listening: on });
    api()?.talkListening?.(on);
    if (on) {
      this.silence(); // the player talking over Live stops its voice at once
      this.lastLoud = 0;
      if (this.manual) try { this.session?.sendRealtimeInput({ activityStart: {} }); } catch { /* fine */ }
    } else {
      try { this.session?.sendRealtimeInput(this.manual ? { activityEnd: {} } : { audioStreamEnd: true }); } catch { /* fine */ }
      api()?.orbLevel?.(0);
    }
  }

  /**
   * Push-to-talk from the app's controls (ControllerLayer 'talk-*' while Live runs, and the Live panel's button):
   * 'tstart' listens until 'end' (a held button); 'tauto' listens until Live starts answering (a tap: the orb, the
   * quick menu's Talk); 'cancel' stops listening.
   */
  talk(state: string) {
    if (this.info.state !== 'live') return;
    if (this.info.micMode === 'open') {
      if (state === 'tauto') api()?.voiceDone?.('cancel');
      return;
    }
    if (state === 'tstart' || state === 'tauto' || state === 'start' || state === 'auto') {
      this.wakeFace();
      this.autoTalk = state === 'tauto' || state === 'auto' ? { since: Date.now(), heard: false } : null;
      this.listen(true);
    } else if (state === 'end' || state === 'cancel') {
      if (this.autoTalk) api()?.voiceDone?.('end');
      this.autoTalk = null;
      this.listen(false);
    }
  }

  /** Typed to Live (the panel's box): the same conversation, without speaking. */
  say(text: string) {
    const t = String(text || '').trim();
    if (!t || this.info.state !== 'live' || !this.session) return;
    this.silence();
    this.wakeFace();
    this.you = t;
    this.set({ hearing: t });
    try { this.session.sendRealtimeInput({ text: t }); } catch { /* fine */ }
  }

  // ---- Live's voice ---------------------------------------------------------------------------------------------

  private async startOutput() {
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    gain.connect(analyser);
    analyser.connect(ctx.destination);
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    this.out = { ctx, gain, analyser, nextAt: 0, sources: new Set() };
  }

  private play(b64: string, rate: number) {
    const o = this.out;
    if (!o) return;
    // The realistic face speaks Live's voice itself, in sync with its lips (the app's own playback is silent meanwhile).
    // Its session still opening: the reply waits for it a moment (at most FACE_WAIT_MS), then is heard as usual.
    if (this.info.face === 'real' && !this.faceSkipTurn) {
      this.faceActive();
      if (this.faceReady) api()?.liveFace?.({ type: 'pcm', data: b64, rate });
      else {
        this.wakeFace();
        if (this.faceStarting || this.faceConnecting) {
          this.facePending.push([b64, rate]);
          if (!this.facePendingTimer) this.facePendingTimer = setTimeout(() => this.faceGiveUp(), FACE_WAIT_MS);
          return;
        }
      }
    }
    const bin = atob(b64);
    const n = bin.length >> 1;
    if (!n) return;
    const buf = o.ctx.createBuffer(1, n, rate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const v = (bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8)) << 16 >> 16;
      ch[i] = v / 0x8000;
    }
    const s = o.ctx.createBufferSource();
    s.buffer = buf;
    s.connect(o.gain);
    // A reply's first piece starts a little later than it could, so the pieces after it arrive before they're due
    // (Dec 3 2026, real game: the voice paused and started again mid-answer when a piece came late).
    const now = o.ctx.currentTime;
    const at = o.nextAt > now + 0.005 ? o.nextAt : now + (o.sources.size ? 0.02 : START_LEAD_S);
    s.start(at);
    o.nextAt = at + buf.duration;
    o.sources.add(s);
    s.onended = () => {
      o.sources.delete(s);
      if (!o.sources.size) this.speaking(false);
    };
    this.speaking(true);
  }

  /** Stop Live's voice now (the player talked over it, or Live was interrupted). */
  private silence() {
    const o = this.out;
    if (!o) return;
    for (const s of o.sources) { try { s.onended = null; s.stop(); } catch { /* fine */ } }
    o.sources.clear();
    o.nextAt = 0;
    this.speaking(false);
  }

  private speaking(on: boolean) {
    if (this.info.speaking === on) return;
    this.set({ speaking: on });
    // The game quieter while Live speaks (as for Talk), and the orb moving with the voice.
    api()?.liveSpeaking?.(on);
    if (this.levelTimer) { clearInterval(this.levelTimer); this.levelTimer = null; }
    if (!on) return void api()?.orbLevel?.(0);
    // Live's voice moves the orb (and its ring), 20 times a second while it speaks.
    const a = this.out?.analyser;
    if (!a) return;
    const buf = new Float32Array(a.fftSize);
    this.levelTimer = setInterval(() => {
      a.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 2) sum += buf[i] * buf[i];
      api()?.orbLevel?.(Math.min(1, Math.sqrt(sum / (buf.length / 2)) * 5));
    }, 50);
  }
  private levelTimer: ReturnType<typeof setInterval> | null = null;

  // ---- The screen -------------------------------------------------------------------------------------------------

  private async startScreen(fps: number) {
    const src = await api()?.liveCapture?.(true);
    if (!src?.sourceId) throw new Error('Could not see the game screen.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.sourceId, maxWidth: 1920, maxHeight: 1920, maxFrameRate: 5 } } as any,
    });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement('canvas');
    const small = document.createElement('canvas');
    small.width = 32;
    small.height = 18;
    const every = Math.round(1000 / Math.max(0.2, Math.min(2, fps)));
    const timer = setInterval(() => void this.sendFrame(), every);
    this.screen = { stream, video, canvas, small, timer, last: null, sentAt: 0 };
    void this.sendFrame();
  }

  private async sendFrame() {
    const sc = this.screen;
    if (!sc || !this.session || this.swapping || this.info.state !== 'live') return;
    const vw = sc.video.videoWidth;
    const vh = sc.video.videoHeight;
    if (!vw || !vh) return;
    // Unchanged screen (a menu, a pause): nothing new to send, except now and then.
    const sctx = sc.small.getContext('2d', { willReadFrequently: true })!;
    sctx.drawImage(sc.video, 0, 0, 32, 18);
    const px = sctx.getImageData(0, 0, 32, 18).data;
    const g = new Float32Array(32 * 18);
    for (let i = 0; i < g.length; i++) g[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11;
    let diff = Infinity;
    if (sc.last) { diff = 0; for (let i = 0; i < g.length; i++) diff += Math.abs(g[i] - sc.last[i]); diff /= g.length; }
    if (diff < 1.5 && Date.now() - sc.sentAt < KEEPALIVE_FRAME_MS) return;
    sc.last = g;
    const w = Math.min(FRAME_W, vw);
    const h = Math.round((vh * w) / vw);
    if (sc.canvas.width !== w || sc.canvas.height !== h) { sc.canvas.width = w; sc.canvas.height = h; }
    sc.canvas.getContext('2d')!.drawImage(sc.video, 0, 0, w, h);
    const blob: Blob | null = await new Promise((r) => sc.canvas.toBlob(r, 'image/jpeg', 0.72));
    if (!blob || !this.session) return;
    const data = b64OfBytes(new Uint8Array(await blob.arrayBuffer()));
    try {
      this.session.sendRealtimeInput({ video: { data, mimeType: 'image/jpeg' } });
      sc.sentAt = Date.now();
    } catch { /* the connection is being swapped */ }
  }

  // ---- Limits, reports, the end -----------------------------------------------------------------------------------

  private everySecond() {
    if (this.info.state !== 'live') return;
    const seconds = (Date.now() - this.startedAt) / 1000;
    this.set({ seconds });
    if (this.autoTalk && !this.autoTalk.heard && Date.now() - this.autoTalk.since > AUTO_SILENT_MS) this.talk('cancel');
    if (seconds >= this.info.sessionMinutes * 60) return void this.stop('time', '');
    if (this.info.spentToday + this.info.usd >= this.info.dailyUsd) return void this.stop('cap', `Live mode has used today's $${this.info.dailyUsd} limit.`);
    if (Date.now() - this.lastReport >= REPORT_MS) void this.report(false);
  }

  private async report(done: boolean, reason = '') {
    this.lastReport = Date.now();
    if (!this.sessionId || !this.tokenFn) return;
    if (!done && this.info.usd - this.reportedUsd < 0.001) return;
    try {
      const auth = await this.tokenFn();
      const res = await fetch(`${getApiBaseUrl()}/api/live/usage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify({ sessionId: this.sessionId, usd: this.info.usd, seconds: this.info.seconds, turns: this.turns, searches: this.searches, lookups: this.lookups, lookupReplies: this.lookupReplies, places: this.places, interrupts: this.interrupts, done, reason }),
      });
      const data: any = await res.json().catch(() => ({}));
      this.reportedUsd = this.info.usd;
      // The day's total includes this session's reported part: keep the cap check on the rest.
      if (typeof data?.spentToday === 'number') this.set({ spentToday: Math.max(0, data.spentToday - this.info.usd) });
    } catch { /* the next report carries it */ }
  }

  /** End the session: everything stopped and let go, the cost reported. `error` is shown in the panel. */
  // ---- Live's face (Dec 7 2026, owner-only test) ------------------------------------------------------------------
  // Owner: "the orb can expand and the person's face comes up in it and you can talk to it". Drawn: our own companion,
  // free, moving with Live's voice (the orb's level). Real: Anam's realistic face, sent Live's voice (audio passthrough;
  // its own model and voice are never used); once it's ready the app's own playback goes quiet and the face speaks.

  private faceReady = false;
  /** Getting a session's token from the server. */
  private faceStarting = false;
  /** The token sent to the face; its video is on its way. */
  private faceConnecting = false;
  private faceUnsub: (() => void) | null = null;
  /** Live's voice waiting for the face's session to open (a reply's first moments). */
  private facePending: [string, number][] = [];
  private facePendingTimer: ReturnType<typeof setTimeout> | null = null;
  /** This reply is heard as usual (the face didn't open in time). */
  private faceSkipTurn = false;
  private faceIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private faceImage = '';

  /** Off, drawn or real (remembered); while Live is on it changes at once (a face's voice from the next Live). */
  setFace(f: LiveFace) {
    try { localStorage.setItem(FACE_KEY, f); } catch { /* fine */ }
    this.set({ face: f, faceNote: '' });
    if (this.info.state !== 'live') return;
    this.stopFace();
    void this.startFace();
  }
  /** The realistic face to use (an Anam avatar id). */
  setAvatar(id: string) {
    try { localStorage.setItem(AVATAR_KEY, id); } catch { /* fine */ }
    this.faceImage = '';
    if (this.info.state === 'live' && this.info.face === 'real') { this.stopFace(); void this.startFace(); }
  }
  avatar(): string {
    try { return localStorage.getItem(AVATAR_KEY) || ''; } catch { return ''; }
  }

  /** The face's voice and persona (the server keeps them; the first time it suggests them from the face). */
  private async faceProfile(auth: string | null): Promise<{ voice: string; persona: string } | null> {
    const h = auth ? { Authorization: `Bearer ${auth}` } : {};
    let id = this.avatar();
    if (!id || !this.faceImage) {
      const r = await fetch(`${getApiBaseUrl()}/api/live/avatars`, { headers: h });
      const d: any = await r.json().catch(() => ({}));
      const list: any[] = Array.isArray(d.avatars) ? d.avatars : [];
      const a = list.find((x) => x.id === id) || list[0];
      if (!a) return null;
      if (!id) { id = a.id; try { localStorage.setItem(AVATAR_KEY, id); } catch { /* fine */ } }
      this.faceImage = String(a.image || '');
    }
    const r = await fetch(`${getApiBaseUrl()}/api/live/avatar-profile?id=${encodeURIComponent(id)}`, { headers: h });
    const d: any = await r.json().catch(() => ({}));
    return r.ok && d?.voice ? { voice: String(d.voice), persona: String(d.persona || '') } : null;
  }

  private async startFace() {
    const f = this.info.face;
    if (f === 'off') return;
    if (!this.faceUnsub) this.faceUnsub = api()?.onLiveFaceStatus?.((st: string) => this.faceStatus(st)) || null;
    if (f === 'drawn') return void api()?.liveFace?.({ type: 'start', mode: 'drawn' });
    // A realistic face: its still picture now; a session only while there's talking (Anam counts every open minute).
    if (!this.faceImage) await this.faceProfile(await this.tokenFn?.().catch(() => null) ?? null).catch(() => null);
    api()?.liveFace?.({ type: 'start', mode: 'real', image: this.faceImage });
  }

  /** The player started asking: open the face's session now, so it's ready when Live answers. */
  private wakeFace() {
    if (this.info.face !== 'real' || this.info.state !== 'live') return;
    this.faceActive();
    if (this.faceReady || this.faceStarting || this.faceConnecting) return;
    void this.newRealFace();
  }

  private async newRealFace() {
    this.faceStarting = true;
    try {
      const auth = await this.tokenFn?.();
      const res = await fetch(`${getApiBaseUrl()}/api/live/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
        body: JSON.stringify({ avatarId: this.avatar() }),
      });
      const d: any = await res.json().catch(() => ({}));
      if (!res.ok || !d?.sessionToken) throw new Error(String(d?.error || 'No face from the server.') + (d?.detail ? ` (${d.detail})` : ''));
      if (this.info.face !== 'real' || this.info.state !== 'live') return;
      this.faceConnecting = true;
      api()?.liveFace?.({ type: 'connect', token: d.sessionToken, rate: 24000 });
    } catch (e: any) {
      console.warn('[live] face:', e?.message || e);
      this.set({ faceNote: String(e?.message || e).slice(0, 200) });
      this.faceGiveUp();
    } finally {
      this.faceStarting = false;
    }
  }

  private faceStatus(st: string) {
    console.log(`[live] face: ${st}`);
    this.faceConnecting = false;
    this.faceReady = st === 'ready' && this.info.face === 'real' && this.info.state === 'live';
    if (this.out) this.out.gain.gain.value = this.faceReady ? 0 : 1;
    if (this.faceReady) {
      // Live's voice that waited goes to the face (and, silent, to the app's own playback: the game's volume and the
      // speaking state keep their timing).
      if (this.facePendingTimer) { clearTimeout(this.facePendingTimer); this.facePendingTimer = null; }
      const waiting = this.facePending;
      this.facePending = [];
      for (const [b64, rate] of waiting) this.play(b64, rate);
      this.set({ faceNote: '' });
      this.faceIdleLater();
      return;
    }
    if (st.startsWith('error')) this.set({ faceNote: st.replace(/^error:\s*/, '').slice(0, 200) });
    if (this.facePending.length) this.faceGiveUp();
  }

  /** The face didn't open in time: this reply is heard as usual. */
  private faceGiveUp() {
    if (this.facePendingTimer) { clearTimeout(this.facePendingTimer); this.facePendingTimer = null; }
    const waiting = this.facePending;
    this.facePending = [];
    if (!waiting.length) return;
    this.faceSkipTurn = true;
    if (this.out && !this.faceReady) this.out.gain.gain.value = 1;
    for (const [b64, rate] of waiting) this.play(b64, rate);
  }

  /** Something's happening: the face's session stays open. */
  private faceActive() {
    if (this.faceIdleTimer) { clearTimeout(this.faceIdleTimer); this.faceIdleTimer = null; }
  }
  /** Quiet for FACE_IDLE_MS after a reply: the session closes (its still picture stays). */
  private faceIdleLater() {
    if (this.info.face !== 'real') return;
    this.faceActive();
    this.faceIdleTimer = setTimeout(() => {
      this.faceIdleTimer = null;
      if (this.info.speaking || this.info.listening || this.facePending.length) return void this.faceIdleLater();
      if (!this.faceReady && !this.faceConnecting) return;
      api()?.liveFace?.({ type: 'disconnect' });
      this.faceReady = false;
      this.faceConnecting = false;
      if (this.out) this.out.gain.gain.value = 1;
    }, FACE_IDLE_MS);
  }

  private stopFace() {
    this.faceActive();
    if (this.facePendingTimer) { clearTimeout(this.facePendingTimer); this.facePendingTimer = null; }
    this.facePending = [];
    this.faceSkipTurn = false;
    if (this.faceReady || this.faceConnecting || this.info.face !== 'off') api()?.liveFace?.({ type: 'off' });
    this.faceReady = false;
    this.faceConnecting = false;
    if (this.out) this.out.gain.gain.value = 1;
  }

  async stop(reason = 'ended', error = '') {
    if (this.info.state === 'off' || this.info.state === 'ending') return;
    const wasLive = !!this.sessionId;
    this.set({ state: 'ending' });
    if (this.tick) clearInterval(this.tick);
    this.tick = null;
    this.finishTurn();
    this.listen(false);
    this.silence();
    this.stopFace();
    try { this.session?.close(); } catch { /* fine */ }
    this.session = null;
    if (this.screen) {
      clearInterval(this.screen.timer);
      this.screen.stream.getTracks().forEach((t) => t.stop());
      this.screen = null;
    }
    api()?.liveCapture?.(false);
    if (this.mic) {
      try { this.mic.node.disconnect(); this.mic.src.disconnect(); } catch { /* fine */ }
      this.mic.stream.getTracks().forEach((t) => t.stop());
      void this.mic.ctx.close().catch(() => {});
      this.mic = null;
    }
    if (this.out) {
      void this.out.ctx.close().catch(() => {});
      this.out = null;
    }
    if (wasLive) await this.report(true, reason);
    console.log(`[live] ended (${reason}): $${this.info.usd.toFixed(3)}, ${Math.round(this.info.seconds)} s, ${this.turns} replies`);
    this.sessionId = '';
    this.ai = null;
    this.set({ state: 'off', listening: false, speaking: false, error, hearing: '', saying: '' });
  }
}

/** The one Live session (a module-wide controller: the panel, push-to-talk and the orb all reach the same one). */
export const live = new LiveController();
