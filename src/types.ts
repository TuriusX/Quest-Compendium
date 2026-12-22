import type { DoneItem } from './utils/progressMemory';
import type { EntryKind } from './utils/entryKind';

/** Min/Max was removed (owner, Nov 6 2026); a saved 'minmax' loads as standard. */
export type AiMode = 'standard' | 'roleplay';

export type ColorTheme = 'purple' | 'red' | 'cyan' | 'blue' | 'amber' | 'luigi' | 'masterchief' | 'gold' | 'pink' | 'silver';

export type UiStyle = 'lofi' | 'classic';

export type DockPosition = 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left' | 'undocked';

export type ChatFont = 'segoe' | 'pixel' | 'fantasy' | 'lore' | 'code';

export interface Achievement {
  apiname: string;
  name: string;
  description: string;
  icon?: string;
  unlocked: boolean;
  unlockDate?: string | null;
  rarity?: number | null; // e.g. 8.4%
  tier: 'gold' | 'silver' | 'bronze';
}

export interface SteamGameData {
  name: string;
  appId: number;
  headerImage?: string;
  genre?: string;
  developer?: string;
  patchNotes?: string[];
  achievements?: Achievement[];
  totalAchievements?: number;
  unlockedAchievements?: number;
  isAutoDetected?: boolean;
}

/** A spot the AI pointed at on the screenshot (0-1 fractions from the top-left) with a short label. */
/** One quest-log takeaway from an answer: a step to take, a choice to make, or a warning (shown in amber). */
export interface QuestStep {
  pick?: import('./questAction').StepPick;
  kind: 'step' | 'choice' | 'warning';
  text: string;
  /** A few words for the quest log ("Ask the commander about Yennefer"); older answers have only text. */
  label?: string;
  /** One short line under the label: where it is or how to do it. */
  where?: string;
  /** The sentence of the answer it comes from (its details on the quest log). */
  detail?: string;
}

export interface ScreenPoint {
  x: number;
  y: number;
  label: string;
  /** Which exact object it is among similar ones ("lower-right barrel of the three"). */
  where?: string;
  /** Found later by an area check (not on the original screenshot). */
  fromArea?: boolean;
  /** What kind of thing it is: weapon, armor, consumable, key, quest, lore, secret, character, enemy, danger, action, place. */
  category?: string;
  /** One short line: what it is and why it matters. */
  note?: string;
  /** A sentence or two more, shown when the player expands the item. */
  detail?: string;
  /** Lost for good if the player moves on (the objectives tracker warns about it). */
  missable?: boolean;
  /** A fight: kill order of the top 2-3 targets (1 = first), numbered and drawn stronger. */
  rank?: number;
  /** A guide entry the answer found on screen (roadmap item 7): its id, guide and area. Ticking it ticks the entry. */
  guideId?: string;
  guideKey?: string;
  guideSlug?: string;
}

/** Something the AI knows is in this area but wasn't on screen yet. */
export interface NearbyItem {
  label: string;
  hint: string;
  /** On the map the player is on (can scroll into view), vs inside another building, floor or room. */
  onMap?: boolean;
  found?: boolean;
}

