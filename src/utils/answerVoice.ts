import type { AppSettings } from '../types';

// Treat the chip selection as authoritative for older mixed settings. Remember the last ordinary
// voice for previews, but never combine its delivery with in-character writing.
export function answerVoice(immersive: boolean, voice?: string): Pick<AppSettings, 'fullNarrator' | 'aiMode'> & Partial<Pick<AppSettings, 'ttsVoice'>> {
  return { aiMode: immersive ? 'roleplay' : 'standard', fullNarrator: immersive,
    ...(!immersive && voice ? { ttsVoice: voice } : {}) };
}

export function restoreAnswerVoice(s: AppSettings): AppSettings {
  return { ...s, ...answerVoice(s.fullNarrator ?? s.aiMode === 'roleplay') };
}
