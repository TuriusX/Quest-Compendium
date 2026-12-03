/**
 * Streaming apps are where a game runs, not the game (owner, Dec 3 2026, after a Steam Deck player's questions on
 * GeForce NOW were filed under "NVIDIA GeForce NOW": "Yes please" to naming the real game). GeForce NOW, Xbox Cloud
 * Gaming, Boosteroid, Moonlight, Steam Link, Chiaki and the rest show up to the apps as the running program or Steam
 * shortcut. The game in them comes from the window title when it names one ("Cyberpunk 2077 on GeForce NOW"), else
 * from a screenshot: one call to the cheapest model, well under a cent.
 */
import type { GoogleGenAI } from '@google/genai';
import { logUsage } from './usage';
import { parseGameReply } from './gameFromQuestion';

const MODEL = process.env.GAME_DETECT_MODEL || 'gemini-3.1-flash-lite';

/** The services, as their apps, shortcuts and windows name them. */
const SERVICES: { name: string; re: RegExp }[] = [
  { name: 'GeForce NOW', re: /^(?:nvidia\s*)?geforce\s*now(?:\s*\(beta\))?$/i },
  { name: 'Xbox Cloud Gaming', re: /^(?:microsoft\s*)?xbox\s*cloud\s*gaming(?:\s*\(beta\))?$|^xcloud$|^better\s*xcloud$/i },
  { name: 'Boosteroid', re: /^boosteroid(?:\s*cloud\s*gaming)?$/i },
  { name: 'Amazon Luna', re: /^(?:amazon\s*)?luna$/i },
  { name: 'Moonlight', re: /^moonlight(?:[\s-]*(?:qt|game\s*streaming))?$/i },
  { name: 'Steam Link', re: /^steam\s*link$/i },
  { name: 'Chiaki', re: /^chiaki(?:[\s-]*(?:ng|4deck))?$/i },
  { name: 'PlayStation Remote Play', re: /^(?:ps|playstation)\s*remote\s*play$|^ps\s*portal$/i },
  { name: 'Greenlight', re: /^greenlight$/i },
  { name: 'Shadow', re: /^shadow(?:\s*pc)?$/i },
  { name: 'Parsec', re: /^parsec$/i },
];

/** The streaming service a running program or shortcut name is, or null when it's something else (a game). */
export function streamingService(name: unknown): string | null {
  const n = String(name || '').replace(/[®™]/g, '').trim();
  if (!n) return null;
  return SERVICES.find((s) => s.re.test(n))?.name || null;
}

/** "Cyberpunk 2077® on GeForce NOW" (and the app's other languages): the game in a streaming window's title, or null. */
export function gameFromStreamTitle(title: unknown): string | null {
  const t = String(title || '').trim();
  const m = t.match(/^(.+?)\s+(?:on|auf|sur|en|em|su|na|на|で|에서|在)\s+(?:nvidia\s+)?geforce\s*now$/i)
    || t.match(/^(?:nvidia\s+)?geforce\s*now\s*[-–—|:]\s*(.+)$/i);
  const name = m ? m[1].replace(/[®™]/g, '').trim() : '';
  return name && !streamingService(name) && name.length <= 120 ? name : null;
}

/** The game on a streaming app's screen, when the model is sure; null when it can't tell (a menu, a library). */
export async function gameFromScreen(client: GoogleGenAI, imageBase64: string, service: string): Promise<string | null> {
  const raw = String(imageBase64 || '');
  const mimeType = raw.match(/^data:(image\/\w+);base64,/)?.[1] || (raw.startsWith('iVBOR') ? 'image/png' : 'image/jpeg');
  const data = raw.replace(/^data:image\/\w+;base64,/, '');
  if (data.length < 1000) return null;
  const prompt =
    `This is a screenshot from a player using ${service || 'a game streaming app'}, which streams a video game. Which ` +
    'video game is being played? Use the title, logo, HUD, menus, characters and places you see. The streaming app\'s ' +
    'own library, store or settings screens are no game: then the game is empty. Never guess between similar games.\n' +
    'Reply with JSON only: {"game": "the game\'s full usual name, or empty", "confidence": "high" | "medium" | "low"}';
  try {
    const response: any = await client.models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data } }, { text: prompt }] }],
      config: { responseMimeType: 'application/json', temperature: 0.1, maxOutputTokens: 80 },
    });
    logUsage('stream-game', MODEL, response);
    const game = parseGameReply(response?.text ?? '');
    return game && !streamingService(game) ? game : null;
  } catch (err: any) {
    console.warn('[stream-game] failed:', err?.message);
    return null;
  }
}