export interface ChatMessage {
  searched?: boolean;
  id: string;
  /** A guest's answer that used their last question today (or their limit message): the sign-in card shows under it. */
  signInNudge?: boolean;
  /** A free player's limit message: the Premium card under it (PremiumCard), never a pop-up. */
  premiumNudge?: boolean;
  /** The web app: the desktop and Steam Deck card under this answer (GetAppCard). */
  getAppNudge?: boolean;
  role: 'user' | 'assistant' | 'system';
  /** An answer: the id of the question it answers (utils/answerFind.ts answerLinks). Never what's just before it: another device's question can land in between. */
  replyTo?: string;
  /** A side question (Nov 19 2026, utils/asideGame.ts): about another game, named; kept out of this game's history and memory. */
  aside?: string;
  /** A side question moved into its game's compendium: this line is left behind ("Answered in X →"). */
  asideMoved?: { name: string; tabId: string };
  text: string;
  timestamp: number;
  /** A "Spot it" result (roadmap item 7), not an answer: its 👍 / 👎 are counted on their own. */
  kind?: 'spot' | 'help';
  /** Help me here (roadmap item 30): the quest log step this note's visual is for. */
  helpFor?: string;
  imageUrl?: string;
  bannerImageUrl?: string;
  modelUsed?: string;
  /** A Talk reply (chatMode.ts): short, from the question only; Go deeper asks it in Ask for the full answer. */
  chat?: boolean;
  audioBase64?: string;
  isStreaming?: boolean;
  /** On-screen pointers for the screenshot this answer is about. */
  points?: ScreenPoint[];
  /** A short quest-log name for what the player is doing (the objectives tracker's title). */
  title?: string;
  /**
   * The question was about what the player is doing right now (the model's now="yes"), not curiosity: the answer
   * became the quest log's Now by itself, with Undo. false: it wasn't. Unset: the server didn't say.
   */
  nowGoal?: boolean;
  /** The 1-4 things to keep in front of the player (the quest log's "From your last answer"), most important first. */
  steps?: QuestStep[];
  /** Steps the player ticked on the quest log, by index. */
  doneSteps?: number[];
  /** The screenshot showed a fight: the steps are the battle plan (the quest log titles them so). */
  combat?: boolean;
  /** The fight a combat answer was about (progress memory names it when the fight ends). */
  fight?: string;
  /** The screenshot showed no fight: a fight the player was in is over (its markers and battle plan are cleared). */
  noFight?: boolean;
  /** Other items in the same area, looked for as the player walks (desktop). */
  nearby?: NearbyItem[];
  /** Markers the player checked off as collected (their on-screen markers are hidden). */
  donePoints?: number[];
  /** Where the AI thinks the player is when it answered, and whether it's sure. */
  place?: PlaceGuess;
  /** The place the player picked for this answer (hides the "where are you?" buttons). */
  placeChosen?: string;
  /** The story point the player picked for this answer. */
  storyChosen?: string;
  /** Markers the close-up check removed because it couldn't see them on screen (shown as a note under the list). */
  removedMarkers?: string[];
  /** The same markers with their spots on the screenshot (markers v2), so each is listed with its close-up. */
  removedPoints?: ScreenPoint[];
  /** Desktop: the game screen no longer matched this answer's screenshot, so its markers couldn't be placed on it. */
  markersUnplaced?: boolean;
  /** Visual answers (Nov 14 2026): the video (with 2-3 alternatives) or picture found for this answer, after it arrived. */
  visual?: import('./components/VisualCard').VisualData;
  /** Names the saved visual on the server, for "Not right". */
  visualRef?: string;
  /** The player marked the visual "Not right": it isn't shown again. */
  visualHidden?: boolean;
  /** Drawn answers (Nov 18 2026): the answer drawn on the player's screenshot or a wiki picture, or an illustration. */
  drawn?: import('./components/DrawnCard').DrawnData;
  /** The player marked the drawing "Not right". */
  drawnHidden?: boolean;
  /** Pop-up summary (Nov 19 2026): what to do now, shown and read aloud on the card over the game (utils/cardSummary). */
  summary?: string;
  /** The pop-up summary is being made (its own call, after the answer): the card waits for it. */
  summaryPending?: boolean;
  /** How many facts this answer taught (or re-confirmed for) the game knowledge base. */
  factsSaved?: number;
  /** Corrections to the guide this answer made (candidates to verify): "That's right" on it confirms their area. */
  correctionIds?: string[];
  /** The player reported this answer (Report this answer), and why. */
  reported?: 'harmful' | 'wrong' | 'other';
  /** The kind of question this answers (src/utils/questionType.ts), for the player's 👍 / 👎. */
  qtype?: string;
  /** The player's 👍 / 👎 on this answer, and what was wrong (a 👎's optional reason). */
  vote?: 'up' | 'down';
  voteReason?: 'place' | 'info' | 'marker' | 'unhelpful';
  /** Guide entries the answer used (a checked or flagship page): the "From the guide" badge links to them. */
  guideRefs?: { key: string; slug: string; area: string; entry?: string; name: string; kind?: EntryKind | 'step' | 'area' }[];
  /** Sources under the answer (Nov 16 2026): the pages it read, or the wiki pages of what it's about (SourceLinks). */
  sourceLinks?: { url: string; title: string; site: string }[];
  /** Hidden after an "offensive or harmful" report, until the player taps "Show anyway". */
  collapsed?: boolean;
  /** The compendium tab this message came from, when several were merged into one game (a divider shows the name). */
  fromCompendium?: string;
}

