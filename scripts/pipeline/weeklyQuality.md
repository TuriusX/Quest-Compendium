# Weekly answer review

Cloud Scheduler runs `weekly-answer-review` Saturdays at 1 p.m. America/Chicago. The authenticated target is the Cloud Run job with the same name in us-east1. The job has one task, no task retries, 512 MiB of memory and a 15 minute deadline. It does not depend on either guide publisher running. The default image command previews. The scheduled job passes `--deliver`.

## What the numbers mean

The report covers seven completed Central days through Friday. The daily visual counters use UTC dates. Anonymous game counts exclude owner and test traffic. Diagnostic lines count calls and can include owner activity, site traffic and several calls per answer. A requested search with no recorded queries warrants inspection. It does not establish a search failure. Reports and votes are counted by metadata only.

The script samples up to 40 active games and 60 refreshed areas, including additions from answers. It checks sourced items, skips hidden pictures and disputed records, and prioritizes progression. Missing local pictures may have shared icons. No video footage is replayed. Video flags require review by a person.

For up to five items it compares public walkthrough excerpts from the approved domain list with shared item facts. A comparison requires a relevant accessible source. It does not submit player questions, reports, identifiers, images or audio. The Discord summary is templated and mentions are disabled. A possible conflict warrants review, never an automatic correction.

## Operations

- Run `node --import tsx tests/weeklyQuality.test.ts` for offline tests. Run `node --import tsx scripts/pipeline/weeklyQuality.ts` with read credentials to preview the upcoming reporting period without any model calls, database writes or posts.
- The production task uses Secret Manager references for Gemini and the Discord webhook. The weekly AI budget is $1. It uses bounded text input and output, the project's priced model and spending ledger, no model search tools and up to five single attempts with a $0.20 maximum allowance each. Check the pinned cost table if pricing changes.
- A transaction claims `system/weeklyAnswerReviews/weeks/YYYY-MM-DD` by Saturday date before paid work. Duplicate starts skip the week. The job saves its report there before delivery. If status is `check_delivery`, verify Discord before sending the saved report manually. If a job is interrupted, inspect the execution logs and weekly record. Do not clear the weekly claim for a retry.
- Pause the Scheduler job to stop future runs. The local Codex heartbeat is paused separately.

## Rebuilding the job

GitHub pushes run the tests. Updating the Cloud Run job takes a separate deployment. The Dockerfile uses a private guide pipeline image pinned by digest for the shared code and dependencies. The builder needs read access to that image.

For Cloud Build, create an empty build directory and copy only these three files into its root.

| Repository file | Name in the build directory |
| --- | --- |
| `scripts/pipeline/weeklyQuality.Dockerfile` | `Dockerfile` |
| `scripts/pipeline/weeklyQuality.ts` | `weeklyQuality.ts` |
| `tests/weeklyQuality.test.ts` | `weeklyQuality.test.ts` |

Build from that directory. The image runs the offline tests during the build. If shared helpers or pricing changed, review the pinned base image before rebuilding. Keep credentials in Secret Manager. Use `--preview` for a smoke test and reserve `--deliver` for the scheduled job.
