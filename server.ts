import {flights} from './answerFlights';
import {prepareQuestion, scopeOf, labelsOf} from './askScope';
import {answerRouteErrors, logLostErrors} from './safeRoutes';
import {dayCounter, speechText} from './speechLimits';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';

const logDebug = (...args: any[]) => {};
import { GoogleGenAI, Modality, HarmCategory, HarmBlockThreshold, ThinkingLevel } from '@google/genai';
import { logBanner, logUsage, withOutputCap, maybeBilledFailure, worstCaseDollars, requestCost, billedUsage, estimateCost, countedStream } from './usage';
import { emptyPlaythrough, mergePlaythrough, playKey } from './src/utils/playthrough';
import { recordSpend, spendArea, spendAreaMiddleware, setSpendArea, inSpendArea } from './spendLedger';
import dotenv from 'dotenv';
import xml2js from 'xml2js';
import { initializeApp, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldPath, FieldValue, getFirestore } from 'firebase-admin/firestore';
import nodeFs from 'fs';
import nodeOs from 'os';
import nodePath from 'path';
import cors from 'cors';
import { registerDeviceAuth } from './deviceAuth';
import { registerGuestGuard, clientIp } from './guestGuard';
import { registerEmailSignIn, freePoolKeys, isDisposable, poolLeft } from './emailSignIn';
import { cleanTag, recordGetApp, recordSignupSource, recordVisit } from './visitSources';
import { searchGames, warmGameSearch } from './gameSearch';
import { recordGroundingMiss, registerBlueprints } from './blueprints';
import { registerWebSearch } from './webSearch';
import { registerLocate, registerRefine, registerRefind } from './locate';
import { takeFindAgain } from './markerFindCap';
import { registerVisualAnswers, answerVisual, visualAnswersOn, visualEvent, isStandInQuestion } from './visualServer';
import { registerLocateMe, readPlaceOnScreen, areaForSeenText } from './locateMe';
import { registerWorthRoutes, areaRef as worthAreaRef, worthTicket, topUpFromAnswer, ASKS_WHATS_WORTH } from './worthOnDemand';
import { registerAchievementHelpRoutes } from './achievementHelp';
import { answerSourceLinks, groundingLinks } from './sourceLinks';
import { checkMissingPicture, groundedItem } from './itemImageCheck';
import { answerFactsOn, factsForPlace, factsForQuestion, tallyFacts } from './answerFacts';
import { learnFromAnswer, shouldLearn } from './answerLearn';
import { checkAnswerAgainstGuide } from './answerGuideCheck';
import { countForPulse } from './gamePulse';
import { chronicleRef, chronicleLines, chronicleNow, playDays, planChronicle, chroniclePrompt, parseEntries, toChapter, sortChapters, readChronicle, saveChapters, claimWrite, releaseWrite, reserveChapter, addChapterCost, normalizeChronicleConfig, validTz, CHRONICLE_MODEL, type ChronicleConfig } from './chronicle';
import { registerSpot } from './spot';
import { deckUpdateNote } from './deckNotice';
import { DONE_RULES, PLAYTHROUGH_RULES, extractDone } from './src/utils/progressMemory';
import { registerGuidesApi, guidePageFor, guideEntriesForMarkers, guideMarkersPrompt, GUIDE_MARKER_LIMIT, guideNotesForPrompt, guideGroundingForPrompt, extractGuideRefs, guideFightNotes, guideLinesForPanel, guideAreasWithPages, passedAreaNames, type GuideRef , guideKeyFor, gameForTab, baseGameKey, warmGuides } from './guidesApi';
import { gameFromQuestion } from './gameFromQuestion';
import { streamingService, gameFromStreamTitle, gameFromScreen } from './streamingApps';
import { registerLiveMode, faceProfileFor } from './liveMode';
import { registerFunnel } from './funnel';
import { routing, takePlayerPro, PRO_CHAT_MODEL } from './chatRouting';
import { releaseOf, isNewRelease, cutoffs, searchMode as searchModeFor, asksForSearch, stripSearchAsk, isBlankAnswer, wantsSpecifics, NOT_BLANK, EXISTENCE_RULES, ASK_RULES, FORCE_RULES, FORCE_AGAIN, type SearchMode, withProRules, ROLEPLAY_PERSONA, WHAT_NEXT_IN_FULL, WHAT_NEXT_SEARCH, VOICE_RULE, splitPerQuestion } from './searchPolicy';
import { asksAboutRisk, RISK_RULE, needsEvidence, checkDraft, hasEvidence, evidenceError, EVIDENCE_RULE, RETRY_EVIDENCE } from './answerEvidence';
import { asksWhatNext } from './src/utils/whatNext';
import { isSimpleLookup } from './src/utils/simpleLookup';
import { needsMedium } from './src/utils/answerEffort';
import { routeQuestion, type Route, type RouterInput } from './answerRouter';
import { readSaveState, writeSaveState } from './saveStateStore';
import { recordPlayerCost, registerPlayerCosts, costCap, monthSpent } from './playerCosts';
import { allowances, applyDay, pickBucket, wantedBucket, dayIn, nextReset, safeTimeZone, type Bucket } from './allowances';
import { currentOffer, currentTrial, trialEligible, trialStep } from './offers';
import { questionType } from './src/utils/questionType';
import { registerReviewQueue, isAdmin } from './reviewQueue';
import { registerGuideImages } from './guideImages';
import { spokenAnswer, speechChunks } from './src/utils/spokenAnswer';
import { ttsPcm, pcmToWav } from './ttsAudio';
import { narratorFor, narratorLine, narratorLiveLine, parseNarrator, type Narrator } from './narrator';
import { registerOwnerEditor, editorOrAuth } from './ownerEditor';
import { registerContributions } from './contributions';
import { registerAnswerReports } from './answerReports';
import { registerAnswerFeedback, recordMarkerCheck } from './answerFeedback';
import { registerDiscord } from './discord';
import { collectStream, limitUnlessWriting, nextPiece, SEARCH_NUMBERS, thoughtHeadline, visiblePart, watchClient } from './answerStream';
import { CHAT_MAX_TOKENS, CHAT_MODEL_LABEL, CHAT_RULE, chatOnlyBody, chatPlain, chatRuleFor, faceTalkRule, extractDeeper, extractHeard, extractHere, wantsChat } from './chatMode';
import { MARKERS_ON } from './src/utils/markersOn';
import { smallTalk, type SmallTalk } from './src/utils/smallTalk';
import { voiceText } from './voiceText';
import { readTalkUse, saveTalkUse, spendTalk, talkAllowance, talkBalance, type TalkBalance } from './talkAllowance';
import { registerSiteAsk, SITE_ABANDONED_DOLLARS, type SiteAnswerOpts, type SiteAnswerOut, appGuideLines } from './siteAsk';
import { registerSiteAccount } from './siteAccount';
import { registerSiteFix } from './siteFix';
import { pingNewSignup } from './signupPing';
import { setActivityHook, activityHappened } from './activityHook';
import { nudgeRecords } from './records';
import { backedPicks, accountPick } from './actionPicks';
import { STEPS_RULES, extractSteps, cleanObjective, objectiveRules, extractTicked, extractLooksDone } from './steps';
import { WORTH_POINTING_OUT, PRECISE_ACTIONS, isTrivialMarker, sharpenAction, fixVagueLabel, combatRules, extractCombat, MARKER_LIMIT, COMBAT_MARKER_LIMIT, IDENTITY_RULES, ANSWER_IDENTITY, checkIdentity } from './answerBar';
import { disagreeingEntries } from './src/utils/guideAgree';
import { CORRECTION_RULES, extractCorrections, matchGuideEntry, saveCorrectionCandidates, verifiedCorrectionsForPrompt, registerCorrections } from './corrections';
import { MISSING_RULES, extractMissing, saveMissingFacts, notOnPage } from './missingFacts';
import { saveMissingFight } from './missingFights';
import { samePlace, storyPhrase, singleArea } from './src/utils/placeName';
import { QUICK_PROMPTS, isQuickId } from './src/utils/quickQuestions';
import { CARD_SUMMARY_PROMPT, CARD_SUMMARY_IMMERSIVE, CARD_SUMMARY_MODEL, CARD_SUMMARY_MAX_TOKENS, summaryInput, cleanSummary } from './src/utils/cardSummary';
import { SAVE_STATE_PROMPT, saveStateInput, parseSaveState } from './src/utils/saveState';
import { cleanTombstones, removeUndefinedFields, sanitizeTabsForCloud } from './src/hooks/tabMerge';
import { eraseGame, erasedAt, liveTabs, sharedTalk, sharedTurns, tabFor, withTalk, withTurn } from './src/utils/accountTurns';
import {companionRead,companionEdit,validChange} from './companionProgress';
import {scope,instruction,parseSpot,wantsPoint} from './src/utils/precision';
import { SESSION_NOTE_PROMPT, sessionNoteInput, cleanSessionNote, cleanNoteRequest } from './src/utils/earlierSessions';
import { decidePremium, stripeViewFor, cachedStripeView, forgetStripeView } from './premium';
import { recordDailyCost, recordLimitHit, recordAnswerGame } from './searchGuard';
import { searchAllowed, recordSearches, countSearches, getGameFacts, reusableFact, factsForPrompt, saveGameFacts, extractFacts, searchSources, monthlyBudgetOk, recordMonthly, playerSearchesToday, recordPlayerSearches, groundedText, factsBackedBySearch, recordGameDemand, recordDailyActivity, recordTalkActivity, recordTalkLimit } from './searchGuard';
/**
 * User records (users/{uid}) are read and written by the server with its own trusted access (Admin SDK), which the
 * Firestore security rules don't restrict. That's what lets the rules lock Premium and quota fields so that players
 * can't change them. Without server credentials (a dev machine with no Application Default Credentials), it falls
 * back to the player's own sign-in token: reads work, but writes to the locked fields are refused there.
 */
/**
 * Only use the Admin SDK where server credentials exist: on Cloud Run, or a machine with a service-account key or
 * Application Default Credentials. (Without them the Admin SDK doesn't just fail: it crashes the process from a
 * background task, so it must not be touched at all.)
 */
function hasServerCredentials(): boolean {
  if (process.env.K_SERVICE || process.env.GOOGLE_APPLICATION_CREDENTIALS) return true;
  const adc =
    process.platform === 'win32'
      ? nodePath.join(process.env.APPDATA || '', 'gcloud', 'application_default_credentials.json')
      : nodePath.join(nodeOs.homedir(), '.config', 'gcloud', 'application_default_credentials.json');
  try {
    return nodeFs.existsSync(adc);
  } catch {
    return false;
  }
}

let adminFirestoreUnavailable = !hasServerCredentials();
if (adminFirestoreUnavailable) {
  console.warn("[firestore] No server credentials on this machine: user records are read with the player's token (dev only).");
}

const isCredentialError = (e: any) =>
  /credential|default credentials|UNAUTHENTICATED|invalid_grant|metadata/i.test(String(e?.message ?? e)) || e?.code === 16;

/** Only the simple fields the server uses (not the synced tabs and settings, which can be large). */
function pickSimpleFields(data: Record<string, any> | undefined) {
  const out: any = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'number') out[k] = v;
  }
  return out;
}

async function getFirestoreDocREST(idToken: string, uid: string) {
  if (!adminFirestoreUnavailable) {
    try {
      const snap = await getFirestore().collection('users').doc(uid).get();
      return snap.exists ? pickSimpleFields(snap.data()) : null;
    } catch (e: any) {
      if (!isCredentialError(e)) throw e;
      adminFirestoreUnavailable = true;
      console.warn('[firestore] No server credentials here; using the player\'s token instead (reads only):', e?.message);
    }
  }
  return getFirestoreDocWithToken(idToken, uid);
}

async function getFirestoreDocWithToken(idToken: string, uid: string) {
  const projectId = 'quest-compendium-1bccf';
  const databaseId = '(default)';

  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/users/${uid}`;
  const response = await fetch(url, { headers: { 'Authorization': `Bearer ${idToken}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore read error: ${await response.text()}`);
  const data = await response.json();
  const parsed: any = {};
  if (data.fields) {
    for (const [k, v] of Object.entries(data.fields)) {
      parsed[k] = (v as any).stringValue ?? (v as any).booleanValue ?? (v as any).integerValue;
      if (parsed[k] !== undefined && (v as any).integerValue !== undefined) {
         parsed[k] = parseInt((v as any).integerValue, 10);
      }
    }
  }
  return parsed;
}

async function updateFirestoreDocREST(idToken: string, uid: string, fields: Record<string, any>) {
  if (!adminFirestoreUnavailable) {
    try {
      await getFirestore().collection('users').doc(uid).set(pickSimpleFields(fields), { merge: true });
      return;
    } catch (e: any) {
      if (!isCredentialError(e)) {
        console.warn('Firestore update failed:', e?.message);
        return;
      }
      adminFirestoreUnavailable = true;
      console.warn('[firestore] No server credentials here; using the player\'s token instead:', e?.message);
    }
  }
  return updateFirestoreDocWithToken(idToken, uid, fields);
}

async function updateFirestoreDocWithToken(idToken: string, uid: string, fields: Record<string, any>) {
  const projectId = 'quest-compendium-1bccf';
  const databaseId = '(default)';

  const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${k}`).join('&');
  const patchUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/users/${uid}?${mask}`;
  
  const firestoreFields: any = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'boolean') firestoreFields[k] = { booleanValue: v };
    else if (typeof v === 'number') firestoreFields[k] = { integerValue: v };
    else if (typeof v === 'string') firestoreFields[k] = { stringValue: v };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(patchUrl, {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: firestoreFields }),
      signal: controller.signal
    });
    if (response.status === 404) {
      // Document doesn't exist yet, create it via POST
      const createUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/users?documentId=${uid}`;
      await fetch(createUrl, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: firestoreFields })
      });
    }
    clearTimeout(timeoutId);
  } catch (e: any) {
    clearTimeout(timeoutId);
    console.warn('Firestore update failed:', e.message);
  }
}
import Stripe from 'stripe';

dotenv.config();

// Lazy Stripe initialization
let stripeClient: Stripe | null = null;
/** Owner accounts (ADMIN_EMAILS): their Premium is a grant, never turned off by Stripe. */
const isOwnerEmail = (email: string | null) => !!email && (process.env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).includes(email);

/**
 * Premium for a signed-in player (premium.ts): Stripe decides, manual grants and owners stay, a Stripe outage changes
 * nothing. What changed is saved on users/{uid}. fresh: skip the few-minute cache (back from checkout or the portal).
 */
async function premiumFor(idToken: string, uid: string, email: string | null, userData: any, fresh = false) {
  const view = await cachedStripeView(uid, () => stripeViewFor(getStripe(), userData?.stripeCustomerId, email), fresh);
  const d = decidePremium(userData, view, { owner: isOwnerEmail(email) });
  if (Object.keys(d.save).length) {
    await updateFirestoreDocREST(idToken, uid, d.save).catch(() => {});
    Object.assign(userData, d.save);
  }
  return d;
}

/**
 * A secret from the environment without whitespace or control characters (none belongs in a key). A value pasted into
 * Secret Manager on Windows can end in a line break (and a Ctrl+Z), which made every Stripe call fail as a connection error.
 */
const secretEnv = (name: string) => String(process.env[name] || '').replace(/[\s\u0000-\u001f\u007f]+/g, '');

function getStripe(): Stripe {
  if (!stripeClient) {
    const key = secretEnv('STRIPE_SECRET_KEY');
    if (!key) {
      throw new Error('STRIPE_SECRET_KEY environment variable is required for checkout.');
    }
    // @ts-ignore
    stripeClient = new Stripe(key, { apiVersion: '2025-03-31.basil' });
  }
  return stripeClient;
}



  
// ALWAYS initialize with the user's project ID, otherwise token verification fails!
initializeApp({
  projectId: "quest-compendium-1bccf",
});
// Record alerts by email (records.ts): a check after player activity, at most every 10 minutes.
setActivityHook(nudgeRecords);




// Lazy Gemini AI client initialization with telemetry User-Agent header
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (apiKey) {
    const client = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    // Every call gets an output cap unless it sets its own (a runaway reply is billed to the model's ceiling), and a call
    // that fails after it may have run is logged at its worst case, so the logs' costs don't undercount the bill.
    // And every call's cost goes to the spending record by area (spendLedger.ts) for /admin/stats.
    const count = (model: string, dollars: number, searches = 0) =>
      void recordSpend({ source: 'server', area: spendArea.getStore()?.area || 'background', model, dollars, searches, buffered: true });
    const generate = client.models.generateContent.bind(client.models);
    (client.models as any).generateContent = async (request: any) => {
      const capped = withOutputCap(request);
      try {
        const res = await generate(capped);
        try {
          const u = billedUsage(String(capped?.model || ''), res);
          count(String(capped?.model || ''), u.tokenDollars + u.searchDollars, u.searches);
        } catch { /* not counted */ }
        return res;
      } catch (e) {
        if (maybeBilledFailure(e)) {
          const worst = worstCaseDollars(capped);
          console.log(`[usage] failed-call ${capped?.model} worst case ≈ $${worst.toFixed(4)} (${String((e as any)?.message || e).slice(0, 80)})`);
          count(String(capped?.model || ''), worst);
        }
        throw e;
      }
    };
    // Streamed answers: capped and counted like the calls above (usage.ts countedStream; audit A1 and A3, Dec 14 2026).
    // The spending area is taken when the call starts (the stream ends outside the request's context).
    const stream = client.models.generateContentStream.bind(client.models);
    (client.models as any).generateContentStream = countedStream((r) => stream(r) as any, () => {
      const area = spendArea.getStore()?.area || 'background';
      return (model, dollars, searches) => void recordSpend({ source: 'server', area, model, dollars, searches, buffered: true });
    });
    return client;
  }
  
  throw new Error('A Gemini API key is required. Please add it in the settings menu.');
}

/**
 * The client for the server's helper calls (visual answers, Locate me, Spot it, place reading, drawn answers): Gemini.
 * (The OpenAI route, off since Nov 23 2026, was removed Nov 24: the app and website run on Gemini only.)
 */
const getHelperClient = (): GoogleGenAI => getGeminiClient();

