# Audit prompts

Five separate audit passes for an outside coding agent (for example OpenAI Codex), one pass per task. Each prompt is
the shared preamble followed by one pass. Run them on a fresh clone of the GitHub repo (it has no keys or scratch
files), and bring the reports back for checking before anything is changed.

---

## Shared preamble (put this first in every pass)

```
You are auditing the Quest Compendium repository. Read AGENTS.md first: it describes the parts of the project and lists
deliberate decisions that are not bugs. Read the code you report on; don't guess from file names.

This is a read-only audit. Do not change any files, open pull requests, deploy, or run anything that calls a paid API.
You may run `npm install`, `npm run lint` and `npm run test:sync`.

Report format, one entry per finding, ranked most severe first, at most 15 findings:
- Title (one line)
- Severity: critical / high / medium / low
- Where: file path and line number(s)
- What goes wrong: a concrete scenario (inputs or state -> wrong result), not a general concern
- Evidence: the code that causes it, quoted briefly
- Suggested fix: the smallest change that fixes it
- Confidence: high / medium / low

Leave out anything you can't tie to a concrete failure, style preferences, and anything AGENTS.md lists as deliberate
(unless you can show it causes a real failure). "Nothing serious found" is an acceptable result for a pass. End with a
short list of what you looked at and what you didn't get to.
```

---

## Pass 1: security and abuse

```
Pass: security and abuse.

Look for ways a player, a guest or someone on the internet could read or change data that isn't theirs, act as the
owner or an admin, make the server spend money without limit, or run code on a player's computer. In particular:
- Sign-in: requireAuth and optionalAuth in server.ts, guest tokens, how the owner and admins are recognised, and every
  route that reads or writes another player's data.
- Firestore rules (firestore.rules) against what the apps write directly.
- Payments: the Stripe webhook and anything that grants Premium or question allowances.
- Input from players: screenshots, audio, long text and history sent to the AI (size limits, prompt injection that
  could change prices, allowances or another player's data), and any URL the server fetches (SSRF).
- The desktop app: Electron window settings (contextIsolation, nodeIntegration, sandbox), what each preload exposes,
  links opened in the browser (the open-external allowlist), and the auto-updater.
- Answers shown as HTML or Markdown in the desktop app, web app and website (script injection).
- Secrets or player personal data (emails, tokens) written to logs.
- Rate limits and daily caps: can they be bypassed by new guest tokens, parallel requests or changing the device?
```

## Pass 2: AI spending and reliability

```
Pass: AI spending and reliability.

Every call to an AI model or paid API (Gemini, YouTube, web search, text-to-speech) costs money. Find calls that can
run away, fail badly or be wasted. In particular:
- Each call's timeout, retry and fallback. What happens when the model is slow, returns nothing, returns bad JSON, or
  hits a quota? Does the player get an answer, a clear error, or a hang?
- Loops, retries or background jobs that could make many calls (nightly jobs, the guide pipeline in scripts/pipeline
  and scripts/guides, auto-improve, fact checks) and the caps that stop them. Are the caps checked before spending or
  only after?
- Calls missing from the spending ledger (logUsage / spend days).
- Duplicate work: the same call made twice per question, results that could be cached and aren't, oversized prompts.
- Streaming answers (/api/chat with stream): errors mid-stream, the player disconnecting, double charging a question.
- Daily and monthly allowances: time zones, day boundaries, races between two requests at the same time.
```

## Pass 3: bugs and edge cases

```
Pass: bugs and edge cases in the server, the desktop app and the web app.

Look for logic errors a player would notice: wrong answers being shown, lost data, stuck screens, crashes. In particular:
- Saving and syncing a player's conversations, quest log and playthrough to their account across desktop, web and
  Deck: lost updates when two devices write, partial writes, data from one game or playthrough showing in another.
- State in src/App.tsx and src/web/WebApp.tsx: stale closures, effects that run too often or not at all, streaming
  text and the answer arriving out of order.
- The desktop shell (electron/): windows that can get stuck open, hidden or off-screen, hotkeys and controller input
  conflicts, the answer card over the game, game detection.
- Error handling at every fetch to the server: what the player sees when the network drops or the server returns an
  error.
- Languages other than English, very long or empty questions, unusual game names.
- Anything that grows without limit (arrays, maps, caches, stored history).
```

## Pass 4: code structure

```
Pass: code structure and maintainability.

server.ts and src/App.tsx are very large. Suggest how to make the code easier and safer to change, without a rewrite.
In particular:
- The biggest functions (for example the /api/chat handler): which pieces could move to their own modules, in what
  order, with the least risk. Name the functions and line ranges.
- Logic duplicated between the desktop panel, the web app and the server that should live in one shared place
  (src/utils already holds much of it).
- Code that is never called or behind a switch that can never turn on: list it with evidence, but don't recommend
  deleting what AGENTS.md says is kept on purpose.
- Places where a small change is likely to break something far away (hidden coupling, shared mutable state, request
  bodies mutated in place).
Give a step-by-step plan of at most 10 steps, each small enough to ship and test on its own. Report the plan in place
of the usual 15-finding limit if that fits better.
```

## Pass 5: tests

```
Pass: test coverage.

Run `npm run lint` and `npm run test:sync` and report the result. Then map the important paths to the tests in tests/
and find what isn't tested. In particular:
- Charging and refunding questions, daily allowances, Premium, guest limits.
- Answer routing (answerRouter.ts, src/utils/answerEffort.ts, src/utils/smallTalk.ts) and the streaming protocol.
- Saving and merging a player's account data.
- Spending caps and their alerts.
- Anything you found risky while reading.
For each gap, describe one or two specific tests (inputs and the expected result) that would catch a real bug. Also
note tests that are flaky, slow, or that pass without checking anything.
```
