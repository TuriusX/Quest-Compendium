import { spokenAnswer } from './spokenAnswer';
/**
 * Read aloud for a whole answer (owner, Dec 4 2026: the web app's read aloud was "not there at all in ask"). One
 * /api/tts request for the whole answer, streamed: the server sends the first sentences' sound quickly and the rest
 * as it's made, played seamlessly (TtsPlayer). If the narrator voice can't be had (a limit, the network), the device's
 * own voice reads it instead, so a tap on Read aloud always reads.
 */
import { TtsPlayer } from './ttsPlayer';
import { nextSentences, speakable, speakOnDevice } from './talkVoice';

export type ReadAloudOpts = {
  /** 'device' for the device's own voice; otherwise a narrator voice name (Puck, Kore, ...). */
  voice: string;
  /** The game's own narrator reads it (the Immersive switch). */
  immersiveGame?: string;
  apiBase: string;
  token: () => Promise<string | null>;
  onEnd: () => void;
};

export type Reading = { stop: () => void };

export function readAloud(text: string, o: ReadAloudOpts): Reading {
  text = spokenAnswer(text);
  let stopped = false;
  let ended = false;
  const ac = new AbortController();
  let player: TtsPlayer | null = null;
  const end = () => {
    if (ended) return;
    ended = true;
    if (!stopped) o.onEnd();
  };
  const onDevice = async (words: string) => {
    for (const s of nextSentences(words, 0, true).sentences) {
      if (stopped) break;
      await speakOnDevice(speakable(s), () => stopped);
    }
    end();
  };

  const device = !o.immersiveGame && (!o.voice || o.voice.toLowerCase() === 'device');
  if (device) {
    void onDevice(text);
  } else {
    void (async () => {
      let heard = 0;
      try {
        const token = await o.token();
        const res = await fetch(`${o.apiBase}/api/tts`, {
          method: 'POST',
          signal: ac.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ text, voice: o.immersiveGame ? 'puck' : o.voice, stream: true, ...(o.immersiveGame ? { style: 'immersive', game: o.immersiveGame } : {}) }),
        });
        if (!res.ok) throw new Error(`tts ${res.status}`);
        player = new TtsPlayer(end);
        const take = (line: string) => {
          try {
            const j = JSON.parse(line);
            if (j?.audioBase64) { heard++; player?.enqueue(`data:${j.mimeType || 'audio/wav'};base64,${j.audioBase64}`); }
          } catch { /* a broken line */ }
        };
        const type = res.headers.get('content-type') || '';
        if (type.includes('ndjson') && res.body) {
          // Each piece is played as soon as it arrives.
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let nl: number;
            while ((nl = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, nl).trim();
              buf = buf.slice(nl + 1);
              if (line) take(line);
            }
          }
          if (buf.trim()) take(buf.trim());
        } else {
          take(await res.text());
        }
        if (!heard) throw new Error('no sound');
        player.finish();
      } catch {
        if (stopped) return;
        // Cut off part way: what came plays to its end.
        if (heard && player) { player.finish(); return; }
        // Nothing heard: the device reads it all.
        player?.stop();
        player = null;
        await onDevice(text);
      }
    })();
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      ac.abort();
      player?.stop();
      try { window.speechSynthesis?.cancel(); } catch { /* */ }
    },
  };
}
