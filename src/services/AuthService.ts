/**
 * Auth service — Member 1, wired to the real Worker auth API (D014,
 * commit 57a4eaa). Supersedes the D011 client-side dev-default login.
 *
 * API contract (verified in worker/index.ts):
 *   POST /api/auth/login   {email, password}        → {token, user:{id,email,roles[]}} | 401
 *   GET  /api/auth/session  (Bearer)                → {user:{id,email,roles[]}} | 401
 *   POST /api/auth/logout   (Bearer)                → 204 | 401
 *
 * Token handling: the HMAC-signed token is stored so the session survives
 * reloads — sessionStorage when "remember me" is unchecked, localStorage
 * when checked (same rule as D013). The token is never logged. The role
 * ALWAYS comes from the server response (user_roles table via the Worker)
 * and is re-verified against /api/auth/session on restore — the frontend
 * never trusts a client-supplied role.
 */

export type Role = "admin" | "user" | "educator" | "researcher";

export interface AuthUser {
  id: string;
  email: string;
  roles: Role[];
}

export interface Session {
  token: string;
  user: AuthUser;
}

const STORAGE_KEY = "sarll-session";

function store(persistent: boolean): Storage {
  return persistent ? window.localStorage : window.sessionStorage;
}

export type AuthError = "invalid-credentials" | "network" | "unauthorized";

export class ApiAuthError extends Error {
  constructor(public kind: AuthError) {
    super(kind);
  }
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new ApiAuthError("network");
  }
}

/** Sign in against the real API. Throws ApiAuthError on failure. */
export async function signIn(
  email: string,
  password: string,
  remember: boolean
): Promise<Session> {
  const res = await apiFetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (res.status === 401 || res.status === 403) {
    throw new ApiAuthError("invalid-credentials");
  }
  if (!res.ok) {
    throw new ApiAuthError("network");
  }
  const data = (await res.json()) as Session;
  store(remember).setItem(STORAGE_KEY, JSON.stringify(data));
  store(!remember).removeItem(STORAGE_KEY);
  return data;
}

/**
 * Restore the session on load: read the stored token, then RE-VERIFY it
 * against /api/auth/session. A stale/expired token is discarded — the
 * server, not the client, decides whether the session is still valid.
 */
export async function restoreSession(): Promise<Session | null> {
  for (const s of [window.sessionStorage, window.localStorage]) {
    const raw = s.getItem(STORAGE_KEY);
    if (!raw) continue;
    try {
      const { token } = JSON.parse(raw) as Session;
      const res = await apiFetch("/api/auth/session", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const { user } = (await res.json()) as { user: AuthUser };
        const session: Session = { token, user };
        s.setItem(STORAGE_KEY, JSON.stringify(session));
        return session;
      }
      // 401: expired/invalid — drop it.
      s.removeItem(STORAGE_KEY);
    } catch {
      s.removeItem(STORAGE_KEY);
    }
  }
  return null;
}

/** Sign out: tell the API (client drops its token either way). */
export async function signOut(): Promise<void> {
  const raw =
    window.sessionStorage.getItem(STORAGE_KEY) ??
    window.localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const { token } = JSON.parse(raw) as Session;
      await apiFetch("/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Network failure: still clear locally — the token is short-lived
      // and server-side revocation is future work.
    }
  }
  window.sessionStorage.removeItem(STORAGE_KEY);
  window.localStorage.removeItem(STORAGE_KEY);
}