async function startServer() {
  const app = express();
  // Before any route is added: an error in one request never takes the server, or anyone else's answer, with it.
  answerRouteErrors(app);
  app.use(cors());
  // (QC_PORT: a second local test server beside the dev app's; never set on Cloud Run, which uses 3000.)
  const PORT = Number(process.env.QC_PORT) || 3000;

  // --- STRIPE WEBHOOK (Must be before express.json so it can read raw body) ---
  app.post('/api/webhook', express.raw({ type: 'application/json', inflate: false }), async (req, res) => {
    const sig = req.headers['stripe-signature'];
    const endpointSecret = secretEnv('STRIPE_WEBHOOK_SECRET');

    if (!endpointSecret) {
      return res.status(400).send('Webhook secret not configured.');
    }

    let event;
    try {
      const stripe = getStripe();
      event = stripe.webhooks.constructEvent(req.body, sig as string, endpointSecret);
    } catch (err: any) {
      console.error('Webhook signature verification failed.', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // A finished checkout: the player's account gets the Stripe customer and Premium at once (the status check would
    // find it too, by id or email, within minutes). Subscription changes (the portal: cancel, payment failed, ended):
    // that player's status is looked up again on their next request.
    try {
      const db = getFirestore();
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as any;
        const userId = typeof session.client_reference_id === 'string' ? session.client_reference_id : '';
        if (userId && !userId.startsWith('guest_')) {
          await db.collection('users').doc(userId).set({
            ...(session.customer ? { stripeCustomerId: String(session.customer) } : {}),
            // Paid, or a free trial started (nothing to pay yet): Premium now. premiumEver: no free trial later.
            ...(session.mode === 'subscription' && ['paid', 'no_payment_required'].includes(session.payment_status) ? { isPremium: true, subscriptionStatus: 'active', premiumEver: true } : {}),
            ...(session.metadata?.from === 'homepage' ? { premiumFrom: 'homepage', premiumFromAt: Date.now() } : {}),
          }, { merge: true });
          forgetStripeView(userId);
          console.log('[stripe] checkout completed for', userId.slice(-6));
        }
      } else if (event.type.startsWith('customer.subscription.')) {
        const sub = event.data.object as any;
        const customer = String(sub.customer || '');
        if (customer) {
          const found = await db.collection('users').where('stripeCustomerId', '==', customer).limit(3).get();
          for (const u of found.docs) forgetStripeView(u.id);
          console.log(`[stripe] ${event.type} (${sub.status}) for ${found.size} account(s)`);
          // Free trials (offers.ts): started, converted (first payment), or cancelled, for /stats; the player's one
          // trial is marked used so there's never a second.
          const step = trialStep(event.type, sub, (event.data as any).previous_attributes);
          if (step) {
            const uid = String(sub.metadata?.uid || found.docs[0]?.id || '');
            await db.collection('trials').doc(String(sub.id)).set({ [step]: Date.now(), status: step, trialEnd: Number(sub.trial_end) * 1000 || null, updatedAt: Date.now() }, { merge: true });
            if (uid && step === 'started') await db.collection('users').doc(uid).set({ trialUsed: true, premiumEver: true, premiumTrialEnd: Number(sub.trial_end) * 1000 || null }, { merge: true });
          }
        }
      }
    } catch (dbErr: any) {
      console.error('[stripe] webhook handling failed:', dbErr?.message);
    }

    res.json({received: true});
  });

  // The Discord bot's interactions (/correction, the moderators' Confirm button): signed over the raw body, so before
  // express.json like the Stripe webhook.
  registerDiscord(app);
  // Compressed request bodies are refused (415): no client of ours sends one, and it keeps the zlib inflate path out
  // of reach (Node.js security release of Oct 2026, a compressed-body bug among its fixes).
  app.use(express.json({ limit: '50mb', inflate: false }));
  app.use(express.urlencoded({ extended: true, limit: '50mb', inflate: false }));
  // Each request's AI calls are counted under its path (spendLedger.ts; after the body parsers, which can lose the context).
  app.use(spendAreaMiddleware);

  // --- Auth Middleware ---
  // Require authenticated user (supports Firebase Auth tokens or guest trial tokens)
  const requireAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
    }
    const token = authHeader.split('Bearer ')[1];
    
    // Support guest trial sessions (e.g. for Itch.io in-browser players)
    if (token.startsWith('guest_')) {
      logDebug(`[requireAuth] Matched guest token: ${token}`);
      (req as any).user = { uid: token, email: undefined, isGuest: true };
      return next();
    }

    try {
      const decodedToken = await getAuth().verifyIdToken(token);
      (req as any).user = decodedToken;
      next();
    } catch (error) {
      console.error('Error verifying auth token:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid token' });
    }
  };

  // Optional auth middleware for endpoints that can serve both signed-in and guest users
  const optionalAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1];
      try {
        const decodedToken = await getAuth().verifyIdToken(token);
        (req as any).user = decodedToken;
      } catch (error) {
        // Continue as guest
      }
    }
    next();
  };

  // --- Guest abuse guard (must be registered BEFORE the /api/chat and /api/tts routes) ---
  registerGuestGuard(app, {
    verifyIdToken: async (token: string) => {
      try { return (await getAuth().verifyIdToken(token)).uid; } catch { return false; }
    },
  });

  registerDeviceAuth(app, {
    getAuth,
    requireAuth,
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });

  // Signing in with an email link (emailSignIn.ts): the apps ask for the link here, with its limits.
  registerEmailSignIn(app, {
    apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
    requireAuth,
    getAuth,
    clientIp: (req) => clientIp(req, 1),
  });

  // The Deck's web search runs Google searches too, so it shares the monthly search budget.
  registerWebSearch(app, { requireAuth, getGeminiClient, searchBudget: { allowed: async () => (await playerSearchesToday()) && monthlyBudgetOk(), record: recordPlayerSearches } });
  // Published guides as JSON for the Steam Deck plugin, which shows them natively (public, read-only).
  registerGuidesApi(app);
  // "Worth getting here" on demand, for any game (worthOnDemand.ts): an area's list, and filling one with a ticket.
  registerWorthRoutes(app, { requireAuth });
  // Achievement help for any Steam game (achievementHelp.ts, Dec 2 2026): tips looked up once, videos on request.
  registerAchievementHelpRoutes(app, { requireAuth });
  // Player corrections to the guides: candidates from conversations, and the Corrections tab of /admin/reviews.
  registerCorrections(app, { requireAuth, isAdmin });
  // Reports on AI answers (Store policy 11.16): saved for review, shown on the Reports tab of /admin/reviews.
  registerAnswerReports(app, { requireAuth, optionalAuth, isAdmin });
  // Players' 👍 / 👎 on answers and the marker drop counts: the Quality tab of /admin/reviews.
  registerAnswerFeedback(app, { requireAuth, optionalAuth, isAdmin });
  // What each player's questions cost per month: the Costs tab of /admin/reviews (playerCosts.ts).
  registerPlayerCosts(app, { requireAuth, isAdmin });
  registerBlueprints(app, { requireAuth, isAdmin });
  // "Suggest an edit" (contributions.ts): players' corrections and details, checked nightly, approved on /admin/reviews.
  registerContributions(app, {
    requireAuth,
    isAdmin,
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });
  // The guide review queue: failed reviews and players' mistake reports, decided on /admin/reviews (ADMIN_EMAILS).
  registerReviewQueue(app, {
    requireAuth,
    optionalAuth,
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });
  // Guide images (roadmap 14): one review queue for every picture, on /admin/images (ADMIN_EMAILS); the owner's editor
  // on the site calls the same routes with its device key.
  registerGuideImages(app, {
    requireAuth: editorOrAuth(requireAuth),
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });

  // The owner's editor on questcompendium.com's guide pages (ownerEditor.ts): Fix now, pipeline items, picture tools.
  registerOwnerEditor(app, {
    requireAuth,
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });

  // "Stuck? Ask about this" on the website's guide pages (siteAsk.ts), and /admin/asked for its "Players asked" suggestions.
  registerSiteAsk(app, {
    gemini: getGeminiClient,
    requireAuth,
    // The app's own answers for the website (owner, Nov 3 2026), behind config/siteAsk.fullAnswers.
    fullAnswer: (o) => siteAnswer(o),
    // Visual answers under the box's answers (Nov 14 2026; visualServer.ts), when VISUAL_ANSWERS=1.
    visual: {
      on: () => visualAnswersOn(),
      find: (o) => answerVisual({ getGeminiClient: getGeminiClient as any, log: (label, model, res) => logUsage(label, model, res), guideKeyFor: (game) => guideKeyFor(game) }, o),
      event: (type, ref) => visualEvent(type, ref, 2),
    },
    // A signed-in player on the website: who they are and whether they're Premium (the guide's own allowance, siteAsk.ts;
    // never the app's). null: not signed in; { error }: a token that doesn't check out.
    siteAccount: async (req: any) => {
      const h = String(req.headers.authorization || '');
      if (!h.startsWith('Bearer ') || h.startsWith('Bearer guest_')) return null;
      const idToken = h.slice(7);
      try { req.user = await getAuth().verifyIdToken(idToken); } catch { return { error: 'auth' as const }; }
      const userId = String(req.user.uid);
      const email = typeof req.user.email === 'string' ? req.user.email.trim().toLowerCase() : null;
      const userData: any = (await getFirestoreDocREST(idToken, userId)) || { isPremium: false };
      return { uid: userId, premium: (await premiumFor(idToken, userId, email, userData)).isPremium };
    },
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });

  // Signed in on the website: its guide ticks follow the account (siteAccount.ts).
  registerSiteAccount(app, { requireAuth });

  // "Suggest a fix" and "Add a tip" on the website's guide and compendium pages (siteFix.ts): into the corrections pipeline.
  registerSiteFix(app, {
    firebaseWebConfig: {
      apiKey: process.env.FIREBASE_WEB_API_KEY || 'AIzaSyBrS5_3mBHz-defFcezhBFinNgA38KqsfY',
      authDomain: 'quest-compendium-1bccf.firebaseapp.com',
      projectId: 'quest-compendium-1bccf',
      appId: '1:890629309063:web:87293cf13f922fd3edee22',
    },
  });

  // "Known here": what the game knowledge base already knows about the player's confirmed place. Straight from the
  // database, no AI call, so it never costs a question.
  app.post('/api/facts/here', requireAuth, async (req, res) => {
    try {
      const game = String(req.body?.game ?? '').trim().slice(0, 120);
      const placeName = String(req.body?.place ?? '').trim().slice(0, 80);
      if (!game || !placeName) return res.json({ facts: [] });
      const facts = (await getGameFacts(game))
        // Same place, allowing for extra detail on either side ("Duncan's Cabin" vs "Duncan's Cabin, near South Figaro").
        .filter((f) => reusableFact(f)&&samePlace(f.place, placeName))
        .sort((a, b) => (b.confirmations || 1) - (a.confirmations || 1) || b.at - a.at)
        .slice(0, 30)
        .map((f) => ({ subject: f.subject, fact: f.fact, kind: f.kind, story: f.story || '', confirmations: f.confirmations || 1, disputed: !!f.disputed }));
      // Plus the guide page for this place, if there is one, as a separate "From the guide" list (lines already covered
      // by a verified fact are left out).
      const pg = await guidePageFor(game, placeName, Number(req.body?.appId) || 0, typeof req.body?.guideKey === 'string' ? req.body.guideKey : null);
      const have = new Set(facts.map((f) => f.subject.toLowerCase()));
      const guide = pg ? guideLinesForPanel(pg).filter((l) => !have.has(l.subject.toLowerCase())).slice(0, 20) : [];
      res.json({ facts, ...(guide.length ? { guide, guideName: pg!.name } : {}) });
    } catch (e: any) {
      console.warn('[facts] known-here failed:', e?.message);
      res.json({ facts: [] });
    }
  });
  // Marker AI features (area checks, precision pass): Premium, or everyone during the beta.
  const markerAiAllowed = async (req: any) => {
    if (BETA_ALL_ACCESS) return true;
    const u = req.user;
    if (!u?.uid || u.isGuest || String(u.uid).startsWith('guest_')) return false;
    try {
      const token = req.headers.authorization?.split('Bearer ')[1] || '';
      return (await getFirestoreDocREST(token, u.uid))?.isPremium === true;
    } catch {
      return false;
    }
  };
  registerLocate(app, { requireAuth, getGeminiClient, allowed: markerAiAllowed });
  // "Locate me" (the tracker and the PlaceBar): its own daily limit, never the player's questions.
  registerLocateMe(app, { requireAuth, getGeminiClient: getHelperClient, getUserDoc: getFirestoreDocREST, updateUserDoc: updateFirestoreDocREST, loadGuide: guideAreasWithPages });
  registerSpot(app, { requireAuth, getGeminiClient: getHelperClient, getUserDoc: getFirestoreDocREST });
  registerRefine(app, { requireAuth, getGeminiClient, allowed: markerAiAllowed, onChecked: (game, checked, kept, details) => void recordMarkerCheck(game, checked, kept, details) });
  // Markers v2: find the marked things on the screen as it is when the answer arrives (desktop).
  registerRefind(app, { requireAuth, getGeminiClient, allowed: markerAiAllowed, onChecked: (game, checked, kept, details) => void recordMarkerCheck(game, checked, kept, details), findAgainAllowed: () => takeFindAgain() });
  // Visual answers (owner, Nov 14 2026): one video or picture under an answer, after it arrives. Off unless VISUAL_ANSWERS=1.
  // On Gemini, not the OpenAI helpers (owner, Nov 23 2026: "make sure visual answers are still working well"): on
  // screenshot and voice questions gpt-6-luna was only medium-sure and dropped 5 of 9 that needed a video or picture,
  // Gemini 3.8 Flash none (answers with a visual fell from about half to under a tenth after Nov 19).
  registerVisualAnswers(app, { requireAuth, getGeminiClient: getGeminiClient as any, log: (label, model, res) => logUsage(label, model, res), guideKeyFor: (game) => guideKeyFor(game) });

  // From install to first question (owner, Dec 3 2026): each install's steps, anonymous (funnel.ts).
  registerFunnel(app);

  // Live mode alpha, step 1 (owner, Dec 3 2026): locked short-lived keys for Gemini Live, owner only, $5 a day.
  // (The narrator is looked up when a session starts, well after gameNarrator below is set up.)
  registerLiveMode(app, {
    requireAuth,
    isAdmin,
    getGeminiClient,
    narrator: async (game) => {
      const n = await gameNarrator(game);
      return n ? { line: narratorLiveLine(n), voice: n.google } : null;
    },
    factsKey: async (game) => (await guideKeyFor(game).catch(() => null)) || baseGameKey(game),
  });

  // --- API Health Check ---
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });



  // ---- Plans ---------------------------------------------------------------------------------------------------
  // Two models a day, Pro (the best answers) and Fast (Flash), with Premium's unused questions carried over
  // (allowances.ts, Firestore config/allowances). During the beta every player gets the full feature set; after it, set
  // BETA_ALL_ACCESS=false and free players' Fast answers come from Flash-Lite and they get no Gemini voices or area
  // checks, while Premium keeps everything.
  const BETA_ALL_ACCESS = (process.env.BETA_ALL_ACCESS ?? 'true') !== 'false';
  const MAIN_MODEL = process.env.MAIN_MODEL || 'gemini-3.8-flash';
  const FREE_MODEL = process.env.FREE_MODEL || 'gemini-3.1-flash-lite';
  const BACKSTOP_MODEL = 'gemini-3.1-flash-lite';
  /** Whether a player gets the full feature set (Premium, or anyone during the beta). */
  const hasFullAccess = (isPremium: boolean) => isPremium || BETA_ALL_ACCESS;

  function verifySeal(userData: any) {
    if (!userData.securitySeal) return false;
    const secret = (secretEnv('STRIPE_WEBHOOK_SECRET') || 'default_secret');
    const payload = `${userData.proQueriesAvailable}-${userData.flashQueriesAvailable}-${userData.lastResetDate}`;
    const expectedSeal = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    return userData.securitySeal === expectedSeal;
  }

  function generateSeal(userData: any) {
    const secret = (secretEnv('STRIPE_WEBHOOK_SECRET') || 'default_secret');
    const payload = `${userData.proQueriesAvailable}-${userData.flashQueriesAvailable}-${userData.lastResetDate}`;
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  /** The player's time zone (the app sends it with each request; UTC when it doesn't). */
  const tzOf = (req: any) => safeTimeZone(req.body?.timeZone || req.headers['x-qc-tz']);

  /** A player's balances brought up to today in their time zone (Premium's carry-over applied at the new day). */
  async function syncUserLimits(userData: any, tz: string, isPremium: boolean, guestDay = false) {
    const today = dayIn(tz);
    // Security Verification: If tampering is detected, reset to 0
    if (userData.lastResetDate === today && userData.securitySeal && !verifySeal(userData)) {
      console.warn('SECURITY ALERT: Tampering detected for user. Resetting quotas.');
      userData.proQueriesAvailable = 0;
      userData.flashQueriesAvailable = 0;
      userData.securitySeal = generateSeal(userData);
      return userData;
    }
    Object.assign(userData, applyDay(userData, await allowances(), isPremium, today, guestDay && !isPremium));
    return userData;
  }

  // ---- Free questions follow the person (emailSignIn.ts) ------------------------------------------------------
  // A free account's day is capped by its pools: its address (name+x@gmail.com is name@gmail.com) and the device it
  // asks from, so extra accounts give no extra free questions. A disposable address gets the guest day. Premium and
  // guests never touch the pools.
  type FreeRules = { keys: string[]; limited: boolean };
  function freeRulesFor(req: any, isPremium: boolean): FreeRules {
    if (isPremium) return { keys: [], limited: false };
    const email = (req as any).user?.email;
    return { keys: freePoolKeys(email, req.headers['x-qc-device']), limited: isDisposable(email) };
  }
  /** Caps the balances by what's left in each pool today (userData.lastResetDate is the player's day). */
  async function capByPools(userData: any, rules: FreeRules) {
    if (!rules.keys.length) return;
    try {
      const a = await allowances();
      const plan = rules.limited ? a.guest : a.free;
      const snaps = await getFirestore().getAll(...rules.keys.map((k) => getFirestore().collection('freePools').doc(k)));
      for (const snap of snaps) {
        const left = poolLeft(snap.exists ? (snap.data() as any) : undefined, String(userData.lastResetDate), plan);
        userData.proQueriesAvailable = Math.min(Number(userData.proQueriesAvailable) || 0, left.pro);
        userData.flashQueriesAvailable = Math.min(Number(userData.flashQueriesAvailable) || 0, left.flash);
      }
    } catch (e: any) {
      console.warn('[free pool] read failed:', e?.message);
    }
  }
  /** One question used from each pool. */
  function spendFromPools(rules: FreeRules, day: string, bucket: 'pro' | 'flash') {
    for (const key of rules.keys) {
      const ref = getFirestore().collection('freePools').doc(key);
      getFirestore().runTransaction(async (tx) => {
        const d: any = (await tx.get(ref)).data() || {};
        const used = d.day === day ? d : { pro: 0, flash: 0 };
        tx.set(ref, { day, pro: (Number(used.pro) || 0) + (bucket === 'pro' ? 1 : 0), flash: (Number(used.flash) || 0) + (bucket === 'flash' ? 1 : 0), at: Date.now() });
      }).catch((e: any) => console.warn('[free pool] write failed:', e?.message));
    }
  }

  /** What the apps show: both balances, the day's allowance, the carry-over cap and when the day resets. */
  async function quotaView(userData: any, isPremium: boolean, tz: string, isGuest = false, limited = false) {
    const a = await allowances();
    const plan = isGuest || (limited && !isPremium) ? a.guest : isPremium ? a.premium : a.free;
    return {
      // A guest's day is smaller: what signing in gives (the free allowance), for the sign-in card.
      ...(isGuest ? { signedInPro: a.free.pro, signedInFlash: a.free.flash } : {}),
      proQueriesAvailable: userData.proQueriesAvailable,
      flashQueriesAvailable: userData.flashQueriesAvailable,
      dailyPro: plan.pro,
      dailyFlash: plan.flash,
      rollover: plan.rollover,
      bankCap: plan.rollover ? plan.cap : 0,
      resetAt: nextReset(tz),
      // Older apps show one number: the Fast questions left.
      questionsAvailable: userData.flashQueriesAvailable,
      dailyQuestions: plan.flash,
    };
  }

  interface GuestQuota {
    proQueriesAvailable: number;
    flashQueriesAvailable: number;
    lastResetDate: string;
    allowancePlan?: 'premium' | 'free';
  }
  const guestQuotas = new Map<string, GuestQuota>();

  /** A guest's balances (kept in memory per guest id): the free allowance, fresh each day. */
  async function getOrCreateGuestQuota(guestId: string, tz: string): Promise<GuestQuota> {
    const q = guestQuotas.get(guestId) || { proQueriesAvailable: 0, flashQueriesAvailable: 0, lastResetDate: '' };
    Object.assign(q, applyDay(q, await allowances(), false, dayIn(tz), true));
    guestQuotas.set(guestId, q);
    return q;
  }

  // --- API: User Status ---
  app.get('/api/user/status', requireAuth, async (req, res) => {
    try {
      const idToken = req.headers.authorization!.split('Bearer ')[1];
      const userId = (req as any).user.uid;
      const isGuest = (req as any).user.isGuest || userId.startsWith('guest_');

      const tz = tzOf(req);
      if (isGuest) {
        const quota = await getOrCreateGuestQuota(userId, tz);
        return res.json({
          isPremium: false,
          ...(await quotaView(quota, false, tz, true)),
          fullAccess: hasFullAccess(false),
          beta: BETA_ALL_ACCESS,
          isGuest: true
        });
      }

      let userData = await getFirestoreDocREST(idToken, userId) || { isPremium: false };

      const rawEmail = (req as any).user?.email;
      const userEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : null;
      // Premium (premium.ts): Stripe decides; ?fresh=1 when the app is back from checkout or the portal.
      const premium = await premiumFor(idToken, userId, userEmail, userData, req.query.fresh === '1');
      const isEffectivePremium = premium.isPremium;
      const before = `${userData.proQueriesAvailable}|${userData.flashQueriesAvailable}|${userData.lastResetDate}|${userData.allowancePlan}`;
      const free = freeRulesFor(req, isEffectivePremium);
      userData = await syncUserLimits(userData, tz, isEffectivePremium, free.limited);
      // A new day (or a plan change) is saved now, so the carry-over is applied once.
      if (before !== `${userData.proQueriesAvailable}|${userData.flashQueriesAvailable}|${userData.lastResetDate}|${userData.allowancePlan}`) {
        updateFirestoreDocREST(idToken, userId, { proQueriesAvailable: userData.proQueriesAvailable, flashQueriesAvailable: userData.flashQueriesAvailable, lastResetDate: userData.lastResetDate, allowancePlan: userData.allowancePlan }).catch(() => {});
      }
      // What the pools leave (not saved: the account's own balance stays as it is).
      await capByPools(userData, free);
      userData.isPremium = isEffectivePremium;
      userData.subscriptionStatus = isEffectivePremium ? 'active' : (userData.subscriptionStatus === 'active' ? 'inactive' : userData.subscriptionStatus || 'beta');

      // A new account's first source, once per account (the daily summary's sign-ups by source).
      if (!userData.signupSource) {
        const src = cleanTag(req.headers['x-qc-from']) || (String(req.headers['x-qc-app'] || '') === 'desktop' ? 'desktop' : 'untagged');
        void (async () => {
          try {
            const account = await getAuth().getUser(userId);
            const created = Date.parse(account.metadata.creationTime);
            await getFirestore().collection('users').doc(userId).set({ signupSource: src }, { merge: true });
            if (Date.now() - created < 2 * 86_400_000) {
              recordSignupSource(userId, src);
              // The owner's instant ping (signupPing.ts), once per account.
              await pingNewSignup(userId, account, String(req.headers['x-qc-app'] || ''), src);
              activityHappened(); // a sign-up record? (records.ts)
            }
          } catch { /* counted next time */ }
        })();
      }

      res.json({
        ...userData,
        ...(await quotaView(userData, isEffectivePremium, tz, false, free.limited)),
        fullAccess: hasFullAccess(isEffectivePremium),
        beta: BETA_ALL_ACCESS,
        // The plan, for Settings and the paywall: who manages it, and when it renews or ends.
        premiumSource: premium.source,
        ...(premium.source === 'stripe' && userData.premiumPeriodEnd ? { premiumPeriodEnd: userData.premiumPeriodEnd, premiumCancelAtPeriodEnd: userData.premiumCancelAtPeriodEnd === true } : {}),
        ...(premium.source === 'stripe' && userData.premiumInterval ? { premiumInterval: userData.premiumInterval } : {}),
        // In a free trial: when it ends (the apps say so the day before).
        ...(premium.source === 'stripe' && Number(userData.premiumTrialEnd) > Date.now() ? { premiumTrialEnd: Number(userData.premiumTrialEnd) } : {}),
        // The owner's tools in the desktop app (the image capture hotkey) switch on only for admins.
        ...(isAdmin((req as any).user) ? { isAdmin: true } : {}),
      });
    } catch (err) {
      console.error('Status fetch error:', err);
      res.status(500).json({ error: 'Failed to fetch user status' });
    }
  });

  // --- API: Stripe customer portal (Settings: "Manage or cancel") ---
  // The player's own Stripe customer: change the card, see invoices, cancel at the end of the period.
  app.post('/api/billing-portal', requireAuth, async (req, res) => {
    try {
      const userId = (req as any).user.uid;
      if ((req as any).user.isGuest || String(userId).startsWith('guest_')) return res.status(401).json({ error: 'Sign in first.' });
      const idToken = req.headers.authorization!.split('Bearer ')[1];
      const rawEmail = (req as any).user?.email;
      const userEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : null;
      const userData = (await getFirestoreDocREST(idToken, userId)) || {};
      const stripe = getStripe();
      const customer = userData.stripeCustomerId || (await stripeViewFor(stripe, undefined, userEmail)).customerId;
      if (!customer) return res.status(404).json({ error: 'No subscription found for this account.' });
      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const inBrowserOnly = ['desktop', 'deck'].includes(String(req.body?.client || ''));
      const session = await stripe.billingPortal.sessions.create({
        customer,
        return_url: inBrowserOnly ? `${protocol}://${host}/premium/thanks?portal=1` : `${protocol}://${host}/?portal=done`,
      });
      forgetStripeView(userId);
      res.json({ url: session.url });
    } catch (err: any) {
      console.error('Stripe portal error:', err?.message);
      res.status(500).json({ error: 'Could not open subscription settings right now.' });
    }
  });

  // After checking out (or the portal) in a browser from the desktop app or the Deck: back to the app.
  app.get('/premium/thanks', (req, res) => {
    const canceled = req.query.canceled === '1';
    const portal = req.query.portal === '1';
    const title = canceled ? 'No charge made' : portal ? 'All set' : 'Thanks, Premium is on';
    const body = canceled
      ? 'You left checkout before paying. You can close this tab and keep using Quest Compendium for free.'
      : portal
        ? 'Your subscription settings are saved. You can close this tab and go back to Quest Compendium.'
        : 'Your account now has Premium: more Pro and Fast questions every day, and unused ones carry over. Close this tab and go back to Quest Compendium; it picks up Premium by itself within a few seconds.';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Quest Compendium</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#07070b;color:#f3eefc;font:16px/1.5 'Segoe UI',system-ui,sans-serif;padding:24px;box-sizing:border-box}
.card{max-width:420px;text-align:center;background:#0e0e14;border:1px solid rgba(168,127,251,.4);border-radius:16px;padding:32px 28px;box-shadow:0 0 40px rgba(168,127,251,.15)}
h1{font-size:22px;margin:0 0 10px}p{color:#a1a1aa;margin:0}</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`);
  });

  // --- API: today's Premium offers for this player (offers.ts): the free trial if they can still have one, and the
  // holiday deal's line. The Premium cards show them; checkout decides again, with Stripe's history.
  app.get('/api/offers', requireAuth, async (req, res) => {
    try {
      const uid = String((req as any).user?.uid || '');
      const guest = (req as any).user?.isGuest || uid.startsWith('guest_');
      const [offer, trial] = await Promise.all([currentOffer(), currentTrial()]);
      const doc = guest ? null : await getFirestoreDocREST(req.headers.authorization!.split('Bearer ')[1], uid).catch(() => null);
      res.json({
        trial: trial && (guest || trialEligible(doc, false)) ? { days: trial.days } : null,
        holiday: offer?.line ? { line: offer.line, until: offer.until } : null,
      });
    } catch {
      res.json({ trial: null, holiday: null });
    }
  });

  // --- API: Stripe Checkout ---
  app.post('/api/checkout', requireAuth, async (req, res) => {
    try {
      const stripe = getStripe();
      const userId = (req as any).user.uid;
      // Monthly (the default) or yearly: the yearly price is STRIPE_PRICE_ID_YEARLY, else the price with lookup key
      // premium_yearly (created 17 Oct 2026 on the same Premium product).
      const yearly = req.body?.interval === 'year';
      let priceId = process.env.STRIPE_PRICE_ID;
      if (yearly) {
        priceId = process.env.STRIPE_PRICE_ID_YEARLY || (await stripe.prices.list({ lookup_keys: ['premium_yearly'], active: true, limit: 1 })).data[0]?.id;
        if (!priceId) return res.status(500).json({ error: 'The yearly price is not set up.' });
      }
      
      if (!priceId) {
        return res.status(500).json({ error: 'STRIPE_PRICE_ID environment variable is missing.' });
      }

      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers['x-forwarded-host'] || req.get('host');
      const baseUrl = `${protocol}://${host}`;
      if ((req as any).user.isGuest || String(userId).startsWith('guest_')) return res.status(401).json({ error: 'Sign in first.' });
      // The account's own Stripe customer (or its email, so Stripe makes the customer with it): the payment always
      // lands on this account, whatever email is typed at checkout.
      const rawEmail = (req as any).user?.email;
      const userEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      const saved = await getFirestoreDocREST(req.headers.authorization!.split('Bearer ')[1], userId).catch(() => null);
      // Desktop and Deck check out in the system or phone browser: they land on a thanks page, not in the web app.
      const inBrowserOnly = ['desktop', 'deck'].includes(String(req.body?.client || ''));
      const done = inBrowserOnly ? `${baseUrl}/premium/thanks` : `${baseUrl}/?upgrade=success`;
      const back = inBrowserOnly ? `${baseUrl}/premium/thanks?canceled=1` : `${baseUrl}/?upgrade=canceled`;

      // Managed Payments (Stripe is the merchant of record: sales tax, VAT and GST worked out, collected and filed by
      // Stripe). Needs Managed Payments activated in the Stripe dashboard and an eligible tax code on the product, so
      // it's on only with STRIPE_MANAGED_PAYMENTS=true on the server; checkout works as before without it.
      const managed = process.env.STRIPE_MANAGED_PAYMENTS === 'true';
      // The homepage's app (scripts/guides/homeApp.ts): Stripe's form inside the page, or back to the homepage from Stripe's own.
      const fromHome = req.body?.from === 'homepage';
      const site = (process.env.QC_SITE_URL || 'https://questcompendium.com').replace(/\/$/, '');
      const sessionFields: any = {
        mode: 'subscription',
        ...(managed ? { managed_payments: { enabled: true } } : {}),
        client_reference_id: userId,
        ...(saved?.stripeCustomerId ? { customer: saved.stripeCustomerId } : userEmail ? { customer_email: userEmail } : {}),
        subscription_data: { metadata: { uid: userId, ...(fromHome ? { from: 'homepage' } : {}) } },
        ...(fromHome ? { metadata: { from: 'homepage' } } : {}),
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
      };
      // A dated offer on the yearly plan (offers.ts, config/offers: the holiday offer, Nov 26 - Jan 4).
      const offer = yearly ? await currentOffer() : null;
      if (offer) sessionFields.discounts = [{ coupon: offer.coupon }];
      // The free trial on monthly (offers.ts config/offers.trial), card up front, once per player: not for anyone who
      // has had a trial or Premium, here or on any of their Stripe customers. Never with the yearly coupon.
      const trial = !yearly ? await currentTrial() : null;
      if (trial) {
        let ever = false;
        try {
          const ids = new Set<string>(saved?.stripeCustomerId ? [String(saved.stripeCustomerId)] : []);
          if (userEmail) for (const c of (await stripe.customers.list({ email: userEmail, limit: 5 })).data) ids.add(c.id);
          for (const id of ids) if ((await stripe.subscriptions.list({ customer: id, status: 'all', limit: 1 })).data.length) { ever = true; break; }
        } catch {
          ever = true; // can't tell: no trial (never a second one by mistake)
        }
        if (trialEligible(saved, ever)) {
          sessionFields.subscription_data = { ...sessionFields.subscription_data, trial_period_days: trial.days, metadata: { ...sessionFields.subscription_data.metadata, trial: String(trial.days) } };
          sessionFields.payment_method_collection = 'always';
        }
      }
      const hosted = { ...sessionFields, success_url: fromHome ? `${site}/?upgrade=success` : done, cancel_url: fromHome ? `${site}/?upgrade=canceled` : back };
      if (fromHome && req.body?.embedded === true) {
        try {
          const inPage = await stripe.checkout.sessions.create({ ...sessionFields, ui_mode: 'embedded', redirect_on_completion: 'if_required', return_url: `${site}/?upgrade=success` } as any);
          return res.json({ clientSecret: inPage.client_secret });
        } catch (e: any) {
          console.warn('[checkout] embedded refused, using the hosted page:', e?.message);
        }
      }
      let session;
      try {
        session = await stripe.checkout.sessions.create(hosted);
      } catch (e: any) {
        // The offer's coupon refused (missing, expired, mistyped): the yearly price without it, never a failed checkout.
        if (!hosted.discounts) throw e;
        console.warn('[checkout] offer coupon refused, checking out without it:', e?.message);
        delete hosted.discounts;
        session = await stripe.checkout.sessions.create(hosted);
      }

      res.json({ url: session.url });
    } catch (err: any) {
      console.error('Stripe checkout error:', err);
      res.status(500).json({ error: err.message || 'Failed to create checkout session' });
    }
  });

  // --- API: Steam Games Search / Store Lookup ---
  app.get('/api/steam/search', requireAuth, async (req, res) => {
    const query = (req.query.q as string || '').trim();
    if (!query) {
      return res.json({ games: [] });
    }

    // Every game on every platform (IGDB) plus the Steam store, games with a guide marked (gameSearch.ts).
    try {
      return res.json({ games: await searchGames(query) });
    } catch (err) {
      console.error('Game search error:', err);
    }
    res.json({ games: [] });
  });

  // --- API: Steam Game News / Patch Notes ---
  app.get('/api/steam/news/:appId', async (req, res) => {
    const appId = req.params.appId;
    try {
      const response = await fetch(`https://api.steampowered.com/ISteamNews/GetNewsForApp/v0002/?appid=${appId}&count=5&maxlength=600&format=json`);
      if (response.ok) {
        const data = await response.json();
        const newsItems = data?.appnews?.newsitems || [];
        const formatted = newsItems.map((n: any) => ({
          title: n.title,
          date: new Date(n.date * 1000).toLocaleDateString(),
          contents: n.contents.replace(/<[^>]*>?/gm, '').trim(),
          url: n.url
        }));
        return res.json({ news: formatted });
      }
    } catch (err) {
      console.error('Steam news fetch error:', err);
    }
    res.json({ news: [] });
  });

  // --- API: Steam OpenID Authentication ---
  app.get('/api/auth/steam', (req, res) => {
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const baseUrl = `${protocol}://${host}`;
    const returnTo = `${baseUrl}/api/auth/steam/return`;
    
    const params = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': returnTo,
      'openid.realm': baseUrl,
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });

    res.redirect(`https://steamcommunity.com/openid/login?${params.toString()}`);
  });

  app.get('/api/auth/steam/return', async (req, res) => {
    const renderPopupClosingScript = (steamId?: string, error?: string) => `
      <html><body><script>
        try {
          if (${!!steamId}) {
            localStorage.setItem('steam_auth_id', '${steamId}');
            localStorage.setItem('steam_auth_time', Date.now().toString());
          } else {
            localStorage.setItem('steam_auth_error', '${error}');
            localStorage.setItem('steam_auth_time', Date.now().toString());
          }
        } catch (e) {}

        try {
          if (window.opener) {
            window.opener.postMessage(${steamId ? `{ type: 'STEAM_AUTH_SUCCESS', steamId: '${steamId}' }` : `{ type: 'STEAM_AUTH_ERROR', error: '${error}' }`}, '*');
          }
        } catch (e) {}
        
        window.close();
        
        // Fallback if window doesn't close
        setTimeout(() => {
          window.location.href = '${steamId ? `/?steamId=${steamId}` : `/?error=${error}`}';
        }, 1000);
      </script>
      <p>Authentication complete. This window should close automatically.</p>
      </body></html>
    `;

    try {
      const params = new URLSearchParams(req.query as any);
      params.set('openid.mode', 'check_authentication');

      const response = await fetch('https://steamcommunity.com/openid/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      });
      
      const text = await response.text();
      if (text.includes('is_valid:true')) {
        const claimedId = req.query['openid.claimed_id'] as string;
        const steamIdMatch = claimedId.match(/\/id\/(\d+)$/);
        if (steamIdMatch) {
          return res.send(renderPopupClosingScript(steamIdMatch[1]));
        }
      }
      return res.send(renderPopupClosingScript(undefined, 'steam_login_failed'));
    } catch (err) {
      console.error('Steam OpenID error:', err);
      return res.send(renderPopupClosingScript(undefined, 'steam_login_error'));
    }
  });

  // --- API: Steam Profile (XML) ---
  app.get('/api/steam/profile', async (req, res) => {
    const { steamId } = req.query;
    if (!steamId || typeof steamId !== 'string') {
      return res.status(400).json({ error: 'steamId query parameter is required' });
    }
    
    let url = '';
    if (/^\d{17}$/.test(steamId)) {
      url = `https://steamcommunity.com/profiles/${steamId}/?xml=1`;
    } else {
      url = `https://steamcommunity.com/id/${steamId}/?xml=1`;
    }
    
    try {
      const response = await fetch(url);
      if (!response.ok) {
        return res.status(404).json({ error: 'Steam profile not found' });
      }
      
      let xmlData = await response.text();
      // Sanitize unescaped ampersands and malformed tags often found in Steam descriptions
      xmlData = xmlData.replace(/&(?!(?:apos|quot|amp|lt|gt|#\d+);)/g, '&amp;');
      xmlData = xmlData.replace(/<(?![a-zA-Z/!?])/g, '&lt;');
      xmlData = xmlData.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
      const result = await new xml2js.Parser({ explicitArray: false }).parseStringPromise(xmlData);
      
      const profile = result.profile;
      if (!profile) {
        return res.status(404).json({ error: 'Invalid profile data' });
      }
      
      return res.json({
        steamName: profile.steamID,
        avatarFull: profile.avatarFull,
        avatarMedium: profile.avatarMedium,
        avatarIcon: profile.avatarIcon
      });
    } catch (err) {
      console.error('Failed to fetch Steam profile:', err);
      return res.status(500).json({ error: 'Failed to parse Steam profile' });
    }
  });

  // --- API: Steam Achievements (Public XML) ---
  app.get('/api/steam/achievements/:appId', async (req, res) => {
    const { appId } = req.params;
    const { steamId } = req.query;

    if (!steamId || typeof steamId !== 'string') {
      return res.status(400).json({ error: 'steamId query parameter is required' });
    }

    let url = '';
    // Check if it's a numeric 64-bit ID or a vanity URL
    // Always English (l=english plus Steam's language cookie): the achievement guide's tips are matched by English name.
    if (/^\d{17}$/.test(steamId)) {
      url = `https://steamcommunity.com/profiles/${steamId}/stats/${appId}/?xml=1&l=english`;
    } else {
      url = `https://steamcommunity.com/id/${steamId}/stats/${appId}/?xml=1&l=english`;
    }

    try {
      const response = await fetch(url, { headers: { Cookie: 'Steam_Language=english', 'Accept-Language': 'en-US,en;q=0.9' } });
      if (!response.ok) {
        return res.status(500).json({ error: 'Failed to fetch Steam profile XML' });
      }
      let xmlData = await response.text();
      // Sanitize unescaped ampersands and malformed tags often found in Steam descriptions
      xmlData = xmlData.replace(/&(?!(?:apos|quot|amp|lt|gt|#\d+);)/g, '&amp;');
      xmlData = xmlData.replace(/<(?![a-zA-Z/!?])/g, '&lt;');
      xmlData = xmlData.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
      
      const parser = new xml2js.Parser({ explicitArray: false });
      const result = await parser.parseStringPromise(xmlData);

      if (result?.playerstats?.error) {
        return res.status(404).json({ error: result.playerstats.error });
      }

      const rawAchievements = result?.playerstats?.achievements?.achievement;
      if (!rawAchievements) {
        return res.json({ achievements: [] });
      }

      // If there's only one achievement, xml2js parses it as an object instead of array
      const achievementsList = Array.isArray(rawAchievements) ? rawAchievements : [rawAchievements];

      // Fetch Global Achievement Percentages
      let globalStatsMap = new Map();
      try {
        const globalRes = await fetch(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${appId}`);
        if (globalRes.ok) {
          const globalData = await globalRes.json();
          const achievements = globalData?.achievementpercentages?.achievements || [];
          for (const a of achievements) {
            globalStatsMap.set(a.name.toLowerCase(), parseFloat(a.percent));
          }
        }
      } catch (err) {
        console.error('Failed to fetch global achievement percentages', err);
      }

      const formatted = achievementsList.map((ach: any) => {
        const unlocked = ach['$']?.closed === "1"; // "1" means unlocked in Steam XML
        
        const rarity = globalStatsMap.get(ach.apiname.toLowerCase()) || 0;
        let tier = 'bronze';
        if (rarity > 0) {
          if (rarity < 10) tier = 'gold';
          else if (rarity < 30) tier = 'silver';
        }

        return {
          apiname: ach.apiname,
          name: ach.name,
          description: ach.description,
          unlocked,
          unlockDate: unlocked && ach.unlockTimestamp ? new Date(parseInt(ach.unlockTimestamp) * 1000).toLocaleDateString() : undefined,
          icon: unlocked ? ach.iconClosed : ach.iconOpen,
          rarity: Number(rarity.toFixed(1)),
          tier
        };
      });

      return res.json({ achievements: formatted });
    } catch (err) {
      console.error('Steam achievements fetch error:', err);
      return res.status(500).json({ error: 'Failed to parse Steam XML' });
    }
  });

  // --- API: Chat with Quest Compendium & Multimodal Game Vision ---
  
  const withTimeout = (promise: Promise<any>, ms: number, label: string) => {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms))
    ]);
  };

  /**
   * Immersive mode's narrator for a game (narrator.ts; owner, Nov 20 2026): one per game, the same for every player
   * (Firestore narrators/{key}), made once by a small helper call (under $0.01). The answers speak as them and the
   * read-aloud voice sounds like them. At most 5 s; without one, the general storyteller.
   */
  const narratorStore = {
    get: async (key: string) => {
      const d = await getFirestore().collection('narrators').doc(key).get();
      return d.exists ? parseNarrator(JSON.stringify(d.data())) : null;
    },
    set: async (key: string, n: Narrator) => { await getFirestore().collection('narrators').doc(key).set({ ...n, at: Date.now() }); },
  };
  // Owner, Dec 3 2026 ("the AI should do a better job choosing"): the stronger model, and it looks up how the game
  // sounds (its voice cast and accents) before choosing; about 2-3 cents, once per game. (Search and a JSON-only reply
  // don't mix, so the JSON is taken from the reply's text.)
  const writeNarrator = async (request: string) => {
    const model = 'gemini-4-hydrogen';
    const r: any = await withTimeout(getHelperClient().models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: request }] }],
      config: { temperature: 0.9, tools: [{ googleSearch: {} }], thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    }), 45000, 'narrator');
    logUsage('narrator', model, r);
    return String(r?.text || '');
  };
  // `mayMake`: asked only when the game has no narrator yet; false leaves it with the general storyteller for now.
  const gameNarrator = (game: string, mayMake: () => boolean = () => true): Promise<Narrator | null> =>
    (withTimeout(narratorFor(game, narratorStore, async (request) => (mayMake() ? writeNarrator(request) : '')), 5000, 'narrator') as Promise<Narrator | null>).catch(() => null);

  const chatHandler = async (req: express.Request, res: express.Response) => {
    logDebug(`[API Chat] Incoming request from uid: ${(req as any).user?.uid}`);

    try {
      const idToken = req.headers.authorization!.split('Bearer ')[1];
      const userId = (req as any).user.uid;
      const isGuest = (req as any).user.isGuest || userId.startsWith('guest_');
      const evalCapture = !!process.env.QC_EVAL_CAPTURE && !process.env.K_SERVICE && /^guest_(dev|local|test)(_|$)/.test(String(userId));
      if (req.body?.captureOnly === true && !evalCapture) {
        return res.status(400).json({error:'Capture disabled'});
      }
      logDebug(`[API Chat] Processing for userId: ${userId}, isGuest: ${isGuest}`);
      // The answer router (answerRouter.ts, config/chatRouting.aiRouter): for a typed one-tab question it starts now, so
      // it's done by the time the answer is picked below (a spoken one starts once it's written out).
      const routerIn = (): RouterInput => ({
        question: String(req.body?.question || ''), game: String(req.body?.activeGame?.name || ''),
        history: (Array.isArray(req.body?.history) ? req.body.history : []).slice(-4).map((m: any) => ({ role: String(m?.role || ''), text: typeof m?.text === 'string' ? m.text : '' })),
        hasImage: typeof req.body?.imageBase64 === 'string' && !!req.body.imageBase64, quick: isQuickId(req.body?.quick) ? req.body.quick : null,
      });
      // (QC_AI_ROUTER=1 turns it on for a local test server only.)
      const localRouter = process.env.QC_AI_ROUTER === '1' && !process.env.K_SERVICE;
      let routeP: Promise<{ route: Route; why: string } | null> | null =
        req.body?.oneTab === true && req.body?.noChat !== true && !req.body?.audioBase64 && typeof req.body?.question === 'string' && req.body.question.trim()
          ? routing().then((c) => (c.aiRouter || localRouter ? routeQuestion(getGeminiClient() as any, routerIn()) : null)).catch(() => null)
          : null;
      // The website's questions (siteAnswer below, siteAsk.ts): the same instructions and models as the app. Its limits and
      // cap are siteAsk.ts's, and nothing about it counts as a player or goes into the shared facts.
      const site: SiteAnswerOpts | null = (req as any).siteAnswer || null;
      // Chat mode (chatMode.ts, owner Nov 30 2026): a quick conversational reply from the question only.
      // (let: the one question tab below can send small talk here too.)
      let chatMode = wantsChat(req.body, !!site);
      if (chatMode) chatOnlyBody(req.body);
      // Talk's replies are counted apart from answers (the website's stay under site/ask).
      if (chatMode && !site) setSpendArea('talk');
      // Talk over the game sees the screen (owner, Dec 1 2026): the orb's Talk sends a screenshot with every turn; it's
      // read by the question model at low thinking (10/10 screens right in the test, first words in 3-5 s), in Talk's
      // short style. Talk elsewhere (the panel, the web app, the Deck) stays text-only on the chat model.
      const talkLooks = chatMode && req.body.talkScreen === true && typeof req.body.imageBase64 === 'string';
      // The app's answer shown as it's written, Talk and Ask alike (the /api/chat route below sets this when the app asks
      // to stream; owner, Dec 1 2026: as good as the Gemini app, which shows its words as they come).
      const appStream: SiteAnswerOpts['stream'] | null = site ? null : (req as any).appStream || null;
      const streamOut = site?.stream || appStream || null;
      const startedAt = Date.now();
      // Where the time before the model call goes (the [chat-search] line): steps over 150 ms, by name.
      const slowSteps: string[] = [];
      let stepAt = startedAt;
      const step = (name: string) => { const now = Date.now(); if (now - stepAt > 150) slowSteps.push(`${name}:${now - stepAt}`); stepAt = now; };
      // Everything this answer costs (usage.ts), for the per-player cost report.
      const costScope = { dollars: 0, searches: 0 };
      requestCost.enterWith(costScope);

      let userData: any = { isPremium: false };

      let guestQuota: GuestQuota | null = null;
      const tz = tzOf(req);
      let free: FreeRules = { keys: [], limited: false };
      if (site) {
        userData = { isPremium: site.premium, proQueriesAvailable: 0, flashQueriesAvailable: 1, isGuest: true };
      } else if (!isGuest) {
        userData = await getFirestoreDocREST(idToken, userId) || { isPremium: false };
        const rawEmail = (req as any).user?.email;
        const userEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : null;
        const isEffectivePremium = (await premiumFor(idToken, userId, userEmail, userData)).isPremium;
        free = freeRulesFor(req, isEffectivePremium);
        userData = await syncUserLimits(userData, tz, isEffectivePremium, free.limited);
        await capByPools(userData, free);
        userData.isPremium = isEffectivePremium;
      } else {
        // Guests: the free allowance, kept in memory per guest id.
        guestQuota = await getOrCreateGuestQuota(userId, tz);
        userData = {
          isPremium: false,
          proQueriesAvailable: guestQuota.proQueriesAvailable,
          flashQueriesAvailable: guestQuota.flashQueriesAvailable,
          lastResetDate: guestQuota.lastResetDate,
          allowancePlan: guestQuota.allowancePlan,
          isGuest: true
        };
      }
      step('account');

      const isPremium = userData.isPremium === true;
      // One question tab (owner, Dec 13 2026: "having 1 question tab instead of a full and quick tab would be a more
      // streamlined experience if done right"; apps that have it send oneTab). The player no longer picks Quick or Full:
      //  - a spoken question is written out first (voiceText.ts), so it's routed by what was asked like a typed one;
      //  - small talk and short follow-ups (smallTalk.ts) get the quick reply, free of the day's questions (owner: "One
      //    count, chat free"; still kept to Talk's daily count, unseen, so it can't run away: past it, a real answer);
      //  - everything else a real answer, light or medium by its type (answerEffort.ts, config/chatRouting.lightFirst).
      // noChat: the player asked for the full answer to a quick reply.
      const oneTab = !site && !chatMode && req.body.oneTab === true;
      let voiceHeard = '';
      let smallTalkKind: SmallTalk | null = null;
      let aiRoute: Route | null = null;
      if (oneTab) {
        const oneCfg = await routing();
        if (typeof req.body.audioBase64 === 'string' && req.body.audioBase64 && oneCfg.voiceText !== false) {
          // (Written under "Consulting the tomes" while it's written out; English only, as the thinking line.)
          if (String(req.body.language || 'English') === 'English') (req as any).appStream?.({ step: 'Listening to your question' });
          const words = await voiceText(getGeminiClient() as any, req.body.audioBase64, { game: String(req.body.activeGame?.name || ''), place: String(req.body.place?.name || '') });
          if (words) {
            voiceHeard = words;
            req.body.question = words;
            delete req.body.audioBase64;
            (req as any).appStream?.({ heard: words });
            if ((oneCfg.aiRouter || localRouter) && req.body.noChat !== true) routeP = routeQuestion(getGeminiClient() as any, { ...routerIn(), spoken: true });
          }
        }
        // The router's pick (quick reply, light or medium), or the word rules when it's off, slow or failed.
        const routed = routeP ? await routeP : null;
        // A question (a "?") never gets the quick reply from the router, only light or medium (owner, Dec 13 2026: it
        // took a re-asked "What should I not miss in the Abandoned Cave?" as already answered).
        if (routed?.route === 'chat' && /[?？¿]/.test(String(req.body.question || ''))) routed.route = 'light';
        if (routed) { aiRoute = routed.route; console.log(`[router] ${routed.route} | ${routed.why} | "${String(req.body.question || '').replace(/\s+/g, ' ').slice(0, 80)}"`); }
        const hasHistory = Array.isArray(req.body.history) && req.body.history.length > 0;
        const kind: SmallTalk | null = req.body.noChat === true ? null
          : aiRoute ? (aiRoute === 'chat' ? (hasHistory ? 'follow-up' : 'social') : null)
          : smallTalk(String(req.body.question || ''), { hasHistory, quick: isQuickId(req.body.quick) ? req.body.quick : null });
        if (kind && !req.body.audioBase64) {
          const ta = await talkAllowance();
          const plan = isGuest || free.limited ? 'guest' : isPremium ? 'premium' : 'free';
          if (talkBalance(await readTalkUse(userId, isGuest), plan, ta, dayIn(tz)).left > 0) {
            smallTalkKind = kind;
            chatMode = true;
            chatOnlyBody(req.body);
            setSpendArea('talk');
            (req as any).appStream?.({ chat: true });
          }
        }
      }
      const {
        question,
        history = [],
        imageBase64,
        aiMode = 'standard',
        isGameRunningLocally = false,
        activeGame: activeGameSent,
        achievements,
        news,
        language: languageRaw = 'English',
        // On-screen markers on in the app (Settings). Older apps don't send it: on.
        markers: markersRaw,
      } = req.body;
      // The player's current objective on the quest log (its unticked steps): the answer says which ones the question
      // reports as done (<qc-ticked>). Older apps don't send it.
      const objective = cleanObjective(req.body?.objective);
      // Markers are off for every app (owner, Dec 2 2026: they "have never worked right"; MARKERS_ON brings them back): no
      // marker instructions, guide markers or marker step, so answers don't spend on them either.
      const wantMarkers = MARKERS_ON && markersRaw !== false;
      // Only languages the apps offer (the name goes into the AI's instructions, so nothing else is let through).
      const language = ['English', 'Spanish', 'Brazilian Portuguese', 'German', 'French', 'Russian', 'Japanese', 'Korean', 'Simplified Chinese'].includes(String(languageRaw))
        ? String(languageRaw)
        : 'English';

      // Fast answers: Gemini 3.8 Flash with adaptive thinking (Flash-Lite for free players after the beta). Pro answers:
      // Gemini Pro. The player picks one next to the send button; when it's used up today, the other one answers.
      let targetModel = chatMode || site || hasFullAccess(isPremium) ? MAIN_MODEL : FREE_MODEL;
      const skipPrimary = true;
      // A simple single-fact lookup (owner, Nov 21 2026): it counts as a quick answer, never a best one, and is answered by
      // the best model thinking minimally with one search ("sol lite": in the blind test 7.4 s and facts 4.96 of 5, vs
      // 11 s and 4.89 for a best answer). With no quick answers left it falls back to a best one as before.
      // (Never a voice message or the app's stand-in text for one or for a screenshot alone: the real question isn't in the text.)
      // Light answers first (owner, Nov 24 2026; src/utils/answerEffort.ts, config/chatRouting.lightFirst): every question
      // gets the light answer except what next, puzzles, builds, details on the screen, long questions and screenshot-only
      // asks; voice questions too unless config/chatRouting.lightVoice is false (the server can't read them first).
      const asVoice = !!req.body.audioBase64, standIn = !asVoice && isStandInQuestion(String(question || ''));
      const effortCfg = await routing();
      const lightFirst = !site && effortCfg.lightFirst === true; // off since Nov 24 2026 evening (owner: back to medium first)
      // The router's light or medium wins over the word rules (a quick reply past Talk's daily count: light).
      const lookup = !site && (aiRoute ? aiRoute !== 'medium' : lightFirst
        ? (asVoice ? effortCfg.lightVoice !== false
          : !needsMedium(String(question || ''), { quick: isQuickId(req.body.quick) ? req.body.quick : null, hasImage: !!imageBase64, standIn }))
        : !asVoice && !standIn && isSimpleLookup(String(question || ''), !!imageBase64));
      // The monthly safety cap (playerCosts.ts costCap): a Premium player past it this month gets quick answers until the 1st.
      const overCap = !site && isPremium && !isGuest ? (await monthSpent(userId)) >= (await costCap()).premiumMonthly : false;
      const wanted = chatMode || lookup || overCap ? 'flash' : wantedBucket(req.body);
      // Model comparisons (scripts/evals/model-compare): with QC_EVAL_CAPTURE set on a LOCAL server (never on Cloud Run)
      // and a test account, the Pro answer request is built as a signed-in player's (search allowed) and written to that
      // file instead of being sent: no model is called, no quota or shared Pro budget is used.
      const picked = evalCapture ? ({ bucket: 'pro' } as any) : pickBucket(wanted, { pro: Number(userData.proQueriesAvailable) || 0, flash: Number(userData.flashQueriesAvailable) || 0 });

      // Talk (talkAllowance.ts): its own count, never the questions: 6 a day for guests, 12 free, and Premium 25 a day
      // banking to 100 (owner, Dec 1 2026).
      const talkToday = dayIn(tz);
      let talkBal: TalkBalance | null = null;
      if (chatMode) {
        const ta = await talkAllowance();
        const talkPlan = isGuest || free.limited ? 'guest' : isPremium ? 'premium' : 'free';
        talkBal = talkBalance(await readTalkUse(userId, isGuest), talkPlan, ta, talkToday);
        if (talkBal.left <= 0) {
          recordTalkLimit(userId, talkPlan);
          return res.status(429).json({
            text: isGuest || free.limited
              // Quick and Full (owner, Dec 7 2026): Talk replies are "quick answers", questions are "full answers".
              ? `You've used today's ${ta.guest} questions. Sign in to get ${ta.free} a day.`
              : isPremium
              ? `You're out of questions for now. ${ta.premium} more arrive at midnight, and unused ones carry over (up to ${ta.premiumCap}).`
              : `You've used today's ${ta.free} questions. They're back at midnight, and Premium gives you ${ta.premium} a day that carry over.`,
            modelUsed: 'Limit Reached',
            talkLimit: true,
            talkLeft: 0,
            limit: { resetAt: nextReset(tz), isPremium, ...(isGuest ? { isGuest: true } : {}) },
          });
        }
      }

      step('allowance');
      if (!picked.bucket && !chatMode) {
        // Counted for the weekly player report: who ran out of questions today.
        recordLimitHit(userId, isGuest ? 'guest' : isPremium ? 'premium' : 'free', (req as any).user?.email);
        const resetAt = nextReset(tz);
        const allow = await allowances();
        const p = isGuest || free.limited ? allow.guest : isPremium ? allow.premium : allow.free;
        // A dated Premium offer, one line (offers.ts): only for signed-in free players.
        const holidayLine = !isGuest && !isPremium ? (await currentOffer())?.line || '' : '';
        // The free trial too (offers.ts): only for players who haven't had one or Premium.
        const trialNow = !isGuest && !isPremium && trialEligible(userData, false) ? await currentTrial() : null;
        const offerLine = [trialNow ? `Try Premium free for ${trialNow.days} days.` : '', holidayLine].filter(Boolean).join(' ');
        // One question tab (Dec 13 2026): one count, "questions", and no Quick to send them to (small talk still works).
        if (oneTab) return res.status(429).json({
          text: isGuest
            ? `You've used today's guest questions. Sign in to keep going: ${allow.free.pro + allow.free.flash} questions a day, and your conversations saved on all your devices.`
            : isPremium
            ? `You've used today's questions. They're topped up at midnight, and what you don't use carries over.`
            : `You've used today's ${p.pro + p.flash} questions. They reset at midnight. Premium gives you ${allow.premium.pro + allow.premium.flash} questions a day, and what you don't use carries over.${offerLine ? ` ${offerLine}` : ''}`,
          modelUsed: 'Limit Reached',
          limit: {
            resetAt, isPremium, dailyPro: p.pro, dailyFlash: p.flash, premiumPro: allow.premium.pro, premiumFlash: allow.premium.flash,
            ...(isGuest ? { isGuest: true, signedInPro: allow.free.pro, signedInFlash: allow.free.flash } : {}),
          },
          userData: { isPremium, isGuest, ...(await quotaView(userData, isPremium, tz, isGuest, free.limited)) },
        });
        return res.status(429).json({
          text: isGuest
            // Guests are asked to sign in (more questions today, conversations saved), never sent to Premium.
            // One count of questions (owner, Nov 22 2026): players never see the two kinds.
            ? `You've used today's guest questions. Sign in to keep going: ${allow.free.pro + allow.free.flash} questions a day, and your conversations saved on all your devices.`
            : isPremium
            ? `You've used today's questions. They're topped up at midnight, and what you don't use carries over.`
            : `You've used today's ${p.pro + p.flash} questions. They reset at midnight. Premium gives you ${allow.premium.pro + allow.premium.flash} questions a day, and what you don't use carries over.${offerLine ? ` ${offerLine}` : ''}`,
          modelUsed: 'Limit Reached',
          limit: {
            resetAt, isPremium, dailyPro: p.pro, dailyFlash: p.flash, premiumPro: allow.premium.pro, premiumFlash: allow.premium.flash,
            ...(isGuest ? { isGuest: true, signedInPro: allow.free.pro, signedInFlash: allow.free.flash } : {}),
          },
          userData: { isPremium, isGuest, ...(await quotaView(userData, isPremium, tz, isGuest, free.limited)) },
        });
      }

      if (!question && !imageBase64) {
        return res.status(400).json({ error: 'Question or image is required' });
      }

      const ai = getGeminiClient();

      // Persona & Mode System Instructions
      const currentDate = new Date().toLocaleString();
      // The time goes at the END of the prompt (owner, Nov 21 2026: cost). It used to be the first line, so no two prompts
      // started alike and OpenAI's discount on a repeated prompt start (cached input, about 20x cheaper) never applied.
      const systemTimeLine = `[SYSTEM TIME: The current date and time is ${currentDate}. Always use this as the real present date.]`;
      let systemInstruction = '';
      // The prompt split (owner, Nov 21 2026; config/chatRouting promptSplit, or QC_PROMPT_SPLIT=1 on a local server): the
      // parts that change from question to question (marked with perQ) leave the system prompt and go at the end of the
      // player's message, so the system prompt and the earlier conversation repeat exactly on a follow-up and are billed
      // at the cached rate. Off, the prompt is exactly as before (the marks are simply dropped).
      const promptSplit = !site && (process.env.QC_PROMPT_SPLIT === '1' || (await routing()).promptSplit === true);
      const perQ = (s: string) => `\u0001${s}\u0002`;
      // A streaming app is where the game runs, not the game (streamingApps.ts; owner, Dec 3 2026: a Deck player on
      // GeForce NOW got answers filed under "NVIDIA GeForce NOW"). Apps that know the game send it; for older ones the
      // game comes from the screenshot here, else from the question below, else there's none.
      let activeGame = activeGameSent;
      const streamService = streamingService(activeGameSent?.name);
      if (streamService) {
        const seen = typeof imageBase64 === 'string'
          ? await withTimeout(gameFromScreen(getGeminiClient(), imageBase64, streamService), 5000, 'Game on the stream').catch(() => null) as string | null
          : null;
        activeGame = seen ? { name: seen } : null;
        console.log(`[chat] ${streamService}: ${seen ? `the game on screen is ${seen}` : 'no game seen on screen'}`);
      }
      // Check if a game is detected either by local process detection, tab selection, or inquiry text
      // No running game (the website, or the desktop with the game closed): the tab's game, when its name or its guide
      // matches a published guide (guidesApi.ts gameForTab).
      const tabGame = !activeGame?.name
        ? await gameForTab(typeof req.body?.tabName === 'string' ? req.body.tabName : '', typeof req.body?.guideKey === 'string' ? req.body.guideKey.slice(0, 120) : null).catch(() => null)
        : null;
      // Still none (a general tab): the game the question or the conversation names (gameFromQuestion.ts), as its guide's
      // name when there is one. Owner, Nov 23 2026: answer with the game worked out from the question.
      let askedGame: string | null = null;
      if (!activeGame?.name && !tabGame && String(question || '').trim()) {
        askedGame = await withTimeout(
          gameFromQuestion(getGeminiClient(), String(question), (Array.isArray(history) ? history : []).map((m: any) => (typeof m?.text === 'string' ? m.text : ''))),
          4000,
          'Game from question',
        ).catch(() => null) as string | null;
        if (askedGame) askedGame = (await gameForTab(askedGame, null).catch(() => null))?.name || askedGame;
        if (askedGame) console.log(`[chat] game from the question: ${askedGame}`);
      }
      const effectiveGame = activeGame?.name ? activeGame : tabGame ? { name: tabGame.name } : askedGame ? { name: askedGame } : null;
      const isGameContextAvailable = !!effectiveGame;
      // Which guide this game is: the app's own pick (the guide it found), else the Steam app id, else the name, editions
      // aside (guidesApi.ts guideKeyFor). Every guide lookup below uses it, so "The Witcher 3: Wild Hunt — Remastered"
      // gets the Complete Edition's guide.
      const gameAppId = Number(effectiveGame?.appId) || 0;
      const guideHint = typeof req.body?.guideKey === 'string' ? req.body.guideKey.slice(0, 120) : null;
      const bundle= (req as any).askScope as ReturnType<typeof scopeOf>;
      const general = req.body.generalAdvice===true;
      const guideKey = bundle ? bundle.guide : effectiveGame ? await guideKeyFor(effectiveGame.name, gameAppId, req.body?.tabName, guideHint).catch(() => null) : null;
      step('game');
      // This game's lookups start together (a game's first question on a server spent ~1 s doing them one after another,
      // Dec 2 2026); each is awaited where it's used below. The catch only keeps an early failure from going unhandled.
      const areasP = (bundle&&!guideKey)||general ? Promise.resolve([]) : passedAreaNames(effectiveGame?.name, gameAppId, guideKey);
      const gameFactsP = bundle||general ? Promise.resolve([]) : getGameFacts(effectiveGame?.name);
      const releaseP = effectiveGame?.name ? releaseOf(effectiveGame.name, Number(effectiveGame.appId) || undefined) : Promise.resolve(null);
      for (const p of [areasP, gameFactsP, releaseP] as Promise<unknown>[]) p.catch(() => {});

      if (aiMode === 'roleplay') {
        const gameNameForRoleplay = effectiveGame ? effectiveGame.name : 'the game the player is asking about';
        // This game's own narrator (the read-aloud voice is the same character), when there's a game.
        const narrator = effectiveGame ? await gameNarrator(effectiveGame.name) : null;
        systemInstruction += ROLEPLAY_PERSONA(gameNameForRoleplay, narrator ? narratorLine(narrator) : undefined);
      } else {
        systemInstruction += `You are a helpful and expert gaming guide.
Your purpose is to give thorough, highly accurate, puzzle-solving, build-optimizing, and progression-guiding advice for video games.
Provide clear, direct answers without adopting any specific character, persona, or AI identity.`;
      }

      systemInstruction += `\n\nCRITICAL TRUTHFUL VISION GROUNDING:
When analyzing screenshots, screen captures, or images:
1. TRUTHFUL VISUAL GROUNDING: Always examine the actual image pixels truthfully.
   - The screenshot is context, not the topic: the app attaches one to every question automatically. Mention what is on screen ONLY when it helps answer the question.
   - If the screenshot has nothing to do with the question (the Windows desktop, taskbar, a web browser, Discord, desktop wallpaper, a file manager or other non-game software, a different game, or a black, blank or low-detail screen), do not comment on it at all: no "I see you're on your desktop", no "no game is running", no remark about the screenshot. Just answer the question.
   - Only when the question itself depends on the screen ("what's on my screen?", "what should I do here?", "where am I?") and the screenshot shows no game, say plainly what is actually on screen (e.g., "I can't see a game on your screen right now, only your desktop"), then help as far as you can.
   - NEVER invent or hallucinate fictional gameplay encounters, wild Pokémon battles, enemies, or combat scenes that are not visibly present in the image.
2. ACCURATE GAME IDENTIFICATION: If the system context confirms an active game is running, you should acknowledge it if asked (e.g. "You are playing [Game Name]"). However, NEVER hallucinate visual details about the screenshot if they aren't visibly there. If the screenshot is black, blank, or menus, describe only what is actually visible, and only when it helps answer the question.
3. MISSING IMAGE HANDLING: If the user asks "What is on my screen?", "What game is this?", or refers to an image, BUT no image was actually provided in the prompt, YOU MUST say, in the player's language, that you don't see a screenshot and that the screenshot button attaches one. Do not hallucinate or guess based on selected game context.
4. CONTEXT INTEGRITY: Never force an assumed game onto a screenshot that clearly shows something else.

[STORY TIMING]
Work out where the player is in the story from the screenshot and the conversation: their location, who is in the party, and which world or chapter they're in (for example Final Fantasy VI's World of Balance vs World of Ruin).
- Only mention items, events and routes that are available at that point in the game.
- If something only becomes available later, leave it out, or clearly say it's "available later in the game" without spoiling how or why.

[PLAIN, ACCURATE TERMS]
Describe things the way the game does. A door is a door, not a "secret passage"; a crate is a crate.
- Don't invent hidden routes, secret rooms, or dramatic details that aren't in the game.
- Only call something secret or hidden when the game actually treats it that way.`;

      // Markers only when the player has them on: nobody sees them otherwise, so they'd only cost tokens.
      if (imageBase64 && wantMarkers) {
        systemInstruction += perQ(`

[ON-SCREEN POINTERS]
When your answer refers to specific things that are visible in the game world in the screenshot (an item, container, lever, switch, door, character, enemy or enemy weak point, place, or the path to take), point at them so the player can see exactly where they are. After your answer, add ONE block in exactly this format:
<qc-points>[{"y": 512, "x": 300, "label": "<item, action or person>", "where": "<which object it is among similar ones>", "category": "<one category>", "note": "<what it is: why it matters>", "detail": "<optional extra facts>", "id": "<label | unique | guess: only for a character or a specific name>", "generic": "<the same thing described with no name>"}]</qc-points>
The <...> parts are placeholders: always write your own values. Never copy the placeholder text or any example wording from these instructions into a marker.
- "y" and "x" are the center of the thing in the screenshot, normalized to 0-1000 (y from the top edge, x from the left edge).
- Game world only: markers are for things in the game world (items, containers, enemies, characters, doors, levers, switches, paths and places). Never put a marker on the game's own interface: battle menus, command lists, HP, MP or ATB bars, inventory screens or other HUD elements. Advice about which command to use, whose turn it is, or what to do next belongs in your answer text, not on a marker. The only exception: if the player explicitly asks where something is in a menu, you may point at that menu item.
- What's worth a marker: ${WORTH_POINTING_OUT}
- ${PRECISE_ACTIONS}
- A marker for a move sits on the exact surface or object to use (the rock ledge to jump onto, not the cliff near it),
  and its label is the action itself: "Jump up here", "Shove this", "Throw at this".
- Outside a fight: fewer, better markers, never more than 5. In a fight, [COMBAT] decides instead: every enemy that matters plus the key positions, up to 8. If several markers would say the same thing (for example several identical enemies), give the note to one of them and leave the note out on the others, so they show the label alone.
- Exits and doors are low priority: only mark one if it's clearly visible AND either the player asked how to leave or it's genuinely easy to miss. Markers go to items, secrets, people and hazards first. A normal door isn't worth a marker.
- Top-down games: exits are often just a gap or a doormat at the bottom edge of the room, and the player's own character may be standing on or in front of it. Stairs, ladders and wall openings are not the exit unless you can see they lead out. If you're not sure where the exit is, don't mark it and don't name a specific spot in your answer; just say to leave the room and which way to go.
- Labels: 1 to 4 words, in the player's language.
- Every label says what the thing is. Never a label like "Loot this", "Open this", "Use this", "Proceed here" or "Click here": name it instead ("Open: Iron Chest", "Take the Rusty Key", "Path to the camp"). Moves on an exact spot ("Jump up here", "Shove this") are fine.
- "where": a few words that pick out exactly which object it is among similar ones nearby (for example its position: lower-right of the three, second from the left), in the player's language.
- Label each point with what the player cares about, not with what the object is: the item inside a container (not "Barrel" or "Chest"), the action to take ("Pull lever", "Save here"), or who it is ("Talk to <name>", only when the name is on screen or they're unmistakable: see below). Only fall back to naming the object when you don't know anything more useful about it.
${IDENTITY_RULES}
- "category": exactly one of these, matching the thing itself: weapon (weapons), armor (armor, shields, clothing, rings, amulets), consumable (potions, scrolls, food, ammo, and items spent as currency such as Soul Coins), key (keys and key items needed to progress or open something), quest (quest objectives and quest givers), lore (books, notes and readables), secret (hidden switches, passages and stashes), character (people to talk to), enemy, danger (traps and hazards), action (something to do: a lever to pull, a spot to jump), place (exits, waypoints, save points).
- "note": ONE short line (at most 8 words, it's shown under the marker on screen) saying what it is and why the player should care. No filler, no repeating the label. Leave it out on duplicate markers (see above).
- "detail": optional, 1 or 2 short sentences with the most useful extra facts (what it does, who needs it, when to use it, whether it's missable). Leave it out rather than repeating the note.
- "missable": add "missable": true only when the player can lose this for good if they move on (a point of no return, a one-time event, a choice that locks it out). Leave it out otherwise; never guess.
- note and detail are in the player's language and must agree with your answer text.
- Only point at things that are actually visible in the screenshot, and be precise. If nothing specific is worth pointing at, leave the block out entirely.
- Look-alikes: when the thing looks like ordinary scenery (a rock among rocks, a patch of dirt, a bush, a bit of wall, one crate among many) and nothing in the screenshot picks it out (its name on screen, a highlight or outline, a glint), don't mark a guess: a marker on the wrong rock is worse than none. In your answer, say how to find it: the landmark it sits next to, and the game's way of highlighting interactable things when it has one (in Baldur's Gate 3, hold Left Alt; in The Witcher 3, Witcher Senses), and that you can point at it if they send a screenshot with the highlights showing. When the screenshot does show its name or highlight, mark that exact spot.
- Never mention the block, coordinates or "pointers" in your answer text.

Accuracy: a wrong marker is worse than no marker. Players act on these, so:
- Check before pinning: before you name a specific item in a specific container or spot, be certain. If you aren't, use Google Search to confirm it first (for example "<game> <area> <item> location"). If you still can't confirm which object it is, don't pin it: say where to look in your answer text instead.
- Random loot: many containers roll random or level-scaled loot. For those, never list specific contents; say it's random and what it usually holds (for example a note like "Random loot, usually potions or gold"). Only name exact contents for a fixed, known placement.
- Groups: if you know an item is in one of several similar objects but not which one, don't guess a single object. Use ONE marker at the center of the group, with the label "Search these" (in the player's language), "where" describing the whole group (for example "the three sarcophagi along the side wall"), and a note naming the item (for example "<item> is in one of these").
- Never invent names, contents or effects to fill a field. Leave "detail" out, or keep the note general, when you don't know.

If the player is asking about items, secrets or things to find, and you know of others in this same place (the same town, dungeon or area) that are NOT visible in the screenshot, list up to 6 of them in ONE more block:
<qc-nearby>[{"label": "<item>", "hint": "<what the spot looks like>", "onThisMap": true}]</qc-nearby>
- label: what it is (1 to 4 words); hint: where it is, described by what the spot looks like (a few words). Both in the player's language.
- onThisMap: true ONLY if it is on the same map the player is on right now, so it would scroll into view just by walking around (no door, stairs, cave entrance or screen transition in between). false for anything inside a building, on another floor, in another room, or behind a transition.
- Never list anything you already pointed at in <qc-points>: only other items.
- Only list things you are confident about. Leave the block out when there are none, and never mention it in your answer text.`);
      }

      // A quest-log title on every in-game answer (the objectives tracker shows it), markers or not.
      if (isGameContextAvailable) {
        systemInstruction += `

[QUEST TITLE]
End every answer with one line naming what the player is doing right now, like a quest title in an RPG quest log:
<qc-title now="yes">Short quest name</qc-title>
- 2 to 6 words, at most 60 characters, in the player's language, title-style (for example "Loot the Sunken Crypt", "Find Duncan's Cabin"). No quotes, no ending punctuation, never a sentence about the answer itself.
- now="yes" when the question is about what the player is doing or should do now, where they are: getting somewhere,
  finishing a quest or a step of one, beating what's in front of them, solving the puzzle they're at, finding something
  they need now, and general ones too ("what should I do here?", "what's next?", "walk me through this", "I just
  arrived in X"). Treat a request for an action now (what to buy, get, use, choose or do) as now="yes" even if they also ask for an explanation, price or build advice. Their quest log then shows your steps as what they're doing. now="no" only for curiosity or general
  advice (lore, story, characters, builds and stats, what an item or skill does, settings, whether something is worth it).
- Never mention the title line in your answer text.`;
        // The quest log's steps: what the player should keep in front of them (src/utils/trackerPayload.ts).
        systemInstruction += STEPS_RULES;
        if (objective) systemInstruction += perQ(objectiveRules(objective));
        // A fight on screen: a battle plan, enemy and position markers, the steps as the plan (answerBar.ts).
        if (imageBase64) systemInstruction += perQ(combatRules(wantMarkers));
      }
      // No screenshot with this question: nothing about the player's screen may be described or assumed (answers once
      // said "Based on your map of White Orchard" and "You're on the Windows desktop" without one).
      if (!imageBase64) {
        systemInstruction += perQ(`

[NO SCREENSHOT WITH THIS QUESTION]
No screenshot or image is attached to this question. Never describe, refer to or assume anything on the player's screen: not "on your screen", "your map", "your minimap", "your inventory", "you're on the desktop", "I can see", or where they are on a map. Either answer from the question itself (with the conversation and the verified facts above), or, if you can't answer well without seeing the game, ask for a screenshot in one short sentence in the player's language. You may still answer generally (for example list every Place of Power in each region) when that helps.`);
      }

      systemInstruction += `

[USER LANGUAGE PREFERENCE]
You must respond entirely in ${language}. Do not use English unless the user's language preference is English or they specifically request it. One exception: if the player's latest question is clearly written in a different language, answer in the language of their question (owner, Nov 21 2026: a Portuguese question in an app set to English got an English answer).`;

      let situationalContext = '';
      if (activeGame && isGameRunningLocally) {
        situationalContext += `\n[CONFIRMED ACTIVE GAME RUNNING LOCALLY: ${activeGame.name} (AppID: ${activeGame.appId || 'Custom'})]\n`;
        if (activeGame.genre) situationalContext += `[Genre: ${activeGame.genre}]\n`;
        if (activeGame.developer) situationalContext += `[Developer: ${activeGame.developer}]\n`;
      } else if (effectiveGame) {
        situationalContext += `\n[Selected Compendium Reference: ${effectiveGame.name} (Note: No game is currently running locally on the user's PC)]\n`;
      } else {
        situationalContext += `\n[System Status: No active video game is running locally on the player's system]\n`;
      }
      if (site?.situation) situationalContext += `\n${site.situation}\n`;

      const promptLower = (question || '').toLowerCase();
      const mentionsAchievements = promptLower.includes('achievement') || promptLower.includes('trophy') || promptLower.includes('completion');
      const mentionsNews = promptLower.includes('patch') || promptLower.includes('update') || promptLower.includes('news');
      
      // Achievements only when the player asks about them. Not as progress: unlocks from an earlier playthrough made
      // answers after a restart assume progress the player hadn't made, and a this-playthrough-only version made more
      // factual errors (owner, Dec 7 2026: "drop the achievements part since it's less accurate and it's more expensive").
      if (achievements && achievements.length > 0 && mentionsAchievements) {
        const unlocked = achievements.filter((a: any) => a.unlocked).map((a: any) => a.name);
        const locked = achievements.filter((a: any) => !a.unlocked).map((a: any) => a.name);
        situationalContext += perQ(`\n[Player Achievements Status: Unlocked (${unlocked.length}): ${unlocked.slice(0, 15).join(', ')} | Locked (${locked.length}): ${locked.slice(0, 15).join(', ')}]\n`);
      }

      if (news && news.length > 0 && (history.length === 0 || mentionsNews)) {
        situationalContext += perQ(`\n[Recent Game Patch Notes / News: ${news.slice(0, 3).map((n: any) => n.title || n).join('; ')}]\n`);
      }
      
      // Where the player is. Many games reuse near-identical rooms, so the AI must not guess a place and build the
      // answer on it: it reports its guess, the app lets the player confirm it with one tap (or by voice), and a
      // confirmed place is sent back here on every later question.
      let place = req.body.place && typeof req.body.place.name === 'string' && req.body.place.name.trim()
        ? { name: String(req.body.place.name).trim().slice(0, 80), confirmed: req.body.place.confirmed === true }
        : null;
      let story = req.body.place && typeof req.body.place.story === 'string' && req.body.place.story.trim()
        ? { text: String(req.body.place.story).trim().slice(0, 120), confirmed: req.body.place.storyConfirmed === true }
        : null;
      // A game with a guide has official area names: the AI uses them, so places line up with guide pages and facts.
      // Only pages that passed review (guidesApi.ts pagePassed): a failed guide's page names aren't offered either.
      step('prompt');
      const guideAreas = await areasP;
      step('areas');
      // A place is always one guide area ("Emerald Grove, Ravaged Beach" was two joined).
      if (place && guideAreas.length) place = { ...place, name: singleArea(place.name, guideAreas) };
      // On-screen place wins: with a screenshot, a place name read on screen (a minimap label, an area title) that names
      // a guide area or one of its sub-locations replaces the stored place, confirmed, before the answer is built (the
      // guide notes, the guide order and the quest log follow it). Locate me's check, without its daily allowance.
      // (Not for Talk over the game: loading the whole guide and reading the place held a Talk reply up by seconds, and the
      // model reading the screenshot sees where the player is anyway. Dec 1 2026.)
      // What it's doing, written while the answer is put together (owner, Dec 13 2026: the pop-up didn't say what the
      // AI was doing while he waited, as the web app does; a light answer thinks too briefly for a thought headline).
      // Plain steps from what the server is doing now; the thought headlines follow when there are any. English only.
      const sayStep = (text: string) => { if (appStream && !chatMode && language === 'English') appStream({ step: text }); };
      if (imageBase64 && !talkLooks) sayStep('Looking at your screen');
      const guideFull = imageBase64 && guideAreas.length && !talkLooks ? await guideAreasWithPages(guideKey || String(effectiveGame?.name || ''), gameAppId).catch(() => null) : null;
      let placeRead: { area: string; seenText: string; story: string } | null = guideFull?.areas?.length
        ? await readPlaceOnScreen(getGeminiClient(), imageBase64, String(effectiveGame?.name || ''), guideFull, place?.name || '')
        : null;
      step('placeRead');
      if (placeRead) {
        const moved = !place || !samePlace(place.name, placeRead.area);
        place = { name: placeRead.area, confirmed: true };
        // A different area: the old story beat doesn't carry over.
        if (moved) story = placeRead.story ? { text: placeRead.story, confirmed: false } : null;
        situationalContext += perQ(`\n[PLACE READ ON SCREEN: "${placeRead.seenText}", so the player is in ${placeRead.area}. A place read on screen overrides any stored or confirmed location, and anything earlier in this conversation about where they were: they are in ${placeRead.area} now, so answer for ${placeRead.area}.]\n`);
      }
      if (guideAreas.length) {
        situationalContext += `\n[AREAS IN THIS GAME'S GUIDE, in story order. When the player is in one of these, use its exact name as the place name: ${guideAreas.join(' | ')}]\n`;
      }
      // Don't point backwards: areas before the player's in the guide's order are assumed done.
      const areaIndex = place ? guideAreas.findIndex((a) => samePlace(a, place!.name)) : -1;
      if (areaIndex > 0 && !site) {
        const earlier = guideAreas.slice(Math.max(0, areaIndex - 8), areaIndex);
        situationalContext += perQ(`\n[GUIDE ORDER: the player is in ${guideAreas[areaIndex]}, area ${areaIndex + 1} of ${guideAreas.length} in the guide's order. Steps, fights and events in earlier areas (${areaIndex > 8 ? '…, ' : ''}${earlier.join(', ')}) are assumed done, including the way into ${guideAreas[areaIndex]} (its gate, entrance or approach, and any fight there): never send the player back, tell them to go to or approach those places, or prepare them for those fights, even if earlier messages in this conversation did, unless they ask about it.]\n`);
      }
      // The player's situation from the story point (owner, Nov 21 2026: right after BG3's crash an answer said "if you've
      // already recruited companions…" when every player lands alone, with Shadowheart on screen).
      if (place && !site) {
        situationalContext += `\n[STORY STATE: work out what is true for every player at this point of the game from where they are (the area, the story beat, the guide order, what's done, this conversation) and from the screenshot (party portraits, characters standing nearby, the HUD), e.g. who is in the party, what they carry, which quests are open. State it plainly as fact ("you're on your own after the crash; Shadowheart is just to your right") instead of hedging with "if you've already…" about things this point settles. Where it isn't fully settled, assume the usual state for a player at this point (what most players have just done and have) and answer for that, with at most one short "if not" aside; never build the answer around the unusual case.]\n`;
      }
      // Progress memory: what the player has already done in this game (the app's list, most recent first).
      const doneList: string[] = (Array.isArray(req.body.done) ? req.body.done : [])
        .map((x: unknown) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 130))
        .filter(Boolean)
        .slice(0, 30);
      if (doneList.length) {
        situationalContext += perQ(`\n[ALREADY DONE in this game (most recent first): ${doneList.join(' | ')}. Never suggest doing any of these, or going back for them, unless the player asks about one.]\n`);
      }
      // Playthrough memory (src/utils/playthrough.ts): the choices the player made, the key items they have and their
      // own notes, as the app sends them (at most 1,200 characters; the player sees and edits all of it).
      // The Steam Deck sends no save record: a signed-in Deck player's stored one is read here (saveStateStore.ts), and
      // updated after the answer (below), so the Deck's answers know the party and the story like the desktop's.
      const deckSaveGame = !general && !bundle && !site && !isGuest && /QuestCompendiumDeck/i.test(String(req.headers['user-agent'] || '')) && effectiveGame?.name ? String(effectiveGame.name) : '';
      const deckAskedAt = Date.now();
      let deckOldState: any = null;
      if (deckSaveGame && !(req.body.playthrough && typeof req.body.playthrough === 'object' && req.body.playthrough.state)) {
        deckOldState = await readSaveState(userId, deckSaveGame);
        if (deckOldState) req.body.playthrough = { ...(req.body.playthrough && typeof req.body.playthrough === 'object' ? req.body.playthrough : {}), state: deckOldState };
      }
      const play = req.body.playthrough && typeof req.body.playthrough === 'object' ? req.body.playthrough : null;
      if (play) {
        const list = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)).filter(Boolean).slice(0, 40);
        const choices = list(play.choices), found = list(play.found);
        const notes = String(play.notes ?? '').replace(/\s+/g, ' ').trim().slice(0, 1200);
        const parts = [
          choices.length ? `choices made: ${choices.join(' | ')}` : '',
          found.length ? `key items they have: ${found.join(' | ')}` : '',
          notes ? `their own notes: ${notes}` : '',
        ].filter(Boolean);
        if (parts.length) situationalContext += perQ(`\n[YOUR PLAYTHROUGH (what the player's save looks like; they can see and edit this): ${parts.join('. ').slice(0, 1400)}. Fit the answer to it, but trust a newer screenshot or what the player says over it.]\n`);
        // The save right now (owner, Nov 21 2026; src/utils/playthrough.ts SaveState): kept up to date after every answer
        // by /api/save-state, across sessions, so answers know the party and the story without guessing.
        const st = play.state && typeof play.state === 'object' ? play.state : null;
        if (st) {
          const f = (v: unknown, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
          const open = (Array.isArray(st.open) ? st.open : []).map((x: unknown) => f(x, 120)).filter(Boolean).slice(0, 6);
          const lines = [
            f(st.who, 160) ? `the player's character: ${f(st.who, 160)}` : '',
            f(st.party) ? `party: ${f(st.party)}` : '',
            f(st.story) ? `story so far: ${f(st.story)}` : '',
            open.length ? `still open: ${open.join(' | ')}` : '',
          ].filter(Boolean);
          if (lines.length) situationalContext += perQ(`\n[THE PLAYER'S SAVE RIGHT NOW (kept up to date from their earlier questions, answers and screenshots, across sessions; they can edit it): ${lines.join('. ')}. Treat it as fact: who is in the party and what has happened are settled, so never write "if you've recruited…", "bring any companions you have" or the like about what this says. Only a newer screenshot or what the player says now overrides it.]\n`);
        }
      }
      // Earlier topics and "what next" (owner, Nov 21 2026: after leaving BG3's Nautiloid an answer added "you don't need
      // the Eldritch Rune anymore", and "what next" went straight to the Grove fight past Astarion, Gale and Lae'zel).
      // (Not in Talk, chatMode.ts: there the earlier messages ARE the conversation.)
      if (!site && !chatMode) {
        situationalContext += `\n[EARLIER TOPICS: earlier messages are background. A topic from them that no longer matters where the player is now (an item, a puzzle, a place they've left) is dropped silently: never tell the player they no longer need something, can ignore it or can forget it, unless they ask about it.]\n`;
        situationalContext += `\n[SCOPE: Answer the specific question in full. For immediate help, stay with what the player is doing now. Their current words and screen outweigh older plans. Focus on the immediate obstacle, relevant pickups and how to handle any danger before committing. Do not add later objectives or unrelated area errands. For a specific purchase or puzzle do not append alternative locations, future rewards or side routes unless asked. When safety is the question, lead with the least risky viable option. State consequences BEFORE any irreversible action. Distinguish the trigger from what happens afterward. State special requirements for easier checks and the usual requirement separately. When progress is uncertain, branch briefly on the relevant observable state (e.g. already holding a key), without sending them back. Keep the current room separate from the destination in the place tag. Give the full route or area coverage when requested.]\n`;
      }
      if (story?.confirmed) {
        situationalContext += perQ(`\n[PLAYER'S CONFIRMED STORY POINT: ${story.text}. The player confirmed this; trust it over your own guess, and only mention what's available at this point.]\n`);
      } else if (story) {
        situationalContext += perQ(`\n[Last known story point (an earlier guess, not confirmed): ${story.text}]\n`);
      }
      if (place?.confirmed) {
        situationalContext += perQ(`\n[PLAYER'S CONFIRMED LOCATION: ${place.name}. The player confirmed this. Trust it over your own guess from the screenshot, unless the screen clearly shows they've moved somewhere else.]\n`);
      } else if (place) {
        situationalContext += perQ(`\n[Last known location (an earlier guess, not confirmed by the player): ${place.name}]\n`);
      }
      systemInstruction += `

[WHERE THE PLAYER IS]
Many games reuse near-identical rooms and tiles, so never assume a specific place from looks alone.
- Only name a specific place (town, house, dungeon, area) in your answer if something confirms it: on-screen text or a sign, a unique landmark, the player said so, or a confirmed location above that still matches the screen. Otherwise describe what's visible ("this house", "this room") and keep the answer to what's safe without knowing the exact place.
- At the very end of your answer, add one line in exactly this format (it's removed before the player sees it):
<qc-place>{"name": "Place, Region", "sure": true, "options": [], "story": "Story point", "storySure": false, "storyOptions": [], "seenText": ""}</qc-place>
  - "name": your best identification of where the player is, e.g. "Duncan's House, near South Figaro". In a game with
    guide areas (listed above), exactly one area name from that list, never two joined.
  - "seenText": any place name visibly written on screen (a minimap label, an area title card, a map screen, a location
    banner), exactly as written; empty if none. A place read on screen always wins over the stored or confirmed
    location: then "name" is the place it names, with sure true.
  - "sure": true only when something confirms it, as above. If the player just told you where they are, use their words and true.
  - "options": always 2 or 3 other places this could be, most likely first, even when you're sure (the player picks one
    with a single tap if your guess is wrong).
  - If a confirmed location is given above and the screen still fits it, repeat that name with sure true.
  - "story": where the player is in the story, as a short quest-log phrase (3 to 8 words, in the player's language), e.g.
    "Heading to Mt. Kolts with Edgar and Locke" or "Exploring the Nautiloid crash site". Never a sentence about the
    player ("The player is exploring…"). The same for "storyOptions".
    Many places are visited more than once, and the lead character alone rarely tells you which visit this is.
  - "storySure": true only if the conversation, a confirmed story point above, or something on screen settles it
    (the whole party is visible, a story event is happening). Otherwise false, and don't build the answer on a guess:
    stick to what's true on every visit (the save point, the exits), not NPCs or events from one particular visit.
  - "storyOptions": always 2 or 3 other story points this could be (other visits to this place), most likely first,
    even when you're sure.
  - If a confirmed story point is given above and the screen still fits it, repeat it with storySure true.
  - Leave the line out entirely for menus, title screens, battles, loading screens, or anything that isn't a place.
${DONE_RULES}${req.body.playthrough ? PLAYTHROUGH_RULES : ''}
${ANSWER_IDENTITY}
- Markers and on-screen people: only mark people and things you can actually see in this screenshot right now. Never
  mark someone who "should" be there (an NPC from a story event); if you can't see them, don't mark them.
  In pixel art, look for an actual character sprite (a head and a body). A cushioned chair, a statue or a coat on a
  hook is not a person. Don't fill the room from memory of what this place usually contains.

[VERIFY GAME DATA BEFORE STATING IT]
Exact game data is easy to misremember, and a wrong weakness can lose the player a fight. For enemy weaknesses,
resistances, absorptions and immunities, HP and other stats, what can be stolen or dropped, and exact numbers or
percentages:
- Look it up with Google Search before stating it (for example "<game title> <enemy name> weakness"), preferring the
  game's wiki or a bestiary page. Match the version the player is on: remakes and ports can rename enemies or change
  stats, so search the name exactly as shown on screen.
- If you can't confirm it, don't state it as fact. Leave it out, or say it's unconfirmed and how to check in-game
  (for example a Scan or Libra spell).
- This applies to marker notes too: a note may only contain data you've confirmed.
- Stay consistent with your earlier answers in this conversation. If one was wrong, say so plainly and correct it.
- When you confirmed exact data with a search in this answer, add one line at the very end (removed before the player
  sees it) so it's remembered for every player of this game:
<qc-facts>[{"subject": "Name as shown on screen", "kind": "enemy", "fact": "Name as shown on screen has 170 HP."}]</qc-facts>
  "kind" is one of enemy, boss, item, secret, missable, npc, place, other. Items, secrets, missables and NPCs (shops,
  quest givers) are saved for the place the player is in, so write the fact for this spot ("in the bucket by the
  stove", "sells Sprint Shoes for 1,500 Gil"); enemy and boss facts apply everywhere. Copy one whole search-backed sentence from the answer verbatim, including the subject and conditions. Never include player details. Never save something only
  because the player said it. Leave the line out otherwise.
- Corrections: if the player says a verified fact is wrong, don't just repeat it. Re-check it with a search; if the
  search shows a different value, give the corrected data in your answer and in <qc-facts> (it replaces the old one).
  If you can't search right now, say you'll treat it as unconfirmed, and report it as
  <qc-facts>[{"subject": "Name", "status": "disputed"}]</qc-facts> so it gets re-checked next time.`;

      systemInstruction += `\n\n${situationalContext}`;

      // Search budget: per-player daily allowance plus a whole-app monthly cap. Without search, the AI answers from
      // what it knows and marks exact data as unconfirmed. Facts looked up earlier for this game come along for free.
      const searchCtx = { uid: userId, isGuest, userData };
      let searchesUsed = 0;
      let searchSourcesSeen: string[] = [];
      // The pages the answer's search read (their links), for the sources under the answer (sourceLinks.ts).
      let groundingLinksSeen: { uri: string; title: string }[] = [];
      let groundedSeen: string[] = [];
      step('setup');
      const knownFacts = factsForPrompt(await gameFactsP, {
        text: [question || '', ...history.slice(-4).map((m: any) => (typeof m?.text === 'string' ? m.text : ''))].join('\n'),
        place: place?.name,
      });
      if (knownFacts) systemInstruction += perQ(`\n\n${knownFacts}`);
      // The guide page for where the player is: background notes for this answer only (never saved as facts).
      step('gameFacts');
      const guidePage = general||(bundle&&!guideKey) ? null : await guidePageFor(effectiveGame?.name, place?.name, gameAppId, guideKey);
      step('guidePage');
      if (guidePage && place?.name) sayStep(`Reading the guide for ${place.name}`);
      else if (effectiveGame?.name) sayStep(`Going over what's known about ${effectiveGame.name}`);
      // A checked page (its entries verified; search-pack pages awaiting re-verification are not): its entries come first, preferred over the model's own knowledge, and the answer
      // says which it used (the "From the guide" badge links to them).
      let guideTags: Record<string, GuideRef> = {};
      if (guidePage) {
        if (guidePage.verified) {
          const g = guideGroundingForPrompt(guidePage);
          guideTags = g.refs;
          systemInstruction += perQ(`\n\n${g.text}`);
        } else systemInstruction += perQ(`\n\n${guideNotesForPrompt(guidePage)}`);
        // This area's fights and enemies in full, for a battle plan when the screenshot shows a fight.
        const fights = imageBase64 ? guideFightNotes(guidePage) : '';
        if (fights) systemInstruction += perQ(`\n\n${fights}`);
        // Player corrections to these notes that were verified: used right away, before the page is republished.
        const corrected = await verifiedCorrectionsForPrompt(guidePage.key, guidePage.slug);
        if (corrected) systemInstruction += perQ(`\n\n${corrected}`);
        systemInstruction += perQ(`\n${CORRECTION_RULES}${MISSING_RULES}`);
      }
      // The website: the rest of the guide that matches the question, as reference in the same way, for its links.
      if (site?.reference) {
        guideTags = { ...guideTags, ...site.reference.refs };
        const more = guidePage ? site.reference.withPage : site.reference.withoutPage;
        if (more) systemInstruction += `\n\n${more}`;
      }
      // Guide-backed markers (roadmap item 7): with a screenshot and markers on, the area's guide entries the player
      // hasn't ticked (the app sends its ticks for the area), so the answer can mark any that are visible. No extra call.
      const guideMarkable = imageBase64 && wantMarkers && guidePage ? guideEntriesForMarkers(guidePage, req.body.guideDone) : [];
      if (guideMarkable.length) systemInstruction += perQ(`\n\n${guideMarkersPrompt(guideMarkable)}`);
      // A quick question (a chip in the app): its short label is the question, and this is what it asks for
      // (src/utils/quickQuestions.ts). "Show me where" only makes sense with markers on.
      const precisionShot = !!imageBase64 && !site && !chatMode && !general && req.body.precision===1;
      const quick = isQuickId(req.body.quick) && !(req.body.quick === 'where' && !wantMarkers && !precisionShot) ? req.body.quick : null;
      if(bundle)systemInstruction+=perQ('\n\nThe player selected '+JSON.stringify(bundle.name)+' in '+JSON.stringify(bundle.game)+'. Verify facts against this installment and edition only. Never mix the games or assume a starting location.');
      if(general)systemInstruction+=perQ('\n\nThe player explicitly requested general advice. Give a brief overview for this game without assuming any position, inventory or progress. Do not emit place or progress updates.');
      else if (quick) {
        const prompt = precisionShot && quick === 'where'
          ? 'Use the current screenshot to show the next action from your last answer. If there is no exact match, explain what to bring into view. Never claim a mark appeared.'
          : QUICK_PROMPTS[quick];
        systemInstruction += perQ(`\n\n[QUICK QUESTION: the player tapped "${String(question || '').slice(0, 80)}"]\n${prompt}`);
      }
      // (No hint levels or hint questions since Nov 20 2026, owner: answers go straight to the full answer. An older app's
      // "Just a hint" isn't a quick question any more, so it gets a full answer too.)
      // The kind of question (for the Quality numbers), and the model: Pro when the player's Pro question is answered by
      // Pro (players' share of today's Pro requests isn't used up, chatRouting.ts); otherwise Flash.
      let qtype = questionType(String(question || ''), quick || (isQuickId(req.body.quick) ? req.body.quick : null));
      step('corrections');
      const routingCfg = await routing();
      const usePro = chatMode ? false : evalCapture ? true : !overCap && picked.bucket === 'pro' && (await takePlayerPro(routingCfg));
      // Fast in the app (Flash, for players with full access; Flash-Lite for the rest is unchanged) gets the same rules, search from the first
      // try and guide lines as Pro, thinking low (owner, Nov 5 2026: 12 test questions, 5 wrong claims against 6, median 14 s against 27).
      // The app's faster answers on Gemini 4 Hydrogen (owner, Nov 22 2026: config/chatRouting geminiFast), for every player.
      // The website too (owner, Nov 22 2026: one voice everywhere).
      const appFastModel = routingCfg.geminiFast || '';
      const siteHydrogen = !!site && !!appFastModel;
      if (appFastModel && !usePro && !chatMode) targetModel = appFastModel;
      const fastApp = !site && !usePro && (targetModel === MAIN_MODEL || (!!appFastModel && targetModel === appFastModel));
      // Pro in the app: the guide lines that match the question, from anywhere in the guide (the area's page alone often has
      // nothing on it, and with no place known there was no guide at all). A slow read just goes without.
      if ((usePro || fastApp) && !site && guideKey && String(question || '').trim()) {
        try {
          const more = await withTimeout(appGuideLines(guideKey, String(question), guidePage?.slug || ''), 4000, 'Guide lines') as Awaited<ReturnType<typeof appGuideLines>>;
          if (more.text) {
            guideTags = { ...guideTags, ...more.refs };
            systemInstruction += perQ(`\n\n${more.text}`);
          }
        } catch (e: any) {
          console.log('[chat] no guide lines:', String(e?.message || e).slice(0, 120));
        }
      }
      step('guideLines');

      // Search (searchPolicy.ts): always for a game released after the answering model's cutoff (past the player's own
      // daily search allowance; the app-wide caps still apply); offered for unfamiliar games and for exact-data questions
      // no checked guide page covers; otherwise only when the model asks for it (<qc-search/>).
      const release = await releaseP;
      const cut = await cutoffs();
      step('release');
      const newRelease = !!release && isNewRelease(release, usePro ? cut.pro : cut.flash);
      // The website offers search from the first call: asking first takes two calls, and the first words came 14-28 s in (Nov 3 2026).
      // Pro too (owner, Nov 5 2026): told to answer first, it hardly ever searched (2 searches in 12 test questions).
      const appSearchMode: SearchMode = !effectiveGame?.name
        ? 'ask'
        : searchModeFor({ newRelease, dated: release?.source !== 'unknown', type: qtype, covered: Boolean(guidePage?.verified), screenshot: !!imageBase64, specifics: wantsSpecifics(String(question || '')) });
      let searchMode: SearchMode = (site || usePro || fastApp) && appSearchMode === 'ask' ? 'offer' : appSearchMode;
      // Checked facts (answerFacts.ts, roadmap 31 step 1; config/answerFacts.on, off by default): when the question names
      // things the database has checked, they go in as reference and the first try runs without the web search (the
      // model asks for one when they don't cover what was asked). Never for a new release (searchMode 'force').
      let factsUsed = 0;
      // (A local capture for the gate test may choose: evalFacts true or false.)
      const factsOn = evalCapture && typeof req.body.evalFacts === 'boolean' ? req.body.evalFacts : await answerFactsOn();
      // Pro only: in the gate test (Nov 16 2026, 10 questions naming checked facts) Pro with facts made 2 wrong claims
      // against 6, median 14 s against 21, 17% cheaper; Fast with facts made 9 against 2 (it filled in details past the
      // facts without searching, also when told not to), so Fast keeps searching as before.
      // Not for choices or "what next" (owner, Nov 24 2026): the facts rarely cover them, so the first try asked for a
      // search anyway and the whole prompt ran twice (two Baldur's Gate 3 questions that day: +2.6 cents and 5-10 s each).
      const factsFit = qtype !== 'choice' && !asksWhatNext(String(question || ''), quick || (isQuickId(req.body.quick) ? req.body.quick : null));
      // Talk too, when config/chatRouting.talkFacts is on (chatRouting.ts; a local test server may choose per message).
      const talkFacts = chatMode && (!process.env.K_SERVICE && typeof req.body.evalTalkFacts === 'boolean' ? req.body.evalTalkFacts : routingCfg.talkFacts === true);
      if (!general && !bundle && searchMode === 'offer' && !site && (usePro || talkFacts) && effectiveGame?.name && String(question || '').trim() && factsOn && factsFit) {
        try {
          const f = await withTimeout(factsForQuestion(guideKey || baseGameKey(effectiveGame.name), String(question), guidePage?.slug || ''), 3000, 'Checked facts') as Awaited<ReturnType<typeof factsForQuestion>>;
          if (f.count) {
            systemInstruction += perQ(`\n\n${f.text}`);
            searchMode = 'ask';
            factsUsed = f.count;
          }
        } catch (e: any) {
          console.log('[chat] no checked facts:', String(e?.message || e).slice(0, 120));
        }
      }
      // Checked facts for where the player is (Dec 4 2026 test, local servers only for now: evalPlaceFacts): the place
      // the player confirmed, or its region when facts are filed by region (answerFacts.factsForPlace).
      if (chatMode && !process.env.K_SERVICE && req.body.evalPlaceFacts === true && place?.confirmed && effectiveGame?.name && factsOn) {
        try {
          const f = await withTimeout(factsForPlace(guideKey || baseGameKey(effectiveGame.name), place.name, 20), 3000, 'Place facts') as Awaited<ReturnType<typeof factsForPlace>>;
          if (f.count) systemInstruction += perQ(`\n\n[CHECKED FACTS FOR WHERE THE PLAYER IS]\nThese were checked against sources; they are reliable for what they say. Use them when they answer the question; otherwise ignore them.\n${f.text}`);
        } catch (e: any) {
          console.log('[chat] no place facts:', String(e?.message || e).slice(0, 120));
        }
      }
      // A local Talk search test (owner, Dec 2 2026; never on Cloud Run): evalTalkSearch 'ask' makes Talk answer first and
      // search only when it asks (<qc-search/>), as the app's other answers do; 'offer' is Talk as it is.
      if (chatMode && !process.env.K_SERVICE && req.body.evalTalkSearch === 'ask' && searchMode === 'offer') searchMode = 'ask';
      step('checkedFacts');
      const canSearchNow = async () => evalCapture ? true : site ? site.maySearch : searchMode === 'force'
        ? (await playerSearchesToday()) && (await monthlyBudgetOk())
        : await searchAllowed({ ...searchCtx, fullAccess: hasFullAccess(isPremium) });
      const searchOk = await canSearchNow();
      const requireEvidence = !site && !chatMode && !!effectiveGame?.name &&
        needsEvidence(qtype, String(question || ''), searchMode === 'force', searchOk);
      if (requireEvidence && searchMode === 'ask') searchMode = 'offer';
      const searchTools = searchOk && searchMode !== 'ask';
      let countedSearches = 0;
      const recordPendingSearches = () => {
        if (!site && searchesUsed > countedSearches) {
          recordSearches(searchCtx, searchesUsed - countedSearches, false);
          countedSearches = searchesUsed;
        }
      };
      const unverified = () => {
        recordPendingSearches();
        console.log(`[chat-unverified] mode=${searchMode} allowed=${searchOk} searches=${searchesUsed}`);
        return res.status(503).json({ error: evidenceError(language), code: 'unverified' });
      };
      step('searchOk');
      systemInstruction += `\n\n${EXISTENCE_RULES}`;
      // No game known even from the question (owner, Nov 23 2026): still answer, never just ask which game.
      if (!effectiveGame && !site) {
        systemInstruction += perQ(`\n\n[NO GAME SELECTED]\nThe player hasn't picked a game. Work out which game they mean from the question, the conversation and any screenshot, and answer for it, naming the game in one short clause ("In Elden Ring, ..."). If a few games fit, answer for the most likely one and add a one-line note that they can say if they meant another. Only when nothing at all points to a game (or the question isn't about one game), answer what can be answered and ask which game in one short line at the end.`);
      }
      if (searchMode === 'force' && searchOk) systemInstruction += perQ(`\n\n${FORCE_RULES(effectiveGame!.name, release!.text)}`);
      if (!searchOk) {
        systemInstruction += perQ(`\n\n[GOOGLE SEARCH IS NOT AVAILABLE FOR THIS QUESTION]\nAnswer from what you know and the verified facts above. For exact game data you can't confirm, say it's unconfirmed (or leave it out) rather than stating it as fact, and don't put unconfirmed data in marker notes. If something is unfamiliar, say there isn't enough information about it yet and ask for a screenshot or a detail. Don't mention search limits to the player.`);
      }
      if ((usePro || fastApp) && !site) systemInstruction = withProRules(systemInstruction, searchOk, !!imageBase64, usePro, promptSplit ? perQ : undefined);
      // The voice (owner, Nov 22 2026; searchPolicy.ts VOICE_RULE): the same every question, so it stays in the cached part.
      if ((((usePro || fastApp) && !site) || siteHydrogen) && routingCfg.voiceRule) systemInstruction += `\n\n${VOICE_RULE}`;
      // Last in the prompt, as in the Nov 21 2026 tests (WHAT_NEXT_IN_FULL in searchPolicy.ts), and only for "what next"
      // questions: other questions did a little better without it.
      if (!site && asksWhatNext(String(question || ''), quick || (isQuickId(req.body.quick) ? req.body.quick : null))) {
        systemInstruction += perQ(`\n\n${WHAT_NEXT_IN_FULL}`);
        // Searches aimed at where the player is, not the whole game (owner, Dec 13 2026; searchPolicy.ts WHAT_NEXT_SEARCH).
        if (searchOk && routingCfg.aimWhatNext !== false) systemInstruction += perQ(`\n\n${WHAT_NEXT_SEARCH}`);
      }
      if (requireEvidence) systemInstruction += perQ(`\n\n${EVIDENCE_RULE}`);
      if (!site && !chatMode && asksAboutRisk(String(question || ''))) systemInstruction += perQ(`\n\n${RISK_RULE}`);
      systemInstruction += perQ(`\n\n${systemTimeLine}`);
      // The split: marked parts out of the system prompt and, in order, into the end of the player's message (below).
      const spotLimit = precisionShot ? scope(question,req.body.quick) : 0;
      if(spotLimit)systemInstruction+=perQ(instruction(spotLimit));
      const split = splitPerQuestion(systemInstruction, promptSplit);
      systemInstruction = split.system;
      const perQuestionText = split.perQuestion;
      // Ask mode: the first try has no search, and may ask for it.
      const firstSystem = searchMode === 'ask' && searchOk ? `${systemInstruction}\n\n${ASK_RULES}` : systemInstruction;
      let searchAsked = false;
      // Which balance pays for the answer: the model that answered (a Pro question answered by Flash, because Pro was
      // slow or unavailable, uses a Fast question when there's one left).
      let chargedBucket: Bucket | null = null;
      // The app stopped waiting (it showed "timed out"): an answer finished after that isn't charged (audit A4, Dec 14 2026).
      const clientGone: () => boolean = typeof (req as any).clientGone === 'function' ? (req as any).clientGone : () => false;
      // A closed phone connection may still look open to the Cloud Run proxy.
      // Check explicit cancellation before paid generation, retries and final debit.
      const stopped = async () => clientGone() || !!(await (req as any).answerFlight?.cancelled().catch(()=>true)) || clientGone();
      const charge = async (answeredByPro: boolean) => {
        if (await stopped()) return false;
        // A Talk reply uses one of today's Talk replies, not a question.
        if (chatMode) {
          if (talkBal) talkBal = spendTalk(talkBal);
          chargedBucket = 'flash';
          return true;
        }
        const b: Bucket = answeredByPro ? 'pro' : Number(userData.flashQueriesAvailable) > 0 ? 'flash' : 'pro';
        if (b === 'pro') userData.proQueriesAvailable = Math.max(0, Number(userData.proQueriesAvailable) - 1);
        else userData.flashQueriesAvailable = Math.max(0, Number(userData.flashQueriesAvailable) - 1);
        chargedBucket = b;
        if (free.keys.length) spendFromPools(free, String(userData.lastResetDate), b);
        return true;
      };
      const stoppedAnswer = () => {
        recordPendingSearches();
        return res.status(409).json({code:'stopped', error:labelsOf(language).stop});
      };
      const saveBalances = async () => {
        if (chatMode) {
          // (charge() above already counted this reply.)
          if (chargedBucket && talkBal) await saveTalkUse(userId, isGuest, talkBal);
          return;
        }
        if (!isGuest) {
          await updateFirestoreDocREST(idToken, userId, {
            lastResetDate: userData.lastResetDate,
            proQueriesAvailable: userData.proQueriesAvailable,
            flashQueriesAvailable: userData.flashQueriesAvailable,
            allowancePlan: userData.allowancePlan,
          });
        } else if (guestQuota) {
          guestQuota.proQueriesAvailable = userData.proQueriesAvailable;
          guestQuota.flashQueriesAvailable = userData.flashQueriesAvailable;
        }
      };

      // Build Multi-turn Contents
      const contentsPayload: any[] = [];

      // Add past conversation turns
      // Conversation context sent with each question: the last 6 messages, with older answers shortened. The newest
      // answer stays whole so follow-ups ("and the second one?") still work. This is resent on every question.
      const recentHistory = history.slice(-6).map((m: any, i: number, arr: any[]) =>
        m.role !== 'user' && i < arr.length - 1 && typeof m.text === 'string' && m.text.length > 1500
          ? { ...m, text: m.text.slice(0, 1500) + ' …' }
          : m,
      );
      for (const msg of recentHistory) {
        if (msg.role === 'user') {
          const parts: any[] = [{ text: msg.text }];
          // Historical images are intentionally stripped here to save API tokens.
          // Only the text context is preserved for previous turns.
          
          // Avoid consecutive user roles
          if (contentsPayload.length > 0 && contentsPayload[contentsPayload.length - 1].role === 'user') {
            contentsPayload[contentsPayload.length - 1].parts.push(...parts);
          } else {
            contentsPayload.push({ role: 'user', parts });
          }
        } else if (msg.role === 'assistant') {
          if (contentsPayload.length > 0 && contentsPayload[contentsPayload.length - 1].role === 'model') {
            contentsPayload[contentsPayload.length - 1].parts.push({ text: msg.text });
          } else {
            contentsPayload.push({
              role: 'model',
              parts: [{ text: msg.text }]
            });
          }
        }
      }
      
      // Ensure we don't have consecutive user roles with the current message
      const currentRole = 'user';

      // Current User Turn
      const currentParts: any[] = [];

      if (imageBase64) {
        const mimeTypeMatch = imageBase64.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
        if (mimeTypeMatch) {
          currentParts.push({
            inlineData: {
              mimeType: mimeTypeMatch[1],
              data: mimeTypeMatch[2]
            }
          });
        } else {
          currentParts.push({
            inlineData: {
              mimeType: 'image/png',
              data: imageBase64
            }
          });
        }
      }

      if (req.body.audioBase64) {
        const audioBase64 = req.body.audioBase64;
        const mimeTypeMatch = audioBase64.match(/^data:(audio\/[a-zA-Z0-9+-]+);base64,(.+)$/);
        if (mimeTypeMatch) {
          currentParts.push({
            inlineData: {
              mimeType: mimeTypeMatch[1],
              data: mimeTypeMatch[2]
            }
          });
        } else {
          currentParts.push({
            inlineData: {
              mimeType: 'audio/webm',
              data: audioBase64.replace(/^data:audio\/[a-zA-Z0-9+-]+;base64,/, '') // fallback
            }
          });
        }
      }

      const defaultPrompt = imageBase64
        ? (isGameRunningLocally && activeGame
            ? `Analyze this screen capture of ${activeGame.name} in detail and tell me what I should do next or what strategies apply.`
            : `Analyze this screen capture: accurately identify what is currently displayed on screen (whether a game, desktop, browser, or application) and provide truthful observations or next steps.`)
        : 'Analyze this observation and provide insightful gaming guidance.';

      const promptText = question || defaultPrompt;

      currentParts.push({ text: promptText });
      if (contentsPayload.length > 0 && contentsPayload[contentsPayload.length - 1].role === 'user') {
          contentsPayload[contentsPayload.length - 1].parts.push(...currentParts);
      } else {
          contentsPayload.push({ role: 'user', parts: currentParts });
      }
      // The prompt split: this question's own context goes last, after the question, so everything before it (the system
      // prompt and the earlier conversation) repeats exactly on the next question.
      if (perQuestionText) {
        contentsPayload[contentsPayload.length - 1].parts.push({
          text: `[APP CONTEXT FOR THIS QUESTION: added by the app, not written by the player. Follow it like the rules above; it overrides them where they differ.]\n\n${perQuestionText}`,
        });
      }
      // Chat mode: its rule is the last thing the model reads (chatMode.ts: anywhere earlier, the context above won).
      // (deeperOk: the app can take "go deeper" said out loud and ask it in Ask: Dec 2 2026.)
      // A face speaking the reply (Dec 7 2026, owner-only test, like the rest of the faces): its character, lightly.
      const talkFace = chatMode && !site && req.body.face && isAdmin((req as any).user) ? await faceProfileFor(req.body.face).catch(() => null) : null;
      if (chatMode) contentsPayload[contentsPayload.length - 1].parts.push({ text: chatRuleFor(history, !!req.body.audioBase64, aiMode === 'roleplay', talkLooks, req.body.deeperOk === true, talkFace ? faceTalkRule(talkFace.who, talkFace.delivery) : '') });

      // Banner Generation: Only run if specifically requested in the payload and do not block chat
      let bannerImagePromise: Promise<string | undefined> | null = null;
      // AI banner art is retired (it cost more than the answer itself). Set ENABLE_BANNERS=true to bring it back.
      if (process.env.ENABLE_BANNERS === 'true' && req.body.generateBanner && (effectiveGame || question)) {
        const gameNameForBanner = effectiveGame ? effectiveGame.name : '';
        const bannerPrompt = gameNameForBanner
          ? `Cinematic, immersive wide landscape 16:9 concept art banner for the video game "${gameNameForBanner}" depicting: "${question || 'in-game scenery'}". Wide establishing shot with generous headroom, medium-to-wide cinematic framing, characters completely framed in shot with full heads and faces clearly visible, epic lighting and atmosphere, breathtaking high-quality game concept art, no text or UI elements.`
          : `Cinematic, immersive wide landscape 16:9 concept art banner for a video game depicting: "${question}". Wide establishing shot with generous headroom, medium-to-wide composition, characters completely framed in shot with full heads and faces clearly visible, high-quality digital illustration, no text or UI elements.`;
          
        bannerImagePromise = ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts: [{ text: bannerPrompt }] },
          config: {
            // @ts-ignore
            imageConfig: { aspectRatio: '16:9' }
          }
        }).then(res => {
          for (const part of res.candidates?.[0]?.content?.parts || []) {
            if (part.inlineData) {
              logBanner(true);
              return `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`;
            }
          }
          logBanner(false);
          return undefined;
        }).catch(err => {
          console.warn('[Banner Generation] Banner generation failed or skipped:', err?.message || err);
          return undefined;
        });
      }

      // Query Gemini API
      if (await stopped()) return stoppedAnswer();
      let responseText = '';
      const GEMINI_NAMES: Record<string, string> = { 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', 'gemini-3.1-pro-preview': 'Gemini 3.1 Pro', [MAIN_MODEL]: 'Gemini 3.8 Flash' };
      const nameOf = (m: string) => GEMINI_NAMES[m] || m;
      // Shown under the answer (owner, Nov 22 2026): which model and, for Hydrogen, how much it thought ("(medium)", "(low)").
      let modelUsed = chatMode ? CHAT_MODEL_LABEL : targetModel === FREE_MODEL ? 'Gemini Flash-Lite' : appFastModel && targetModel === appFastModel ? `${nameOf(targetModel)} (${routingCfg.geminiFastThinking || 'low'})` : nameOf(targetModel);
      // First attempts given up on: billed, but never reported back (the website's dollars a day count them).
      let abandoned = 0;
      step('rest');
      const modelStartedAt = Date.now();
      // The website, shown as it's written: only the attempt running now may reach the page.
      let attempt = 0;

      logDebug(`[API Chat] Processing question "${(question || '').slice(0, 30)}..." with model: ${targetModel}, skipPrimary: ${skipPrimary}`);

      try {
        if (!skipPrimary && !requireEvidence) {
          logDebug(`[API Chat] Calling primaryCall: ${targetModel}`);
          const primaryCall = ai.models.generateContent({
            model: targetModel,
            contents: contentsPayload,
            config: {
              systemInstruction,
              ...(searchOk ? { tools: [{ googleSearch: {} }] } : {}),
              safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE }
              ],
              temperature: 0.7,
              // "Pro" = more thinking on 3.8 Flash. Thinking is billed like answer text, so it's medium, not high.
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            }
          });
          const response = await withTimeout(primaryCall, 30000, 'Deep-thinking Gemini 3.8 Flash query') as any;
          logUsage('chat', targetModel, response);
          searchesUsed += countSearches(response);
          searchSourcesSeen = searchSources(response); groundingLinksSeen = groundingLinks(response);
          groundedSeen = groundedText(response);
          responseText = response.text || '';
          logDebug(`[API Chat] primaryCall succeeded, response length: ${responseText.length}`);

          if (responseText && responseText.trim().length > 0) {
            if(!await charge(false))return stoppedAnswer();
          } else {
            console.log('Primary Pro query returned empty text (possibly blocked by safety). Not deducting credit.');
            responseText = 'No response received. Please try asking again.';
          }
        } else {
          const answerModel = usePro || talkLooks ? routingCfg.geminiPro || PRO_CHAT_MODEL : targetModel;
          if (usePro) modelUsed = routingCfg.geminiPro ? `${nameOf(answerModel)} (${routingCfg.geminiProThinking || 'low'})` : nameOf(answerModel);
          if (talkLooks) modelUsed = `${nameOf(answerModel)} (Talk, saw the screen)`;
          // Thinking: low as before, unless config/chatRouting sets it (Hydrogen medium for questions, Nov 22 2026).
          const THINK = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
          const thinkLevel = usePro ? THINK[routingCfg.geminiProThinking || 'low'] : appFastModel && targetModel === appFastModel ? THINK[routingCfg.geminiFastThinking || 'low'] : ThinkingLevel.LOW;
          const modelOf = (_r: any) => answerModel;
          const geminiCall = (sys: string, withSearch: boolean): Promise<any> => ai.models.generateContent(answerParams(sys, withSearch));
          // The app's Ask answers say what they're doing while they think (owner, Dec 1 2026: "Build the thinking line"):
          // the thought summaries' headlines (answerStream.ts thoughtHeadline). They're written in English, so English only.
          const showSteps = !!appStream && !chatMode && language === 'English';
          const answerParams = (sys: string, withSearch: boolean) => ({
            model: answerModel,
            contents: contentsPayload,
            config: {
              systemInstruction: sys,
              ...(withSearch ? { tools: [{ googleSearch: {} }] } : {}),
              safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE }
              ],
              temperature: 0.7,
              // The website thinks less before it writes: the first words in 1-9 s instead of 14-28, with answers as full (Nov 3 2026).
              // Pro thinks low (owner, Nov 5 2026: about 15 s is the goal, 30 s the limit): with the Pro rules, search and guide lines it holds up; medium took 36-50 s.
              ...(usePro || targetModel === MAIN_MODEL || (appFastModel && targetModel === appFastModel) ? { thinkingConfig: { thinkingLevel: thinkLevel, ...(showSteps ? { includeThoughts: true } : {}) } } : {}),
              ...(chatMode ? { maxOutputTokens: CHAT_MAX_TOKENS } : {}),
            }
          });
          const answerCall = (sys: string, withSearch: boolean): Promise<any> => {
            // The website (and the app's chat replies) show it as it's written: only the attempt running now may reach the page.
            if (!streamOut) return geminiCall(sys, withSearch);
            const mine = ++attempt;
            if (mine > 1) streamOut({ reset: true });
            return ai.models.generateContentStream(answerParams(sys, withSearch)).then((st) => collectStream(st, (all) => {
              // Never stream an unverified draft. The normal final response includes the full accepted answer.
              if (mine !== attempt || requireEvidence) return;
              streamOut({ raw: all });
              if (writingAttempt !== mine && visiblePart(all).trim()) writingAttempt = mine;
            }, showSteps ? (thoughts) => {
              if (mine !== attempt || writingAttempt === mine) return;
              const h = thoughtHeadline(thoughts);
              if (h && h !== lastStep) { lastStep = h; streamOut({ step: h }); }
            } : undefined));
          };
          let lastStep = '';
          // The app's answer, once the player is reading it, isn't cut off at the time limit: up to 30 s more to finish
          // (the app waits 100 s in all). Before its first words, the limit is as it was.
          let writingAttempt = 0;
          const answerWait = (p: Promise<any>, ms: number, label: string) => (appStream ? limitUnlessWriting(p, ms, 30000, () => writingAttempt === attempt, label) : withTimeout(p, ms, label));
          // Pro: no longer than this, then the Flash fallback below answers. It took 50-53 s through the server in the test: 60 s, with the
          // desktop versions already out stopping at 75 s (raise this once they wait 100 s).
          const proWait = Math.max(routingCfg.proTimeoutMs, 60000);
          const retryRoom = () => Math.min(usePro ? proWait : 30000, 90000 - (Date.now() - startedAt));
          // The website's questions are often broad ("what can I miss here?"), and a long answer takes about 25 s: stopping
          // there pays for the attempt and gets a thinner answer from the fallback, so they get longer.
          // Shown as it's written, a long answer isn't given up on while the player is reading it.
          // The app's Fast: 20 s at most in the test, 30 s before the fallback.
          const flashWait = site?.stream ? 75000 : site ? 45000 : 30000;
          if (evalCapture) {
            const fs = await import('node:fs');
            fs.appendFileSync(String(process.env.QC_EVAL_CAPTURE), JSON.stringify({ id: req.body.evalId, model: answerModel, contents: contentsPayload, systemInstruction: firstSystem, retrySystem: systemInstruction, withSearch: !!searchTools, searchMode, requireEvidence, factsUsed, temperature: 0.7, qtype }) + String.fromCharCode(10));
            return res.json({ text: 'captured', modelUsed: 'eval' });
          }
          if (requireEvidence) streamOut?.({ searching: true });
          let response = await answerWait(answerCall(firstSystem, searchTools), usePro ? proWait : flashWait, usePro ? 'Pro query' : 'Flash query') as any;
          // (Talk replies are logged as talk, apart from Fast answers: Dec 1 2026.)
          logUsage(usePro ? `chat-pro:${qtype}` : chatMode ? (talkLooks ? 'talk-screen' : 'talk') : 'chat', modelOf(response), response);
          if (requireEvidence) {
            const firstDraft = response;
            response = await checkDraft(firstDraft, async () => {
              searchesUsed += countSearches(firstDraft);
              recordPendingSearches(); // Charge the discarded search against the allowance before trying again.
              if (await stopped() || retryRoom() < 12000 || !(await canSearchNow())) return null;
              searchAsked = true;
              streamOut?.({ searching: true });
              try {
                const next = await withTimeout(answerCall(`${systemInstruction}\n\n${RETRY_EVIDENCE}`, true), retryRoom(), 'Verify progression');
                logUsage(usePro ? 'chat-pro-searched' : 'chat-searched', modelOf(next), next);
                if (!hasEvidence(next)) searchesUsed += countSearches(next);
                return next;
              } catch { return null; }
            });
            if (!response) return unverified();
          }
          // The website and conversational mode retain their existing retry policy.
          if (!requireEvidence && searchMode === 'force' && searchTools && !usePro && countSearches(response) === 0) {
            const first = response;
            try {
              response = await withTimeout(answerCall(`${systemInstruction}\n\n${FORCE_AGAIN}`, true), flashWait, 'New release, searching') as any;
              logUsage(usePro ? 'chat-pro-searched' : 'chat-searched', modelOf(response), response);
              if (!String(response?.text || '').trim()) response = first;
            } catch {
              response = first;
            }
          }
          if (searchMode === 'ask' && asksForSearch(response?.text || '')) {
            // The model needs a search for this one: the same question again, with search when it's allowed.
            searchAsked = true;
            streamOut?.({ searching: true });
            response = await answerWait(answerCall(systemInstruction, searchOk), usePro ? (searchOk ? Math.max(routingCfg.proTimeoutMs, 45000) : routingCfg.proTimeoutMs) : flashWait, 'Answer after asking to search') as any;
            logUsage(usePro ? 'chat-pro-searched' : 'chat-searched', modelOf(response), response);
          }
          // A player never gets a blank answer: nothing readable (the model tried a search it wasn't given, or only
          // asked for one) is asked once more, with search when it's allowed.
          if (!requireEvidence && isBlankAnswer(response?.text || '')) {
            const blank = response;
            console.log(`[chat-blank] ${response?.candidates?.[0]?.finishReason || 'empty'}: retrying${searchOk ? ' with search' : ''}`);
            try {
              response = await withTimeout(answerCall(`${systemInstruction}\n\n${NOT_BLANK}`, searchOk), usePro ? Math.max(routingCfg.proTimeoutMs, 45000) : flashWait, 'Answer after a blank one') as any;
              logUsage(usePro ? 'chat-pro-blank' : 'chat-blank', modelOf(response), response);
              if (isBlankAnswer(response?.text || '')) response = blank;
            } catch {
              response = blank;
            }
          }
          searchesUsed += countSearches(response);
          // (A local test's answers aren't counted in /stats.)
          if (factsUsed && typeof req.body.evalTalkFacts !== 'boolean') void tallyFacts(searchAsked || countSearches(response) > 0).catch(() => {});
          searchSourcesSeen = searchSources(response); groundingLinksSeen = groundingLinks(response);
          groundedSeen = groundedText(response);
          responseText = response.text || '';

          if (!isBlankAnswer(responseText)) {
            if(!await charge(usePro))return stoppedAnswer();
          } else {
            // Still nothing after the retry: thrown to the Flash fallback below, which answers instead.
            console.log('Answer returned empty text twice. Not deducting a question; trying the fallback.');
            throw new Error('blank answer');
          }
        }
        await saveBalances();
      } catch (primaryErr: any) {
        console.log('Primary query issue or timeout, attempting fallback. Reason:', primaryErr?.message);
        if (/timed out/i.test(String(primaryErr?.message))) abandoned++;
        attempt++;
        streamOut?.({ reset: true });

        // The question model failed outright (an error, not too slow: then Flash below, so nobody waits twice): config/
        // chatRouting proFallback answers it with the whole conversation, as a question (owner, Nov 22 2026: 3.1 Pro).
        let proFallbackDone = false;
        const pf = routingCfg.proFallback || '';
        // (No fallback for an app that has stopped waiting: nobody would get it.)
        const nobodyWaiting = await stopped();
        if(nobodyWaiting)return stoppedAnswer();
        if (requireEvidence && (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(String(primaryErr?.message || '')) || !(await canSearchNow()))) return unverified();
        if (usePro && pf && pf !== (routingCfg.geminiPro || PRO_CHAT_MODEL) && !/timed out/i.test(String(primaryErr?.message))) {
          try {
            const pr: any = await withTimeout(ai.models.generateContent({
              model: pf,
              contents: contentsPayload,
              config: {
                systemInstruction,
                ...(searchOk && !/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(String(primaryErr?.message || '')) ? { tools: [{ googleSearch: {} }] } : {}),
                safetySettings: [
                  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE }
                ],
                temperature: 0.7,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            }), 30000, 'Pro fallback query');
            logUsage('chat-pro-fallback', pf, pr);
            searchesUsed += countSearches(pr);
            if (requireEvidence && !hasEvidence(pr)) return unverified();
            if (!isBlankAnswer(pr?.text || '')) {
              searchSourcesSeen = searchSources(pr); groundingLinksSeen = groundingLinks(pr);
              groundedSeen = groundedText(pr);
              responseText = pr.text || '';
              modelUsed = `${nameOf(pf)} (Fallback)`;
              if(!await charge(true))return stoppedAnswer();
              await saveBalances();
              proFallbackDone = true;
            }
          } catch (e: any) {
            console.log('[chat] Pro fallback failed, Flash answers:', String(e?.message || e).slice(0, 160));
          }
        }

        if (!proFallbackDone && await stopped()) return stoppedAnswer();
        if (!proFallbackDone) try {
          // Fallback retry
          const retryPromise = ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: [{ parts: chatMode ? [...currentParts, { text: CHAT_RULE }] : currentParts }],
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              // Google's daily search limit (or any quota) refused the first try: answer without search.
              ...(searchOk && !/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(String(primaryErr?.message || '')) ? { tools: [{ googleSearch: {} }] } : {}),
              safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE }
              ],
            }
          });
          const retryResponse = await withTimeout(retryPromise, 25000, 'Flash Fallback query') as any;
          logUsage('chat-fallback', 'gemini-3.8-flash', retryResponse);
          searchesUsed += countSearches(retryResponse);
          if (requireEvidence && !hasEvidence(retryResponse)) return unverified();
          searchSourcesSeen = searchSources(retryResponse); groundingLinksSeen = groundingLinks(retryResponse);
          groundedSeen = groundedText(retryResponse);
          responseText = retryResponse.text || '';
          modelUsed = 'Gemini 3.8 Flash (Fallback)';

          // Blank here too: on to the emergency model (never a blank answer, never a charge for one).
          if (isBlankAnswer(responseText)) throw new Error('blank fallback answer');
          
          if(!await charge(false))return stoppedAnswer();
          await saveBalances();
        } catch (fallbackErr: any) {
          if (await stopped()) return stoppedAnswer();
          if (requireEvidence) return unverified(); // The emergency model has no search tool.
          console.log('Gemini 3.8 Flash fallback failed, attempting emergency fallback to Flash Lite. Reason:', fallbackErr?.message);
          
          try {
            const emergencyPromise = ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: [{ parts: chatMode ? [...currentParts, { text: CHAT_RULE }] : currentParts }],
              config: {
                systemInstruction,
              safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE }
              ],
            }
            });
            const emergencyResponse = await withTimeout(emergencyPromise, 15000, 'Flash Lite Emergency query') as any;
            logUsage('chat-emergency', 'gemini-3.1-flash-lite', emergencyResponse);
            responseText = emergencyResponse.text || '';
            modelUsed = 'Gemini 3.1 Flash Lite (Emergency Fallback)';
            if (isBlankAnswer(responseText)) throw new Error('blank emergency answer');
            
            if(!await charge(false))return stoppedAnswer();
            await saveBalances();
          } catch (emergencyErr: any) {
            console.log('Emergency fallback to Flash Lite also failed:', emergencyErr?.message);
            
            if (primaryErr?.message?.includes('ACCESS_TOKEN_TYPE_UNSUPPORTED') || primaryErr?.message?.includes('API_KEY_INVALID') || primaryErr?.message?.includes('UNAUTHENTICATED')) {
              responseText = 'Error: Invalid Gemini API Key or the Generative Language API is not enabled in your Google Cloud Project. Please verify your API Key in the settings.';
            } else {
              responseText = 'The Compendium is currently overwhelmed by magical interference (high demand). Please try again in a moment.';
            }
            modelUsed = 'Offline / Unavailable';
          }
        }
      }

      if (!site && !chargedBucket) return unverified();
      if (isBlankAnswer(responseText)) {
        responseText = 'The Compendium received a blank response from the AI. Please try again.';
      }

      const spotResult=parseSpot(responseText,spotLimit);
      const pointRequested=!!spotLimit && wantsPoint(question, req.body.quick);
      responseText = stripSearchAsk(stripSearchCitations(spotResult.text));

      // Free players' screenshot questions (when switched on): a Pro step places the markers on the Flash answer.
      // Slow or failed, or no Pro requests left: the answer keeps its own markers.
      let markersBy = '';
      if (routingCfg.freeProMarkers && !isPremium && wantMarkers && imageBase64 && !usePro && /<qc-points>/i.test(responseText) && (await takePlayerPro(routingCfg))) {
        try {
          const shown = responseText.replace(/<qc-points>[\s\S]*?<\/qc-points>/gi, '').slice(0, 6000);
          const markerCall = ai.models.generateContent({
            model: PRO_CHAT_MODEL,
            contents: [{ role: 'user', parts: [...currentParts.filter((p: any) => p.inlineData), { text: `${promptText}\n\n[THE ANSWER ALREADY GIVEN]\n${shown}\n\n[TASK] Reply with only the <qc-points> block for this answer and this screenshot, following the marker rules exactly: point at what the answer tells the player to look at, and only at things you can actually see.` }] }],
            config: { systemInstruction, temperature: 0.2, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          });
          const mr: any = await withTimeout(markerCall, Math.min(20000, routingCfg.proTimeoutMs), 'Pro marker step');
          logUsage('chat-pro-markers', PRO_CHAT_MODEL, mr);
          const block = String(mr?.text || '').match(/<qc-points>[\s\S]*?<\/qc-points>/i);
          if (block) {
            responseText = `${responseText.replace(/(?:```[a-z]*\s*)?<qc-points>[\s\S]*?<\/qc-points>(?:\s*```)?/gi, '')}\n${block[0]}`;
            markersBy = 'Gemini 3.1 Pro';
          }
        } catch (e: any) {
          console.log('[chat] Pro marker step skipped:', e?.message);
        }
      }
      // A light answer that left out where the player is or its quest-log steps (owner, Dec 13 2026: light first was rolled
      // back on Nov 24 for "doing a poorer job filling out the quest log"; in the Dec 13 test 2 of 12 light answers had no
      // steps): a short Flash step writes just the missing lines, from the same conversation, rules and answer. Only when
      // they're missing (it ran on every answer in the test and guessed a place wrong once where the answer had none).
      if (lookup && !chatMode && !site && routingCfg.lightFill !== false && !/Fallback|Offline/i.test(modelUsed)) {
        const rules = `${systemInstruction}\n${perQuestionText || ''}`;
        const needSteps = rules.includes('[QUEST LOG STEPS]') && !/<qc-steps>/i.test(responseText);
        const needPlace = rules.includes('<qc-place>') && !/<qc-place>/i.test(responseText);
        if (needSteps || needPlace) {
          try {
            const shown = responseText.replace(/<qc-([a-z]+)>[\s\S]*?<\/qc-\1>/gi, '').replace(/<qc-[a-z]+\s*\/>/gi, '').trim().slice(0, 8000);
            const want = [needPlace && 'the <qc-place> line (where the player is, from the screenshot, what they said and what you were told)', needSteps && 'the <qc-steps> line (the quest-log steps for this answer)'].filter(Boolean);
            const fillCall = ai.models.generateContent({
              model: MAIN_MODEL,
              contents: [...contentsPayload, { role: 'model', parts: [{ text: shown }] }, { role: 'user', parts: [{ text: `The answer above has already been written and sent to the player; don't rewrite it. Reply with only ${want.join(' and ')}, following the rules above, and nothing else.` }] }],
              config: { systemInstruction, temperature: 0.2, maxOutputTokens: 1500, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            });
            const fr: any = await withTimeout(fillCall, 8000, 'Light answer fill');
            logUsage('light-fill', MAIN_MODEL, fr);
            const out = String(fr?.text || '');
            const lines = [needPlace && out.match(/<qc-place>[\s\S]*?<\/qc-place>/i)?.[0], needSteps && out.match(/<qc-steps>[\s\S]*?<\/qc-steps>/i)?.[0]].filter(Boolean);
            if (lines.length) responseText = `${responseText}\n${lines.join('\n')}`;
            console.log(`[light-fill] ${needPlace ? 'place ' : ''}${needSteps ? 'steps ' : ''}asked, ${lines.length} filled`);
          } catch (e: any) {
            console.log('[light-fill] skipped:', e?.message);
          }
        }
      }
      // The guide entries the answer used (a checked or flagship page's tags).
      const guideParsed = extractGuideRefs(responseText, guideTags);
      responseText = guideParsed.text;

      // On-screen pointers: pull the <qc-points> block out of the answer.
      // A fight on screen (the model's <qc-combat/>): enemy and tactical markers are never dropped as low-value.
      const combatParsed = extractCombat(responseText);
      responseText = combatParsed.text;
      if (combatParsed.combat && qtype === 'general') qtype = 'fight';
      const { text: answerText, points, nearby } = extractScreenPoints(responseText, Boolean(imageBase64), combatParsed.combat,
        guidePage && guideMarkable.length ? { key: guidePage.key, slug: guidePage.slug, ids: new Set(guideMarkable.map((e) => e.id)) } : null);
      responseText = answerText;
      // The quest-log title for the on-screen objectives tracker (any in-game answer, markers or not).
      const titleParsed = extractTitle(responseText);
      responseText = titleParsed.text;
      const title = titleParsed.title;
      // The quest log's steps (1-4 takeaways), always removed from the text.
      const stepsParsed = extractSteps(responseText, { combat: combatParsed.combat });
      responseText = stepsParsed.text;
      // Steps of the player's objective the question says are done (always removed from the text).
      const tickedParsed = extractTicked(responseText, objective);
      responseText = tickedParsed.text;
      // Steps the screenshot shows finished (Nov 20 2026): the app offers to move on (always removed from the text).
      const looksParsed = extractLooksDone(responseText, objective);
      responseText = looksParsed.text;
      const looksDone = looksParsed.done.filter((i) => !tickedParsed.done.includes(i));
      // Where the AI thinks the player is: pull the <qc-place> line out of the answer.
      const placeParsed = extractPlace(responseText);
      responseText = placeParsed.text;
      // A story point can't be "sure" from a single screenshot with no conversation and nothing the player confirmed:
      // the same place is often visited several times. Force the question so the player can confirm with one tap.
      if (placeParsed.place?.story && placeParsed.place.storySure && !story?.confirmed && history.length === 0) {
        placeParsed.place.storySure = false;
      }
      // The answer's place is one guide area; a place name it read on screen (seenText) that names a guide area counts
      // like the read before the answer (when that one found nothing).
      if (placeParsed.place && guideAreas.length) placeParsed.place.name = singleArea(placeParsed.place.name, guideAreas);
      if (!placeRead && guideFull?.areas?.length && placeParsed.place?.seenText) {
        const area = areaForSeenText(placeParsed.place.seenText, guideFull);
        if (area) placeRead = { area, seenText: placeParsed.place.seenText, story: storyPhrase(placeParsed.place.story || '') };
      }
      if (placeRead && placeParsed.place) placeParsed.place = { ...placeParsed.place, name: placeRead.area, sure: true };
      // Something the answer says the player has finished (progress memory).
      const doneParsed = extractDone(responseText);
      responseText = doneParsed.text;
      // Facts the AI confirmed with a search: remember them for this game. Count the searches this question ran.
      const factsParsed = extractFacts(responseText);
      responseText = factsParsed.text;
      // Corrections to the guide notes (after the player pushed back, or on something asked directly): saved as
      // candidates to be verified (corrections.ts), never applied from one player.
      const correctionsParsed = extractCorrections(responseText);
      responseText = correctionsParsed.text;
      // Things the answer names that the guide page doesn't have: "missing" items for the nightly improver (checked
      // against sources there, as the site's ask box's are). In the background: the answer doesn't wait for it.
      const missingParsed = extractMissing(responseText);
      responseText = missingParsed.text;
      // The website's go through siteAsk.ts (its own daily limit, and a local server keeps to its test collections).
      const siteMissing = site && guidePage ? notOnPage(guidePage, missingParsed.missing) : [];
      if (!site && guidePage && missingParsed.missing.length) {
        void saveMissingFacts({ page: guidePage, missing: missingParsed.missing, uid: userId, language })
          .then((n) => { if (n) recordAnswerGame(effectiveGame?.name, userId, (req as any).user?.email, { missing: n }); });
      }
      // The answer wins over the guide (owner, Oct 31 2026): guide entries its steps advise against ("Do not open the
      // outdoor barrels and crates" against "Potion: barrel left of the stables") are hidden from the quest log, and go
      // to the nightly corrections check with the answer's advice as the claim, to be settled against sources.
      if (!combatParsed.combat && stepsParsed.steps.length) {
        stepsParsed.steps = backedPicks(stepsParsed.steps,responseText,factsBackedBySearch(factsParsed.facts,groundedSeen));
      }
      const disagree = guidePage && !site ? disagreeingEntries(guidePage.items || [], stepsParsed.steps) : [];
      const corrections = [
        ...correctionsParsed.corrections,
        ...disagree
          .filter((d) => !correctionsParsed.corrections.some((c) => c.entry === d.entry.name))
          .map((d) => ({ entry: String(d.entry.name), guide: String(d.entry.where || ''), claim: `Leave it for now: ${d.advice}`.slice(0, 300), field: 'notes' as const })),
      ];
      const correctionIds = site ? [] : await saveCorrectionCandidates({
        page: guidePage, corrections, question: String(question || ''), uid: userId, isGuest, game: String(effectiveGame?.name || ''),
      });
      // Walkthrough steps the answer corrected (owner, Nov 21 2026): their details leave this player's quest log at once
      // ("w:<step id>"), and everyone's once the correction is filed (guidesApi.ts flaggedSteps).
      const wrongSteps = guidePage && !site
        ? correctionsParsed.corrections.map((c) => matchGuideEntry(guidePage, c.entry)).filter((e) => e?.kind === 'step').map((e) => `w:${e!.id}`)
        : [];
      const conflictIds = [...disagree.map((d) => String(d.entry.id)), ...wrongSteps].slice(0, 20);
      const guideConflicts = guidePage && conflictIds.length ? { key: guidePage.key, slug: guidePage.slug, ids: conflictIds } : null;
      // A fight on screen that the area's guide page doesn't cover: a missing-fight candidate (the fight, its enemies
      // and the battle plan's steps; no conversation text). In the background: the answer doesn't wait for it.
      if (combatParsed.combat && guidePage && !site) {
        void saveMissingFight({ page: guidePage, combat: combatParsed, steps: stepsParsed.steps, uid: userId, isGuest, game: String(effectiveGame?.name || '') });
      }
      recordPendingSearches();
      if (chargedBucket && !site) recordPlayerCost({ uid: userId, premium: isPremium, guest: isGuest, dollars: costScope.dollars, searches: costScope.searches });
      // The same cost by day, for the weekly player report (free, Premium or guest).
      // (Talk replies are counted apart, with their own cost: recordTalkActivity below. Dec 1 2026.)
      if (chargedBucket && !site && !chatMode) recordDailyCost(userId, isGuest ? 'guest' : isPremium ? 'premium' : 'free', costScope.dollars, (req as any).user?.email, { searched: searchesUsed > 0, shot: !!imageBase64 });
      // A Deck answer updates the stored save record in the background, as the desktop does after each answer (about $0.001).
      if (deckSaveGame && chargedBucket && String(responseText || '').trim().length >= 40) {
        void computeSaveState({
          game: deckSaveGame, question, answer: responseText, old: deckOldState, place: place?.name || '', story: story?.text || '',
          done: doneList, guideKey, guideDone: req.body.guideDone, appId: gameAppId,
        })
          .then((st) => (st ? writeSaveState(userId, deckSaveGame, st, deckAskedAt) : false))
          .catch((e: any) => console.log('[deck save] not updated:', String(e?.message || e).slice(0, 120)));
      }
      // By game, for the Monday summary: how many answers needed a search.
      if (chargedBucket && !site && !chatMode) recordAnswerGame(effectiveGame?.name, userId, (req as any).user?.email, { question: true, searched: searchesUsed > 0 });
      // One line per answer, for the search rate per question (searchPolicy.ts).
      console.log(`[chat-search] mode=${searchMode} allowed=${searchOk} asked=${searchAsked} searches=${searchesUsed} model=${chargedBucket || '-'}${newRelease ? ' new-release' : ''} build=${modelStartedAt - startedAt}ms answer=${Date.now() - modelStartedAt}ms${site ? ' site' : ''}${chatMode ? (talkLooks ? ' talk-screen' : ' talk') : ''}${slowSteps.length ? ` steps=${slowSteps.join(',')}` : ''}`);
      // Only file a fact under a place or story point that's actually known: confirmed by the player, or settled on
      // screen. A guessed place would put facts in the wrong spot for everyone.
      // A fact only counts if its subject shows up in a part of the answer a search result actually backs up;
      // the AI can report facts from memory even when it searched for something else.
      if (!site) recordGameDemand(effectiveGame?.name, userId, language); // which games and languages players use (for the guide pipeline)
      // The guide didn't ground this answer (anonymous: game, page, question type, why), for the monthly blueprint report.
      void (async () => {
        const gk = guideKey;
        if (!gk || site) return;
        const reason = !guidePage ? 'no-page' : !guidePage.verified ? 'unchecked' : !guideParsed.used.length ? 'not-used' : null;
        if (reason) recordGroundingMiss({ uid: userId, key: gk, page: guidePage?.slug, qtype, reason });
      })();
      // Talk replies are counted as Talk, not questions (owner, Dec 1 2026: Talk statistics on /stats).
      if (!site && chatMode) recordTalkActivity(userId, isGuest, req.headers['user-agent'], String(req.headers['x-qc-app'] || ''), { voice: !!req.body.audioBase64, dollars: costScope.dollars, searched: searchesUsed > 0 }, (req as any).user?.email);
      else if (!site) recordDailyActivity(userId, isGuest, req.headers['user-agent'], String(req.headers['x-qc-app'] || ''), cleanTag(req.headers['x-qc-from'])); // daily questions, players vs guests, which app, and where the player came from
      // The confirmed place only counts while the player is still there: if this answer is about a different place,
      // the player has moved on, and facts go under the new place only if something on screen settled it.
      const factsPlace = (() => {
        const a = (place?.name || '').toLowerCase(), b = (placeParsed.place?.name || '').toLowerCase();
        const same = !b || a === b || a.startsWith(`${b},`) || b.startsWith(`${a},`);
        if (place?.confirmed && same) return place.name;
        return placeParsed.place?.sure ? placeParsed.place.name : undefined;
      })();
      const factsStory = story?.confirmed ? story.text : placeParsed.place?.storySure ? placeParsed.place.story : undefined;
      const factsSaved = site||bundle||general ? false : saveGameFacts(effectiveGame?.name, factsBackedBySearch(factsParsed.facts, groundedSeen), {
        evidence:'grounded', searched: searchesUsed > 0, place: factsPlace, story: factsStory, sources: searchSourcesSeen,
      });
      // Game pulse (gamePulse.ts, owner Dec 5 2026): the question counted for its game, day, app and place. Free, no AI;
      // players by hash only. The website's "where players get stuck" is built from it.
      if (effectiveGame?.name && responseText) {
        countForPulse({ game: effectiveGame.name, guideKey, place: factsPlace, uid: userId, talk: !!chatMode, app: site ? 'site' : String(req.headers['x-qc-app'] || ''), ua: String(req.headers['user-agent'] || '') });
      }
      // Answers grow the knowledge base (answerLearn.ts, owner Nov 22 2026): a searched answer that reported no facts
      // itself gets one cheap look at its search-backed parts, so the next player's question needn't search again.
      // The website's answers too (their searches cost the same). Off with LEARN_FROM_ANSWERS=0.
      if (!bundle && !general && process.env.LEARN_FROM_ANSWERS !== '0' && effectiveGame?.name && shouldLearn({ searched: searchesUsed, grounded: groundedSeen, reported: factsParsed.facts })) {
        const learnGame = effectiveGame.name, learnGrounded = [...groundedSeen], learnSources = [...searchSourcesSeen];
        void inSpendArea('learn-facts', () => learnFromAnswer(getGeminiClient(), { game: learnGame, grounded: learnGrounded }))
          .then((facts) => {
            const n = facts.length ? saveGameFacts(learnGame, facts, { evidence:'grounded', searched: true, place: factsPlace, story: factsStory, sources: learnSources }) : 0;
            console.log(`[learn] ${learnGame} | ${n} fact(s) saved${facts.length ? `: ${facts.map((f) => f.subject).join(', ').slice(0, 200)}` : ''}`);
          })
          .catch((e) => console.warn('[learn] failed:', String(e?.message || e).slice(0, 160)));
      }
      // Answers improve the guides (answerGuideCheck.ts, owner Dec 2 2026): a careful look after the answer, comparing it
      // with the guide page it's about (a game without a guide: only the question's topic, for starting its guide). Off
      // unless config/answerGuides mode is "shadow" or "live"; the player never waits.
      if (!general && !bundle && !site && effectiveGame?.name && chargedBucket) {
        void inSpendArea('guide-check', () => checkAnswerAgainstGuide(getGeminiClient(), {
          game: effectiveGame.name, guideKey, appId: gameAppId, page: guidePage,
          question: String(question || ''), answer: responseText, grounded: [...groundedSeen], talk: !!chatMode,
          uid: userId, isGuest, language,
          already: { missing: missingParsed.missing.map((m) => m.name), corrections: corrections.map((c) => c.entry) },
        }));
      }

      let bannerImageUrl: string | undefined;
      if (bannerImagePromise) {
        try {
          bannerImageUrl = await Promise.race([
            bannerImagePromise,
            new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), 6000))
          ]);
          if (bannerImageUrl) {
            logDebug(`[API Chat] Successfully generated banner image (length: ${bannerImageUrl.length})`);
          } else {
            logDebug(`[API Chat] Banner image did not complete within race timeout.`);
          }
        } catch (e) {
          console.warn('Failed to await banner image:', e);
        }
      }

      // Reliable game art fallback: if custom AI image generation timed out or failed, use the game's official widescreen hero banner
      if (!bannerImageUrl && req.body.generateBanner && process.env.ENABLE_BANNERS === 'true') {
        if (effectiveGame?.appId) {
          bannerImageUrl = `https://cdn.akamai.steamstatic.com/steam/apps/${effectiveGame.appId}/library_hero.jpg`;
        }
      }

      // A Talk reply as plain talk (chatMode.ts): what the player said (spoken questions) taken out, and whatever
      // formatting the model still wrote.
      let chatHeard = '';
      let chatDeeper = '';
      let chatHere = '';
      if (chatMode) {
        const h = extractHeard(responseText);
        chatHeard = h.heard;
        // Where the player said they are (<qc-here>, Dec 4 2026): the app makes it the game's place, confirmed.
        chatHere = extractHere(h.text);
        // Asked to go deeper (said out loud or typed): the question for the full answer, which the app asks in Ask.
        chatDeeper = req.body.deeperOk === true ? extractDeeper(h.text) : '';
        responseText = chatPlain(h.text);
      }
      logDebug(`[API Chat] Sending response for uid: ${(req as any).user?.uid}, modelUsed: ${modelUsed}`);
      // An older Steam Deck plugin (below config/deck.minPluginVersion): a short update note once a day (deckNotice.ts).
      const deckNote = site ? '' : await deckUpdateNote(req.headers['user-agent'], String(userId || ''), !!isGuest, language).catch(() => '');
      // The player's area is sure (read on screen, confirmed, or settled by the answer) and has no "Worth getting here"
      // yet: a ticket the app redeems to fill it (worthOnDemand.ts; any game, guide or not).
      // As the facts above: a confirmed place counts only while this answer agrees the player is still there.
      const sureArea = placeRead?.area || (() => {
        const a = (place?.name || '').toLowerCase(), b = (placeParsed.place?.name || '').toLowerCase();
        const same = !b || a === b || a.startsWith(`${b},`) || b.startsWith(`${a},`);
        if (place?.confirmed && same) return place.name;
        return placeParsed.place?.sure ? placeParsed.place.name : '';
      })();
      const sureRef = !general && !(bundle&&!guideKey) && !site && sureArea && effectiveGame?.name ? await worthAreaRef(String(effectiveGame.name), sureArea, gameAppId || undefined, guideKey || null).catch(() => null) : null;
      const worth = sureRef ? await worthTicket(sureRef, String((req as any).user?.uid || userId || '')).catch(() => null) : null;
      // An answer about what's worth getting here, that searched: the items its search backs join the area's list.
      if (sureRef && searchesUsed > 0 && ASKS_WHATS_WORTH.test(String(question || ''))) {
        void topUpFromAnswer(sureRef, factsBackedBySearch(factsParsed.facts, groundedSeen), searchSourcesSeen).catch((e) => console.warn('[worth] top-up failed:', e?.message));
      }
      // Sources under the answer (owner, Nov 16 2026): the pages it read, else the wiki pages of what it used or of the
      // place (sourceLinks.ts), never our own guide. Free; a few seconds at most.
      const sourceLinks = site ? [] : await answerSourceLinks({
        read: groundingLinksSeen,
        game: String(effectiveGame?.name || ''),
        gameKey: guideKey || undefined,
        names: guideParsed.used.map((r: any) => String(r?.name || '')).filter(Boolean),
        area: sureArea && (qtype === 'location' || qtype === 'missable' || ASKS_WHATS_WORTH.test(String(question || ''))) ? sureArea : undefined,
      }).catch(() => []);
      // Only real searched answers can trigger one supplementary check.
      // No chat, screenshot, account data or new search reaches the checker.
      if(!site && !evalCapture && !chatMode && !combatParsed.combat && searchesUsed>0 &&
          effectiveGame?.name && groundingLinksSeen.length && sourceLinks.length) {
        const item=groundedItem(stepsParsed.steps,groundedSeen);
        if(item)void inSpendArea('item-image-check',()=>requestCost.run({dollars:0,searches:0},()=>
          checkMissingPicture(String(effectiveGame.name),gameAppId,item,sourceLinks,getHelperClient)))
          .catch(()=>console.warn('[item-image-check] skipped or unavailable'));
      }
      return res.json({
        ...(worth ? { worth } : {}),
        ...(sourceLinks.length ? { sourceLinks } : {}),
        text: responseText.trim() + (deckNote ? `

*${deckNote}*` : ''),
        modelUsed,
        bannerImageUrl,
        ...(pointRequested ? {pointRequested:true} : {}),
        ...(spotResult.precision && !combatParsed.combat ? {precision:spotResult.precision} :
           spotResult.precision && spotResult.precision.targets.length===1 ? {precision:{...spotResult.precision,still:false}} : {}),
        ...(points.length ? { points } : {}),
        ...(title ? { title } : {}),
        // The question is about what the player is doing right now (or isn't): the app sets the answer as Now, with Undo.
        ...(general ? {nowGoal:false} : titleParsed.now !== undefined ? { nowGoal: titleParsed.now } : {}),
        ...(stepsParsed.steps.length ? { steps: stepsParsed.steps } : {}),
        ...(tickedParsed.done.length ? { objectiveDone: tickedParsed.done } : {}),
        ...(looksDone.length ? { objectiveLooksDone: looksDone } : {}),
        ...(combatParsed.combat ? { combat: true } : {}),
        // A screenshot with no fight on it: a fight the player was in is over (the app clears its combat markers and plan).
        ...(imageBase64 && !combatParsed.combat ? { noFight: true } : {}),
        ...(nearby.length ? { nearby } : {}),
        ...(!general && placeParsed.place ? { place: placeParsed.place } : {}),
        // A place read on screen (a guide area): the app confirms it as where the player is.
        ...(placeRead ? { placeRead: { area: placeRead.area, seenText: placeRead.seenText, ...(placeRead.story ? { story: placeRead.story } : {}) } } : {}),
        // Finished content the answer reported, and the fight a combat answer was about (progress memory).
        ...(!general && doneParsed.done.length ? { done: doneParsed.done } : {}),
        // Choices and key items the answer noted (playthrough memory; only when the app has it on).
        ...(req.body.playthrough && doneParsed.remember.length ? { remember: doneParsed.remember } : {}),
        ...(combatParsed.combat && combatParsed.fight ? { fight: combatParsed.fight } : {}),
        ...(factsSaved ? { factsSaved } : {}),
        ...(correctionIds.length ? { correctionIds } : {}),
        // Guide entries the answer advises against: the quest log hides them (owner, Oct 31 2026).
        ...(guideConflicts ? { guideConflicts } : {}),
        // The kind of question (for the player's feedback and the Quality numbers), the guide entries the answer used,
        // and who placed the markers when that wasn't the answer's model.
        qtype,
        // A Talk reply (chatMode.ts): the app shows Go deeper under it, and the player's spoken words as their message.
        // One question tab: the spoken question as written out, and small talk's quick reply marked as such (not counted).
        ...(voiceHeard && !chatHeard ? { heard: voiceHeard } : {}),
        ...(smallTalkKind ? { smallTalk: smallTalkKind } : {}),
        ...(chatMode ? { chat: true, talkLeft: talkBal ? talkBal.left : 0, ...(chatHeard ? { heard: chatHeard } : {}), ...(chatDeeper ? { deeper: chatDeeper } : {}), ...(chatHere ? { told: chatHere } : {}) } : {}),
        ...(guideParsed.used.length ? { guideRefs: guideParsed.used } : {}),
        ...(markersBy && points.length ? { markersBy } : {}),
        // Which model's question the answer used ("pro" or "fast"), and whether that wasn't the one the player picked
        // (it was used up: the app switches its toggle and says so).
        ...(chargedBucket ? { answeredWith: chargedBucket === 'pro' ? 'pro' : 'fast', ...(chargedBucket !== wanted ? { switched: true } : {}) } : {}),
        ...(overCap ? { monthCap: true } : {}),
        searched: searchesUsed > 0,
        ...(!process.env.K_SERVICE && req.body.evalTalkSearch ? { eval: { dollars: costScope.dollars, searches: searchesUsed, asked: searchAsked, mode: searchMode, answerMs: Date.now() - modelStartedAt } } : {}),
        ...(site ? { site: { answered: !!chargedBucket, dollars: costScope.dollars + abandoned * SITE_ABANDONED_DOLLARS, searches: searchesUsed, missing: siteMissing, page: guidePage ? { key: guidePage.key, slug: guidePage.slug, name: guidePage.name } : null } } : {}),
        // A guest who just used their last question today: the apps show the sign-in card under this answer.
        ...(isGuest && chargedBucket && !(Number(userData.proQueriesAvailable) > 0) && !(Number(userData.flashQueriesAvailable) > 0) ? { signInNudge: true } : {}),
        userData: {
          isPremium: userData.isPremium === true,
          isGuest,
          ...(await quotaView(userData, userData.isPremium === true, tz, isGuest, free.limited)),
        }
      });

    } catch (err: any) {
      logDebug(`[API Chat] Catastrophic error: ${err?.message}`);
      console.error('API /api/chat error:', err);
      return res.status(500).json({
        error: err?.message || 'Failed to generate response.'
      });
    }
  };
  /**
   * An answer shown as it's written (the website's way, answerStream.ts): lines of JSON, "text" pieces ({add} or
   * {replace}), "reset" when an attempt starts over, "searching", and last "done" with the status and the same body as
   * without streaming. Talk replies (chatMode.ts) since Nov 30 2026, Ask answers since Dec 1 2026 (only the readable
   * text streams: markers, steps and the rest come with "done"). Only when the app asks to stream; older versions
   * don't, and are answered as before.
   */
  const chatRoute = (req: express.Request, res: express.Response) => {
    // Whether the app has stopped waiting (answerStream.ts watchClient; audit A4): then nothing is charged.
    (req as any).clientGone ??= watchClient(res);
    if (req.body?.stream !== true) return chatHandler(req, res);
    const asked = wantsChat(req.body, false);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.flushHeaders();
    let shown = '', ended = false, heard = '', talk = asked;
    const line = (o: object) => { if (!ended) res.write(`${JSON.stringify(o)}\n`); };
    (req as any).appStream = (e: { raw?: string; reset?: boolean; searching?: boolean; step?: string; heard?: string; chat?: boolean }) => {
      // The one question tab (Dec 13 2026): small talk sent to the quick reply streams as one, and a spoken question
      // written out first shows as the player's words right away.
      if (e.chat) talk = true;
      if (e.heard && !heard) { heard = e.heard; line({ t: 'heard', text: e.heard }); }
      if (e.searching) line({ t: 'searching' });
      // What the answer is doing before it's written (a thought headline); older apps ignore lines they don't know.
      if (e.step && !shown) line({ t: 'step', text: e.step.slice(0, 120) });
      if (e.reset) { if (shown) line({ t: 'reset' }); shown = ''; }
      if (e.raw === undefined) return;
      // A spoken question: the player's words, as soon as the model has written them (before its reply).
      if (talk && !heard) {
        const h = extractHeard(e.raw).heard;
        if (h) { heard = h; line({ t: 'heard', text: h }); }
      }
      const now = talk ? chatPlain(visiblePart(e.raw)) : visiblePart(e.raw).replace(/^\s+/, '');
      const piece = nextPiece(shown, now);
      if (!piece) return;
      shown = now;
      line({ t: 'text', ...piece });
    };
    let code = 200;
    const out: any = Object.create(res);
    out.status = (c: number) => { code = c; return out; };
    out.json = (b: any) => { line({ t: 'done', status: code, ...b }); ended = true; res.end(); return out; };
    return chatHandler(req, out);
  };
  // Claim across Cloud Run instances before doing any paid work or opening the stream.
  const useFlights = !!(process.env.K_SERVICE||process.env.FIRESTORE_EMULATOR_HOST);
  app.post('/api/ask-cancel',requireAuth,async(req,res)=>{
    if(useFlights)await flights(getFirestore(),(req as any).user.uid).cancel(req.body?.askId);
    res.sendStatus(204);
  });
  app.post('/api/chat', requireAuth, async(req,res)=>{
    if(!req.body||wantsChat(req.body,false))return chatRoute(req,res);
    const gone=watchClient(res);
    (req as any).clientGone=gone;
    (req as any).askScope=scopeOf(req.body);
    const error=prepareQuestion(req.body);
    if(error)return res.status(422).json({code:'context',error});
    if(!useFlights)return chatRoute(req,res);
    // The claim only guards against paying twice for one question: when it can't be made, the question is still answered.
    const flight=await flights(getFirestore(),(req as any).user.uid).claim(req.body)
      .catch((e:any)=>{console.warn('[chat] answering without a claim:',e?.message);return undefined;});
    if(flight===undefined)return chatRoute(req,res);
    if(!flight)return res.status(409).json({code:'pending',error:labelsOf(req.body.language).pending});
    (req as any).answerFlight=flight;
    try {
      if(!gone()&&!res.destroyed)return await chatRoute(req,res);
    }finally{await flight.release().catch(()=>console.warn('[chat] pending request will expire'));}
  });

  /**
   * The game on a streaming app (streamingApps.ts; owner, Dec 3 2026): the Windows app and the Deck ask when GeForce NOW
   * or the like is running, so the game gets its own compendium, guide and achievements. The window title first (free),
   * else the screenshot (well under a cent). At most 150 screenshots a player a day.
   */
  const streamLooks = new Map<string, { day: string; n: number }>();
  app.post('/api/stream-game', requireAuth, async (req, res) => {
    const uid = String((req as any).user?.uid || '');
    const service = streamingService(req.body?.service) || 'a game streaming app';
    const fromTitle = gameFromStreamTitle(req.body?.title);
    if (fromTitle) return res.json({ game: fromTitle, from: 'title' });
    if (typeof req.body?.imageBase64 !== 'string') return res.json({ game: null });
    const day = new Date().toISOString().slice(0, 10);
    const u = streamLooks.get(uid);
    const used = u?.day === day ? u.n : 0;
    if (used >= 150) return res.json({ game: null, limited: true });
    if (streamLooks.size > 5000) streamLooks.clear();
    streamLooks.set(uid, { day, n: used + 1 });
    const game = await withTimeout(gameFromScreen(getGeminiClient(), req.body.imageBase64, service), 8000, 'Game on the stream').catch(() => null) as string | null;
    console.log(`[stream-game] ${service}: ${game || 'no game seen'}`);
    return res.json({ game, from: 'screen' });
  });

  /**
   * The pop-up's summary (owner, Nov 19 2026): what to do now, from the finished answer, shown and read aloud on the
   * card over the game (src/utils/cardSummary.ts). Its own small call, so the answer itself is never changed by it.
   * Flash, no searches, a few hundred tokens: about $0.0005. Nothing comes back when it fails (the card shows the
   * answer instead).
   */
  const cardSummaryCalls = new Map<string, number[]>();
  app.post('/api/card-summary', requireAuth, async (req, res) => {
    try {
      const answer = String(req.body?.answer || '');
      const question = String(req.body?.question || '');
      if (answer.trim().length < 40) return res.json({ summary: '' });
      // At most 30 a minute for one player (one per answer is plenty).
      const who = String((req as any).user?.uid || req.ip || 'anon');
      const now = Date.now();
      const recent = (cardSummaryCalls.get(who) || []).filter((t) => now - t < 60_000);
      if (recent.length >= 30) return res.json({ summary: '' });
      recent.push(now);
      cardSummaryCalls.set(who, recent);
      if (cardSummaryCalls.size > 5000) cardSummaryCalls.clear();
      const ai = getHelperClient();
      const r: any = await withTimeout(
        ai.models.generateContent({
          model: CARD_SUMMARY_MODEL,
          contents: [{ role: 'user', parts: [{ text: summaryInput(question, answer, req.body?.hint === true) }] }],
          // Immersive mode: the summary keeps the narrator's voice (the action stays plain and exact).
          config: { systemInstruction: CARD_SUMMARY_PROMPT + (req.body?.immersive === true ? CARD_SUMMARY_IMMERSIVE : ''), temperature: req.body?.immersive === true ? 0.5 : 0.2, maxOutputTokens: CARD_SUMMARY_MAX_TOKENS, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        }),
        12000,
        'card summary',
      );
      logUsage('card-summary', CARD_SUMMARY_MODEL, r);
      const summary = cleanSummary(r?.text || '');
      // The owner's pop-ups, logged until Dec 6 2026 (owner, Nov 22 2026: to find the summaries that miss): the question
      // and the summary only, never the answer, and nobody else's.
      const em = (req as any).user?.email;
      if (Date.now() < Date.UTC(2026, 11, 6) && isOwnerEmail(typeof em === 'string' ? em.trim().toLowerCase() : null)) {
        console.log(`[card-summary-owner] q=${JSON.stringify(question.slice(0, 300))} summary=${JSON.stringify(summary)}`);
      }
      return res.json({ summary });
    } catch (err: any) {
      console.log('card summary failed:', err?.message);
      return res.json({ summary: '' });
    }
  });

  /**
   * The save right now (owner, Nov 21 2026; src/utils/saveState.ts): after every answer, the playthrough's record of who
   * the player is, their party, the story so far and what's still open, updated from the question, the answer, the
   * screenshot and the guide's steps for this place. Its own small call, so the answer is never changed by it. Flash,
   * no searches: well under $0.001. Nothing comes back when it fails (the old record stays).
   */
  const saveStateCalls = new Map<string, number[]>();
  app.post('/api/save-state', requireAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const answer = String(b.answer || '');
      const game = String(b.game || '').slice(0, 160);
      if (!game || answer.trim().length < 40) return res.json({ state: null });
      const who = String((req as any).user?.uid || req.ip || 'anon');
      const now = Date.now();
      const recent = (saveStateCalls.get(who) || []).filter((t) => now - t < 60_000);
      if (recent.length >= 20) return res.json({ state: null });
      recent.push(now);
      saveStateCalls.set(who, recent);
      if (saveStateCalls.size > 5000) saveStateCalls.clear();
      return res.json({ state: await computeSaveState({ ...b, game, answer }) });
    } catch (err: any) {
      console.log('save state failed:', err?.message);
      return res.json({ state: null });
    }
  });

  /**
   * The Deck's questions on the account (owner, Dec 1 2026: "The web app, decky app and Desktop app still are not
   * syncing playthroughs with each other"). The desktop app and the web app write users/{uid}.tabs themselves; the Deck
   * plugin can't, so it saves each answer here (into that game's space, merged the same way: src/utils/accountTurns.ts)
   * and reads the game's latest questions from any device. Signed in only; no AI, nothing paid.
   */
  const accountCalls = new Map<string, number[]>();
  const accountUid = (req: express.Request, res: express.Response): string | null => {
    const u = (req as any).user;
    if (!u?.uid || u.isGuest || String(u.uid).startsWith('guest_')) { res.status(403).json({ error: 'Sign in to keep questions on your account.' }); return null; }
    const now = Date.now();
    const recent = (accountCalls.get(u.uid) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 60) { res.status(429).json({ error: 'Too many requests.' }); return null; }
    recent.push(now);
    accountCalls.set(u.uid, recent);
    if (accountCalls.size > 5000) accountCalls.clear();
    return String(u.uid);
  };
  const accountGame = (g: any) => {
    const name = String(g?.name || '').trim().slice(0, 200);
    const appId = Number(g?.appId) || 0;
    return name ? { name, appId: appId > 0 && appId < 4_000_000_000 ? appId : 0 } : null;
  };

  app.post('/api/account/companion', requireAuth, async (req,res)=>{
    const uid=accountUid(req,res);
    if(!uid)return;
    const game=accountGame(req.body?.game),edit=req.body?.edit;
    if(!game||edit!==undefined&&!validChange(edit))return res.sendStatus(400);
    const db=getFirestore(),ref=db.collection('users').doc(uid);
    try{
      if(edit){
        const ok=await db.runTransaction(async tx=>{
          const snap=await tx.get(ref);
          const result=companionEdit(snap.data()||{},game,edit);
          if(!result)return false;
          if(result.changed)tx.update(ref,'tabs',result.tabs,'updatedAt',Date.now(),new FieldPath('settings','gameDone',result.key),result.memory);
          return true;
        });
        return res.status(ok?200:409).json({ok});
      }
      const snap=await ref.get(), stamp=snap.updateTime?.toMillis();
      if(stamp&&stamp===req.body.since)return res.json({ok:true,unchanged:true});
      return res.json({...companionRead(snap.data()||{},game),stamp});
    }catch{return res.status(503).json({ok:false})}
  });

  app.post('/api/account/turn', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    try {
      const b = req.body || {};
      const game = accountGame(b.game);
      const t = b.turn || {};
      const id = String(t.id || '').replace(/[^\w-]/g, '').slice(0, 60);
      const q = String(t.q || '').trim().slice(0, 2000);
      const answer = String(t.answer || '').trim().slice(0, 20000);
      if (!game || !id || !answer || (!q && !t.voice)) return res.status(400).json({ error: 'Missing the game, question or answer.' });
      const at = Math.min(Number(t.at) || Date.now(), Date.now() + 60_000);
      const sources = (Array.isArray(t.sources) ? t.sources : []).filter((l: any) => l && /^https:\/\//.test(String(l.url || '')) && l.title)
        .slice(0, 3).map((l: any) => ({ url: String(l.url).slice(0, 500), title: String(l.title).slice(0, 120), site: String(l.site || '').slice(0, 40) }));
      const steps = (Array.isArray(t.steps) ? t.steps : []).filter((s: any) => s && ['step', 'choice', 'warning'].includes(s.kind) && String(s.text || '').trim()).slice(0, 8)
        .map((s: any) => {
          const step = { kind: s.kind, text: String(s.text).slice(0, 400), label: s.label ? String(s.label).slice(0, 120) : undefined,
            where: s.where ? String(s.where).slice(0, 200) : undefined, detail: s.detail ? String(s.detail).slice(0, 600) : undefined };
          return removeUndefinedFields({ ...step, pick: t.combat ? undefined : accountPick(step, s.pick, answer) });
        });
      const placeName = String(b.place?.name || '').trim().slice(0, 80);
      const place = placeName ? { name: placeName, ...(b.place?.story ? { story: String(b.place.story).slice(0, 120) } : {}) } : null;
      const ref = getFirestore().collection('users').doc(uid);
      const tabId = await getFirestore().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data: any = snap.exists ? snap.data() : {};
        const now = Date.now();
        // Asked before the player deleted this playthrough (a Deck that was offline): not brought back.
        if (at <= erasedAt(data.erasedGames, game)) return '';
        const r = withTurn({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }, game,
          { id, q, voice: !!t.voice, at, answer, sources }, place, now,
          { prefix: 'd', model: String(t.model || '').slice(0, 60) || 'Steam Deck', title: String(t.title || '').slice(0, 60) || undefined, steps, combat: !!t.combat });
        if(t.companionNow===true && steps.some((s:any)=>s.kind!=='warning')){
          const target=r.tabs.find(x=>x.id===r.id);
          const prior=data.tabs?.find((x:any)=>x.id===r.id);
          if(target && target.messages.some(x=>x.id==='d'+id+'-a') && !prior?.messages?.some((x:any)=>x.id==='d'+id+'-a')
              && !(prior?.lastActive>at) && !target.messages.some(m=>m.timestamp>at+1))
            target.questLog={...target.questLog,now:'d'+id+'-a'};
        }
        if (r.changed) tx.set(ref, removeUndefinedFields({ tabs: sanitizeTabsForCloud(r.tabs), deletedTabs: r.deleted, updatedAt: now }), { mergeFields: ['tabs', 'deletedTabs', 'updatedAt'] });
        return r.id;
      });
      return res.json({ ok: true, tab: tabId });
    } catch (err: any) {
      console.log('[account] turn not saved:', err?.message);
      return res.status(500).json({ error: 'Not saved to your account.' });
    }
  });

  /** The Deck's Talk on the account (owner, Dec 1 2026, Deck Talk-first): messages added to the game's Talk, by id. */
  app.post('/api/account/talk', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    try {
      const game = accountGame(req.body?.game);
      const add = (Array.isArray(req.body?.messages) ? req.body.messages : []).slice(0, 10)
        .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && String(m.text || '').trim() && /^[\w-]{3,60}$/.test(String(m.id || '')))
        .map((m: any) => ({ id: String(m.id), role: m.role, text: String(m.text).slice(0, 4000), timestamp: Math.min(Number(m.timestamp) || Date.now(), Date.now() + 60_000) }));
      if (!game || !add.length) return res.status(400).json({ error: 'Missing the game or the messages.' });
      const ref = getFirestore().collection('users').doc(uid);
      await getFirestore().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data: any = snap.exists ? snap.data() : {};
        const now = Date.now();
        const gone = erasedAt(data.erasedGames, game);
        const fresh = add.filter((m: any) => m.timestamp > gone);
        if (!fresh.length) return;
        const r = withTalk({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }, game, fresh as any, [], now);
        if (r.changed) tx.set(ref, removeUndefinedFields({ tabs: sanitizeTabsForCloud(r.tabs), deletedTabs: r.deleted, updatedAt: now }), { mergeFields: ['tabs', 'deletedTabs', 'updatedAt'] });
      });
      return res.json({ ok: true });
    } catch (err: any) {
      console.log('[account] talk not saved:', err?.message);
      return res.status(500).json({ error: 'Not saved to your account.' });
    }
  });

  app.post('/api/account/turns', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    try {
      const game = accountGame(req.body?.game);
      if (!game) return res.status(400).json({ error: 'Missing the game.' });
      const snap = await getFirestore().collection('users').doc(uid).get();
      const data: any = snap.exists ? snap.data() : {};
      const tab = tabFor(liveTabs({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }), game);
      const max = Math.max(1, Math.min(40, Number(req.body?.max) || 20));
      // erasedAt: when the player deleted this playthrough (on any device); a Deck drops what it still has from before.
      return res.json({ ok: true, turns: sharedTurns(tab, max), talk: sharedTalk(tab, max), place: tab?.place?.name ? { name: String(tab.place.name).slice(0, 80) } : null, erasedAt: erasedAt(data.erasedGames, game) || undefined });
    } catch (err: any) {
      console.log('[account] turns not read:', err?.message);
      return res.status(500).json({ error: "Couldn't read your account." });
    }
  });

  /**
   * Delete this playthrough (owner, Dec 6 2026: "a way to easily delete playthroughs that erase it everywhere but with
   * an are you sure you want to delete this playthrough warning"; every app asks first). On the account: the game's
   * space (questions, Talk, quest log, place, notes; tombstoned so no device's copy brings it back), its playthrough
   * record (left as a cleared copy, so another device's older copy merges to nothing: utils/playthrough clearedAt), its
   * story (the Chronicle) and the desktop's progress for it (settings.gameProgress / gameDone); and the game is
   * recorded as erased (users/{uid}.erasedGames), so the web app and the Deck drop what they still have from before.
   * Another space of the same game keeps the game's shared record and story. Signed in only; nothing paid.
   */
  app.post('/api/account/erase-game', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    try {
      const b = req.body || {};
      const game = accountGame(b.game);
      if (!game) return res.status(400).json({ error: 'Missing the game.' });
      const tabId = String(b.tabId || '').replace(/[^\w-]/g, '').slice(0, 80) || undefined;
      const names = (Array.isArray(b.names) ? b.names : []).slice(0, 4).map((n: any) => String(n || '').trim().slice(0, 200)).filter(Boolean);
      const db = getFirestore();
      const ref = db.collection('users').doc(uid);
      // When the player deleted it (sent later when the device was offline): what was played since on another device stays.
      const now = Math.min(Date.now(), Math.max(Date.now() - 30 * 86_400_000, Number(b.at) || Date.now()));
      const r = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data: any = snap.exists ? snap.data() : {};
        const e = eraseGame({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }, game, { tabId, names, erased: data.erasedGames, now });
        if (!snap.exists) return e;
        const updates: any[] = ['tabs', sanitizeTabsForCloud(e.tabs), 'deletedTabs', e.deleted, 'erasedGames', e.erased, 'updatedAt', Date.now()];
        if (!e.shared) {
          const settings: any = data.settings || {};
          for (const k of new Set(e.names.map((n) => n.toLowerCase()))) {
            for (const field of ['gameProgress', 'gameDone']) if (settings[field] && k in settings[field]) updates.push(new FieldPath('settings', field, k), FieldValue.delete());
          }
        }
        tx.update(ref, ...(updates as [any, any, ...any[]]));
        return e;
      });
      if (!r.shared) {
        const keys = [...new Set(r.names.map((n) => playKey(n)))].filter((k) => k !== 'unknown');
        const playRef = (k: string) => ref.collection('playthrough').doc(k);
        await Promise.all(keys.flatMap((k) => [
          // A cleared copy, not a deleted document: another device's older copy merges into it as nothing.
          playRef(k).get().then((d) => {
            if (!d.exists) return null;
            const x: any = d.data() || {};
            const kept = mergePlaythrough({ ...emptyPlaythrough(), ...x, entries: Array.isArray(x.entries) ? x.entries : [] }, { ...emptyPlaythrough(), clearedAt: now, updatedAt: now });
            return playRef(k).set(removeUndefinedFields({ ...kept, erasedAt: now, game: String(x.game || k).slice(0, 160) }));
          }),
          chronicleRef(uid, k, db).delete(),
        ]));
      }
      console.log(`[account] playthrough deleted (${r.removed.length} space${r.removed.length === 1 ? '' : 's'}${r.shared ? ', another of the game kept' : ''})`);
      return res.json({ ok: true, shared: r.shared, at: now });
    } catch (err: any) {
      console.log('[account] playthrough not deleted:', err?.message);
      return res.status(500).json({ error: "Couldn't delete it from your account. Try again." });
    }
  });

  /**
   * Chronicle (chronicle.ts, owner Dec 5 2026): the running story of a playthrough, one entry per day played. GET reads a
   * game's entries and how many days are waiting; POST /previously writes those (one Flash call) and gives the recap.
   * Signed in only (the material is the account's). config/chronicle mode: 'owner' (default, the owner's account only),
   * 'all' or 'off'; a day's cost stop and a per-account daily count.
   */
  const chronicleSource = async (uid: string, game: { name: string; appId: number }) => {
    const db = getFirestore();
    const data: any = (await db.collection('users').doc(uid).get()).data() || {};
    const tab: any = tabFor(liveTabs({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }), game);
    if (!tab) return null;
    const key = playKey(tab.name);
    const [play, doc] = await Promise.all([
      db.collection('users').doc(uid).collection('playthrough').doc(key).get().then((d) => d.data() || null),
      readChronicle(uid, key),
    ]);
    return { tab, key, play, doc };
  };
  const chronicleAllowed = async (req: express.Request): Promise<ChronicleConfig | null> => {
    const cfg = normalizeChronicleConfig((await getFirestore().collection('config').doc('chronicle').get().catch(() => null))?.data());
    if (cfg.mode === 'all') return cfg;
    if (cfg.mode === 'owner' && isOwnerEmail(String((req as any).user?.email || '').toLowerCase())) return cfg;
    return null;
  };
  const chroniclePlan = (src: NonNullable<Awaited<ReturnType<typeof chronicleSource>>>, tz: string) => {
    const chapters = sortChapters(src.doc?.chapters || [], tz);
    return { chapters, entries: planChronicle(playDays(chronicleLines(src.tab, src.play), tz), chapters, tz) };
  };
  app.get('/api/chronicle', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    try {
      if (!(await chronicleAllowed(req))) return res.json({ ok: true, on: false, chapters: [] });
      const game = accountGame({ name: req.query.game, appId: req.query.appId });
      if (!game) return res.status(400).json({ error: 'Missing the game.' });
      const src = await chronicleSource(uid, game);
      if (!src) return res.json({ ok: true, on: true, chapters: [], pending: 0, recap: '' });
      const { chapters, entries } = chroniclePlan(src, validTz(req.query.tz));
      return res.json({ ok: true, on: true, chapters, pending: entries.length, recap: src.doc?.recap || '' });
    } catch (err: any) {
      console.log('[chronicle] not read:', err?.message);
      return res.status(500).json({ error: "Couldn't read your story." });
    }
  });
  /**
   * "Previously on…": writes every played day that isn't written yet (one call for all of them, so they read as one
   * story) and gives back the recap. Nothing to write: the recap kept from the last write, free.
   */
  app.post('/api/chronicle/previously', requireAuth, async (req, res) => {
    const uid = accountUid(req, res);
    if (!uid) return;
    let claimed: { uid: string; key: string } | null = null;
    try {
      const cfg = await chronicleAllowed(req);
      if (!cfg) return res.status(403).json({ error: 'Not available yet.' });
      const game = accountGame(req.body?.game);
      if (!game) return res.status(400).json({ error: 'Missing the game.' });
      const tz = validTz(req.body?.tz);
      const src = await chronicleSource(uid, game);
      if (!src) return res.json({ ok: false, reason: 'little', chapters: [], recap: '' });
      const { chapters, entries } = chroniclePlan(src, tz);
      const recap = src.doc?.recap || '';
      if (!entries.length) return res.json({ ok: true, wrote: 0, chapters, recap, reason: chapters.length ? undefined : 'little' });
      if (!(await claimWrite(uid, src.key))) return res.json({ ok: false, reason: 'busy', chapters, recap });
      claimed = { uid, key: src.key };
      const room = await reserveChapter(uid, cfg);
      if (room !== 'ok') {
        await releaseWrite(uid, src.key).catch(() => {});
        return res.json({ ok: false, reason: room, chapters, recap });
      }
      const first = entries[0].days[0].day;
      const gone = new Set(entries.map((e) => e.replaces).filter(Boolean));
      const last = [...chapters].reverse().find((c) => !gone.has(c.id) && (c.day || '') < first) || null;
      const narrator = await gameNarrator(src.tab.name);
      const r: any = await inSpendArea('chronicle', () => withTimeout(
        getHelperClient().models.generateContent({
          model: CHRONICLE_MODEL,
          contents: [{ role: 'user', parts: [{ text: chroniclePrompt({ entries, now: chronicleNow(src.tab, src.play), narrator, last }) }] }],
          config: { temperature: 0.9, maxOutputTokens: 16000, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } },
        }),
        120000,
        'chronicle',
      ));
      logUsage('chronicle', CHRONICLE_MODEL, r);
      await addChapterCost(estimateCost(CHRONICLE_MODEL, r) || 0.03).catch(() => {});
      const got = parseEntries(r?.text || '', entries.length);
      const add = entries.flatMap((e, i) => {
        const w = got.entries.get(i + 1);
        return w ? [{ chapter: toChapter(e, w), replaces: e.replaces }] : [];
      });
      if (!add.length) {
        await releaseWrite(uid, src.key).catch(() => {});
        return res.json({ ok: false, reason: 'failed', chapters, recap });
      }
      const saved = await saveChapters(uid, src.key, src.tab.name, add, got.previously, tz);
      claimed = null;
      return res.json({ ok: true, wrote: add.length, chapters: saved, recap: got.previously || recap });
    } catch (err: any) {
      console.log('[chronicle] not written:', err?.message);
      if (claimed) await releaseWrite(claimed.uid, claimed.key).catch(() => {});
      return res.status(500).json({ error: "Couldn't write your story." });
    }
  });

  /** The save record after one answer (SAVE_STATE_PROMPT on Flash, about $0.001): for /api/save-state and Deck answers. */
  async function computeSaveState(b: any): Promise<ReturnType<typeof parseSaveState>> {
    const game = String(b.game || '').slice(0, 160);
    const answer = String(b.answer || '');
    const strs = (v: unknown, n = 30) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '')).filter(Boolean).slice(0, n);
    const place = typeof b.place === 'string' ? b.place.slice(0, 100) : '';
    // The guide's steps for this place (ticked ones marked), for what's still open close by.
    let steps: { title: string; done: boolean }[] = [];
    if (place) {
      const pg: any = await guidePageFor(game, place, Number(b.appId) || 0, typeof b.guideKey === 'string' ? b.guideKey : null).catch(() => null);
      const ticked = new Set(strs(b.guideDone, 300));
      steps = (Array.isArray(pg?.walkthrough) ? pg.walkthrough : []).filter((s: any) => s && s.title && !s.flagged)
        .slice(0, 12).map((s: any) => ({ title: String(s.title), done: ticked.has(`walk:${s.id}`) || ticked.has(String(s.id)) }));
    }
    const input = saveStateInput({
      game, question: String(b.question || ''), answer, old: b.old && typeof b.old === 'object' ? b.old : null, place,
      story: typeof b.story === 'string' ? b.story : '', done: strs(b.done), choices: strs(b.choices), found: strs(b.found), steps,
    });
    const shot = typeof b.imageBase64 === 'string' ? b.imageBase64.match(/^data:(image\/[a-z+]+);base64,(.+)$/) : null;
    const ai = getHelperClient();
    const r: any = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: [{ role: 'user', parts: [...(shot ? [{ inlineData: { mimeType: shot[1], data: shot[2] } }] : []), { text: input }] }],
        config: { systemInstruction: SAVE_STATE_PROMPT, temperature: 0.1, maxOutputTokens: 700, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      }),
      15000,
      'save state',
    );
    logUsage('save-state', 'gemini-3.8-flash', r);
    return parseSaveState(r?.text || '');
  }

  /**
   * Earlier's session note (owner, Nov 20 2026; src/utils/earlierSessions.ts): one sentence of what the player did in a
   * play session, from the steps they moved on from and the questions they asked. Made only when the player opens
   * Earlier, kept in the quest log, made again only once the session has grown. Flash, no searches: about $0.0003.
   * Nothing comes back when it fails (Earlier shows the steps alone).
   */
  const sessionNoteCalls = new Map<string, number[]>();
  app.post('/api/session-note', requireAuth, async (req, res) => {
    try {
      const input = cleanNoteRequest(req.body);
      if (!input) return res.json({ note: '' });
      const who = String((req as any).user?.uid || req.ip || 'anon');
      const now = Date.now();
      const recent = (sessionNoteCalls.get(who) || []).filter((t) => now - t < 60_000);
      if (recent.length >= 10) return res.json({ note: '' });
      recent.push(now);
      sessionNoteCalls.set(who, recent);
      if (sessionNoteCalls.size > 5000) sessionNoteCalls.clear();
      const ai = getHelperClient();
      const r: any = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: [{ role: 'user', parts: [{ text: sessionNoteInput(input) }] }],
          config: { systemInstruction: SESSION_NOTE_PROMPT, temperature: 0.2, maxOutputTokens: 200, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        }),
        12000,
        'session note',
      );
      logUsage('session-note', 'gemini-3.8-flash', r);
      return res.json({ note: cleanSessionNote(r?.text || '') });
    } catch (err: any) {
      console.log('session note failed:', err?.message);
      return res.json({ note: '' });
    }
  });

  /**
   * One website question through the app's answer code (chatHandler). Limits, App Check and the cap are checked in siteAsk.ts
   * first; markers and the player's own progress are off, since there's no overlay or quest log there. Fast only.
   */
  const siteAnswer = (o: SiteAnswerOpts): Promise<SiteAnswerOut> => new Promise((resolve, reject) => {
    // A local server in capture mode: a test id, so the prompt is written out instead of being sent (scripts/evals).
    const uid = process.env.QC_EVAL_CAPTURE && !process.env.K_SERVICE ? 'guest_dev_site' : 'site';
    const body = {
      question: o.question, history: [], ...(o.imageBase64 ? { imageBase64: o.imageBase64 } : {}), aiMode: 'standard', isGameRunningLocally: false,
      activeGame: { name: o.game }, language: o.language, markers: false, answerModel: 'fast', ...(o.guideKey ? { guideKey: o.guideKey } : {}),
      ...(o.place ? { place: { name: o.place, confirmed: false } } : {}), evalId: o.question.slice(0, 40),
    };
    const fakeReq = Object.assign(Object.create(o.req), { body, user: { uid, isGuest: true }, siteAnswer: o, headers: { ...o.req.headers, authorization: `Bearer ${uid}` } });
    let code = 200;
    const fakeRes: any = { status(c: number) { code = c; return fakeRes; }, json(b: any) { if (code === 200) resolve(b); else reject(new Error(String(b?.error || b?.text || code))); return fakeRes; } };
    // Its own cost scope: the handler's enterWith stays inside this call.
    requestCost.run({ dollars: 0, searches: 0 }, () => chatHandler(fakeReq, fakeRes)).catch(reject);
  });

  /** The AI's "where is the player" line: {name, sure, options}. Removed from the answer text either way. */
  type PlaceOut = { name: string; sure: boolean; options: string[]; story?: string; storySure?: boolean; storyOptions?: string[]; seenText?: string };
  function extractPlace(text: string): { text: string; place: PlaceOut | null } {
    let place: PlaceOut | null = null;
    // A line the AI forgot to close (seen Nov 21 2026: "<qc-place>{…}" at the end with no "</qc-place>") is closed here,
    // so it's read and removed like any other instead of showing up in the answer.
    text = text.replace(/<qc-place>(\s*\{[^<]*\})\s*$/i, '<qc-place>$1</qc-place>');
    const cleaned = text.replace(/<qc-place>([\s\S]*?)<\/qc-place>/gi, (_m, body) => {
      try {
        const p = JSON.parse(String(body).trim());
        const name = String(p?.name ?? '').trim().slice(0, 80);
        if (name) {
          const options = (Array.isArray(p?.options) ? p.options : [])
            .map((o: unknown) => String(o ?? '').trim().slice(0, 80))
            .filter((o: string, i: number, arr: string[]) => o && o.toLowerCase() !== name.toLowerCase() && arr.indexOf(o) === i)
            .slice(0, 3);
          // Story beats are quest-log phrases ("Exploring the Nautiloid crash site"), never notes about "the player".
          const story = storyPhrase(String(p?.story ?? '')).slice(0, 120);
          const storyOptions = (Array.isArray(p?.storyOptions) ? p.storyOptions : [])
            .map((o: unknown) => storyPhrase(String(o ?? '')).slice(0, 120))
            .filter((o: string, i: number, arr: string[]) => o && o.toLowerCase() !== story.toLowerCase() && arr.indexOf(o) === i)
            .slice(0, 3);
          const seenText = String(p?.seenText ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
          place = { name, sure: p?.sure === true, options, ...(story ? { story, storySure: p?.storySure === true, storyOptions } : {}), ...(seenText ? { seenText } : {}) };
        }
      } catch {
        /* a malformed line is simply dropped */
      }
      return '';
    });
    return { text: cleaned.replace(/\n{3,}/g, '\n\n').trim(), place };
  }

  /**
   * Google Search grounding can leave raw citation tags in the answer, e.g. `[PerQueryResult(index="3.2.9")]`
   * (search 3, result 2, part 9), or just the numbers, `[1.0.25]` or `[1.0.7, 1.0.25]` (seen Nov 3 2026 in an answer with
   * search offered from the first call). They're meant for software, not players, so remove them, one or several per bracket.
   */
  function stripSearchCitations(text: string): string {
    return text
      .replace(/[ \t]*\[\s*PerQueryResult\([^)\]]*\)(?:\s*,\s*PerQueryResult\([^)\]]*\))*\s*\]/g, '')
      .replace(SEARCH_NUMBERS, '');
  }

  /**
   * On-screen pointers: the model may append <qc-points>[{"y":..,"x":..,"label":".."}]</qc-points> (0-1000 scale).
   * Returns the answer without the block, and up to 5 validated points as 0-1 fractions (8 in a fight).
   * The block is always removed, even when no screenshot was sent (the points would be meaningless then).
   */
  const MARKER_CATEGORIES = new Set(['weapon', 'armor', 'consumable', 'key', 'quest', 'lore', 'secret', 'character', 'enemy', 'danger', 'action', 'place']);
  type ParsedPoint = { x: number; y: number; label: string; where?: string; category?: string; note?: string; detail?: string; missable?: boolean; rank?: number; guideId?: string; guideKey?: string; guideSlug?: string };

  /**
   * The model's <qc-title> line (a short quest-log name for the objectives tracker), always removed from the answer.
   * now: its now="yes|no" (owner, Oct 31 2026): the question is about what the player is doing right now, so the app
   * sets the answer as the quest log's Now; undefined when the model left it out.
   */
  function extractTitle(text: string): { text: string; title: string; now?: boolean } {
    let title = '';
    let now: boolean | undefined;
    const cleaned = text.replace(/(?:```[a-z]*\s*)?<qc-title(\s[^>]*)?>([\s\S]*?)<\/qc-title>(?:\s*```)?/gi, (_m, attrs, inner) => {
      if (!title) {
        title = String(inner).replace(/\s+/g, ' ').replace(/^["'“”‘’]+|["'“”‘’.!:;]+$/g, '').trim();
        const flag = String(attrs || '').match(/now\s*=\s*["']?(yes|no|true|false)/i);
        if (flag) now = /^(yes|true)$/i.test(flag[1]);
      }
      return '';
    }).replace(/\n{3,}/g, '\n\n').trim();
    if (title.length > 60) title = title.slice(0, 60).replace(/\s+\S*$/, '').trim();
    return { text: cleaned || text, title, ...(now !== undefined ? { now } : {}) };
  }
  function extractScreenPoints(
    text: string, hadImage: boolean, combat = false,
    /** The guide entries the answer could mark (guideEntriesForMarkers): a marker naming one of them carries its id. */
    guide: { key: string; slug: string; ids: Set<string> } | null = null,
  ): { text: string; points: ParsedPoint[]; nearby: { label: string; hint: string; onMap: boolean }[] } {
    let guideMarks = 0;
    // Other items in the same area that aren't on screen yet (the desktop app looks for them as the player walks).
    let nearbyRaw = '';
    text = text.replace(/(?:```[a-z]*\s*)?<qc-nearby>([\s\S]*?)<\/qc-nearby>(?:\s*```)?/gi, (_m, inner) => {
      if (!nearbyRaw) nearbyRaw = inner;
      return '';
    });
    const nearby: { label: string; hint: string; onMap: boolean }[] = [];
    if (hadImage && nearbyRaw) {
      try {
        const parsed = JSON.parse(nearbyRaw.trim());
        if (Array.isArray(parsed)) {
          for (const n of parsed.slice(0, 6)) {
            const label = String(n?.label ?? '').trim().slice(0, 40);
            if (label) nearby.push({ label, hint: String(n?.hint ?? '').trim().slice(0, 100), onMap: n?.onThisMap === true });
          }
        }
      } catch {
        /* ignore a malformed list */
      }
    }
    const blockRe = /(?:```[a-z]*\s*)?<qc-points>([\s\S]*?)<\/qc-points>(?:\s*```)?/gi;
    let raw = '';
    const cleaned = text.replace(blockRe, (_m, inner) => {
      if (!raw) raw = inner;
      return '';
    }).replace(/\n{3,}/g, '\n\n').trim();
    const points: ParsedPoint[] = [];
    if (hadImage && raw) {
      try {
        const parsed = JSON.parse(raw.trim());
        if (Array.isArray(parsed)) {
          // A fight: every important enemy plus key positions (up to 8); otherwise 5.
          for (const p of parsed.slice(0, combat ? COMBAT_MARKER_LIMIT : MARKER_LIMIT)) {
            const pt = Array.isArray(p?.point) ? { y: p.point[0], x: p.point[1] } : p;
            const x = Number(pt?.x), y = Number(pt?.y);
            const label = String(p?.label ?? '').trim().slice(0, 40);
            const where = String(p?.where ?? '').trim().slice(0, 100);
            if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1000 && y >= 0 && y <= 1000 && label) {
              const category = String(p?.category ?? '').trim().toLowerCase();
              // Who it names: a guessed name never shows (the nameless description instead, or no marker at all).
              const named = checkIdentity({
                label, category,
                note: String(p?.note ?? '').trim().slice(0, 140),
                detail: String(p?.detail ?? '').trim().slice(0, 400),
                id: p?.id, generic: p?.generic,
              });
              if (!named) continue;
              const note = named.note || '';
              const detail = named.detail || '';
              // Obvious low-value things (a corpse in plain view with minor supplies) never become markers.
              if (!combat && isTrivialMarker({ label, note, detail, category, missable: p?.missable === true })) continue;
              // "Climb here" when the answer says to jump: the label names the game's own action.
              const sharp = sharpenAction(named.label, cleaned);
              // "Loot this", "Open this", "Proceed here": named from the marker's own note or "which one" ("Open: Iron
              // chest"), or dropped when nothing says what it is (quests, keys, dangers and enemies keep theirs).
              const fixed = fixVagueLabel({ label: sharp.text, note, where, category });
              if (!fixed) {
                console.log(`[markers] dropped a marker with a vague label: "${sharp.text}"`);
                continue;
              }
              if (fixed.changed) console.log(`[markers] vague label "${sharp.text}" named "${fixed.label}"`);
              points.push({
                x: Math.round(x) / 1000,
                y: Math.round(y) / 1000,
                label: fixed.label.slice(0, 40),
                ...(where ? { where } : {}),
                ...(MARKER_CATEGORIES.has(category) ? { category } : {}),
                ...(note ? { note } : {}),
                ...(detail && detail !== note ? { detail } : {}),
                ...(p?.missable === true ? { missable: true } : {}),
                // Kill order (combat): the top 2-3 targets, numbered and drawn stronger.
                ...(combat && Number.isInteger(p?.rank) && p.rank >= 1 && p.rank <= 3 ? { rank: p.rank } : {}),
                // A guide entry it found on screen (at most GUIDE_MARKER_LIMIT): drawn in the guide's style, ticked with the entry.
                ...(!combat && guide && typeof p?.guide === 'string' && guide.ids.has(p.guide) && guideMarks++ < GUIDE_MARKER_LIMIT
                  ? { guideId: p.guide, guideKey: guide.key, guideSlug: guide.slug } : {}),
              });
            }
          }
        }
      } catch {
        /* malformed block: ignore the points, keep the answer */
      }
    }
    // A fight: the ranked targets first, in kill order (their numbers then match the answer's list).
    if (combat) points.sort((a, b) => (a.rank || 9) - (b.rank || 9));
    return { text: cleaned || text, points, nearby };
  }

  // Helper to convert 16-bit linear PCM audio buffer to standard WAV format

  const TTS_VOICE_MAP: Record<string, string> = {
    'puck': 'Puck',
    'charon': 'Charon',
    'fenrir': 'Fenrir',
    'kore': 'Kore',
    'aoede': 'Aoede',
    // Fallbacks for legacy/old keys
    'zephyr': 'Puck',
    'achernar': 'Charon',
    'orus': 'Fenrir',
    'autonoe': 'Kore',
    'leda': 'Aoede',
    'nova': 'Puck',
    'onyx': 'Charon',
    'fable': 'Aoede',
    'echo': 'Fenrir',
    'shimmer': 'Kore',
    'sage': 'Kore',
    'ash': 'Charon',
    'coral': 'Aoede',
    'alloy': 'Puck',
  };

  // In-memory audio cache to provide instant (0ms) playback for repeated voice calls
  const ttsServerCache = new Map<string, { audioBase64: string; mimeType: string; voice: string }>();

  // --- API: Text-to-Speech (TTS) using Gemini Neural Voice Studio ---
  // Gemini voices. The app's default narrator is the device's own built-in voice (free); Gemini voices are part of
  // the full experience (Premium, or everyone during the beta). Model: Google's recommended read-aloud model, with the
  // older one as a fallback if it's unavailable.
  let ttsModel = process.env.TTS_MODEL || 'gemini-3.8-flash-lite-tts';
  // gemini-3.1-flash-tts-preview shuts down Dec 18, 2026: the fallback is the full Flash TTS (the same voices).
  const TTS_FALLBACK_MODEL = 'gemini-3.8-flash-tts';

  // New narrators made for a read-aloud (a game nobody asked about in immersive mode yet): a few a day per player.
  const narratorsMade = dayCounter(5, 100);

  app.post('/api/tts', optionalAuth, async (req, res) => {
    try {
      // The text's kind, length and daily amount are checked before this (guestGuard.ts, speechLimits.ts).
      const speech = speechText(req.body);
      if ('error' in speech) return res.status(speech.status).json({ error: speech.error });
      const { text } = speech;
      const { voice = 'Puck', stream = true } = req.body;
      if (!BETA_ALL_ACCESS) {
        const u = (req as any).user;
        const token = req.headers.authorization?.split('Bearer ')[1] || '';
        let premium = false;
        if (u?.uid && !u.isGuest && !String(u.uid).startsWith('guest_')) {
          try {
            premium = (await getFirestoreDocREST(token, u.uid))?.isPremium === true;
          } catch {
            premium = false;
          }
        }
        if (!premium) {
          return res.status(403).json({ error: 'Gemini voices are part of Premium. The built-in voice is free.', premiumRequired: true });
        }
      }

      const cleanText = spokenAnswer(text);
      if (!cleanText) return res.status(400).json({ error: 'Nothing to read' });

      // Immersive mode (owner, Nov 20 2026, idea #8): the same voice, read in character as the game's narrator, not flat.
      const immersiveGame = req.body?.style === 'immersive' && typeof req.body?.game === 'string' ? req.body.game.replace(/[\r\n"]/g, ' ').trim().slice(0, 80) : '';
      // The game's own narrator (narrator.ts): their voice and how they sound, the same character the answers speak as.
      const narrator = immersiveGame ? await gameNarrator(immersiveGame, () => narratorsMade.take(String((req as any).user?.uid || clientIp(req, Number(process.env.GUEST_PROXY_HOPS) || 1)))) : null;
      const faceId = req.body?.style === 'face' ? String(req.body?.face || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) : '';
      const faceVoice = faceId ? await faceProfileFor(faceId) : null;

      const normalizedVoiceKey = String(voice || 'puck').toLowerCase();
      // Immersive mode: the narrator's own voice (any of Google's 30) instead of the player's choice.
      const targetVoice = faceVoice?.google || narrator?.google || (req.body?.style === 'immersive' ? 'Puck' : TTS_VOICE_MAP[normalizedVoiceKey] || 'Puck');
      const cacheKey = JSON.stringify([targetVoice, cleanText]);

      // Instant cache hit
      if (ttsServerCache.has(cacheKey)) {
        const cached = ttsServerCache.get(cacheKey)!;
        if (stream) {
          res.setHeader('Content-Type', 'application/x-ndjson');
          res.setHeader('Cache-Control', 'no-cache');
          res.write(JSON.stringify({
            chunkIndex: 0,
            totalChunks: 1,
            audioBase64: cached.audioBase64,
            mimeType: cached.mimeType,
            voice: cached.voice,
            cached: true
          }) + '\n');
          return res.end();
        }
        return res.json({ ...cached, cached: true });
      }

      // 1. Primary Engine: Gemini 3.1 Flash TTS Studio Model (Included with Gemini API Key)
      try {
        const ai = getGeminiClient();

        const chunks = speechChunks(cleanText);

        // Each chunk's sound only (ttsAudio.ts): the model's WAV header and its C2PA block are not sound.
        const synthesizeChunk = async (chunkText: string): Promise<{pcm: Buffer | null, rate?: number, error?: string}> => {
          if (!chunkText.trim()) return { pcm: null };
          try {
            const speak = (model: string) =>
              ai.models.generateContent({
                model,
                // Only words intended for playback. Persona belongs in the writing and voice selection.
                contents: chunkText,
                config: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: targetVoice }
                    }
                  }
                }
              });
            let ttsResult: any;
            try {
              ttsResult = await speak(ttsModel);
            } catch (modelErr: any) {
              if (ttsModel === TTS_FALLBACK_MODEL) throw modelErr;
              console.warn(`[tts] ${ttsModel} failed (${modelErr?.message}); using ${TTS_FALLBACK_MODEL} from now on`);
              ttsModel = TTS_FALLBACK_MODEL;
              ttsResult = await speak(ttsModel);
            }
            logUsage('narration', ttsModel, ttsResult);
            const inlinePart = ttsResult.candidates?.[0]?.content?.parts?.[0];
            const b64Data = inlinePart?.inlineData?.data;
            const audio = b64Data ? ttsPcm(Buffer.from(b64Data, 'base64'), String(inlinePart?.inlineData?.mimeType || '')) : null;
            return audio && audio.pcm.length ? { pcm: audio.pcm, rate: audio.sampleRate } : { pcm: null };
          } catch (err: any) {
            if (err?.message?.includes('429') || err?.message?.includes('RESOURCE_EXHAUSTED') || err?.message?.includes('quota')) {
                return { pcm: null, error: 'QUOTA_EXCEEDED' };
            }
            console.warn('Chunk TTS generation error:', err?.message);
            return { pcm: null };
          }
        
        };

        if (stream && chunks.length > 0) {
          const allPcmBuffers: Buffer[] = [];
          const rates = new Set<number>();

          // Synthesize Chunk 0 first
          const firstResult = await synthesizeChunk(chunks[0]);
          if (firstResult.error === 'QUOTA_EXCEEDED') {
             return res.status(429).json({ error: 'TTS Rate limit exceeded (100 requests/day). Using local fallback.' });
          }

          // Streaming mode: send Chunk 0 immediately so browser plays within seconds
          res.setHeader('Content-Type', 'application/x-ndjson');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');

          if (firstResult.pcm) {
            allPcmBuffers.push(firstResult.pcm);
            rates.add(firstResult.rate || 24000);
            const firstWav = pcmToWav(firstResult.pcm, firstResult.rate || 24000, 1);
            res.write(JSON.stringify({
              chunkIndex: 0,
              totalChunks: chunks.length,
              audioBase64: firstWav.toString('base64'),
              mimeType: 'audio/wav',
              voice: targetVoice
            }) + '\n');
          }

          // If more chunks exist, synthesize them in parallel!
          if (chunks.length > 1) {
            const remainingPromises = chunks.slice(1).map(async (chunk, idx) => {
              const res = await synthesizeChunk(chunk);
              return { index: idx + 1, pcm: res.pcm, rate: res.rate };
            });

            const remainingResults = await Promise.all(remainingPromises);
            for (const item of remainingResults) {
              if (item.pcm) {
                allPcmBuffers.push(item.pcm);
                rates.add(item.rate || 24000);
                const wavBuf = pcmToWav(item.pcm, item.rate || 24000, 1);
                res.write(JSON.stringify({
                  chunkIndex: item.index,
                  totalChunks: chunks.length,
                  audioBase64: wavBuf.toString('base64'),
                  mimeType: 'audio/wav',
                  voice: targetVoice
                }) + '\n');
              }
            }
          }

          // Cache combined audio for instant re-play
          if (allPcmBuffers.length === chunks.length && rates.size === 1) {
            const combined = Buffer.concat(allPcmBuffers);
            const fullWav = pcmToWav(combined, [...rates][0], 1);
            if (ttsServerCache.size > 100) ttsServerCache.clear();
            ttsServerCache.set(cacheKey, {
              audioBase64: fullWav.toString('base64'),
              mimeType: 'audio/wav',
              voice: targetVoice
            });
          }

          return res.end();
        }

        // Non-streaming fallback: execute all chunks in parallel
        const pcmResults = await Promise.all(chunks.map(chunk => synthesizeChunk(chunk)));
        if (pcmResults.some(r => r.error === 'QUOTA_EXCEEDED')) {
           return res.status(429).json({ error: 'TTS Rate limit exceeded (100 requests/day). Using local fallback.' });
        }
        const validPcms = pcmResults.map(r => r.pcm).filter((b): b is Buffer => b !== null);
        const rate = pcmResults.find((r) => r.pcm)?.rate || 24000;

        if (validPcms.length > 0) {
          const combinedPcm = Buffer.concat(validPcms);
          const wavBuffer = pcmToWav(combinedPcm, rate, 1);
          const resultPayload = {
            audioBase64: wavBuffer.toString('base64'),
            mimeType: 'audio/wav',
            voice: targetVoice,
            engine: ttsModel
          };
          if (validPcms.length === chunks.length) {
            if (ttsServerCache.size > 100) ttsServerCache.clear();
            ttsServerCache.set(cacheKey, resultPayload);
          }
          return res.json(resultPayload);
        }
      } catch (geminiTtsErr: any) {
        console.warn('Gemini Studio TTS encounter:', geminiTtsErr?.message);
      }

      // (No OpenAI voice since Nov 24 2026: the app falls back to the computer's own voice.)
      return res.status(500).json({ error: 'TTS audio synthesis is unavailable at this time.' });
    } catch (err: any) {
      console.error('API /api/tts error:', err);
      res.status(500).json({ error: err?.message || 'TTS generation error' });
    }
  });

  // --- Public Privacy Policy Endpoint (for Microsoft Store & Web verification) ---
  app.get(['/privacy', '/privacy-policy'], (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Privacy Policy - Quest Compendium</title>
  <style>
    :root {
      color-scheme: dark;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #0c0d14;
      color: #e4e4e7;
      line-height: 1.6;
      margin: 0;
      padding: 40px 20px;
    }
    .container {
      max-width: 800px;
      margin: 0 auto;
      background-color: #12131e;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 12px;
      padding: 36px;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
    }
    h1 {
      color: #a855f7;
      font-size: 28px;
      margin-top: 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      padding-bottom: 12px;
    }
    h2 {
      color: #f4f4f5;
      font-size: 20px;
      margin-top: 28px;
      margin-bottom: 12px;
    }
    p, li {
      color: #a1a1aa;
      font-size: 15px;
    }
    ul {
      padding-left: 24px;
    }
    li {
      margin-bottom: 6px;
    }
    a {
      color: #c084fc;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 12px;
      background-color: rgba(168, 85, 247, 0.15);
      color: #d8b4fe;
      border: 1px solid rgba(168, 85, 247, 0.3);
      margin-bottom: 16px;
    }
    .updated {
      font-size: 13px;
      color: #71717a;
      margin-bottom: 24px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="badge">Official Legal Document</div>
    <h1>Privacy Policy for Quest Compendium</h1>
    <div class="updated">Last updated: November 24, 2026</div>

    <p>Welcome to <strong>Quest Compendium</strong> (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;the application&rdquo;). This Privacy Policy explains how personal information and application data are collected, used, and protected when you use our desktop application and web services.</p>

    <h2>1. Information We Collect</h2>
    <p>Quest Compendium accesses, collects, or processes the following categories of data solely to provide gaming companion features:</p>
    <ul>
      <li><strong>Account Information:</strong> If you sign in, we collect your email address and the sign-in method you used (Google, or a sign-in link sent to your email). Sign-in is handled by Firebase Authentication (Google). If you choose an email link, Firebase sends one email containing a single-use sign-in link to the address you enter; we don't send marketing email and never ask for or store a password. To prevent abuse of free questions, we keep a one-way fingerprint of your email address and of the device you sign in on, used only to apply the daily question allowance.</li>
      <li><strong>Steam Profile & Gameplay Data:</strong> If you link your public Steam ID, we retrieve publicly accessible profile data, game libraries, and achievements via the public Steam Web API to display your in-game statistics and patch notes. We never collect or access your Steam passwords or login credentials.</li>
      <li><strong>User-Submitted Queries & Content:</strong> Questions you ask the AI compendium, chat histories, personal playthrough notes, and quest checklist items you save.</li>
      <li><strong>Your Playthrough:</strong> For each game, Quest Compendium keeps a short record of your playthrough so answers fit your save: where you are, choices you made, what you've finished and found, and any notes you choose to include. It is built from your questions and answers, your quest log and your guide checklists, and is used only to answer your own questions. You can see, edit or clear it at any time in &ldquo;Your playthrough&rdquo;, and turn it off in Settings. If you're signed in, it's stored with your account so it syncs across your devices.</li>
      <li><strong>User-Initiated Audio & Screenshots:</strong> If you explicitly initiate voice input or attach an in-game screenshot for visual puzzle solving, the audio or image data is sent securely to our backend and processed by AI models to fulfill your request. We do not perform background screen recording or passive microphone listening.</li>
      <li><strong>Reported Answers:</strong> If you report an AI answer (the Report button on an answer), we store the report for review: the reason and any comment you add, the question and the answer, the game and place, the AI model and app version, the date, and an anonymised identifier instead of your account. Reports are used only to review and improve answers and guides, and are deleted on request with your other data.</li>
      <li><strong>Payment Information:</strong> Subscriptions and upgrades are processed securely via Stripe. We do not store or process credit card numbers or financial account details on our servers.</li>
    </ul>

    <h2>2. How We Use Your Information</h2>
    <p>We use the collected information strictly for:</p>
    <ul>
      <li>Providing context-aware gaming guides, walkthroughs, patch summaries, and AI responses.</li>
      <li>Synchronizing your compendium tabs, notes, and preferences across your authorized devices using secure cloud storage.</li>
      <li>Verifying subscription status and managing daily query quotas.</li>
      <li>Maintaining and improving app reliability and performance.</li>
      <li>Improving our game guides: when an answer corrects one of our guides (for example after you say a location is wrong), the correction may be saved anonymously and used to improve the guide. We keep only the text of the correction, the game and area it is about, and a one-way anonymised identifier (never your account, email or screenshots), and we check it against other sources or other players before changing a guide.</li>
      <li>Improving our game guides from the questions players ask, in the app and in the &ldquo;Ask about this&rdquo; box on our guide pages: questions are used anonymously (no account, email or other identifier is kept with them) to find what a guide is missing or explains poorly. Guide changes are always checked against published sources, and a question is never published as it was written; a question many players ask may appear on a guide page reworded in neutral words.</li>
      <li>Keeping our game facts accurate: a 👎 on an answer can send the facts that answer was built on back to be re-checked against published sources, and playing, opening or reporting a picture or video counts toward whether it keeps being shown. We keep only what was learned (the facts, the pictures and videos, and counts), never your account, screenshots or question text with them.</li>
    </ul>

    <h2>3. Third-Party Services and Data Sharing</h2>
    <p>We do not sell, rent, or trade your personal information. We share data only with the following trusted infrastructure providers to deliver the service:</p>
    <ul>
      <li><strong>Google Cloud & Firebase:</strong> Provides user authentication and encrypted cloud database synchronization (Firestore), and sends sign-in link emails.</li>
      <li><strong>Google Gemini API:</strong> Answers questions asked in the app and on our website (your question, the recent conversation, and any screenshot or voice recording you attach), and powers other features: pictures, videos and drawings with answers, on-screen markers, place detection, guides, and text-to-speech narration. It processes the inquiries, images, and voice queries those features need. Google may keep prompts for up to 55 days to check for abuse. We don't keep screenshots sent from our homepage: they go to the Gemini API to answer that one question.</li>
      <li><strong>Valve Steam Web API:</strong> Provides public game details, achievement lists, and news.</li>
      <li><strong>Stripe:</strong> Secure payment gateway for managing subscriptions and checkout.</li>
    </ul>

    <h2>4. Data Storage and Security</h2>
    <p>All data transmitted between the application, our server, and third-party APIs is encrypted in transit using industry-standard Transport Layer Security (TLS/HTTPS). Local settings and cache files are stored securely on your local device.</p>

    <h2>5. Data Retention and Deletion</h2>
    <p>You can delete your local compendium tabs and notes at any time from within the application. Clearing a game in &ldquo;Your playthrough&rdquo; deletes that record from your device and from our servers. If you would like to request deletion of your account or cloud-stored data, please contact us at the email below.</p>

    <h2>6. Children&rsquo;s Privacy</h2>
    <p>Quest Compendium is not directed to children under the age of 13, and we do not knowingly collect personal information from children under 13.</p>

    <h2>7. Contact Us</h2>
    <p>If you have questions, concerns, or requests regarding this Privacy Policy or your data, please contact us at:</p>
    <p><strong>Email:</strong> <a href="mailto:NoahFMinton@gmail.com">NoahFMinton@gmail.com</a><br>
    <strong>Website:</strong> <a href="https://www.questcompendium.com">https://www.questcompendium.com</a></p>
  </div>
</body>
</html>`);
  });

  // The web app's "get it over your game" card: shown, which download was clicked, closed (visitSources.ts).
  app.post('/api/get-app', (req, res) => {
    recordGetApp(req);
    res.status(204).end();
  });

  // Web app visits by source (?from= tag or referrer), for the daily summary (visitSources.ts).
  app.get(['/', '/index.html'], (req, _res, next) => {
    recordVisit(req, clientIp(req, Number(process.env.GUEST_PROXY_HOPS) || 1));
    next();
  });

  // Serve public assets statically (icons, store art, downloads)
  app.use(express.static(path.join(process.cwd(), 'public')));

  // --- Vite Middleware for Development / Static in Production ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    // A built file that isn't here (an older stored copy of the app asking for a part a release removed): not found,
    // never the page itself, which the browser can't run as a script (web audit Nov 25 2026).
    app.get(/^\/assets\//, (_req, res) => { res.status(404).type('text/plain').send('Not found'); });
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Express Error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
  });

  // What every question reads first, loaded BEFORE the server says it's ready (owner, Dec 1 2026: Talk in 6 seconds or
  // less; a new server's first question spent 6.3 s loading these). Cloud Run only gives a server CPU while it starts or
  // answers, so this runs before listening, at most 10 s; anything not loaded by then loads on the first question.
  const t0 = Date.now();
  const slow: string[] = [];
  const pending = new Set<string>();
  const timed = (name: string, p: Promise<unknown>) => {
    pending.add(name);
    return p.then(() => { const ms = Date.now() - t0; if (ms > 1500) slow.push(`${name} ${ms} ms`); }, () => { slow.push(`${name} failed`); })
      .finally(() => pending.delete(name));
  };
  const warm = await Promise.race([
    Promise.all([
      timed('guides', warmGuides()), timed('routing', routing()), timed('allowances', allowances()), timed('talk', talkAllowance()),
      timed('cutoffs', cutoffs()), timed('facts', answerFactsOn()), timed('offer', currentOffer()), timed('trial', currentTrial()),
      timed('costCap', costCap()), timed('budget', monthlyBudgetOk()),
    ]).then(() => 'all loaded'),
    new Promise<string>((r) => setTimeout(() => r('stopped at 10 s'), 10_000)),
  ]);
  if (pending.size) slow.push(`still loading: ${[...pending].join(', ')}`);
  console.log(`[warm] ${warm} in ${Date.now() - t0} ms${slow.length ? ` (slow: ${slow.join(', ')})` : ''}`);

  logLostErrors(); // from here on (an error while starting still stops the start)
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[DEPLOYMENT] Quest Compendium Server v1.1.0 running on http://localhost:${PORT}`);
    warmGameSearch(); // the guide list, so the first game searches can mark games with a guide
  });
}

startServer();
