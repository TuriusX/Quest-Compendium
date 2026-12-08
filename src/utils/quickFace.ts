/**
 * A face for Quick (Dec 7 2026, owner-only test; owner: "Let's go ahead and table any further development for it in
 * live mode and implement it into quick mode"). The same face as Live's (the Talk tab's Face pick: off, drawn or
 * realistic, and which face): when the player asks a Quick question over the game, the orb grows into the face; the
 * reply is spoken in the face's own voice and accent (/api/tts style 'face') and, for a realistic face, by the face
 * itself, lip-synced (Anam audio passthrough: our speech is sent to it, its own model and voice are never used).
 *
 * Anam counts every minute a session is open, even silent, so a realistic face's session opens when the player starts
 * asking (it's ready in 1-2.5 s, while the reply is still being written) and closes FACE_IDLE_MS after the reply; then
 * the face shrinks back into the orb. A reply whose face isn't ready in FACE_WAIT_MS is heard as usual.
 *
 * Live keeps its own face code (liveSession.ts); while Live is on, this does nothing.
 */
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from './api';
import { live, FACES_TABLED } from './liveSession';
import type { VoiceTap } from './ttsPlayer';

const FACE_KEY = 'qc-live-face';
const AVATAR_KEY = 'qc-live-avatar';
/** How long a reply waits for the face's session to open before it's heard as usual. */
const FACE_WAIT_MS = 2500;
/** After the reply, the face stays this long (its session open), then goes back into the orb. */
const FACE_IDLE_MS = 10_000;
/** Nothing heard of a question for this long (no reply, or one in the device's voice): the face goes away. */
const FACE_SAFETY_MS = 45_000;
/** The rate the face is sent our speech at (Anam's stream is set up with it). */
const RATE = 24000;

const api = () => (typeof window !== 'undefined' ? (window as any).electronAPI : null);
const read = (k: string) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };

export type FaceMode = 'off' | 'drawn' | 'real';
export const faceMode = (): FaceMode => { const v = read(FACE_KEY); return v === 'drawn' || v === 'real' ? v : 'off'; };
export const faceAvatar = () => read(AVATAR_KEY);

async function authHeader(): Promise<Record<string, string>> {
  const t = await auth.currentUser?.getIdToken().catch(() => null);
  return t ? { Authorization: `Bearer ${t}` } : {};
}

class QuickFace {
  private shown = false;
  /** Asked to be up (set at once; `shown` follows once its picture is in). */
  private awake = false;
  private ready = false;
  private starting = false;
  private connecting = false;
  private waiters: ((ok: boolean) => void)[] = [];
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private unsub: (() => void) | null = null;
  private image = { id: '', url: '', at: 0 };
  private speaking = false;
  /** The circle going up: the session's 'connect' is sent only after it (the card ignores one for a face not up). */
  private showing: Promise<void> = Promise.resolve();
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  /** Whether a face speaks Quick here: the desktop over the game, a face picked, and Live not on. */
  on(): boolean {
    return !FACES_TABLED && !!api()?.liveFace && faceMode() !== 'off' && !live.running();
  }
  /** The realistic face whose voice and character a Quick reply takes (for the question and its speech). */
  realFace(): string {
    return this.on() && faceMode() === 'real' ? faceAvatar() : '';
  }

  /** The player started asking a Quick question: the orb grows into the face, and a realistic one opens its session. */
  wake(): void {
    if (!this.on()) return;
    this.awake = true;
    this.later(FACE_SAFETY_MS);
    if (!this.unsub) this.unsub = api()?.onLiveFaceStatus?.((st: string) => this.status(st)) || null;
    this.showing = this.show();
    if (faceMode() === 'real' && !this.ready && !this.starting && !this.connecting) void this.connect();
  }

  /** Nothing more is coming for this question (no words heard, an error): the face goes away a little later. */
  quiet(): void {
    if (this.awake && !this.speaking) this.later(FACE_IDLE_MS);
  }

  /** For the reply's speech (TtsPlayer): the realistic face speaks it; any face hears when it's over. */
  tap(): VoiceTap | undefined {
    if (!this.on() || !this.awake) return undefined;
    const real = faceMode() === 'real';
    this.speaking = true;
    this.cancelLater();
    return {
      ready: () => (real ? this.whenReady() : Promise.resolve(false)),
      piece: (buf) => this.send(buf),
      done: (stopped) => {
        this.speaking = false;
        if (this.ready) api()?.liveFace?.({ type: stopped ? 'stop' : 'end' });
        this.later(FACE_IDLE_MS);
      },
    };
  }

