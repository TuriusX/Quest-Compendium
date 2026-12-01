/**
 * Talk replies spoken as they're written (owner, Nov 30 2026: "you talk and it talks back"). The reply arrives in
 * pieces; each finished sentence is sent to the narrator voice at once (/api/tts, the same voices as Read aloud, or
 * the device's own voice), so speaking starts with the first sentence instead of after the whole reply. Sentences are
 * fetched side by side but always played in order.
 */
import { TtsPlayer } from './ttsPlayer';

/** The sentences of `text` past `from` that are finished (all of the rest once the reply is final), and where they end. */
export function nextSentences(text: string, from: number, final: boolean): { sentences: string[]; upTo: number } {
  const s = String(text || '');
  const rest = s.slice(from);
  const out: string[] = [];
  let used = 0;
  // A sentence ends at . ! ? … (or a line break), with any closing quote or bracket, before a space or the end.
  // (Sticky: each sentence starts where the last ended, so nothing is ever skipped; "1.5" and "Mt.Gelmir" don't end one.)
  const re = /(?:[^.!?…\n]|[.!?…]+(?=[^\s.!?…"'”’)\]]))*?(?:[.!?…]+["'”’)\]]*(?=\s)|\n+)/y;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest)) && m[0]) {
    const piece = m[0].trim();
    // Very short pieces ("Yes." "OK.") wait for the next sentence, so the voice doesn't stop and start.
    if (piece.replace(/\W/g, '').length < 12 && !final) {
      const more = re.exec(rest);
      if (!more || !more[0]) break;
      const both = `${piece} ${more[0].trim()}`.trim();
      if (both) out.push(both);
      used = re.lastIndex;
      continue;
    }
    if (piece) out.push(piece);
    used = re.lastIndex;
  }
  if (final) {
    const tail = rest.slice(used).trim();
    if (tail) out.push(tail);
    used = rest.length;
  }
  return { sentences: out, upTo: from + used };
}

/** Speech as plain words: what a voice shouldn't read out (markdown marks, links) taken out. */
export function speakable(text: string): string {
  return String(text || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_#`>]/g, '').replace(/\s+/g, ' ').trim();
}

export type TalkSpeakerOpts = {
  voice: string;
  /** Immersive (the Talk tab's switch): the game's own narrator speaks (/api/tts with style 'immersive'). */
  immersiveGame?: string;
  apiBase: string;
  token: () => Promise<string | null>;
  /** Everything said (or stopped): the conversation may listen again. */
  onEnd: () => void;
};

export class TalkSpeaker {
  private upTo = 0;
  private final = false;
  private stopped = false;
  private chain: Promise<void> = Promise.resolve();
  private player: TtsPlayer | null = null;
  private aborts: AbortController[] = [];
  private device: boolean;
  private deviceLeft = 0;
  private ended = false;

  constructor(private o: TalkSpeakerOpts) {
    this.device = !o.immersiveGame && (!o.voice || o.voice.toLowerCase() === 'device');
    if (!this.device) this.player = new TtsPlayer(() => this.end());
  }

  /** The reply so far (final: it's complete). */
  feed(text: string, final = false): void {
    if (this.stopped || this.final) return;
    const { sentences, upTo } = nextSentences(text, this.upTo, final);
    this.upTo = upTo;
    for (const s of sentences) this.say(speakable(s));
    if (final) {
      this.final = true;
      if (this.device) { if (this.deviceLeft === 0) this.end(); }
      else this.chain = this.chain.then(() => { this.player?.finish(); });
    }
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const a of this.aborts) a.abort();
    this.player?.stop();
    if (this.device && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    if (!this.stopped) this.o.onEnd();
  }

  private say(sentence: string): void {
    if (!sentence) return;
    if (this.device) return this.sayOnDevice(sentence);
    // Fetched now (side by side with the others), played after the sentences before it.
    const pieces = this.fetchVoice(sentence);
    this.chain = this.chain.then(async () => {
      const got = await pieces;
      if (this.stopped) return;
      if (got.length) for (const p of got) this.player?.enqueue(p);
    });
  }

  private sayOnDevice(sentence: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(sentence);
    this.deviceLeft++;
    // Kept on window so the browser doesn't drop a long utterance before it's spoken.
    ((window as any)._qcTalkUtterances ||= []).push(u);
    u.onend = u.onerror = () => {
      this.deviceLeft--;
      ((window as any)._qcTalkUtterances || []).splice(((window as any)._qcTalkUtterances || []).indexOf(u), 1);
      if (this.final && this.deviceLeft === 0) this.end();
    };
    window.speechSynthesis.speak(u);
  }

  private async fetchVoice(text: string): Promise<string[]> {
    const ac = new AbortController();
    this.aborts.push(ac);
    try {
      const token = await this.o.token();
      const res = await fetch(`${this.o.apiBase}/api/tts`, {
        method: 'POST',
        signal: ac.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ text, voice: this.o.voice, stream: true, ...(this.o.immersiveGame ? { style: 'immersive', game: this.o.immersiveGame } : {}) }),
      });
      if (!res.ok) return [];
      const type = res.headers.get('content-type') || '';
      const out: string[] = [];
      const take = (o: any) => { if (o?.audioBase64) out.push(`data:${o.mimeType || 'audio/wav'};base64,${o.audioBase64}`); };
      if (type.includes('ndjson')) {
        for (const line of (await res.text()).split('\n')) { try { if (line.trim()) take(JSON.parse(line)); } catch { /* a broken line */ } }
      } else if (type.includes('json')) take(await res.json());
      return out;
    } catch {
      return [];
    }
  }
}
