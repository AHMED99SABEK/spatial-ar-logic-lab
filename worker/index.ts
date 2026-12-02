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

import { bearerFrom, hashPassword, issueToken, verifyPassword, verifyToken } from "./auth";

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

interface ProfileSave {
  fullName?: string;
  avatarUrl?: string | null;
  matricId?: string;
  institutionId?: string;
  programme?: string;
  yearLevel?: string;
  completionStatus?: "incomplete" | "complete" | "skipped";
  interests?: string[];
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
    if (url.pathname === "/api/auth/register") {
      // Registration (D017): creates a real account in D1. Server-side
      // validation only; duplicate emails are rejected; passwords hashed
      // with the established PBKDF2 scheme; default role is 'user' —
      // admin is NEVER granted through registration. Response never
      // leaks whether an account exists beyond the duplicate case the
      // user themselves just triggered. Email delivery/verification is
      // Member 4's scope: the account is created with email_verified=0
      // and a 'pending' verification state; the Worker exposes a
      // session token so the user can proceed — verification enforcement
      // (blocking unverified users) is deliberately NOT applied yet and
      // is Member 4's call with the real email service.
      if (request.method !== "POST") return json({ error: "method-not-allowed" }, 405);
      if (!env.DB) return json({ error: "database-unavailable" }, 503);
      let body: { email?: string; password?: string; fullName?: string };
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid-json" }, 400);
      }
      const email = body.email?.trim().toLowerCase() ?? "";
      const password = body.password ?? "";
      const fullName = body.fullName?.trim() ?? "";
      const errors: string[] = [];
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("email");
      if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
        errors.push("password");
      }
      if (!fullName) errors.push("fullName");
      if (errors.length > 0) return json({ error: "validation", fields: errors }, 422);

      const existing = await loadUser(env, email);
      if (existing) return json({ error: "email-exists" }, 409);

      const id = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      const passwordHash = await hashPassword(password, id); // per-user salt
      // Batch: account + default 'user' role + empty profile row (profile
      // page fills it later) + onboarding base — all-or-nothing, and the
      // UNIQUE(email) constraint is the race-safe duplicate guard.
      try {
        await env.DB.batch([
          env.DB
            .prepare(
              `INSERT INTO users (id, email, password_hash, email_verified, account_status, created_at, updated_at)
               VALUES (?, ?, ?, 0, 'active', ?, ?)`
            )
            .bind(id, email, passwordHash, now, now),
          env.DB
            .prepare(
              "INSERT INTO user_roles (user_id, role_id, granted_at) VALUES (?, 'role-user', ?)"
            )
            .bind(id, now),
          env.DB
            .prepare(
              `INSERT INTO profiles (user_id, full_name, completion_status, created_at, updated_at)
               VALUES (?, ?, 'incomplete', ?, ?)`
            )
            .bind(id, fullName, now, now),
          env.DB
            .prepare(
              `INSERT INTO onboarding_progress (user_id, onboarding_version, updated_at)
               VALUES (?, 1, ?)`
            )
            .bind(id, now),
        ]);
      } catch (err) {
        // UNIQUE race (two concurrent registers) or D1 failure — surface a
        // safe duplicate answer, never internals.
        const msg = String(err);
        if (msg.includes("UNIQUE")) return json({ error: "email-exists" }, 409);
        return json({ error: "registration-failed" }, 500);
      }
      // Registration session: the new user is signed in immediately with
      // their server-assigned role so the journey can continue.
      const roles = await loadRoles(env, id);
      const token = await issueToken(
        { sub: id, email, roles, exp: now + SESSION_TTL_S },
        authSecret(env)
      );
      return json(
        {
          token,
          user: { id, email, roles },
          verification: { emailVerified: false, provider: "pending" },
        },
        201
      );
    }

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
      const token = bearerFrom(request);
      const claims = token ? await verifyToken(token, authSecret(env)) : null;
      if (!claims || !env.DB) return json({ error: "unauthorized" }, 401);

      if (request.method === "GET") {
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
        const onboarding = await env.DB
          .prepare(
            "SELECT email_verified_at, profile_completed_at, onboarding_completed_at, onboarding_version FROM onboarding_progress WHERE user_id = ?"
          )
          .bind(claims.sub)
          .first();
        return json(
          { profile, interests: interests.results.map((r) => r.name), onboarding },
          200
        );
      }

      if (request.method === "PUT") {
        // Save profile + interests for the AUTHENTICATED user only (claims.sub
        // — a client-supplied user id is never trusted). Validates and
        // upserts atomically-ish via batch.
        let body: ProfileSave;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid-json" }, 400);
        }
        const errors: string[] = [];
        if (!body.fullName?.trim()) errors.push("fullName");
        if (body.institutionId && !/^[a-z0-9-]+$/.test(body.institutionId)) errors.push("institutionId");
        if (body.interests !== undefined && !Array.isArray(body.interests)) errors.push("interests");
        if (body.completionStatus && !["incomplete", "complete", "skipped"].includes(body.completionStatus)) {
          errors.push("completionStatus");
        }
        if (errors.length > 0) return json({ error: "validation", fields: errors }, 422);

        const now = Math.floor(Date.now() / 1000);
        const statements: D1PreparedStatement[] = [];
        statements.push(
          env.DB
            .prepare(
              `INSERT INTO profiles
                 (user_id, full_name, avatar_url, matric_id, institution_id, programme, year_level, completion_status, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(user_id) DO UPDATE SET
                 full_name = excluded.full_name,
                 avatar_url = excluded.avatar_url,
                 matric_id = excluded.matric_id,
                 institution_id = excluded.institution_id,
                 programme = excluded.programme,
                 year_level = excluded.year_level,
                 completion_status = excluded.completion_status,
                 updated_at = excluded.updated_at`
            )
            .bind(
              claims.sub,
              body.fullName!.trim(),
              body.avatarUrl ?? null,
              body.matricId?.trim() || null,
              body.institutionId ?? null,
              body.programme ?? null,
              body.yearLevel ?? null,
              body.completionStatus ?? "incomplete",
              now,
              now
            )
        );
        // Replace the user's interest set with the submitted one (validated
        // against the interests table — unknown ids are rejected).
        if (Array.isArray(body.interests)) {
          const wanted = [...new Set(body.interests)];
          if (wanted.some((id) => !/^[a-z0-9-]+$/.test(id))) {
            return json({ error: "validation", fields: ["interests"] }, 422);
          }
          statements.push(
            env.DB.prepare("DELETE FROM user_interests WHERE user_id = ?").bind(claims.sub)
          );
          for (const id of wanted) {
            statements.push(
              env.DB
                .prepare("INSERT OR IGNORE INTO user_interests (user_id, interest_id) VALUES (?, ?)")
                .bind(claims.sub, id)
            );
          }
        }
        // Stamp onboarding progress: profile step done when saved complete.
        if (body.completionStatus === "complete") {
          statements.push(
            env.DB
              .prepare(
                `INSERT INTO onboarding_progress (user_id, profile_completed_at, onboarding_version, updated_at)
                 VALUES (?, ?, 1, ?)
                 ON CONFLICT(user_id) DO UPDATE SET
                   profile_completed_at = COALESCE(onboarding_progress.profile_completed_at, excluded.profile_completed_at),
                   updated_at = excluded.updated_at`
              )
              .bind(claims.sub, now, now)
          );
        }
        await env.DB.batch(statements);
        return json({ ok: true }, 200);
      }

      return json({ error: "method-not-allowed" }, 405);
    }

    if (url.pathname === "/api/me/onboarding") {
      if (request.method !== "PUT") return json({ error: "method-not-allowed" }, 405);
      const token = bearerFrom(request);
      const claims = token ? await verifyToken(token, authSecret(env)) : null;
      if (!claims || !env.DB) return json({ error: "unauthorized" }, 401);
      let body: { completed?: boolean };
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid-json" }, 400);
      }
      if (typeof body.completed !== "boolean") {
        return json({ error: "validation", fields: ["completed"] }, 422);
      }
      const now = Math.floor(Date.now() / 1000);
      await env.DB
        .prepare(
          `INSERT INTO onboarding_progress (user_id, email_verified_at, onboarding_completed_at, onboarding_version, updated_at)
           VALUES (?, ?, ?, 1, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             email_verified_at = COALESCE(onboarding_progress.email_verified_at, excluded.email_verified_at),
             onboarding_completed_at = CASE
               WHEN excluded.onboarding_completed_at IS NOT NULL THEN excluded.onboarding_completed_at
               ELSE onboarding_progress.onboarding_completed_at END,
             updated_at = excluded.updated_at`
        )
        .bind(claims.sub, now, body.completed ? now : null, now)
        .run();
      return json({ ok: true }, 200);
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
