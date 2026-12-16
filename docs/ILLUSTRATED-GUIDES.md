# Illustrated guides

## Working from a fresh checkout

Use the latest shared `audit-fixes` revision. Read `AGENTS.md` and check the holiday freeze before making changes. The guide workflow should work without any Windows workspace, owner cookie, private notes or production credentials. Keep unfinished drafts outside the published catalogue.

1. On Node 22 with the repository dependencies installed, run `node --import tsx tests/illustratedGuide.test.ts` and `npm run lint`.
2. Before editing, run `node --import tsx scripts/guides/illustrated/checkLive.mts` from the root. This compares the English visitor pages with fresh local renders from their public walkthroughs and compares the served art, scripts and styles with the checkout. It only reads public URLs and writes temporary render files. Repeat it after publication and the next morning. A difference can mean another release, a deliberate edit or a publishing problem. Check the reason before changing anything. Never refresh a fingerprint just to pass this check.
3. After a clean live check run `node scripts/guides/illustrated/nextArea.mjs`. It reads the public English area lists in order and skips released chapters and the Nautiloid and Limgrave pilots. Finish Baldur’s Gate 3 Acts II and III first, then Elden Ring, then Final Fantasy VI Pixel Remaster. If any listed chapter is missing on the site, investigate first. Only conclude after the queue is empty and all pages match the live check.
4. Give landmarks and alternatives before irreversible decisions. Explain what happens on failed rolls. Cover positioning, first turns, priority targets, reinforcements and recovery in difficult fights. Check each important pickup against the route, including its later use. Finish stops with directions to the next place. Keep optional paths skippable.
5. Use original illustrations for atmosphere, label them clearly and prefer credited, permitted game imagery for exact visual clues. Never use generated art to establish a puzzle solution or pickup location. Check mobile and desktop, both themes, galleries, routes, search, trackers and the owner view. Confirm the app article is unchanged.
6. Verify that the environment supports research, built-in artwork, a browser and durable storage for work in progress. Keep paid API generation off. If a capability is missing, record the limitation and preserve the draft. A read-only comparison alone does not establish that publishing works. Use the website-only release process below for tested batches. Coordinate with any active local run to avoid publishing twice.

## Publishing chapters for the three guides from the private cloud workspace

The jobs load tested additions when `QC_GUIDE_RELEASES=1` and at least one game switch is on and the container starts through `scripts/guides/illustrated/launch.mjs`. Keep the job entrypoint at its image default. The main job uses its default command arguments. The flagship job takes `tsx,scripts/guides/flagship.ts,--program`. The existing website-only job execution takes `tsx,scripts/pipeline/publishSite.ts`. No Google Cloud or Netlify keys belong in the editorial workspace.

1. Fetch the latest shared branch before editing. Check that earlier releases were published. Run the live check against the last published catalogue. If a tested release is awaiting the next website build, wait for that build before staging another. Do not use the older pinned checkout to replace shared work.
2. Append reviewed chapters to the appropriate catalogue under `scripts/guides/illustrated/`. Use the public area slug and existing post-edit walkthrough IDs in order. Compute `reviewed` with the fingerprint function in `catalog.ts` after reviewing each step in the public page.json. Keep drafts outside the release. Leave all previous chapters, aliases, art, code and pilots intact.

   | Guide | Catalogue | WebP directory | Switch |
   | --- | --- | --- | --- |
   | Baldur’s Gate 3 | `act1.json` | `assets/act1/<slug>/` | `QC_BG3_ACT1` |
   | Elden Ring | `elden-ring.json` | `assets/elden-ring/<slug>/` | `QC_ER_ROUTES` |
   | Final Fantasy VI Pixel Remaster | `final-fantasy-vi.json` | `assets/final-fantasy-vi/<slug>/` | `QC_FF6_ROUTES` |

   Use the House of Healing chapter as the structural example. Use plain text, **bold** markers, typographic quotation marks, and short lowercase alphanumeric keys and anchors starting with a letter. Keep chapter links within the same catalogue. Include hero.webp, 1.webp, 2.webp and 3.webp, plus any bonus images. Keep a chapter’s combined art below 1 MiB. Verify references and all links, direction text, important items, combat and choices, original notes, controls, both themes and sizes before committing.

   * BG3 uses numeric act 2 or 3, a coordinate chart and bg3.wiki paths.
   * For the other games omit `act` and `chart`. Use landmarks, decision points and clear directions. Provide each step’s `source` and each entry of `refs` as a pair of descriptive label and full HTTPS URL from that game’s hosts in `games.mjs`. Verify links in research. Never invent URLs or transfer a reference from another game. For Elden Ring include Sites of Grace, shortcuts, viable alternate approaches, encounter tactics and rewards. Keep the Limgrave item icon rule. For Final Fantasy VI check the Pixel Remaster version, party splits, chest timing and return routes. Avoid directions specific to other ports.
