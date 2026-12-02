/**
 * Dev session store — Member 1 (D013).
 *
 * This project has NO authentication backend (Worker = tutor stub only).
 * The entry/login flow therefore uses a client-side dev session that is
 * explicitly labeled demo-grade:
 *
 * - The only accepted account is the owner-approved dev default
 *   admin@email.com / admin123123 (D011). The password is compared in
 *   memory and NEVER stored, persisted, or logged anywhere.
 * - "Remember me" persists ONLY the email + role flag in localStorage
 *   (SDD §10.2-style persistence is Member 4's pending scope; this is the
 *   minimal, documented session mechanism). Unchecked → sessionStorage,
 *   cleared when the tab closes.
 * - A real auth API replaces `signIn` and `restoreSession`; the store shape
 *   is the integration contract for that swap.
 */

export type Role = "admin" | "user";

export interface DevSession {
  email: string;
  role: Role;
}

const DEV_ADMIN_EMAIL = "admin@email.com";
const DEV_ADMIN_PASSWORD = "admin123123"; // dev-default only; never persisted
const STORAGE_KEY = "sarll-dev-session";

function readStore(persistent: boolean): Storage {
  return persistent ? window.localStorage : window.sessionStorage;
}

/** Validate credentials against the dev default. Returns the session on success. */
export function signIn(
  email: string,
  password: string,
  remember: boolean
): DevSession | null {
  if (
    email.trim().toLowerCase() === DEV_ADMIN_EMAIL &&
    password === DEV_ADMIN_PASSWORD
  ) {
    const session: DevSession = { email: email.trim().toLowerCase(), role: "admin" };
    readStore(remember).setItem(STORAGE_KEY, JSON.stringify(session));
    // Keep the other store clean so exactly one session exists.
    readStore(!remember).removeItem(STORAGE_KEY);
    return session;
  }
  return null;
}

/** Restore a remembered session on load, if any. */
export function restoreSession(): DevSession | null {
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as DevSession;
      if (parsed?.email && (parsed.role === "admin" || parsed.role === "user")) {
        return parsed;
      }
    } catch {
      // Corrupt entry: drop it.
      store.removeItem(STORAGE_KEY);
    }
  }
  return null;
}

/** Clear the session (sign out) from whichever store holds it. */
export function signOut(): void {
  window.sessionStorage.removeItem(STORAGE_KEY);
  window.localStorage.removeItem(STORAGE_KEY);
}