export interface PlaceGuess {
  name: string;
  sure: boolean;
  /** Other likely places, for one-tap correction. */
  options?: string[];
  /** Where in the story the AI thinks the player is (places are often visited more than once). */
  story?: string;
  storySure?: boolean;
  storyOptions?: string[];
}

export interface PersonalQuest {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
}

/**
 * The quest log's own state for a playthrough (utils/questLogView.ts): kept with it, so it's there next session.
 *   now     the answer whose steps are the current objective ("Set as Now"); its ticks are the answer's doneSteps
 *   pins    answers pinned to the log, newest first
 *   hidden  Watch out warnings hidden with their ✕, and answers whose "Set as Now" offer was closed (offer:<id>)
 *   held    guide entries an answer advised against (g:<area>:<id>), hidden only until the corrections check decides
 *           (group: correctionGroups id) and for at most HELD_DAYS: never for good on an answer's word alone
 */
export interface QuestLogState {
  now?: string;
  pins?: string[];
  hidden?: string[];
  held?: { id: string; group?: string; at: number }[];
  /**
   * Steps the player moved on from with the Now box's X (owner, Nov 19 2026, idea #3): not done and not gone. Kept in
   * "Earlier" (tap to make it Now again), and back by itself when the player returns to that place. msgId: a question's
   * objective the step was part of.
   */
  passed?: { id: string; text: string; place?: string; msgId?: string; at: number }[];
  /**
   * Earlier's session notes (owner, Nov 20 2026; utils/earlierSessions.ts): one sentence per play session, by the
   * session's start time; n: how many steps it had when the note was made (made again once it has grown).
   */
  notes?: Record<string, { t: string; n: number }>;
}

/** What Locate me saw the player doing (locateMe.ts parseDoing). */
export type PlaceDoing = { objective?: string; talkingTo?: string; activity?: string; names?: string[] };

export interface GameTab {
  id: string;
  name: string;
  icon?: string;
  activeSteamGame?: SteamGameData | null;
  messages: ChatMessage[];
  /**
   * The Talk tab's conversation (owner, Nov 30 2026): short spoken or typed back-and-forth, apart from the Ask
   * answers. Synced like messages (merged by id, utils tabMerge.ts); the newest TALK_KEEP are kept.
   */
  talk?: ChatMessage[];
  notes: string;
  personalQuests?: PersonalQuest[];
  /** Where the player is in this game. confirmed = the player picked or said it, not just the AI's guess. */
  /**
   * Where the player is in this playthrough. confirmed: the player said so (or the name was read on screen); sure: an
   * answer or Locate me was sure of it. checkedAt: when it was last set or checked (owner, Oct 31 2026: the quest log
   * shows the guide only for a place known since the game started or the tab was opened: utils/questLogView placeIsCurrent).
   * doing: what Locate me saw the player doing there (the objective on screen, who they talk to, names on screen): it
   * picks the guide steps for Now (utils/questLogView matchDoing). Dropped when the place changes.
   */
  place?: { name: string; confirmed: boolean; sure?: boolean; checkedAt?: number; story?: string; storyConfirmed?: boolean; doing?: PlaceDoing };
  /**
   * Guide steps loaded on the quest log (utils/guideSteps): a quest page's steps or a walkthrough's, in place of the
   * answer's objectives, until a newer answer (answerId: the answer they were loaded with) or the player unloads them.
   */
  guideSteps?: { kind: 'quest' | 'walk'; key: string; slug: string; name: string; from?: string; answerId?: string };
  /** The quest log (owner, Oct 30 2026; utils/questLogView.ts): the current objective, pins and hidden warnings. */
  questLog?: QuestLogState;
  /** The guide the player picked for a Steam app that holds several games (Mass Effect Legendary Edition: ME1 or ME2). */
  guideKey?: string;
  /**
   * Games-not-tabs (flag on; utils/spacesStore.ts toTabs): the name this playthrough's memory and progress are kept
   * under (the first keeps its old tab's), and the current playthrough (shown when a game has more than one).
   */
  memoryKey?: string;
  /** Games-not-tabs: the playthrough's deleted messages (GamePlaythrough.deletedMsgs), carried with the tab. */
  deletedMsgs?: Record<string, number>;
  playthrough?: { id: string; name: string; count: number };
  /** A space with no game yet ("Which game is this?"): its old compendium name is never shown. */
  unknownGame?: boolean;
  createdAt: number;
  lastActive: number;
}

