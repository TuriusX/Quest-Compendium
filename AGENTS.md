# Notes for AI agents working in this repository

Quest Compendium is an AI game companion. Players ask about the game they're playing (typed, spoken, or with a
screenshot) and get answers grounded in guides, a checked facts database and web search. It also keeps a quest log,
shows videos and pictures under answers, and builds a public guide website.

## The parts and where they live

| Part | Where | Notes |
|---|---|---|
| Server | `server.ts` plus the `*.ts` modules at the repo root | One Express app on Google Cloud Run. `/api/chat` is the answer route; most root modules are one feature each (`visualAnswer.ts`, `answerRouter.ts`, `chatRouting.ts`, `playerCosts.ts`, ...). |
| App UI | `src/` (React + Vite) | Used by both the desktop app and the web app. `src/App.tsx` is the desktop panel, `src/web/` the phone-first web app, `src/utils/` shared logic (most of it tested), `src/components/` UI. |
| Desktop shell | `electron/` | Windows app: `main.cjs` (main process), preloads, the over-the-game windows (answer card, draw layer, capture), controller input, game detection. Ships through GitHub Releases (auto-update) and the Microsoft Store. |
| Steam Deck plugin | separate repo, `Quest-Compendium-Decky` | Decky Loader plugin (TypeScript UI + Python backend). Talks to the same server. |
| Guide pipeline | `scripts/guides/`, `scripts/pipeline/` | Builds and checks guide pages and facts; runs nightly as a Cloud Run job with its own spending caps. |
| Website | `Marketing_Website_Files/` | **Generated** static site (guides in nine languages). Don't review it page by page; review the generators in `scripts/guides/`. |
| Evals | `scripts/evals/` | Model comparisons and replay tools. Not part of the product. |
| Tests | `tests/` | `node:test` files. |
| Plans | `docs/ROADMAP.md`, `docs/RELEASING.md` | The work order and the release routine. |

Data and services: Firebase Auth, Firestore (players, guides, `config/*` switches), Secret Manager for every key,
Gemini models for answers and helpers, YouTube Data API, Stripe for Premium.

## Checks

```
npm install
npm run lint        # tsc --noEmit
npm run test:sync   # the test suite (the same as CI: .github/workflows/checks.yml)
```

Both run with no secrets. If a check needs a key or network access and fails for that reason, say so; don't work
around it.

## Deliberate decisions (don't "fix" these; you may question them, with evidence)

- **Comments cite owner decisions by date** ("owner, Dec 13 2026: ..."). They record why the code is the way it is. Keep them.
- **Switches in Firestore `config/*` documents**, with defaults in code (for example `chatRouting.ts`). They exist so behaviour can be rolled back without a release. Code behind a switch that is off (markers, drawn answers, live faces) is kept on purpose.
- **Guest tokens** (`guest_...` bearer tokens in `requireAuth`) let people try the app without an account. Their limits are enforced elsewhere (daily question allowances and spending caps). Judge whether those limits hold; removing guest access is not an option.
- **Answers are Gemini-only** (since Nov 2026). The OpenAI code that remains (`openaiAnswer.ts`, `openaiGemini.ts`) is kept, switched off, for rollback and evals.
- **No cap on web searches per answer** for now; spending is controlled by daily and monthly budgets and alerts instead.
- **A guide is a supplement:** every app feature must work for a game with no guide.
- **No spoiler handling, warnings or blurring**, and missables shouldn't be over-emphasized.
- **Guide page addresses must stay stable** (prefer noindex to removing pages).
- **Never add items to the controller quick-menu wheel.**
- **Every AI call is logged to the spending ledger** (`logUsage` / spend days). New AI calls must be logged the same way.
- **Holiday code freeze, Dec 20 2026 – Jan 2 2027:** fixes only.

## Product decisions and what testing showed (check a proposal against these first)

These came from the owner's own tests and choices. A change that goes against one needs new evidence and the owner's OK;
say which one it touches.

**Answers**
- **Fun and thorough.** A quick reply can be short and cheeky; a game answer is thorough. Answers are never made shorter or
  less useful to save money. Proposals to cap answer length, answer with only the next step, or ask a clarifying question
  instead of answering conflict with this.
- **Full answers, no summaries** (Nov 23 2026). The pop-up card over the game shows and reads the whole answer; a separate
  summary call was tried and dropped. Hint levels and a hint mode were removed (Nov 20).
- **Effort leans toward the better answer.** A light-first default was tried on Nov 24 and rolled back the same evening:
  it knew less about where the player was. Since Dec 14 an AI router (`answerRouter.ts`, Flash-Lite) picks a quick reply,
  light or medium per question, and leans medium on purpose ("I would rather err on the side of the better answer").
  The word rules in `src/utils/answerEffort.ts` are only its fallback (router error or over 3 s). A question with "?" is
  never given the quick reply.
- **Owner blind tests picked fuller answers** (Nov 21–22 2026, real conversations). An AI judge proved noisy in the Nov 5
  comparison; answer evaluations use fact checks against sources, not a model's opinion.
- **Checked facts may never lower answer quality** (Nov 8). On Nov 22, low effort answering from stored facts gave 4 wrong
  answers against 0, so stored facts don't replace thinking on low effort. Reusing facts to cut cost needs the same kind
  of test first.
- **When a player's light answers run out, a question uses a full one** (and the other way round). It's in the code on
  purpose (Nov 21, comment in `server.ts`), so a player isn't stopped while they still have questions. Changing it changes
  what players get; it's the owner's call.
- **Small talk doesn't use a game question** (one question tab, Dec 13): it has its own daily allowance. Once that's
  used up, small talk goes down the game-answer path at light effort (comment in `server.ts`).

**Tested and dropped or tabled** (don't rebuild without a reason that's new)
- Achievements as a measure of progress (Dec 7: less accurate); reading save files (shelved).
- Live mode's talking faces (Dec 8: too expensive; `FACES_TABLED`).
- Question packs for sale (Nov 16: shelved until players regularly reach the cap).
- "Previously on…" (Chronicle) is built and switched off in `config/chronicle`.
- Automated checks against game wikis: most wikis ban AI bots, and Fandom sits behind a bot check (Nov 25).

**Guides**
- The fact-page layout (badges, "what matters", checklists ahead of the route) dates from Nov 9. Putting the walkthrough
  first fits "don't over-emphasize missables", but it changes every page, so it's the owner's decision.
- Pictures: captures, IGDB, press kits, Steam and wikis are fine with credit; AI-made pictures only when they truly help.
- Guide text is fixed through owner edits (`guideEdits`, laid over the page at publish so rebuilds can't undo them), not
  by editing the page record directly.

**Where to find the numbers.** The owner can share `/admin/stats` (spending by day, source and area, from `spendDays`), the
Monday report (install funnel, questions, votes) and the live `config/*` switches. Ask instead of guessing; code defaults
are not what's live.

## Rules for agents

- Never print, log or commit secrets; keys live in Secret Manager only.
- Don't run anything that spends money (AI calls, searches, the pipeline) or deploys, unless the owner asked for it.
- Prefer small, reviewable changes, one topic at a time, with a test where the logic allows one.
- Player-facing text exists in nine languages (`src/locales.generated.ts`, `scripts/i18n/`, the Deck repo's i18n); new strings need all of them.
