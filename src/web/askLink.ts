/**
 * The website's "Sign in for more" link into the app (scripts/guides/publish.ts signInHref): which game, which guide
 * page, and the question, each its own parameter (?game=…&page=…&ask=…; Codex's review, Dec 14 2026). Before, they were
 * one text, "Game (Page): question", split at its first ": ", so "Batman: Arkham Knight (…): Where next?" asked about
 * "Batman". Links in that old form (a page published before this) are still read: the "(Page): " the site always put
 * after the game when the page had its own name marks where the question starts.
 */
export type AskLink = { game: string; question: string; page?: string };

export function parseAskLink(q: URLSearchParams): AskLink | null {
  const ask = (q.get('ask') || '').trim();
  if (!ask) return null;
  const game = (q.get('game') || '').trim();
  if (game) {
    const page = (q.get('page') || '').trim();
    return { game: game.slice(0, 120), question: ask.slice(0, 500), ...(page ? { page: page.slice(0, 120) } : {}) };
  }
  // The old form.
  const paged = ask.match(/^(.+?) \(([^()]+)\): ([\s\S]+)$/);
  if (paged) return { game: paged[1].trim().slice(0, 120), question: paged[3].trim().slice(0, 500), page: paged[2].trim().slice(0, 120) };
  const i = ask.indexOf(': ');
  if (i <= 0) return null;
  const g = ask.slice(0, i).trim(), question = ask.slice(i + 2).trim();
  return g && question ? { game: g.slice(0, 120), question: question.slice(0, 500) } : null;
}

/** The text the old app's question box gets (src/App.tsx): the question with its game, as the old links had it. */
export function askLinkText(q: URLSearchParams): string {
  const a = parseAskLink(q);
  if (!a) return (q.get('ask') || '').slice(0, 500);
  return `${a.game}${a.page && a.page !== a.game ? ` (${a.page})` : ''}: ${a.question}`.slice(0, 500);
}