/**
 * One space per game (games-not-tabs, owner Oct 27 2026; behind a flag until switched on): replaces compendium tabs.
 * What belongs to the game is here; what belongs to a run of it is in its playthroughs (GamePlaythrough).
 */
export interface GameSpace {
  /** A guide key when the game has a guide, else steam:<appId>, else name:<loose name>; tab:<tabId> = needs a game. */
  id: string;
  name: string;
  icon?: string;
  kind: 'game' | 'unsorted' | 'other';
  activeSteamGame?: SteamGameData | null;
  /** The game picked in a collection (Mass Effect Legendary Edition: ME2): the guide this space uses. */
  collectionPick?: string;
  notes: string;
  currentPlaythrough: string;
  /** The compendium tabs this space was made from (migration; never reused for anything else). */
  fromTabs: string[];
  createdAt: number;
  lastActive: number;
}

export interface GamePlaythrough {
  id: string;
  gameId: string;
  name: string;
  messages: ChatMessage[];
  personalQuests: PersonalQuest[];
  place?: GameTab['place'];
  guideSteps?: GameTab['guideSteps'];
  questLog?: GameTab['questLog'];
  /** Deleted questions and answers (message id -> when; Nov 20 2026): a copy that still has them can't bring them back. */
  deletedMsgs?: Record<string, number>;
  /**
   * The game names its playthrough memory (users/{uid}/playthrough/{playKey(name)}) and progress (settings.gameDone,
   * lower case) were kept under before: read from all of them, so nothing a merged tab remembered is left behind.
   */
  legacyGames: string[];
  createdAt: number;
  lastActive: number;
}

export interface BrowserTab {
  id: string;
  name: string;
  url: string;
}

export interface FavoriteBookmark {
  name: string;
  url: string;
  category?: string;
}

