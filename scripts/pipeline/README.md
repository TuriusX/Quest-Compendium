# Guide pipeline

Keeps the guides growing on its own: finds games worth a guide, builds, upgrades and translates them inside a
monthly budget, rebuilds the website, deploys it to Netlify, and posts a summary to Discord. The logic is in
`run.ts` (read its header for what it does and every setting).

## Google Web traffic

The daily job checks Search Console before budgeted work. It skips this step in dry runs and when the
pipeline is disabled. The check uses the existing read-only Search Console access and makes no AI calls.
It compares clicks and impressions separately with the median of the previous seven completed Pacific
days. A drop of at least 50% triggers a warning when the median is at least 10 clicks or 100 impressions.
Yesterday's preliminary numbers are labelled separately. Today is excluded. Missing days, reports more
than three days behind and failed reads need attention. A prolonged decline retains its pre-drop baseline.

The daily summary includes the result. The latest successful check in `system/searchTraffic` includes
28 days of daily totals and a map of guide pages with at least one click or ten impressions. This uses
page totals because Google omits anonymized queries from the weekly query report. Either report can
protect a published page from automatic exclusion. Drafts and guides held after review remain excluded.
When the eligibility list changes, the normal publish and verification queues pick up the change.
Monitoring never initiates a paid rebuild. A failed fetch leaves the saved snapshot intact.

For a read-only check on Cloud Run, use the job argument override
`--args=tsx,scripts/pipeline/searchTraffic.ts`. Append `,--save` only to store a new snapshot and
mark changed eligibility for publication. This standalone command never posts a message or deploys.

## Try it on your PC first

    npx tsx scripts/pipeline/run.ts --dry-run     # shows what it would do, changes nothing
    npx tsx scripts/pipeline/run.ts               # does it (without NETLIFY_* set, it rebuilds the site but doesn't deploy)

## Run it in Google Cloud, once a day

It runs as a Cloud Run **job** (a task that starts, works and stops) started daily by Cloud Scheduler. The job has
its own image (`scripts/pipeline/Dockerfile`: the repo's scripts and website with production dependencies), because the
server's image only holds the built app.

1. Build the job image (from the repo root):

       gcloud builds submit --config scripts/pipeline/cloudbuild.yaml --project quest-compendium-1bccf .

2. The keys live in Secret Manager (not in the job's plain settings): `gemini-api-key` (the same key the server uses),
   `netlify-auth-token` and `discord-webhook-url`. The job's service account needs the Secret Accessor role on them.

3. Deploy the job (same project and region as the server):

       gcloud run jobs deploy guide-pipeline --image us-east1-docker.pkg.dev/quest-compendium-1bccf/cloud-run-source-deploy/guide-pipeline:latest \
         --region us-east1 --project quest-compendium-1bccf \
         --task-timeout 3h --max-retries 0 --memory 2Gi \
         --set-env-vars NETLIFY_SITE_ID=… \
         --set-secrets GEMINI_API_KEY=gemini-api-key:latest,NETLIFY_AUTH_TOKEN=netlify-auth-token:latest,DISCORD_WEBHOOK_URL=discord-webhook-url:latest

4. Schedule it daily (9:00 Central here), using a service account allowed to run Cloud Run jobs:

       gcloud scheduler jobs create http guide-pipeline-daily --location us-east1 --project quest-compendium-1bccf \
         --schedule "0 9 * * *" --time-zone "America/Chicago" \
         --uri "https://run.googleapis.com/v2/projects/quest-compendium-1bccf/locations/us-east1/jobs/guide-pipeline:run" \
         --http-method POST --oauth-service-account-email <service-account-email>

5. Run it once by hand to check: `gcloud run jobs execute guide-pipeline --region us-east1 --project quest-compendium-1bccf`

   To post the last run's summary again (or just its closing line with `--closing-only`), run another script in the
   job's image by passing it as `--args` (`tsx` is on the image's PATH; `--args` replaces the whole command):

       gcloud run jobs execute guide-pipeline --region us-east1 --project quest-compendium-1bccf --args=tsx,scripts/pipeline/summary.ts,--post

## Things to know

- **The website comes from the job's copy of this repo.** The job rebuilds the guide pages from Firestore, but the
  homepage and other site files are whatever was in the repo when the job image was last built. After changing the
  website, rebuild the image (step 1) and redeploy the job (step 3) so it doesn't put an older homepage back.
- **Steam picks:** only RPG/adventure games with at least `PIPELINE_MIN_STEAM_REVIEWS` Steam reviews (default 2,000)
  count, so small new games don't use up the month's searches.
- **Budget:** money: `PIPELINE_MONTHLY_AI_DOLLARS` (default $10, or `PIPELINE_MONTHLY_AI_DOLLARS_BY_MONTH` for one
  month), counting tokens and searches ($14 per 1,000). Each day's hard cap is what's left of the month over the days
  left, so unused days roll over. Within a day: upkeep up to 20%, walkthroughs (a page starts with $0.20 left of their lane), translations ($0.50), then rebuilds and
  repairs if there's room (`budgetRules.ts`).
- **Search titles (`searchTitles.ts`):** each night up to 5 pages with many impressions and few clicks get a clearer title
  and description, 20 on trial at a time, English pages only, in `system/searchTitles`. Monday's summary shows each page's
  click rate before and after; after 28 days a change stays only if clicks didn't drop (`searchTitleRules.ts`).
- **Searches (since Oct 14, 2026):** two separate monthly shares (searchGuard.ts, counted per month in
  `system/searchBudget` as `pipeline`, `flagship` and `players`):
  - the pipeline and the flagship builds together: `PIPELINE_MONTHLY_SEARCHES` (4,800), or one month's own share in
    `PIPELINE_MONTHLY_SEARCHES_BY_MONTH` (default `2026-10:6500`). Every searching call of theirs stops there
    (scripts/guides/common.ts), and the run plans within it.
  - players: `PLAYER_MONTHLY_SEARCHES` (2,000), their own reserve, which the pipeline can never use. Searches cost
    $14 per 1,000 from the first query (no free allowance), scaled ×1.4 for queries the counter misses.
  The run's closing line on Discord shows both, and this month's searches as billed. `MONTHLY_SEARCH_CAP` is retired
  (it's still set to 8500 on the job and the server, and nothing reads it).
- **Off switch:** set `enabled` to `false` on the `system/pipeline` document in Firestore. The month's totals and the
  last report are on that document too.
