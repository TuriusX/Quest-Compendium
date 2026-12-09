/**
 * A short sample of a voice, to hear it before picking it (owner, Dec 8 2026: "it would be nice to be able to listen to
 * a sample of the voice in the settings when you choose it"). The five Gemini voices are recordings shipped with the
 * app (made once with /api/tts), so they play at once, cost nothing and work for everyone; the device's own voice is
 * spoken on the device; the game's narrator is made by /api/tts for the game (the server keeps it), since each game's
 * narrator sounds different.
 */
import puck from '../assets/voices/puck.mp3';
import charon from '../assets/voices/charon.mp3';
import fenrir from '../assets/voices/fenrir.mp3';
import kore from '../assets/voices/kore.mp3';
import aoede from '../assets/voices/aoede.mp3';
import { readAloud } from './readAloud';
import { speakOnDevice } from './talkVoice';

const RECORDED: Record<string, string> = { puck, charon, fenrir, kore, aoede };

export type SampleOpts = {
  /** The voice: 'device' or a Gemini voice id. */
  voice: string;
  /** The game's narrator instead (for `game`). */
  narrator?: boolean;
  game?: string;
  apiBase: string;
  token: () => Promise<string | null>;
  onEnd?: () => void;
};

let playing: { stop: () => void } | null = null;

/** Stop the sample that's playing, if one is. */
export function stopVoiceSample(): void {
  const p = playing;
  playing = null;
  p?.stop();
}

/** Play a sample (stopping any other); returns how to stop it. */
export function playVoiceSample(o: SampleOpts): { stop: () => void } {
  stopVoiceSample();
  let done = false;
  const end = () => { if (done) return; done = true; if (playing === me) playing = null; o.onEnd?.(); };
  let stopInner = () => {};
  const me = { stop: () => { if (done) return; stopInner(); end(); } };
  playing = me;
  const voice = (o.voice || 'device').toLowerCase();
  const game = (o.game || '').trim();
  if (o.narrator && game) {
    const r = readAloud("Well met, traveller. Stuck on a boss, or lost on the map? Ask, and I'll show you the way.", {
      voice: voice === 'device' ? 'puck' : voice,
      immersiveGame: game,
      apiBase: o.apiBase,
      token: o.token,
      onEnd: end,
    });
    stopInner = () => r.stop();
  } else if (RECORDED[voice] || o.narrator) {
    // (The narrator with no game is the storyteller in the chosen voice.)
    const a = new Audio(RECORDED[voice] || RECORDED.puck);
    a.onended = a.onerror = end;
    a.play().catch(end);
    stopInner = () => { a.pause(); a.src = ''; };
  } else {
    let cut = false;
    void speakOnDevice("Hi, this is your device's own voice. Stuck on a boss, or lost on the map? Just ask.", () => cut).then(end);
    stopInner = () => { cut = true; try { window.speechSynthesis?.cancel(); } catch { /* */ } };
  }
  return me;
}