export interface AppSettings {
  aiMode: AiMode;
  /** The Talk tab (owner, Nov 30 2026): Immersive (the game's narrator, in character; ON unless false, Dec 1 2026) and, with it off, the voice it speaks in (else the Read aloud voice). */
  talkImmersive?: boolean;
  talkVoice?: string;
  /** Older versions saved writing style and voice independently (Dec 8 2026).
   * Ask now restores one exclusive choice from the saved voice selection. */
  talkNarrator?: boolean;
  fullNarrator?: boolean;
  theme: ColorTheme;
  themePicked?: boolean;
  chatFont: ChatFont;
  chatFontSize: number;
  tabFontSize: number;
  soundEnabled: boolean;
  dockPosition: DockPosition;
  windowOpacity: number;
  uiScale?: number;
  steamId: string;
  steamName?: string;
  steamAvatar?: string;
  ttsVoice: string;
  customApiKey?: string;
  openAiApiKey?: string;
  hideAppShortcut: string;
  /**
   * Learned detection (games-not-tabs): what the player said each program beyond Steam is (src/utils/learnedGames.ts),
   * so it's never asked again; { none: true } = not a game.
   */
  learnedPrograms?: Record<string, { name: string; appId?: number } | { none: true }>;
  /**
   * The "free your mouse" tips (many games lock the cursor; the show/hide shortcut frees it): how many times the quest
   * log's hint has been shown prominently (after 10 it's a subtle line), whether it was dismissed with its ×, and how
   * many times the panel's "Mouse unlocked" toast has shown (it stops after 10).
   */
  mouseTips?: { logSeen?: number; dismissed?: boolean; toastSeen?: number };
  voiceInputShortcut: string;
  autoScreenshotShortcut: string;
  /**
   * The quest log's keys (desktop): tick the highlighted objective, and move the highlight to the next unticked one,
   * without taking the mouse. Registered only while the quest log is on screen (default Ctrl+Shift+Enter, Ctrl+Shift+Down).
   */
  trackerTickShortcut?: string;
  trackerNextShortcut?: string;
  /** Show or put away the quest log (default Ctrl+Shift+L). */
  questLogShortcut?: string;
  /** Locate me from anywhere (default Ctrl+Shift+K). */
  locateShortcut?: string;
  /** The quick menu (the wheel) from the keyboard: hold and point with the mouse, or tap (default Alt+Q). */
  quickMenuShortcut?: string;
  /** When the Quest Compendium button (a macro button sending the quick menu shortcut) last passed Settings' test. */
  qcButtonWorkedAt?: number;
  /** The Quest Compendium button picked on a D-input controller (Settings: press it), read directly; null: the maker's default (the 8BitDo's R4). */
  qcPadButton?: { vendorId: number; productId: number; button: number } | null;
  /** How the player set up their Quest Compendium button (Settings card), to show the matching steps. */
  qcButtonRoute?: 'steam' | 'elite' | 'software' | 'none';
  /** The one key the Quest Compendium button sends (default backslash, the key under Backspace; Steam Input presses Alt+Q unreliably). */
  qcButtonKey?: string;
  /** The microphone for voice questions (a device id; empty: Windows' default). Nov 18 2026: a DualSense's mic. */
  micDeviceId?: string;
  /** Find the markers again on the screen as it is now (default Ctrl+Shift+M; markers v2). */
  findMarkersShortcut?: string;
  enableThematicBanners?: boolean;
  /** Legacy preferences are still accepted. Both layouts now use scalable typography and icons. */
  uiStyle?: UiStyle;
  /** Interface + AI answer language. */
  language?: 'en' | 'es' | 'pt' | 'de' | 'fr' | 'ru' | 'ja' | 'ko' | 'zh';
  /** Controller support (on by default) and the held chord that shows / hides the desktop overlay. */
  controllerEnabled?: boolean;
  /**
   * How the controller opens the quick menu (electron/padCombo.cjs): a 1-second hold of L3 + R3 (default since Nov 17
   * 2026), of View + Menu, or of the Xbox / PS button, a double-tap of View, a custom combo (controllerCustom), or off.
   * Older values still work.
   */
  controllerToggle?: 'hold-guide' | 'hold-view-menu' | 'double-view' | 'hold-ls-rs' | 'custom' | 'off' | 'back+start' | 'ls+rs' | 'lb+rb+back';
  /** A custom show / hide combo: its buttons (XInput names: a, b, x, y, lb, rb, back, start, ls, rs) and its timing. */
  controllerCustom?: { buttons: string[]; mode: 'hold' | 'double' };
  /** Pop-up answers over the game (desktop): their size (Small / Medium / Large) and corner. */
  popupSize?: 's' | 'm' | 'l';
  popupCorner?: 'tr' | 'tl' | 'br' | 'bl';
  /** Asking from the panel while a game runs: the panel slides away and the answer pops up (default on). */
  popupHidePanel?: boolean;
  /** Read the pop-up's summary aloud (default on; the card's speaker button turns it off too). */
  popupReadAloud?: boolean;
  /** Talk (Dec 1 2026): after a reply, listen 8 s for the player's answer, over the game and in the Talk tab (default off). */
  talkRelisten?: boolean;
  /** Talk over the game (Dec 1 2026): every other app quieter while it listens and speaks (default on). */
  talkQuietGame?: boolean;
  /**
   * The orb (owner, Nov 19 2026): a glass orb in the pop-up's corner while the panel is away, which answers grow out of
   * and fold back into, in place of the book spine at the screen edge (default on; off brings the spine back).
   */
  popupOrb?: boolean;
  /** The orb's look (owner, Nov 21 2026): the glass orb (default) or the app's icon, floating and glowing. */
  popupOrbStyle?: 'orb' | 'icon' | 'q';
  /** "Where was I?" (session companion step 1): a recap card when a game starts after a day or more (default on). */
  recapCard?: boolean;
  /** The open combo was moved off View + Menu to L3 + R3 (once, Nov 17 2026; App.tsx). */
  padComboMoved?: boolean;
  /** Hold to talk on the controller while the overlay is open (default 'y'; 'off' turns it off). */
  controllerTalk?: 'y' | 'x' | 'lb' | 'rb' | 'off';
  /** Controller mode: which buttons the app names (Xbox, PlayStation, Nintendo, Steam Deck), or 'auto' (default). */
  controllerStyle?: 'auto' | 'xbox' | 'playstation' | 'nintendo' | 'deck';
  /**
   * The quest log's tick and cycle buttons (off by default): hold the show / hide combo's first button and press this
   * one (electron/padCombo.cjs chordFor).
   */
  controllerTick?: 'up' | 'a' | 'off';
  controllerNext?: 'right' | 'rb' | 'off';
  /** Locate me on the controller: the same modifier and this button (default the d-pad's down). */
  controllerLocate?: 'down' | 'x' | 'off';
  /** Immersive mode: after a hold-to-talk question the panel steps aside and the answer is read aloud (default on). */
  immersiveReadAloud?: boolean;
  /** Desktop: screenshot the game just before the overlay opens (for games that pause when they lose focus). */
  snapshotOnOpen?: boolean;
  /**
   * On-screen markers (Settings, experimental, on by default): the AI points at things in the screenshot. Off: answers
   * aren't asked for markers (no tokens spent), no marker window, no markers card or checklist under answers. Markers
   * never feed the quest log (its "From your last answer" comes from the answer's steps).
   */
  showPointersOnScreen?: boolean;
  /**
   * Playthrough memory (utils/playthrough.ts, on by default): off, nothing is noted about the player's playthrough
   * (choices, key items, what's done) and none of it is sent with questions.
   */
  playthroughMemory?: boolean;
  /** Desktop: markers stay on the things they point at while the game scrolls. */
  stickyPointers?: boolean;
  /** Desktop: markers show up in screenshots and screen recordings. */
  markersInRecordings?: boolean;
  /** Desktop: how long markers stay on screen, in seconds (0 = until hidden or the scene changes). */
  markerLifetime?: number;
  /** Desktop: switch to the running game's tab when a game starts (on by default; utils/runningGame.ts followRunning). */
  autoSwitchGames?: boolean;
  /** Games (runningId) whose automatically opened tab the player undid: offered after that, never opened again (Nov 19 2026). */
  noAutoTab?: string[];
  /** Where the player is in each game (keyed by game name, lowercase), so a new compendium starts from it. */
  gameProgress?: Record<string, { name: string; confirmed: boolean; story?: string; storyConfirmed?: boolean }>;
  /** Per game (same key as gameProgress): what the player has already done, most recent first (utils/progressMemory). */
  gameDone?: Record<string, DoneItem[]>;
  /** Guide ticks ("gameKey:slug" -> entry ids), synced with the account so they follow the player across devices. */
  guideDone?: Record<string, string[]>;
}

export interface SyncEventLog {
  id: string;
  timestamp: number;
  timeFormatted: string;
  type: string;
  details: string;
  isError?: boolean;
}

export interface CloudSyncDiagnostics {
  accountEmail: string | null;
  uid: string | null;
  uidLast6: string | null;
  subscriptionStatus: string;
  isInitializing: boolean;
  isListenerAttached: boolean;
  lastSnapshotTime: number | null;
  lastSnapshotFromCache: boolean | null;
  lastSnapshotPendingWrites: boolean | null;
  localTabsCount: number;
  cloudTabsCount: number | null;
  estimatedUploadSizeBytes: number;
  estimatedUploadSizeKb: number;
  lastSuccessfulWriteTime: number | null;
  lastWriteError: { code?: string; message: string; timestamp: number } | null;
  eventLogs: SyncEventLog[];
  copyDiagnostics: () => Promise<boolean>;
  getSummaryText: () => string;
  triggerSyncNow?: () => Promise<boolean>;
  addEvent?: (type: string, details: string, isError?: boolean) => void;
}
