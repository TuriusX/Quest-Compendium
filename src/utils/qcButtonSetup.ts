/**
 * Which Quest Compendium button setup fits the controller the app sees (Settings' button card; owner, Dec 2 2026:
 * "the software can detect the controller and have good instructions ... depending on which controller you're using").
 * Pure, so it can be tested. The steps were checked against each maker's own documentation on Dec 2 2026:
 *   8BitDo: no keyboard keys in its software; in D-input mode the app reads its extra buttons itself (R4 = button 18).
 *   GameSir G7 Pro: GameSir Nexus maps buttons to keys, in the controller's XInput mode (hold Xbox + Share 3 s).
 *   Xbox Elite Series 2: Xbox Accessories maps a paddle to a key (USB or the Xbox Wireless Adapter, not Bluetooth).
 *   DualSense Edge, Elite Series 1 and other Xbox-style controllers: no keyboard keys in their own apps; Steam Input
 *   maps any button to a key in games started from Steam.
 */
export type SeenController = { name: string; vendorId: number; productId: number; sending: boolean; readHere: boolean; xinput?: boolean; qcButton: number };
export type Seen = { hid: SeenController[]; xinput: number; playstation: boolean };
export type SetupKind = '8bitdo-dinput' | '8bitdo-xinput' | 'gamesir' | 'elite2' | 'steam' | 'dinput' | 'none';
export type Setup = { kind: SetupKind; name: string; mode: 'dinput' | 'xinput' | 'playstation' | ''; ready: boolean };

const EIGHTBITDO = 0x2dc8, GAMESIR = 0x3537, MICROSOFT = 0x045e, SONY = 0x054c;

/** The controller the card is about (the first one that tells the most), and its setup. */
export function setupFor(seen: Seen | null): Setup {
  const hid = seen?.hid || [];
  const name = (c?: SeenController) => (c?.name || '').replace(/\s+/g, ' ').trim();
  // An 8BitDo read directly (D-input): its R4 already works.
  const eightIn = hid.find((c) => c.vendorId === EIGHTBITDO && c.readHere);
  if (eightIn) return { kind: '8bitdo-dinput', name: name(eightIn), mode: 'dinput', ready: eightIn.qcButton > 0 };
  const eightX = hid.find((c) => c.vendorId === EIGHTBITDO);
  if (eightX) return { kind: '8bitdo-xinput', name: name(eightX), mode: 'xinput', ready: false };
  const gamesir = hid.find((c) => c.vendorId === GAMESIR);
  if (gamesir) return { kind: 'gamesir', name: name(gamesir), mode: gamesir.readHere ? 'dinput' : 'xinput', ready: false };
  const elite = hid.find((c) => c.vendorId === MICROSOFT && /elite/i.test(c.name) && /series\s*2/i.test(c.name));
  if (elite) return { kind: 'elite2', name: name(elite), mode: 'xinput', ready: false };
  // Any other controller read directly: the player presses the button they want, and that's it.
  const direct = hid.find((c) => c.readHere && c.sending);
  if (direct) return { kind: 'dinput', name: name(direct), mode: 'dinput', ready: direct.qcButton > 0 };
  const other = hid.find((c) => c.vendorId === SONY) || hid.find((c) => c.xinput || c.vendorId === MICROSOFT) || hid[0];
  if (other || (seen?.xinput || 0) > 0 || seen?.playstation) {
    return { kind: 'steam', name: name(other), mode: other?.vendorId === SONY || seen?.playstation ? 'playstation' : 'xinput', ready: false };
  }
  return { kind: 'none', name: '', mode: '', ready: false };
}

/** How many numbered steps each setup has (their text: qcb.s.<kind>.<n>). */
export const SETUP_STEPS: Record<SetupKind, number> = { '8bitdo-dinput': 1, '8bitdo-xinput': 2, gamesir: 3, elite2: 3, steam: 3, dinput: 1, none: 1 };