  private async show() {
    const mode = faceMode();
    if (mode === 'drawn') {
      if (!this.shown) api()?.liveFace?.({ type: 'start', mode: 'drawn' });
      this.shown = true;
      return;
    }
    const id = faceAvatar();
    if (!id) return;
    // The face's picture (Anam's links last an hour): kept half an hour.
    if (this.image.id !== id || Date.now() - this.image.at > 30 * 60_000) {
      try {
        const r = await fetch(`${getApiBaseUrl()}/api/live/avatars`, { headers: await authHeader() });
        const d: any = await r.json().catch(() => ({}));
        const a = (Array.isArray(d.avatars) ? d.avatars : []).find((x: any) => x.id === id);
        this.image = { id, url: String(a?.image || ''), at: Date.now() };
      } catch { /* the circle shows without its picture until the face moves */ }
    }
    if (!this.on() || !this.awake) return;
    if (!this.shown) api()?.liveFace?.({ type: 'start', mode: 'real', image: this.image.url });
    this.shown = true;
  }

  private async connect() {
    this.starting = true;
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/live/avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
        body: JSON.stringify({ avatarId: faceAvatar() }),
      });
      const d: any = await res.json().catch(() => ({}));
      if (!res.ok || !d?.sessionToken) throw new Error(String(d?.error || 'No face from the server.') + (d?.detail ? ` (${d.detail})` : ''));
      // The token is often back before the face's picture (and so the circle): the card only takes a session for a
      // face that's up (owner, Dec 7 2026: "he is not animating at all while speaking. It is just a still picture").
      await this.showing;
      if (!this.on() || faceMode() !== 'real' || !this.awake || !this.shown) { this.flush(false); return; }
      this.connecting = true;
      api()?.liveFace?.({ type: 'connect', token: d.sessionToken, rate: RATE });
      // No word from the card: the next question tries again rather than waiting on this one for good.
      if (this.connectTimer) clearTimeout(this.connectTimer);
      this.connectTimer = setTimeout(() => {
        this.connectTimer = null;
        if (this.connecting) { console.warn('[face] quick: no answer from the face'); this.connecting = false; this.flush(false); }
      }, 15_000);
    } catch (e: any) {
      console.warn('[face] quick:', e?.message || e);
      this.flush(false);
    } finally {
      this.starting = false;
    }
  }

  private status(st: string) {
    if (live.running()) return;
    if (!this.connecting && !this.ready) return;
    console.log(`[face] quick: ${st}`);
    if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
    this.connecting = false;
    this.ready = st === 'ready' && this.awake;
    this.flush(this.ready);
  }

  /** The reply's speech waits for the face at most FACE_WAIT_MS. */
  private whenReady(): Promise<boolean> {
    if (this.ready) return Promise.resolve(true);
    if (!this.starting && !this.connecting) {
      if (!this.on() || faceMode() !== 'real') return Promise.resolve(false);
      void this.connect();
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean) => { if (!done) { done = true; resolve(ok); } };
      this.waiters.push(finish);
      setTimeout(() => finish(false), FACE_WAIT_MS);
    });
  }
  private flush(ok: boolean) {
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f(ok);
  }

  /** A piece of the reply's speech to the face: 16-bit mono at RATE, in quarter-second chunks. */
  private send(buf: AudioBuffer) {
    if (!this.ready) return;
    const pcm = toPcm16(buf, RATE);
    const step = RATE / 4;
    for (let i = 0; i < pcm.length; i += step) api()?.liveFace?.({ type: 'pcm', data: base64(pcm.subarray(i, i + step)), rate: RATE });
  }

  private cancelLater() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
  }
  /** In `ms`: the session closes and the face goes back into the orb (unless something new started meanwhile). */
  private later(ms: number) {
    this.cancelLater();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.speaking) return this.later(FACE_IDLE_MS);
      this.hide();
    }, ms);
  }
  private hide() {
    this.flush(false);
    if (this.shown || this.ready || this.connecting) api()?.liveFace?.({ type: 'off' });
    this.shown = false;
    this.awake = false;
    this.ready = false;
    this.connecting = false;
  }
}

/** Mono, resampled (linear) to `rate`, as 16-bit samples. */
export function toPcm16(buf: AudioBuffer, rate: number): Int16Array {
  const src = buf.getChannelData(0);
  const ratio = buf.sampleRate / rate;
  const n = Math.floor(src.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * ratio;
    const j = Math.floor(x);
    const f = x - j;
    const v = (src[j] || 0) * (1 - f) + (src[j + 1] ?? src[j] ?? 0) * f;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }
  return out;
}

function base64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The one Quick face (the orb, the card's speech and the question all reach the same one). */
export const quickFace = new QuickFace();