3. Commit the tested data and art first. Run `node scripts/guides/illustrated/stageRelease.mjs` from the repository root. It verifies the catalogue and images, runs the release, renderer and TypeScript checks and writes `scripts/guides/illustrated/edition-release.json` only after they pass. The file identifies an immutable data commit. Inspect it and commit just that file separately. Push both commits together by fast-forward to `audit-fixes`. No forced updates. Never advance the pointer by hand or after a failed check.
4. The two existing jobs read the pointer on startup. Only validated catalogue data and WebP images can cross into the publisher. A failed sync stops that invocation before guide processing. The last successful site remains live. If a release needs rollback, restore the last working pointer in a new commit, then verify the next build. A website-only execution can be used for an approved immediate release.
5. After the next publish, run `node --import tsx scripts/guides/illustrated/checkLive.mts` on the content revision and inspect the visitor pages. Report a batch as live only after verification. Fixes to bundled chapters, new games and code changes require a separate publisher build.

## Publisher releases

Build the publishers from the current shared `audit-fixes` branch with the reviewed chapters integrated. Before building, compare the checkout with the shared tip and preserve any newer publisher changes. The first Act II release contains 25 chapters in `act1.json`, ending with Shadow-Cursed Lands and Last Light Inn. Older builds can have the right environment flags but lack the renderer.

Use the same verified image digest for `guide-pipeline` and `guide-flagship`. Keep `QC_ILLUSTRATED_GUIDES=1`, `QC_ILLUSTRATED_LIMGRAVE=1`, `QC_BG3_ACT1=1`, `QC_ER_ROUTES=1`, `QC_FF6_ROUTES=1` and `QC_GUIDE_RELEASES=1`. Use the website-only job in `scripts/pipeline/publishSite.ts` to publish without running guide generation.

Both publication paths call `verifyIllustratedOutput` before Netlify uploads. A changed source step should use the standard layout until reviewed. A missing illustrated template on an unchanged chapter, missing core assets or an obsolete illustrated overlay stops publication. Compare the current English `page.json` after owner edits with the reviewed stops before updating any fingerprint. After release and the next scheduled run, verify visitor HTML and assets on the public site. An old publisher predating this check cannot enforce it.

## Baldur’s Gate 3 Acts I and II

The English chapters from Ravaged Beach through Defiled Temple use `QC_BG3_ACT1=1` on both guide jobs. Keep the independent Nautiloid and Limgrave switches on. The same walkthrough review hold and post-edit source checks apply. To roll back the batch, remove only `QC_BG3_ACT1` from both jobs and republish the site.

The approved directions, reference links, chart points and reviewed step fingerprints live in `scripts/guides/illustrated/act1.json`. Use `actOne.ts` for this layout. The earlier pilot catalog and planning CLI only check the original two pilots. Run `node --import tsx tests/illustratedGuide.test.ts` for the additional chapters. Test publication against the current English page data after owner edits. Inspect both themes, deep links, local pickup checks, the temple tracker, owner editing and the unchanged app article. Coordinate charts scale each axis independently. Illustrations are interpretive. In-game playtesting remains outstanding.

Approved design direction, December 14, 2026. Two English fact pages are available as independent pilots. Other pages and the apps keep their existing layouts. Both switches default to off.

## Production workflow

