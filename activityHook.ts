/**
 * A nudge after player activity is counted (a question, a Talk reply, a new account, an install step), so the record
 * alerts (records.ts) can look for a broken record soon after it happens. The server sets the hook; anywhere else
 * (tests, scripts) it does nothing. Kept apart so searchGuard, signupPing and funnel don't import records.ts.
 */
let hook: () => void = () => {};
export function setActivityHook(f: () => void): void { hook = f; }
export function activityHappened(): void {
  try { hook(); } catch { /* never in the way of the request */ }
}
