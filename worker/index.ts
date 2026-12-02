/**
 * Worker entry — Member 4. Routes /api/tutor to the tutor route handler;
 * everything else falls through to static assets (unchanged behavior).
 * All /api/* traffic runs the Worker first (wrangler.jsonc
 * run_worker_first), so unrelated application routes are preserved by
 * delegating non-tutor paths straight to ASSETS.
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
