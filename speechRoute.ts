import type { Express, RequestHandler } from 'express';
import { clientIp } from './guestGuard';
import type { Narrator } from './narrator';
import type { Reservation, SpeechBudget } from './speechBudget';
import { dayCounter, speechText } from './speechLimits';
import { spokenAnswer, speechChunks } from './src/utils/spokenAnswer';
import { ttsPcm, pcmToWav } from './ttsAudio';
import { logUsage } from './usage';

export interface SpeechDeps {
  optionalAuth: RequestHandler;
  BETA_ALL_ACCESS: boolean;
  getFirestoreDocREST: (idToken: string, uid: string) => Promise<any>;
  gameNarrator: (game: string, mayMake?: () => boolean) => Promise<Narrator | null>;
  faceProfileFor: (id: unknown) => Promise<Narrator | null>;
  getGeminiClient: () => { models: { generateContent: (request: any) => Promise<any> } };
  /** What an account may still have read aloud today (speechBudget.ts). */
  budget: SpeechBudget;
}

/** /api/tts: an answer read aloud by one of Gemini's voices. */
export function registerSpeech(app: Express, { optionalAuth, BETA_ALL_ACCESS, getFirestoreDocREST, gameNarrator, faceProfileFor, getGeminiClient, budget }: SpeechDeps) {
  const TTS_VOICE_MAP: Record<string, string> = {
    'puck': 'Puck',
    'charon': 'Charon',
    'fenrir': 'Fenrir',
    'kore': 'Kore',
    'aoede': 'Aoede',
    // Fallbacks for legacy/old keys
    'zephyr': 'Puck',
    'achernar': 'Charon',
    'orus': 'Fenrir',
    'autonoe': 'Kore',
    'leda': 'Aoede',
    'nova': 'Puck',
    'onyx': 'Charon',
    'fable': 'Aoede',
    'echo': 'Fenrir',
    'shimmer': 'Kore',
    'sage': 'Kore',
    'ash': 'Charon',
    'coral': 'Aoede',
    'alloy': 'Puck',
  };

  // In-memory audio cache to provide instant (0ms) playback for repeated voice calls
  const ttsServerCache = new Map<string, { audioBase64: string; mimeType: string; voice: string }>();

  // --- API: Text-to-Speech (TTS) using Gemini Neural Voice Studio ---
  // Gemini voices. The app's default narrator is the device's own built-in voice (free); Gemini voices are part of
  // the full experience (Premium, or everyone during the beta). Model: Google's recommended read-aloud model, with the
  // older one as a fallback if it's unavailable.
  let ttsModel = process.env.TTS_MODEL || 'gemini-3.8-flash-lite-tts';
  // gemini-3.1-flash-tts-preview shuts down Dec 18, 2026: the fallback is the full Flash TTS (the same voices).
  const TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';

  // New narrators made for a read-aloud (a game nobody asked about in immersive mode yet): a few a day per player.
  const narratorsMade = dayCounter(5, 100);

  app.post('/api/tts', optionalAuth, async (req, res) => {
    try {
      // The text's kind and length, and what guests and callers without an account may have, are checked before this (guestGuard.ts).
      const speech = speechText(req.body);
      if ('error' in speech) return res.status(speech.status).json({ error: speech.error });
      const { text } = speech;
      const { voice = 'Puck', stream = true } = req.body;
      if (!BETA_ALL_ACCESS) {
        const u = (req as any).user;
        const token = req.headers.authorization?.split('Bearer ')[1] || '';
        let premium = false;
        if (u?.uid && !u.isGuest && !String(u.uid).startsWith('guest_')) {
          try {
            premium = (await getFirestoreDocREST(token, u.uid))?.isPremium === true;
          } catch {
            premium = false;
          }
        }
        if (!premium) {
          return res.status(403).json({ error: 'Gemini voices are part of Premium. The built-in voice is free.', premiumRequired: true });
        }
      }

      const cleanText = spokenAnswer(text);
      if (!cleanText) return res.status(400).json({ error: 'Nothing to read' });

      // Immersive mode (owner, Nov 20 2026, idea #8): the same voice, read in character as the game's narrator, not flat.
      const immersiveGame = req.body?.style === 'immersive' && typeof req.body?.game === 'string' ? req.body.game.replace(/[\r\n"]/g, ' ').trim().slice(0, 80) : '';
      // The game's own narrator (narrator.ts): their voice and how they sound, the same character the answers speak as.
      const narrator = immersiveGame ? await gameNarrator(immersiveGame, () => narratorsMade.take(String((req as any).user?.uid || clientIp(req, Number(process.env.GUEST_PROXY_HOPS) || 1)))) : null;
      const faceId = req.body?.style === 'face' ? String(req.body?.face || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) : '';
      const faceVoice = faceId ? await faceProfileFor(faceId) : null;

      const normalizedVoiceKey = String(voice || 'puck').toLowerCase();
      // Immersive mode: the narrator's own voice (any of Google's 30) instead of the player's choice.
      const targetVoice = faceVoice?.google || narrator?.google || (req.body?.style === 'immersive' ? 'Puck' : TTS_VOICE_MAP[normalizedVoiceKey] || 'Puck');
      const cacheKey = JSON.stringify([targetVoice, cleanText]);

      // Instant cache hit
      if (ttsServerCache.has(cacheKey)) {
        const cached = ttsServerCache.get(cacheKey)!;
        if (stream) {
          res.setHeader('Content-Type', 'application/x-ndjson');
          res.setHeader('Cache-Control', 'no-cache');
          res.write(JSON.stringify({
            chunkIndex: 0,
            totalChunks: 1,
            audioBase64: cached.audioBase64,
            mimeType: cached.mimeType,
            voice: cached.voice,
            cached: true
          }) + '\n');
          return res.end();
        }
        return res.json({ ...cached, cached: true });
      }

      // From here on it costs money. The account's amount for the day is taken first, once per request, and only for sound
      // that has to be made: a refused request and a replay from the cache above take nothing.
      const account = res.locals.speechAccount || (req as any).user?.uid;
      const taken: Reservation | null = account ? await budget.reserve(String(account), cleanText.length) : null;
      if (taken && 'why' in taken) {
        return taken.why === 'spent'
          ? res.status(429).json({ error: 'TTS Rate limit exceeded. Using local fallback.' })
          : res.status(503).json({ error: 'TTS is unavailable right now. Using local fallback.' });
      }
      let paid = false;

      // 1. Primary Engine: Gemini 3.1 Flash TTS Studio Model (Included with Gemini API Key)
      try {
        const ai = getGeminiClient();

        const chunks = speechChunks(cleanText);

        // Each chunk's sound only (ttsAudio.ts): the model's WAV header and its C2PA block are not sound.
        const synthesizeChunk = async (chunkText: string): Promise<{pcm: Buffer | null, rate?: number, error?: string}> => {
          if (!chunkText.trim()) return { pcm: null };
          try {
            const speak = (model: string) =>
              ai.models.generateContent({
                model,
                // Only words intended for playback. Persona belongs in the writing and voice selection.
                contents: chunkText,
                config: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: targetVoice }
                    }
                  }
                }
              });
            let ttsResult: any;
            try {
              ttsResult = await speak(ttsModel);
            } catch (modelErr: any) {
              if (ttsModel === TTS_FALLBACK_MODEL) throw modelErr;
              console.warn(`[tts] ${ttsModel} failed (${modelErr?.message}); using ${TTS_FALLBACK_MODEL} from now on`);
              ttsModel = TTS_FALLBACK_MODEL;
              ttsResult = await speak(ttsModel);
            }
            paid = true;
            logUsage('narration', ttsModel, ttsResult);
            const inlinePart = ttsResult.candidates?.[0]?.content?.parts?.[0];
            const b64Data = inlinePart?.inlineData?.data;
            const audio = b64Data ? ttsPcm(Buffer.from(b64Data, 'base64'), String(inlinePart?.inlineData?.mimeType || '')) : null;
            return audio && audio.pcm.length ? { pcm: audio.pcm, rate: audio.sampleRate } : { pcm: null };
          } catch (err: any) {
            if (err?.message?.includes('429') || err?.message?.includes('RESOURCE_EXHAUSTED') || err?.message?.includes('quota')) {
                return { pcm: null, error: 'QUOTA_EXCEEDED' };
            }
            console.warn('Chunk TTS generation error:', err?.message);
            return { pcm: null };
          }

        };

        if (stream && chunks.length > 0) {
          const allPcmBuffers: Buffer[] = [];
          const rates = new Set<number>();

          // Synthesize Chunk 0 first
          const firstResult = await synthesizeChunk(chunks[0]);
          if (firstResult.error === 'QUOTA_EXCEEDED') {
             return res.status(429).json({ error: 'TTS Rate limit exceeded (100 requests/day). Using local fallback.' });
          }

          // Streaming mode: send Chunk 0 immediately so browser plays within seconds
          res.setHeader('Content-Type', 'application/x-ndjson');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');

          if (firstResult.pcm) {
            allPcmBuffers.push(firstResult.pcm);
            rates.add(firstResult.rate || 24000);
            const firstWav = pcmToWav(firstResult.pcm, firstResult.rate || 24000, 1);
            res.write(JSON.stringify({
              chunkIndex: 0,
              totalChunks: chunks.length,
              audioBase64: firstWav.toString('base64'),
              mimeType: 'audio/wav',
              voice: targetVoice
            }) + '\n');
          }

          // If more chunks exist, synthesize them in parallel!
          if (chunks.length > 1) {
            const remainingPromises = chunks.slice(1).map(async (chunk, idx) => {
              const res = await synthesizeChunk(chunk);
              return { index: idx + 1, pcm: res.pcm, rate: res.rate };
            });

            const remainingResults = await Promise.all(remainingPromises);
            for (const item of remainingResults) {
              if (item.pcm) {
                allPcmBuffers.push(item.pcm);
                rates.add(item.rate || 24000);
                const wavBuf = pcmToWav(item.pcm, item.rate || 24000, 1);
                res.write(JSON.stringify({
                  chunkIndex: item.index,
                  totalChunks: chunks.length,
                  audioBase64: wavBuf.toString('base64'),
                  mimeType: 'audio/wav',
                  voice: targetVoice
                }) + '\n');
              }
            }
          }

          // Cache combined audio for instant re-play
          if (allPcmBuffers.length === chunks.length && rates.size === 1) {
            const combined = Buffer.concat(allPcmBuffers);
            const fullWav = pcmToWav(combined, [...rates][0], 1);
            if (ttsServerCache.size > 100) ttsServerCache.clear();
            ttsServerCache.set(cacheKey, {
              audioBase64: fullWav.toString('base64'),
              mimeType: 'audio/wav',
              voice: targetVoice
            });
          }

          return res.end();
        }

        // Non-streaming fallback: execute all chunks in parallel
        const pcmResults = await Promise.all(chunks.map(chunk => synthesizeChunk(chunk)));
        if (pcmResults.some(r => r.error === 'QUOTA_EXCEEDED')) {
           return res.status(429).json({ error: 'TTS Rate limit exceeded (100 requests/day). Using local fallback.' });
        }
        const validPcms = pcmResults.map(r => r.pcm).filter((b): b is Buffer => b !== null);
        const rate = pcmResults.find((r) => r.pcm)?.rate || 24000;

        if (validPcms.length > 0) {
          const combinedPcm = Buffer.concat(validPcms);
          const wavBuffer = pcmToWav(combinedPcm, rate, 1);
          const resultPayload = {
            audioBase64: wavBuffer.toString('base64'),
            mimeType: 'audio/wav',
            voice: targetVoice,
            engine: ttsModel
          };
          if (validPcms.length === chunks.length) {
            if (ttsServerCache.size > 100) ttsServerCache.clear();
            ttsServerCache.set(cacheKey, resultPayload);
          }
          return res.json(resultPayload);
        }
      } catch (geminiTtsErr: any) {
        console.warn('Gemini Studio TTS encounter:', geminiTtsErr?.message);
      } finally {
        if (taken && 'giveBack' in taken && !paid) await taken.giveBack(); // the voice made nothing: the device's own reads this one
      }

      // (No OpenAI voice since Nov 24 2026: the app falls back to the computer's own voice.)
      return res.status(500).json({ error: 'TTS audio synthesis is unavailable at this time.' });
    } catch (err: any) {
      console.error('API /api/tts error:', err);
      res.status(500).json({ error: err?.message || 'TTS generation error' });
    }
  });
}
