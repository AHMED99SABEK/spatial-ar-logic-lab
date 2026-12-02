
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
 */

import { handleTutorRoute } from "./tutorRoute";
import { createRateLimitState, type RateLimitState } from "./rateLimit";

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

interface ExportedHandlerShape {
  fetch(request: Request, env: Env): Promise<Response>;
}

// One limiter per isolate (see worker/rateLimit.ts for the documented
// limits of in-memory state).
let rateLimitState: RateLimitState | null = null;

const worker: ExportedHandlerShape = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const tutorResponse = await handleTutorRoute(request, {
      env,
      rateLimitState: (rateLimitState ??= createRateLimitState()),
    });
    if (tutorResponse) return tutorResponse;

    return env.ASSETS.fetch(request);
  },
};

export default worker;
