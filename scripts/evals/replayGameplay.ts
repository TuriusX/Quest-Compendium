// Re-evaluate one candidate with fresh captured app prompts, never player data.
// Default review is offline (reviewGameplay.ts). This command is paid and opt-in.
import fs from 'node:fs';
import { cases, review, type Replay } from './gameplay';
import { gemini, ledgerDollars, pipelineOnOpenAI } from '../guides/common';
import { hasPrice } from '../../usage';
import { checkDraft, RETRY_EVIDENCE } from '../../answerEvidence';
import { countSearches, monthlyBudgetOk } from '../../searchGuard';
import { isBlankAnswer } from '../../searchPolicy';
import { ThinkingLevel } from '@google/genai';

const [mode, model, input, output] = process.argv.slice(2);
const budget = Number(process.env.PIPELINE_STEP_DOLLARS);
if (mode !== '--paid' || !input || !output || !Number.isFinite(budget) || budget <= 0 ||
    !/^gemini-/.test(model) || !hasPrice(model) || pipelineOnOpenAI()) {
  throw Error('Supply --paid, a priced Gemini model, captures, a new output file and PIPELINE_STEP_DOLLARS');
}
const rows = fs.readFileSync(input, 'utf8').trim().split(/\r?\n/).map(l => JSON.parse(l));
const captures = cases.map(c => {
  const matches = rows.filter(x=>x.id===c.id);
  const row = matches[0];
  if (matches.length !== 1 || !row.requireEvidence || !row.withSearch || !row.systemInstruction ||
      !row.contents?.some((t:any)=>t.role==='user' && t.parts?.some((p:any)=>p.text===c.question))) {
    throw Error('Missing or mismatched synthetic capture for '+c.id);
  }
  return row;
});
const ai = gemini();
fs.writeFileSync(output, '', {flag:'wx'});
for (const c of captures) {
  const start = Date.now(), before = ledgerDollars();
  let calls = 0, searches = 0;
  async function call(retry: boolean) {
    // Headroom is a stop threshold. Actual search volume is reported after each call.
    if (ledgerDollars()+0.85 > budget || !(await monthlyBudgetOk())) throw Error('Insufficient budget headroom');
    calls++;
    const r = await ai.models.generateContent({
      model, contents: c.contents,
      config: {
        systemInstruction: retry ? c.retrySystem + '\n\n' + RETRY_EVIDENCE : c.systemInstruction,
        tools: [{googleSearch:{}}], maxOutputTokens: 8192,
        thinkingConfig: {thinkingLevel: ThinkingLevel.MEDIUM, includeThoughts: true},
        ...(model === 'gemini-helium' ? {} : { temperature: c.temperature }),
        httpOptions: {timeout: 60000, retryOptions:{attempts: 1}},
      },
    });
    searches += countSearches(r);
    return r;
  }
  const response = await checkDraft(await call(false), () => Date.now()-start < 78000 ? call(true) : Promise.resolve(null));
  const raw = response?.text || '';
  const row: Replay = {
    id: c.id, raw, accepted: !!response && !isBlankAnswer(raw), finalSearches: countSearches(response),
    sources: response?.candidates?.[0]?.groundingMetadata?.groundingChunks?.length || 0,
  };
  const ms = Date.now()-start;
  fs.appendFileSync(output, JSON.stringify({...row, model, ms, calls, searches, cost: ledgerDollars()-before})+'\n');
  console.log(c.id, model, calls, ms, ledgerDollars().toFixed(4), review(row));
}
