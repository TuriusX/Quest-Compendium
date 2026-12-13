// Light answers by question type, step 2 (owner OK, Dec 13 2026: "Go ahead with what you recommend"): light-first was
// rolled back on Nov 24 because light answers knew less about where the player was and filled the quest log worse. The
// idea tested here: the answer's effort follows the question, while where the player is (<qc-place>) and the quest-log
// steps (<qc-steps>) come from their own small call on Flash, every time, reading the screenshot, the question and the
// answer. For each light answer in RESULTS (a model name with @low), this drops the answer's own place and steps lines
// and asks Flash for them with the production rules (the captured system prompt), recording both for comparison.
//   CAPTURED=scratchpad/model-compare/captured-light.jsonl RESULTS=scratchpad/model-compare/results-light.jsonl
//   OUT=scratchpad/model-compare/split-light.jsonl STOP_DOLLARS=0.5 npx tsx scripts/evals/model-compare/splitExtract.ts
import fs from 'fs';
import { gemini } from '../../guides/common';
import { ThinkingLevel } from '@google/genai';
const g: any = gemini();
const MODEL = process.env.SPLIT_MODEL || 'gemini-3.8-flash';
const RATE = { 'gemini-3.8-flash': { in: 0.75, out: 3.75 }, 'gemini-3.1-flash-lite': { in: 0.25, out: 1.5 } } as Record<string, { in: number; out: number }>;
const STOP = Number(process.env.STOP_DOLLARS || 0) || Infinity;
const caps = new Map<string, any>(fs.readFileSync(process.env.CAPTURED!, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((c) => [c.id, c]));
const results = fs.readFileSync(process.env.RESULTS!, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !r.error && /@low/.test(r.model));
const OUT = process.env.OUT || 'scratchpad/model-compare/split-light.jsonl';

const tag = (text: string, name: string) => (text.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i')) || [])[1]?.trim() || '';
const strip = (text: string) => text.replace(/<qc-(?:place|steps)>[\s\S]*?<\/qc-(?:place|steps)>/gi, '').trim();

const ASK = `The answer below has already been written and sent to the player; don't rewrite it. Reply with exactly two
lines and nothing else, following the rules above for them: the <qc-place> line (where the player is, from the
screenshot, what they said and what you were told) and the <qc-steps> line (the quest-log steps for this answer).`;

let spent = 0;
for (const r of results) {
  if (spent >= STOP) { console.log(`hard stop: $${spent.toFixed(3)}`); break; }
  const c = caps.get(r.id);
  if (!c) continue;
  const answer = strip(r.text);
  const contents = [...c.contents, { role: 'model', parts: [{ text: answer }] }, { role: 'user', parts: [{ text: ASK }] }];
  const t0 = Date.now();
  const res = await g.models.generateContent({ model: MODEL, contents, config: { systemInstruction: c.systemInstruction, temperature: 0.2, maxOutputTokens: 1500, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } });
  const u = res?.usageMetadata || {};
  const rate = RATE[MODEL];
  const cost = (Number(u.promptTokenCount || 0) * rate.in + (Number(u.candidatesTokenCount || 0) + Number(u.thoughtsTokenCount || 0)) * rate.out) / 1e6;
  spent += cost;
  const out = String(res?.text || '');
  const row = { id: r.id, model: r.model, splitModel: MODEL, ms: Date.now() - t0, cost, inTok: u.promptTokenCount, ownPlace: tag(r.text, 'qc-place'), ownSteps: tag(r.text, 'qc-steps'), splitPlace: tag(out, 'qc-place'), splitSteps: tag(out, 'qc-steps') };
  fs.appendFileSync(OUT, JSON.stringify(row) + '\n');
  console.log(`${r.id} ${MODEL} ${row.ms} ms in ${u.promptTokenCount} $${cost.toFixed(4)} place ${row.splitPlace ? 'yes' : 'NO'} steps ${row.splitSteps ? 'yes' : 'NO'}`);
}
console.log(`spent: $${spent.toFixed(3)}`);
process.exit(0);
