// D024 integration-test Worker entry — Member 4.
// Bundled by esbuild and executed by the REAL workerd runtime (Miniflare)
// in worker/tutorRateLimiter.integration.test.ts. Uses the REAL tutor
// route and REAL TutorRateLimiter Durable Object; only the upstream
// provider is mocked (no live ILMU calls, no secrets).
import { handleTutorRoute } from "./tutorRoute";
import { TutorRateLimiter } from "./tutorRateLimiter";
import { hashConnectionIp } from "./distributedLimiter";

// Re-export: Miniflare resolves DO classes from the entry module exports.
export { TutorRateLimiter };

// Must match worker/tutorRateLimiter.integration.test.ts expectations (an
// ordinary module constant — NOT exported, workerd only allows handler and
// Durable Object exports from the entry module).
const TEST_IP_HASH_SECRET = "integration-test-ip-hash-secret";

interface TestEnv {
  TUTOR_LIMITER?: unknown;
}

export default {
  async fetch(request: Request, env: TestEnv): Promise<Response> {
    // RL-01 test probe: exposes the HMAC the route would compute, so the
    // integration suite can assert hash stability across separate runtimes
    // (isolates/instances) sharing one secret.
    if (new URL(request.url).pathname === "/test/ip-hash") {
      const hash = await hashConnectionIp(
        request.headers.get("CF-Connecting-IP"),
        TEST_IP_HASH_SECRET
      );
      return new Response(hash, { status: 200 });
    }
    // D024 concurrency probe: reports how many mocked upstream calls this
    // isolate has made, so tests can assert the exact upstream traffic of a
    // dispatch batch (read before/after and diff).
    if (new URL(request.url).pathname === "/test/upstream-calls") {
      return new Response(String(globalThis.__upstreamCalls ?? 0), {
        status: 200,
      });
    }
    // Test-only clock override: X-Test-Now pins the request time (epoch ms)
    // so a concurrent batch deterministically shares ONE fixed minute window
    // — real Date.now() can straddle a minute boundary mid-batch.
    const testNow = Number(request.headers.get("X-Test-Now"));
    const now = Number.isFinite(testNow) ? () => testNow : undefined;
    const result = await handleTutorRoute(request, {
      env: {
        LLM_API_KEY: "test-secret",
        LLM_BASE_URL: "https://api.ilmu.ai/v1",
        LLM_MODEL: "ilmu-glm-5.3-flash",
        // RL-01: fixed test HMAC key (not a real secret) — stable across
        // isolates and restarts so per-IP attribution is deterministic.
        TUTOR_IP_HASH_SECRET: TEST_IP_HASH_SECRET,
      },
      limiterBinding: env.TUTOR_LIMITER as never,
      clientIp: request.headers.get("CF-Connecting-IP"),
      now,
      approvedHosts: new Set(["api.ilmu.ai"]),
      upstreamFetch: async () => {
        globalThis.__upstreamCalls = (globalThis.__upstreamCalls as number | undefined ?? 0) + 1;
        return new Response(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: "mock reply" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });
    return result ?? new Response("not tutor", { status: 404 });
  },
};

// Global call counter for the mock upstream (per-isolate; sufficient for
// these tests, which assert within one dispatch batch).
declare global {
  // eslint-disable-next-line no-var
  var __upstreamCalls: number | undefined;
}
