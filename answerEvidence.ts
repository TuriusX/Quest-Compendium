import type { QuestionType } from './src/utils/questionType';

// New releases keep their existing quota policy. Consequential questions about older games
// still need the player's normal search allowance. Never elevate them to release mode.
export function needsEvidence(type: QuestionType, question: string, newRelease: boolean, searchAllowed = true): boolean {
  // Budget exhaustion has its own cautious, no-search prompt. A skipped tool call
  // when the tool WAS available is the case that needs a retry.
  if (!searchAllowed) return false;
  return newRelease || type === 'missable' || type === 'choice' || type === 'puzzle' ||
    /\b(?:permanent(?:ly)?|irreversible|prerequisites?|required|requires?|need to defeat|without killing|keep .{0,40}alive|save (?:the |my )?(?:kid|child|hostages?|prisoners?)|avoid getting|supposed to (?:hit|attack|kill)|what happens if|weapon upgrades?|next (?:ability|upgrade|traversal)|how many .{0,32}(?:need|upgrade)|before i leave)\b|irreversible|sin matar|antes de salir|sem matar|antes de sair|ohne zu töten|vor dem verlassen|sans tuer|avant de partir|не убивая|необратим|倒さず|取り返し|죽이지 않고|되돌릴 수 없|不杀|不可逆/iu.test(question);
}

export const EVIDENCE_RULE = `[CHECK BEFORE ANSWERING]
Use Google Search now for the specific progression requirement, consequence or route in this edition. Match the player's current location. Ground the decisive claim in what a reliable source actually says, even when guide notes are available. Check exceptions and prerequisites. Omit unsupported specifics. Distinguish quantities at a single stop from totals needed and check the arithmetic. Keep the Quest Log consistent with the route.`;

export const RETRY_EVIDENCE = `[VERIFY WITH THE SEARCH TOOL NOW]
The previous attempt returned no usable web evidence. First call Google Search with the game, location and exact mechanic. Then answer from the results. Do not just describe a search or ask for permission to search.`;

// Require real tool metadata on THIS attempt. Text, model-authored <qc-facts> and
// searches on a discarded draft are never evidence for its replacement.
export function hasEvidence(response: any): boolean {
  const g = response?.candidates?.[0]?.groundingMetadata;
  return Array.isArray(g?.webSearchQueries) && g.webSearchQueries.some((q: unknown) => typeof q === 'string' && q.trim()) &&
    Array.isArray(g?.groundingChunks) && g.groundingChunks.some((c: any) => /^https?:\/\/\S+/i.test(c?.web?.uri || ''));
}

export async function checkDraft<T>(first: T, retry: () => Promise<T | null>): Promise<T | null> {
  if (hasEvidence(first)) return first;
  const next = await retry();
  return hasEvidence(next) ? next : null;
}

const unavailable: Record<string,string> = {
  English: 'I couldn’t verify this in a source. Please try again later. Your question balance is unchanged.',
  Spanish: 'No pude comprobarlo en una fuente. Inténtalo más tarde. No se descontó ninguna pregunta.',
  'Brazilian Portuguese': 'Não consegui confirmar isso em uma fonte. Tente de novo mais tarde. Nenhuma pergunta foi descontada.',
  French: 'Je n’ai pas pu vérifier cette information. Réessayez plus tard. Aucune question n’a été décomptée.',
  German: 'Ich konnte das nicht anhand einer Quelle überprüfen. Versuch es später erneut. Es wurde keine Frage abgezogen.',
  Russian: 'Не удалось проверить информацию по источникам. Попробуйте позже. Вопрос не списан.',
  Japanese: '情報源で確認できませんでした。後でもう一度お試しください。質問の残り回数は減っていません。',
  Korean: '출처를 확인할 수 없었습니다. 나중에 다시 시도해 주세요. 질문 횟수는 차감되지 않았습니다.',
  'Simplified Chinese': '无法核实来源，请稍后重试。本次未扣除提问次数。',
};
export const evidenceError = (language: string) => unavailable[language] || unavailable.English;
