# Steam launch and 1.0 (plan, Dec 3 2026)

Noah, Dec 3 2026: launch on Steam as the move out of beta to **1.0**, once Live mode is worth using; **free to download
and try**; Premium sold through Steam on the Steam copy is accepted.

Why Steam: the Deck plugin got ~5,000 downloads just from being listed on DeckyHub, our biggest draw by far. Steam is
the biggest catalog PC players browse. The closest tool there, Gaming Copilot ($4.99 once, Mixed reviews, Azure OpenAI),
is a generic helper with no Deck version and no sense of where you are in the game.

## What 1.0 means (the gate before the Steam release)

1. **Live mode is worth using**: Noah's real-game test passes, plus markers (alpha step 2) if ready. The trailer is built
   around Live.
2. **The install-to-first-question numbers are healthy**: two or three Monday reports of real data, and the biggest drop
   fixed (likely the first launch: what to do, how to ask).
3. **No known crash or stuck state** on desktop over a week of the Monday report's error section.
4. Version **1.0.0** across desktop, the Store package and the Deck plugin (the Deck can stay 0.x if it's not ready).

## What only Noah can do (I stop and ask for each)

- Create the **Steamworks partner account** (identity, tax form, bank account) and pay the **$100 Steam Direct fee**
  (recouped after $1,000 of gross sales). Valve then has a waiting period before release (about 3–4 weeks; the exact
  time shows at signup), and the store page must be public as "Coming soon" for at least two weeks.
- Agree to Valve's terms, fill in the **content survey** (I'll draft the AI part below), and press the buttons that
  submit the store page and the build for review.
- Give me a Steamworks account with the right permissions, or do the uploads with me.

## What I build

### 1. A Steam build of the desktop app
- Same app, a `STEAM=1` build flavour: **no self-updater** (Steam updates it), **no Subscribe link to the website or
  Stripe** (Valve's rule: no links to other stores or payment methods), Premium bought through Steam instead.
- **steamworks.js** (Steamworks SDK for Node/Electron) for the player's Steam ID and a session ticket.
- **Sign in with Steam, automatically.** The first launch on Steam needs no sign-up: the server checks the session
  ticket with Valve (ISteamUserAuth/AuthenticateUserTicket) and signs the player into a Quest Compendium account tied
  to that Steam ID. The existing Steam OpenID link (`/api/auth/steam`) already ties Steam IDs to accounts. This also fixes
  the biggest likely drop in the funnel (signing up).
- Test that Steam's overlay injection doesn't upset our transparent overlay windows, and what Steam shows as
  "now playing" while QC runs beside a game (Wallpaper Engine and Lossless Scaling live with the same thing).
- Uploaded with SteamPipe (a depot for Windows x64).

### 2. Premium through Steam
- Steam's **microtransactions with recurring billing** (ISteamMicroTxn InitTxn / FinalizeTxn, and the
  periodic report for renewals and cancellations), on the server, mapped to the same Premium the website sells.
- Prices: keep **$4.99/month and $39.99/year**. Valve keeps 30%, so about $3.49 and $28 reach us. That's tight: at the
  first Monday report's ~7¢ an answer, a Premium player who uses all 25 questions a day would cost far more than $3.49 a
  month. Most use much less, but before launch check the real cost per Premium player and decide whether the Steam
  price or the daily allowance needs to differ.
- Players who already pay on the website keep Premium when they sign in with the same account. Valve's docs don't say
  this outright, so it's worth a question to Valve support before launch.
- The free questions a day stay the same on Steam: free to download and try, as Noah wants.

### 3. The store page
- **Category**: Software, Utilities (Player Tools), Windows. Mention the Steam Deck plugin in the description
  (DeckyHub), since the Windows app itself doesn't run on SteamOS.
- **Assets** (Valve's sizes): header 920×430, small capsule 462×174, main capsule 1232×706, vertical capsule
  748×896, library capsule 600×900, library hero 3840×1240, logo; at least 5 screenshots (1920×1080, real captures
  of the app over real games); a **trailer** built around Live and the pop-up answers. Noah captures the real footage;
  I write the script and shot list, and prepare the art from the existing brand files.
- **AI disclosure (draft):** "Quest Compendium uses AI to answer players' questions about the game they are playing. Answers
  are generated live by Google's Gemini models from the player's question, a screenshot of the game when the question
  is about the screen, and our own checked game guides and facts. Guardrails: answers are limited to helping with
  games, adult or harmful requests are refused, every answer can be reported from the app, and reports are reviewed."
  (Check against the survey's actual questions when filling it in.)
- Description in the 9 languages the app speaks (translated like the website).

### 4. Launch
- "Coming soon" page live at least two weeks before, wishlists from the website, Discord and the DeckyHub page's
  description.
- The outreach drafts (r/SteamDeck AMA, r/SideProject, r/IndieDev) are timed for launch week, with the trailer.
- Release-day announcements on Discord and Bluesky (once those are set up).

## Order and rough timing

1. Noah: Live test on a real game, then alpha step 2 as planned. (1.0 gate 1)
2. Me: the Steam build and Steam sign-in, testable without a Steam account using Valve's test app ID (480) for the
   SDK parts. Then Premium through Steam, which needs our real app ID and Valve's sandbox.
3. Noah: Steamworks account + fee as soon as he's happy with the direction (the waiting period runs while we build).
4. Store page + assets + trailer, page public as Coming soon.
5. Funnel numbers healthy (gate 2), first-run fix in.
6. 1.0 release on Steam, the website, the Store and DeckyHub on the same day.

## Not in scope for now
- A Linux/SteamOS build on Steam (Deck players have the Decky plugin).
- Translation of foreign-language games (Gaming Copilot's strongest feature; a different job).
- Overwolf (rules out Stripe and requires exclusivity).
