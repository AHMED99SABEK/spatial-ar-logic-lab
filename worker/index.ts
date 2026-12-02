/**
 * Worker entry — auth API (D014) + the /api/tutor stub (Member 4).
 *
 * Auth routes (Cloudflare D1, SQLite):
 *   POST /api/auth/login   {email, password}        → {token, user}
 *   GET  /api/auth/session  (Bearer)                → {user} | 401
 *   POST /api/auth/logout   (Bearer)                → 204 (stateless tokens; client drops it)
 *   GET  /api/me/profile    (Bearer)                → profile + interests (read-only for now)
 *
 * Passwords: PBKDF2-SHA256 (worker/auth.ts). Sessions: HMAC-signed tokens.
 * Role is read from user_roles — NEVER from the email address (spec §8).
 * The dev-default admin is seeded idempotently by migrations/0002_seed_dev.sql.
 */

import { bearerFrom, issueToken, verifyPassword, verifyToken } from "./auth";

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB?: D1Database;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  AUTH_SECRET?: string;
}

interface ExportedHandlerShape {
  fetch(request: Request, env: Env): Promise<Response>;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SESSION_TTL_S = 60 * 60 * 24 * 7; // 7 days

interface DbUser {
  id: string;
  email: string;
  password_hash: string;
  email_verified: number;
  account_status: string;
}

function authSecret(env: Env): string {
  // Dev fallback keeps local runs working; production must set AUTH_SECRET.
  return env.AUTH_SECRET ?? "dev-only-insecure-secret-rotate-me";
}

async function loadUser(env: Env, email: string): Promise<DbUser | null> {
  if (!env.DB) return null;
  const row = await env.DB
    .prepare("SELECT id, email, password_hash, email_verified, account_status FROM users WHERE email = ?")
    .bind(email.trim().toLowerCase())
    .first<DbUser>();
  return row ?? null;
}

async function loadRoles(env: Env, userId: string): Promise<string[]> {
  if (!env.DB) return [];
  const rows = await env.DB
    .prepare(
      "SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?"
    )
    .bind(userId)
    .all<{ name: string }>();
  return rows.results.map((r) => r.name);
}

const worker: ExportedHandlerShape = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // ---------- Auth API (D014) ----------
    if (url.pathname === "/api/auth/login") {
      if (request.method !== "POST") return json({ error: "method-not-allowed" }, 405);
      if (!env.DB) return json({ error: "database-unavailable" }, 503);
      let body: { email?: string; password?: string };
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid-json" }, 400);
      }
      const email = body.email?.trim().toLowerCase();
      const password = body.password ?? "";
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
        return json({ error: "invalid-credentials" }, 401);
      }
      const user = await loadUser(env, email);
      // Uniform failure: no account-existence leak.
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return json({ error: "invalid-credentials" }, 401);
      }
      if (user.account_status !== "active") {
        return json({ error: "account-disabled" }, 403);
      }
      const roles = await loadRoles(env, user.id);
      const now = Math.floor(Date.now() / 1000);
      await env.DB
        .prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?")
        .bind(now, now, user.id)
        .run();
      await env.DB
        .prepare(
          "INSERT INTO activity_logs (id, user_id, activity_type, created_at) VALUES (?, ?, 'login', ?)"
        )
        .bind(crypto.randomUUID(), user.id, now)
        .run();
      const token = await issueToken(
        { sub: user.id, email: user.email, roles, exp: now + SESSION_TTL_S },
        authSecret(env)
      );
      return json({ token, user: { id: user.id, email: user.email, roles } }, 200);
    }

    if (url.pathname === "/api/auth/session") {
      if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
      const token = bearerFrom(request);
      const claims = token ? await verifyToken(token, authSecret(env)) : null;
      if (!claims) return json({ error: "unauthorized" }, 401);
      return json({ user: { id: claims.sub, email: claims.email, roles: claims.roles } }, 200);
    }

    if (url.pathname === "/api/auth/logout") {
      if (request.method !== "POST") return json({ error: "method-not-allowed" }, 405);
      // Stateless tokens: logout = client discards the token. Route exists so
      // the frontend has a real endpoint to call (and for future revocation).
      const token = bearerFrom(request);
      const claims = token ? await verifyToken(token, authSecret(env)) : null;
      if (!claims) return json({ error: "unauthorized" }, 401);
      return new Response(null, { status: 204 });
    }

    if (url.pathname === "/api/me/profile") {
      if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
      const token = bearerFrom(request);
      const claims = token ? await verifyToken(token, authSecret(env)) : null;
      if (!claims || !env.DB) return json({ error: "unauthorized" }, 401);
      const profile = await env.DB
        .prepare("SELECT * FROM profiles WHERE user_id = ?")
        .bind(claims.sub)
        .first();
      const interests = await env.DB
        .prepare(
          "SELECT i.name FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE ui.user_id = ?"
        )
        .bind(claims.sub)
        .all<{ name: string }>();
      return json({ profile, interests: interests.results.map((r) => r.name) }, 200);
    }

    // ---------- Tutor stub (Member 4, unchanged) ----------
    if (url.pathname === "/api/tutor") {
      if (request.method !== "POST") {
        return json({ error: "method-not-allowed" }, 405);
      }
      if (!request.headers.get("Content-Type")?.includes("application/json")) {
        return json({ error: "unsupported-media-type" }, 415);
      }
      // Member 4: full validation + upstream call per SDD 9.4.
      return json({ reply: "", error: "tutor-not-implemented" }, 501);
    }

    return env.ASSETS.fetch(request);
  },
};

export default worker;
