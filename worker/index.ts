/**
 * Worker entry — Member 4 (stub). POST /api/tutor proxy to the confirmed
 * ILMU GLM 5.3 endpoint. The real implementation must validate the request
 * schema (TutorRequest from ../src/types/tutor), bound sizes, apply a
 * timeout, keep the system prompt server-side, and allowlist the upstream
 * host (SDD 9.4).
 *
 * D019 scope alignment: the auth API + D1 database added in D014–D017 are
 * OUT of the seven-day MVP scope (SDD §1.3 "Not included: user accounts,
 * authentication system, cloud database…") and have been removed. This file
 * is back to the tutor-only Worker the SDD §11 architecture requires.
 */

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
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

const worker: ExportedHandlerShape = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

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
