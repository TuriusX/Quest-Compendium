// The website's guides list (scripts/guides/publish.ts writes it into assets/account.js).
/**
 * Where a "Continue" card links (audit B10, Dec 14 2026): the guide in the page's language when the game has it there
 * (guides/index.json lists each game's languages), else the English guide, never a page that doesn't exist. Plain
 * browser JavaScript, put into the page as it is (tests/continueLink.test.ts runs this same text).
 */
export const MINE_HREF_JS = "function mineHref(lp,lang,game,slug){var here=lang!=='en'&&(game.langs||[]).indexOf(lang)>=0;return(here?lp:'/')+'guides/'+game.key+'/'+(slug?slug+'/':'');}";
