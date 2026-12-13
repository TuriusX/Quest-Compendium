// Aimed searching for vague "what next" questions (owner OK, Dec 13 2026, $2 hard stop): an 18-cent Full answer on the
// Deck ("What should I do next?" in The Last Faith, no guide) ran 9 searches. Owner: "It seems like a very general and
// vague question where most of the context is passed off the knowing what game is being played". The same production
// request is answered as it is today and with a rule that works out where the player is first and aims 2-3 searches
// there (variant "aim": scratchpad/model-compare/variant-aim.txt). Official Steam store screenshots stand in for players'
// (scratchpad/model-compare/shots-effort, from the Nov 24 test); w1-w2 are text-only games with no guide, like the real one.
// Capture (local server): QC_EVAL_CAPTURE=scratchpad/model-compare/captured-aim.jsonl npm run dev, then this script;
// replay: CAPTURED=scratchpad/model-compare/captured-aim.jsonl RESULTS=scratchpad/model-compare/results-aim.jsonl
//   MODELS=gemini-4-hydrogen@medium,gemini-4-hydrogen@medium+aim STOP_DOLLARS=2 npx tsx scripts/evals/model-compare/replay.ts
import fs from 'fs';
const DIR = 'scratchpad/model-compare/shots-effort';
export const AIM_QS: { id: string; game: string; appId?: number; q: string; quick?: string; image?: string; place?: string }[] = [
  { id: 'w1', game: 'The Last Faith', q: 'What should I do next?', quick: 'next', place: "Oxnevylle's Great Hall" },
  { id: 'w2', game: 'Thief: The Dark Project Remastered', q: 'What should I do next?', quick: 'next' },
  { id: 'w3', game: 'ELDEN RING', appId: 1245620, image: 's1245620_5.jpg', q: 'What should I do next?', quick: 'next' },
  { id: 'w4', game: "Baldur's Gate 3", appId: 1086940, image: 's1086940_1.jpg', q: 'walk me through this area' },
  { id: 'w5', game: 'Hollow Knight', appId: 367520, image: 's367520_5.jpg', q: 'Where should I go now?' },
  { id: 'w6', game: 'The Witcher 3: Wild Hunt', appId: 292030, image: 's292030_2.jpg', q: 'What now?' },
  { id: 'w7', game: 'Stardew Valley', appId: 413150, image: 's413150_6.jpg', q: 'What should I do next?', quick: 'next' },
  { id: 'w8', game: 'Cyberpunk 2077', appId: 1091500, image: 's1091500_1.jpg', q: 'What should I do next?', quick: 'next' },
  { id: 'w9', game: "Baldur's Gate 3", appId: 1086940, image: 's1086940_2.jpg', q: "I'm lost, what do I do here?" },
  { id: 'w10', game: 'Hollow Knight', appId: 367520, image: 's367520_3.jpg', q: 'What should I do next?', quick: 'next' },
  { id: 'w11', game: 'ELDEN RING', appId: 1245620, image: 's1245620_4.jpg', q: 'where do i go from here' },
  { id: 'w12', game: 'ELDEN RING', appId: 1245620, image: 's1245620_6.jpg', q: 'What should I do after this?' },
];

if (process.argv[1]?.endsWith('aimCapture.ts')) {
  (async () => {
    for (const x of AIM_QS) {
      await new Promise((r) => setTimeout(r, 9500));
      const body: any = {
        question: x.q, history: [], aiMode: 'standard', isGameRunningLocally: true,
        activeGame: { name: x.game, ...(x.appId ? { appId: x.appId } : {}) }, language: 'English', markers: false,
        answerModel: 'pro', evalId: x.id, done: [], playthrough: { choices: [], found: [], notes: '' },
        ...(x.quick ? { quick: x.quick } : {}),
        ...(x.place ? { place: { name: x.place, confirmed: false } } : {}),
        ...(x.image ? { imageBase64: `data:image/jpeg;base64,${fs.readFileSync(`${DIR}/${x.image}`).toString('base64')}` } : {}),
      };
      const r = await fetch('http://localhost:3000/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer guest_dev_local' }, body: JSON.stringify(body) });
      const j: any = await r.json().catch(() => ({}));
      console.log(x.id, r.status, j.text === 'captured' ? 'captured' : String(j.text || j.error || '').slice(0, 120));
    }
    process.exit(0);
  })();
}
