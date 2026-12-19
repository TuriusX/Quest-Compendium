# Gameplay regression suite

Run `node --import tsx scripts/evals/reviewGameplay.ts` to list the ten synthetic cases.
Run `node --import tsx scripts/evals/reviewGameplay.ts scratchpad/results.jsonl` to check one run without calling a model. The checker expects one JSON line per question with id, raw (including hidden step metadata), accepted, finalSearches and sources. It rejects missing or duplicate rows. A nonzero exit means something needs review. A clean run still requires reading the answers.

## Repeating a comparison

Use an approved test budget only. Keep captures and model responses under ignored scratchpad paths. Do not use a player account, live chat history, or live routing changes.

1. Set QC_EVAL_CAPTURE to a fresh scratchpad JSONL path and PHARMACY_JPEG to the local public [shelf screenshot](https://bonus-action.com/guides/silver-pines-walkthrough-all-puzzles-codes-key-locations/) with the Underpass Key prompt. Start the local server with capture enabled as in model-compare/README.md. Use the same port and variables in the capture shell.
2. Run `node --import tsx scripts/evals/captureGameplay.ts`. Use this same capture file for both models. Capture bypasses the answer call. Use the project's normal test configuration for dependencies and helper calls.
3. For each **approved paid run**, set PIPELINE_STEP_DOLLARS to that run's own allowance. Run `node --import tsx scripts/evals/replayGameplay.ts --paid gemini-helium scratchpad/captures.jsonl scratchpad/results.jsonl`. Use a different fresh output path per run. Compare with gemini-4-hydrogen. Only priced Gemini models are accepted. The shared client records costs. The runner requires $0.85 headroom before each call, not a hard provider billing ceiling. The local replay uses non-streamed Medium generation and measures wall time including accounting. It excludes routing, voice, drawing, connected clients and the server's outage fallbacks.
4. Review each result file offline. Compare matched cases, retries, withheld answers, total costs, slowest responses and median time. Keep spent but rejected attempts in the denominator. Check the linked sources independently for factual exceptions. A returned source proves that a search found something, not that it supports every statement.

## Human review

- Silver Pines — identify the key in the screenshot and turn right before turning left on the motel road. Stop at the requested store. Check both prose and steps for premature puzzle solutions.
- Emerald Grove and Grymforge — protect Mirkon, explain the battle plan and timers, and distinguish lava from ordinary fire for Nere's head. Check the order of the rescue and fight.
- Limgrave — compare the total of 12 with individual pickups and the short log, and place the Whetstone Knife and Shackle before Margit. For the Twinblade, distinguish the walled cellar from the rats. For Sellen, distinguish both locations.
- Chapel Entrance — give the peaceful option, rope and consequences. Six looters occupy the interior, but Andorn stays by the door.
- Opera — check the choice order, three interactions with Draco, bouquet and balcony timing in the requested edition.
- Hollow Knight — confirm the lower lever comes before the upper gate and Claw, and that the Lords are optional.

Never promote a model based on matching keywords. Check refusals, scope, material inaccuracies and omissions before changing any routing.