Use the English `page.json` files written by a guide build. For example, a public snapshot is available at [Stormveil Castle](https://questcompendium.com/guides/elden-ring/stormveil-castle/page.json). Keep source snapshots and exported reports outside the public repository. Run the workflow from the repository root. It reads local files only, with no database, model clients, external fetches or publishing.

1. **Make a plan.** Run `npm run guides:illustrate -- plan ../stormveil-castle.json --brief scripts/guides/illustrated/stormveil-brief.json --out ../art-review`. Supply more local area files before the options for a batch. Omit the brief for a new area. Use a fresh output folder on each run.
2. **Read the report.** Open `review.html`. Inspect the route, existing art, new scene briefs, game captures and conflicting IDs. `plan.json` contains the machine-readable plan and candidate source fingerprints. For each new area, edit `briefs/<game>/<area>.json` and pass it back through `--brief` to refine the plan. One optional brief per run. Shared IDs are left out of item assignments pending owner review.
3. **Estimate costs.** The calculator starts blank. It counts one proposed hero when the source has none, plus one image per group of up to six missing scenes. Registered pilots reuse existing files. Portraits, object sheets, retries, labor, licensed captures and hosting are extra. Supply both `--unit-cents` and `--budget-cents` to stop plan export when the proposed sheets exceed your estimate. This only checks a hypothetical plan. No spending path or production budget changed.
4. **Edit and verify.** Write the instructions and return points first. Confirm each drop, ledge, menu, gate and prerequisite in game. Identify which moments need a credited screenshot. Confirm rights to any reused image. Review source changes and resolve ID conflicts before assigning art. Author a trusted TypeScript book using the existing examples. Never turn unreviewed JSON into HTML or SVG.
5. **Register an edition.** Add a unique game/area pair, flag, local asset folder, sheet geometry and book to `catalog.ts`. Include a hero, the sheets used by the book and any CSS needed for different grids. Keep the complete edition under the current 1 MiB pilot budget. The reviewed fingerprints must follow source order even when the illustrated stops take a different route. Review text, tips and warnings before accepting new values. Add a matching walkthrough fixture in `tests/fixtures/illustrated`. An enabled edition with source drift or an invalid layout falls back to the standard page. Entry ID conflicts need a separate source check.
6. **Run checks.** `npm run guides:illustrate -- check` checks registered routes and decodes the local WebPs. Add local area filenames to check against current data. It exits unsuccessfully for unresolved conflicts, source changes or unregistered pages. A plan can still be created for those pages. Run the normal repository checks and inspect the generated preview at phone and desktop sizes.
7. **Release separately.** Review a full site preview, including owner editing, navigation, Ask and app fragments. Set only the approved edition’s build flag at release. Remove that flag and regenerate to roll back. An approved code change alone does not publish a guide.

### Explain decisions before the player commits

At a fork, stop at the last landmark where all the choices are still open. Give a first-visit recommendation and the reason for it. Name the relevant interaction, dialogue option, cost or skill check and what changes on success or failure. Include any alternative that changes the next encounter. Put the consequence before the action when the player cannot easily undo it.

Read the approach and the destination separately. A player arriving from another page needs the same essential warning. Give someone who has already taken the shortcut a direct link to their actual landing point, a way forward and a landmark where the routes meet again. Check those links in both directions. At the ruined chapel, dropping the block alerts the looters. Jumping in is a separate choice.

### Check pickups at the point of play

Before drafting a stop, follow the route in both directions and check a second source for unlocks, keys, permanent upgrades, unique rewards and quest items. Check shops, chests, side rooms, bodies and dialogue rewards even if the generated item list is empty. Record the important finds by stop in `catalog.ts` under `pickups`. An area without important items can have a documented empty list.

Write where to look, what to do and why it matters in the route before the player leaves that location. Show costs and prerequisites when relevant. Keep optional visits clearly marked. The checker looks for each reviewed name in that stop's prose. A picture, checklist, note or mention in a different stop cannot satisfy it. This catches regressions in known finds. An editor still needs to identify omissions from the source list.

The public Limgrave build links each item to Eldenpedia. Keep `QC_ER_ITEM_ICONS` unset unless reuse of the game icons is cleared. The BG3 route includes the unofficial fan content notice and source credits. Keep it freely accessible.

### Nightly editorial review

Each enabled illustrated edition protects the English walkthrough for that game and area. Set the edition flag on the persistent Cloud Run job so both the website rebuild and the nightly writers see it. A one-off publish override leaves the next scheduled build unprotected. Deploy the same reviewed code to the job before enabling a flag. Turning the flag off also releases that lock.

- A staged build can research a new route. At promotion, a different walkthrough or a proposed retirement leaves the existing page live. Direct routine rebuilds skip protected pages where possible, before buying research. Other areas, translations and edits outside the walkthrough continue as usual.
- Automatic walkthrough edits, including both sides of a move, and verified player step corrections wait for review. The normal owner editor remains available. Previously verified corrections retain their existing use in answers. An independent comparison after owner edits still falls back to the standard layout if the text no longer matches.
- The nightly report lists pending areas and proposal types. The private Firestore collection `system/illustratedReviews/proposals` keeps the proposed text and any accompanying evidence. Identical proposals for the same reviewed version share a record. A queue failure stops the affected write.

Use the existing authenticated project environment. The following commands access Firestore and are separate from the offline illustration planner.

1. Run `npm run guides:review` to list pending IDs and `npm run guides:review -- show ID` to inspect one privately. Check the latest owner-edited source, linked evidence, route and artwork. A rebuild proposal compares the underlying step text before owner edits.
2. If declining the suggestion, run `npm run guides:review -- dismissed ID`. For an accepted correction use the existing owner-edit workflow, update the illustrated copy and reviewed snapshot together, and verify the real build in both themes. Stage any related item or cross-page edits together.
3. After confirming the reviewed change is live, run `npm run guides:review -- applied ID`. Both decision commands update review status and the matching input, when still current. Neither command publishes or inserts generated text. Keep proposals open until the decision is complete.

### Keeping the site in sync

The nightly pipeline and the separate flagship job can each publish the entire site. When updating the publisher, build from the reviewed source and update both `guide-pipeline` and `guide-flagship`. Preserve their separate arguments and existing settings. Keep `QC_ILLUSTRATED_GUIDES=1` and `QC_ILLUSTRATED_LIMGRAVE=1` on both jobs for these pilots. Check for an older job still running before the final website-only publish. A running execution retains its original code even when the job is updated.

### Current review baseline

On December 14 the six walkthrough replacements in `scripts/guides/fixFacts-2026-12-14.ts` were applied through owner edits. Both Everburn Blade records were corrected. The publisher's owner-edited steps matched all 11 reviewed step fingerprints. Both pilot pages passed the shared entry ID check. The review tool never applies repairs.

After owner edits have been applied, generate a fresh plan from the post-edit English page JSON. It writes one plain-text walkthrough snapshot per page at `source/<game>/<area>.json` inside the new output folder. Compare that snapshot to `tests/fixtures/illustrated/<area>.json` before merge. Check the title, text, tip and warning for each ID. Reconcile any differences with the illustrated instructions before accepting fingerprints. Run the source check on both fresh page files. Keep the build flags off until this passes.

## Limgrave

Set `QC_ILLUSTRATED_LIMGRAVE=1` only for a build that should include this edition. The original `QC_ILLUSTRATED_GUIDES` switch still controls Nautiloid alone. A disabled edition emits no template and needs no assets. To revert a published page, omit its flag and regenerate that page through the normal release process.

The Limgrave source has six geographic steps. Preserve those original anchors and their source order. The illustrated route starts at Elleh and Gatefront, then offers independent routes around the lake, coast, Mistwood and the southern hills. Keep the Shackle purchase, healing and upgrades before Margit. Place the Stormveil exit last. Gallery stop indices must follow the illustrated order. For later open areas give players a choice of destinations by reward, reconnect each detour to the main road, and explain how to get an optional advantage before the encounter where it helps.

Review the written directions, diagram pins, captions and links in `scripts/guides/illustrated/limgrave.ts` together. The hero, scenes and portraits in `assets/limgrave` are illustrations. The item sheet is a 3 by 4 grid of game images. Gatefront shows the Whetstone Knife and Storm Stomp together, before returning to Elleh. Check the [cellar stairs in the Shacknews screenshot](https://www.shacknews.com/article/140618/change-ashes-of-war-site-of-grace-elden-ring) against pin 4. The guide does not redistribute those captures. Test the day and night sequence, entering #w2 before finding Boc, the return to Margit from #w4, and changing branches with the phone selector. Check the route labels and link to Stormveil Castle before publication. The standalone preview omits live services. Verify the final page with production scripts in an authorized staging build.

## What the player sees

Lead with a clear goal, then one action per stop. Show the room, give directions, offer help for common mistakes, and finish with the cue for moving on. Introduce portraits at the point of meeting someone. Put easy-to-confuse items side by side. Keep the full reference sections, item anchors and original step notes available.

- Use labelled AI illustrations for atmosphere and portraits. Use credited game imagery for items. Keep them distinct from game evidence. Never infer a location, path, exact visual match or control from generated art.
- Use a credited capture for exact UI, subtle landmarks, precise positioning or puzzle states. Link to the original file page if republication rights are unclear. The pilot links to BG3 Wiki room references. It does not download them.
- Check each schematic against the actual route. State that it is not to scale. Repeat navigation cues in text so the player can proceed without images.
- Keep artwork out of the question and guide-generation jobs. Review and compress it once per edition. Each pilot keeps its assets under 1 MiB combined and adds no model calls. Web traffic still counts toward hosting usage.

## Game image credits

The two item sheets contain small reference images (128 pixels per tile). Each card and enlarged view links to its source article. The two pages use Larian Studios game imagery via [bg3.wiki](https://bg3.wiki/wiki/Eldritch_Rune) and FromSoftware game imagery via [Eldenpedia](https://eldenring.wiki.gg/wiki/Whetstone_Knife). The Neural Apparatus is an in-world object, so its reference is the wiki’s game view. Some objects share game art. Keep the name and location beside the image.

Check publisher terms and image permissions before commercial rollout. See [bg3.wiki’s copyright notice](https://bg3.wiki/wiki/bg3wiki:Copyrights) and the [Eldenpedia file notice](https://eldenring.wiki.gg/wiki/File:ER_Icon_Key_Item_Whetstone_Knife.png). Credit alone does not establish permission for a separate site.

## Where to review

- `scripts/guides/publish.ts` calls `illustratedGuide` only in the fact-page renderer. The build environment variable `QC_ILLUSTRATED_GUIDES=1` enables the pilot on a normal authorized build. Omit it to generate the standard layout. Changing a variable alone does not change already published HTML.
- `scripts/guides/illustrated/nautiloid.ts` contains reviewed English copy, room cues, diagrams, references and artwork positions. The hero is a separate banner. The scene sheet is 2 by 3, the portrait sheet 2 by 2 and the item sheet 3 by 3. The other eight languages have control labels only. Review guide translations separately before adding them to the allowlist.
- Only trusted file content may supply template markup or SVG. Do not feed remote guide fields directly into this template. The existing renderer still owns dynamic content and owner edits. Check the source paragraphs for drift before publishing. Steps must match the reviewed IDs, titles, paragraphs, tips and warnings.
- The template lives outside the article used by `writeAppFragments`. The script moves original step notes into disclosure panels on the website. It skips pages loading the owner editor to preserve editing targets. Test the illustrated view in a regular reader session. The guide remembers the directions preference locally. It does not add account progress or collection checkboxes.
- Run `npm run lint`, `node --import tsx tests/illustratedGuide.test.ts` and `npm run test:sync` from the repository root. These checks need no publish job. For browser review check links to `#w4`, `#checklist`, reload with Directions first, modal keyboard controls and the standard layout with scripting disabled.

## Nautiloid verification reference

Keep the two bodies in step w4 distinct when editing the route. The landmarks to retain are described below.

> Head east into the adjoining chamber. The body near the entrance has the Gold Key for the Elaborate Reliquary. Keep going past the standing pod and search the body at the far end for the Eldritch Rune. Take the rune back to Shadowheart’s console.

Check the [Gold Key](https://bg3.wiki/wiki/Gold_Key_(Elaborate_Reliquary)), [Eldritch Rune](https://bg3.wiki/wiki/Eldritch_Rune) and [room reference](https://bg3.wiki/wiki/File:Prologue-08.jpg) together. Confirm the published reference text, owner edits and illustrated directions agree. Review once in the actual site preview with normal site scripts enabled before rollout. No live publication or database edits are part of the local pilot.
