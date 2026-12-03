/**
 * The community Discord (owner, Dec 3 2026: "asking players to come to the discord for any issues they are having or
 * suggestions for the app"). The same invite as the website's Join the Discord button.
 */
export const DISCORD_INVITE = 'https://discord.gg/WxdgNMXWyg';

/** Opens the invite in the player's browser (the desktop app never shows it inside its own windows). */
export function openDiscord(): void {
  const api = (window as any).electronAPI;
  if (api?.openExternal) api.openExternal(DISCORD_INVITE);
  else window.open(DISCORD_INVITE, '_blank', 'noopener,noreferrer');
}

/** The Discord logo, drawn in the current text color. */
export const DISCORD_PATH = 'M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18.2 18.2 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.6.1 18.1a19.7 19.7 0 0 0 6 3l1.3-2a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.6 19.6 0 0 0 6-3c.5-5.2-.9-9.7-3.6-13.7ZM8 15.3c-1.2 0-2.2-1.1-2.2-2.5S6.8 10.3 8 10.3s2.2 1.1 2.2 2.5-1 2.5-2.2 2.5Zm8 0c-1.2 0-2.2-1.1-2.2-2.5s1-2.5 2.2-2.5 2.2 1.1 2.2 2.5-1 2.5-2.2 2.5Z';
