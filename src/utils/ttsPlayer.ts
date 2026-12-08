/**
 * Seamless playback of a spoken answer that arrives in pieces (/api/tts streams one WAV per few sentences). Each piece
 * is decoded as it arrives, in order, and scheduled on the audio clock to start exactly when the previous one ends: no
 * gap while the next file loads, no click where one stops and the next starts (5 ms fades at each join, over what is
 * near-silence anyway). Stopping cuts everything at once.
 */
const FADE = 0.005;
// One audio context for every answer (browsers allow only a few at a time).
let shared: AudioContext | null = null;
function sharedCtx(): AudioContext {
  if (!shared || shared.state === 'closed') {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    shared = new Ctx();
  }
  return shared;
}

/**
 * Called from a tap or click (owner, Dec 4 2026: the web app's voice "seems inconsistent"): phone browsers only let a
 * page make sound once a tap has started it, and a reply arrives seconds after the tap. This starts the shared audio
 * (and the device voice) inside the tap, so a reply that comes later is heard; on iPhones it also asks for media
 * playback, so the voice isn't muted by the ring/silent switch.
 */
/**
 * Before the microphone (owner, Dec 6 2026: Talk's mic "isn't available" on an iPhone with the mic allowed): an iPhone
 * won't record while the page asks for playback only (unlockAudio), so the page lets Safari choose while it records.
 */
export function audioForMic(): void {
  try {
    const nav = navigator as any;
    if (nav.audioSession && nav.audioSession.type === 'playback') nav.audioSession.type = 'auto';
  } catch { /* older browsers */ }
}

/** After the microphone: playback again, so the voice isn't muted by the ring/silent switch. */
export function audioAfterMic(): void {
  try {
    const nav = navigator as any;
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* older browsers */ }
}

export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const nav = navigator as any;
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* older browsers */ }
  try {
    const ctx = sharedCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    // A moment of silence, played inside the tap.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* no Web Audio */ }
  try {
    const ss = window.speechSynthesis;
    if (ss && !(window as any)._qcSpeechUnlocked) {
      (window as any)._qcSpeechUnlocked = true;
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      ss.speak(u);
    }
  } catch { /* no device voice */ }
}

/**
 * Someone else speaking the voice (Dec 7 2026, owner-only test: a face in the orb lip-synced to Quick's reply). Before
 * the first piece is heard the player asks `ready` (which may wait a moment for the face); when it says yes, each piece
 * goes to `piece` as it's scheduled and the player's own output stays silent (the face plays it, in sync with its lips).
 */
export type VoiceTap = {
  ready: () => Promise<boolean>;
  piece: (buf: AudioBuffer) => void;
  /** Everything has played (false) or it was stopped (true). */
  done: (stopped: boolean) => void;
};

export class TtsPlayer {
  private ctx: AudioContext;
  private out: GainNode;
  private sources: AudioBufferSourceNode[] = [];
  private nextAt = 0;
  private chain: Promise<void> = Promise.resolve();
  private pending = 0;
  private finished = false;
  private stopped = false;
  private ended = false;
  private meter: AnalyserNode | null = null;
  private meterBuf: Float32Array | null = null;
  private tapAsked = false;
  private tapOn = false;

  constructor(private onEnd: () => void, ctx?: AudioContext, private tap?: VoiceTap) {
    this.ctx = ctx || sharedCtx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.out = this.ctx.createGain();
    this.out.connect(this.ctx.destination);
  }

  /**
   * How loud the voice is right now, 0 to 1 (Dec 1 2026: the orb moves with the narrator's voice). A tap on the output,
   * made the first time it's asked for; it changes nothing that's heard.
   */
  level(): number {
    if (this.stopped) return 0;
    if (!this.meter) {
      this.meter = this.ctx.createAnalyser();
      this.meter.fftSize = 512;
      this.meterBuf = new Float32Array(this.meter.fftSize);
      this.out.connect(this.meter);
    }
    this.meter.getFloatTimeDomainData(this.meterBuf!);
    let sum = 0;
    for (const v of this.meterBuf!) sum += v * v;
    return loudness(Math.sqrt(sum / this.meterBuf!.length));
  }

  /** A piece of the answer (a data: URL or the file's bytes), played after the ones before it. */
  enqueue(audio: string | ArrayBuffer): void {
    if (this.stopped) return;
    this.pending++;
    const bytes = typeof audio === 'string' ? dataUrlBytes(audio) : Promise.resolve(audio);
    // Decoding runs alongside, but pieces are scheduled strictly in the order they came.
    const decoded = bytes.then((b) => this.ctx.decodeAudioData(b.slice(0))).catch(() => null);
    this.chain = this.chain.then(async () => {
      const buf = await decoded;
      // The first piece: a face that will speak it is waited for (it says how long it waits).
      if (buf && this.tap && !this.tapAsked && !this.stopped) {
        this.tapAsked = true;
        this.tapOn = await this.tap.ready().catch(() => false);
        if (this.tapOn && !this.stopped) this.out.gain.value = 0;
      }
      this.pending--;
      if (buf && !this.stopped) this.schedule(buf);
      this.maybeEnd();
    });
  }

  /** Resolves once everything given so far has played (or the player was stopped). */
  async drained(): Promise<void> {
    await this.chain;
    const left = this.nextAt - this.ctx.currentTime;
    if (left > 0 && !this.stopped) await new Promise((r) => setTimeout(r, left * 1000));
  }

  /** No more pieces are coming: the player ends when the last one has played. */
  finish(): void {
    this.finished = true;
    this.chain = this.chain.then(() => this.maybeEnd());
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const s of this.sources) { try { s.onended = null; s.stop(); } catch { /* already stopped */ } }
    this.tapDone(true);
    this.sources = [];
    try { this.out.disconnect(); } catch { /* */ }
  }

  private schedule(buf: AudioBuffer): void {
    const now = this.ctx.currentTime;
    // The first piece (or one that arrived after the last finished): a moment from now; otherwise right on the end of
    // the previous one.
    const at = Math.max(this.nextAt, now + 0.03);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    const end = at + buf.duration;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + FADE);
    g.gain.setValueAtTime(1, Math.max(at + FADE, end - FADE));
    g.gain.linearRampToValueAtTime(0, end);
    src.connect(g);
    g.connect(this.out);
    src.onended = () => {
      this.sources = this.sources.filter((s) => s !== src);
      this.maybeEnd();
    };
    src.start(at);
    this.sources.push(src);
    if (this.tapOn) this.tap?.piece(buf);
    this.nextAt = end;
  }

  private tapFinished = false;
  /** The tap hears the end once (stopped or played out), whether or not it spoke. */
  private tapDone(stopped: boolean): void {
    if (!this.tap || this.tapFinished) return;
    this.tapFinished = true;
    this.tap.done(stopped);
  }

  private maybeEnd(): void {
    if (this.ended || this.stopped || !this.finished || this.pending > 0 || this.sources.length) return;
    this.ended = true;
    this.tapDone(false);
    this.onEnd();
  }
}

async function dataUrlBytes(url: string): Promise<ArrayBuffer> {
  const comma = url.indexOf(',');
  const bin = atob(url.slice(comma + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** A sound's loudness (RMS) as 0 to 1 for the orb: quiet speech near 0.3, loud near 1, silence 0. */
export function loudness(rms: number): number {
  if (!(rms > 0.004)) return 0;
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 50) / 38));
}
