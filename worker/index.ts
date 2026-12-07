
/**
 * Worker entry — Member 4. Routes /api/tutor to the tutor route handler;
 * everything else falls through to static assets.
 *
 * All /api/* traffic runs the Worker first (wrangler.jsonc
 * run_worker_first).
 *
 * D019 scope alignment: authentication and D1 database functionality
 * are outside the seven-day MVP scope (SDD §1.3).
 * This Worker handles only the AI tutor backend, as required by SDD §11.
 *
 * D024: the tutor rate limiter is a SQLite-backed Durable Object
 * (TutorRateLimiter, worker/tutorRateLimiter.ts) bound as TUTOR_LIMITER —
 * persistent, globally coordinated limits replacing the per-isolate
 * counter. The class MUST be re-exported from the entry script for the
 * binding to resolve.
 */

import { handleTutorRoute } from "./tutorRoute";
import { apiNotFound, withApiSecurityHeaders } from "./securityHeaders";
import { TutorRateLimiter, type LifetimeLimitEnv } from "./tutorRateLimiter";
import type { DurableObjectNamespace } from "./cloudflare-runtime";
import type { IpHashEnv } from "./distributedLimiter";

// Re-export: Durable Object classes referenced by wrangler.jsonc bindings
// must be exported from the Worker entry module.
export { TutorRateLimiter };

export interface Env extends IpHashEnv, LifetimeLimitEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
  /** Durable Object binding for the distributed tutor rate limiter (D024). */
  TUTOR_LIMITER?: DurableObjectNamespace;
  /**
   * Server-side HMAC key for client-IP hashing (RL-01). Wrangler secret
   * (wrangler secret put TUTOR_IP_HASH_SECRET); missing/invalid → the tutor
   * route fails closed (503) before any upstream call.
   */
  TUTOR_IP_HASH_SECRET?: string;
  /**
   * Lifetime tutor-request allowance for the rate limiter Durable Object
   * (RL-02): a positive safe integer as a string. EXAMPLE for controlled
   * testing: "100". Wrangler var or secret; missing/invalid → the limiter
   * fails closed (route 503, no upstream call). Not a production default —
   * size per deployment budget.
   */
  TUTOR_LIFETIME_LIMIT?: string;
}

interface ExportedHandlerShape {
  fetch(request: Request, env: Env): Promise<Response>;
}

const worker: ExportedHandlerShape = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const tutorResponse = await handleTutorRoute(request, {
      env,
      // Client identity for the distributed limiter: the edge-set
      // CF-Connecting-IP header only (never client-supplied forwarding
      // headers). Missing (local dev) → null → per-IP attribution is
      // disabled but global limits still apply.
      clientIp: request.headers.get("CF-Connecting-IP"),
    });
    if (tutorResponse) return withApiSecurityHeaders(tutorResponse);

    // G04: unknown /api/* routes answer with a JSON 404 — never the SPA's
    // index.html (which the asset layer's single-page fallback would serve
    // with a misleading 200).
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return withApiSecurityHeaders(apiNotFound());
    }

    // Static assets carry their headers from public/_headers.
    return env.ASSETS.fetch(request);
  },
};

export default worker;
