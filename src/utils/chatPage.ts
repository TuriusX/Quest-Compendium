type Row = { id: string; role: string };

/** Desktop only. Keep the history itself and message indices intact. A normal page
 * is a question with its reply. Also handle imported chats with missing partners,
 * multiple consecutive replies and a question that's still waiting for an answer. */
export function chatPage(rows: readonly Row[], target?: string) {
  const last = rows.length - 1;
  const match = target ? rows.findIndex(m => m.id === target) : -1;
  let start = match < 0 ? last : match;
  if (start < 0) return { start: 0, end: 0 };
  if (rows[start].role === 'assistant' && rows[start - 1]?.role === 'user') start--;
  const pair = rows[start].role === 'user' && rows[start + 1]?.role === 'assistant';
  return { start, end: start + (pair ? 2 : 1) };
}
