// Presentation only. Keep the original text, including exact map positions, in the answer.
export function spokenAnswer(text: string): string {
  const words = String(text || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[\^?\d+\]|https?:\/\/\S+|<\/?[a-z][^>\n]*>/gi, '')
    .replace(/^(?=[ \t:|]*---)[ \t:|-]+$/gm, '')
    .replace(/^[ \t]*[>|]+|[|][ \t]*$/gm, '')
    .replace(/[ \t]*\|[ \t]*/g, ', ')
    .replace(/^[ \t]*(?:(?:#{1,6}|[-*•+▪‣]|\d{1,3}[.)])[ \t]+)+/gm, '')
    .replace(/[*_`~]/g, '')
    // Named landmarks often have a redundant map reference. Keep unlabelled numeric
    // pairs, standalone destinations, stats, dice, puzzle combinations and explicit directions.
    .replace(/(\p{L}[\p{L}’'-]{0,80})[ \t]*\([ \t]*X\s*:?\s*[+−-]?\d+(?:\.\d+)?[,;\s]+Y\s*:?\s*[+−-]?\d+(?:\.\d+)?\s*\)/giu,
      (all, word) => /^(?:at|to|is|are|near|from|coordinates?|position|go|and|or)$/i.test(word) ? all : word)
    .split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return words.map((line, i) => i + 1 < words.length && !/[.!?…,:;。！？：]["'”’)]?$/.test(line) ? line + '.' : line)
    .join(' ').replace(/\s+/g, ' ').trim();
}

// Split only at boundaries. The old regex silently dropped everything before a decimal or abbreviation.
export function speechChunks(text: string): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const sentence of text.split(/(?<=[.!?…])\s+|(?<=[。！？])/u)) {
    if (!sentence.trim()) continue;
    if (current && current.length + sentence.length + 1 > (chunks.length ? 600 : 250)) {
      chunks.push(current);
      current = '';
    }
    current = current ? current + ' ' + sentence : sentence;
  }
  if (current) chunks.push(current);
  return chunks;
}
