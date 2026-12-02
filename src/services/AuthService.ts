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

export type AuthError =
  | "invalid-credentials"
  | "network"
  | "unauthorized"
  | "email-exists"
  | "validation";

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

/**
 * Register a new account via POST /api/auth/register (D017). On success the
 * server returns a session token (the new user is signed in with the
 * server-assigned default role) plus a verification state object — email
 * delivery is Member 4's pending integration, so `emailVerified` starts
 * false and nothing here claims an email was sent. Throws ApiAuthError
 * with kind 'email-exists' (409) or 'validation' (422).
 */
export async function register(
  email: string,
  password: string,
  fullName: string,
  remember: boolean
): Promise<Session & { emailVerified: boolean }> {
  const res = await apiFetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, fullName }),
  });
  if (res.status === 409) throw new ApiAuthError("email-exists");
  if (res.status === 422) throw new ApiAuthError("validation");
  if (!res.ok) throw new ApiAuthError("network");
  const data = (await res.json()) as Session & {
    verification?: { emailVerified: boolean };
  };
  const session: Session = { token: data.token, user: data.user };
  store(remember).setItem(STORAGE_KEY, JSON.stringify(session));
  store(!remember).removeItem(STORAGE_KEY);
  return { ...session, emailVerified: data.verification?.emailVerified ?? false };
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

/** ---------- Profile & onboarding (D016) ---------- */

export interface StoredProfile {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  matric_id: string | null;
  institution_id: string | null;
  programme: string | null;
  year_level: string | null;
  completion_status: "incomplete" | "complete" | "skipped";
}

export interface OnboardingState {
  email_verified_at: number | null;
  profile_completed_at: number | null;
  onboarding_completed_at: number | null;
  onboarding_version: number;
}

export interface ProfilePayload {
  fullName: string;
  matricId?: string;
  institutionId?: string; // DB id, e.g. "inst-utm"
  programme?: string;
  yearLevel?: string;
  avatarUrl?: string | null;
  completionStatus?: "incomplete" | "complete" | "skipped";
  interests?: string[]; // DB ids, e.g. "int-ar"
}

/** Authed fetch helper for the /api/me/* family; throws ApiAuthError. */
async function authedApi(
  path: string,
  init: RequestInit
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const raw =
    window.sessionStorage.getItem(STORAGE_KEY) ??
    window.localStorage.getItem(STORAGE_KEY);
  if (!raw) throw new ApiAuthError("unauthorized");
  const { token } = JSON.parse(raw) as Session;
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiAuthError("network");
  }
  let body: unknown = null;
  if (res.status !== 204) {
    try {
      body = await res.json();
    } catch {
      /* empty body */
    }
  }
  return { ok: res.ok, status: res.status, body };
}

/** GET /api/me/profile → { profile, interests, onboarding }. */
export async function getMyProfile(): Promise<{
  profile: StoredProfile | null;
  interests: string[]; // interest ids
  onboarding: OnboardingState | null;
}> {
  const res = await authedApi("/api/me/profile", { method: "GET" });
  if (res.status === 401) throw new ApiAuthError("unauthorized");
  if (!res.ok) throw new ApiAuthError("network");
  return res.body as {
    profile: StoredProfile | null;
    interests: string[];
    onboarding: OnboardingState | null;
  };
}

/** PUT /api/me/profile — save profile + interests for the signed-in user. */
export async function saveMyProfile(payload: ProfilePayload): Promise<void> {
  const res = await authedApi("/api/me/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) throw new ApiAuthError("unauthorized");
  if (res.status === 422) throw new ApiAuthError("invalid-credentials"); // validation shape
  if (!res.ok) throw new ApiAuthError("network");
}

/** PUT /api/me/onboarding — persist onboarding completion. */
export async function completeOnboarding(completed: boolean): Promise<void> {
  const res = await authedApi("/api/me/onboarding", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ completed }),
  });
  if (res.status === 401) throw new ApiAuthError("unauthorized");
  if (!res.ok) throw new ApiAuthError("network");
}
