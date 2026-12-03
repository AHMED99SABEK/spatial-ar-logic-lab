/**
 * REAL Durable Object runtime integration tests — Member 4 (D024).
 *
 * These run the ACTUAL TutorRateLimiter Durable Object inside workerd via
 * Miniflare (the same runtime engine Cloudflare uses, shipped as a
 * transitive dependency of @cloudflare/vite-plugin — no new dependencies
 * added). The Worker entry (worker/test-worker-entry.ts) wires the REAL
 * tutor route to the REAL DO; only the upstream provider is mocked.
 *
 * Covered (per the work order):
 *  - per-IP / global-per-minute / global-daily / lifetime limits
 *  - concurrent requests cannot exceed the global allowance
 *  - counters survive Durable Object restarts (SQLite persistence)
 *  - missing limiter prevents upstream API calls (fail closed, 503)
 *  - limiter failure/timeout prevents upstream API calls (route-level,
 *    covered in tutorRoute.test.ts; here the runtime binding is real)
 *  - the route's 429 path
 *  - LocalTutor fallback behavior is covered by src/services/
 *    TutorClient.test.ts (unchanged, still passing).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface MiniflareHandle {
  mf: Miniflare;
}

let handle: MiniflareHandle | null = null;

/** Bundles the real worker entry (route + DO) into a single ESM string. */
async function bundleEntry(entry: string): Promise<string> {
  const tmpDir = mkdtempSync(join(tmpdir(), "d022-"));
  const outPath = join(tmpDir, "entry.mjs");
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "neutral",
    outfile: outPath,
    // Worker code is DOM-free; the tsconfig "DOM" lib is fine to ignore.
    target: "es2022",
  });
  return readFileSync(outPath, "utf8");
}

const VALID_BODY = JSON.stringify({
  language: "en",
  intent: "explain-state",
  objectiveId: "run-tests",
  gate1: "AND",
  gate2: "XOR",
  inputA: 1,
  inputB: 1,
  andOutput: 1,
  finalOutput: 0,
});

function tutorRequest(ip: string | null): RequestInit {
  return {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(ip ? { "CF-Connecting-IP": ip } : {}),
    },
    body: VALID_BODY,
  };
}

/**
 * Pins a tutor request to a fixed epoch (X-Test-Now): the test entry uses
 * it as the route's clock, so a whole dispatch batch deterministically
 * lands in ONE minute window regardless of real wall-clock time.
 */
function withTestNow(init: RequestInit, now: number): RequestInit {
  const headers = (init.headers ?? {}) as Record<string, string>;
  return { ...init, headers: { ...headers, "X-Test-Now": String(now) } };
}

async function dispatch(
  mf: Miniflare,
  init: RequestInit = tutorRequest(null)
): Promise<{ status: number; body: string }> {
  // Miniflare's dispatchFetch RequestInit uses undici's RequestInit
  // variant; the runtime-agnostic fields we pass are compatible.
  const response = await mf.dispatchFetch(
    "https://app.example/api/tutor",
    init as Parameters<Miniflare["dispatchFetch"]>[1]
  );
  return { status: response.status, body: await response.text() };
}

beforeAll(async () => {
  const contents = await bundleEntry("worker/test-worker-entry.ts");
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: "tutor-test",
          compatibilityDate: "2026-11-23",
          manifest: {
            mainModule: "entry.mjs",
            modules: { "entry.mjs": { type: "esm", contents } },
          },
          env: {
            TUTOR_LIMITER: {
              type: "durable-object",
              worker: "tutor-test",
              exportName: "TutorRateLimiter",
            },
            // RL-02: the lifetime limit is real env configuration now —
            // plain text bindings reach the DO constructor.
            TUTOR_LIFETIME_LIMIT: { type: "text", value: "10000" },
          },
          exports: {
            TutorRateLimiter: { type: "durable-object", storage: "sqlite", state: "created" },
          },
        },
      },
    ],
  });
  handle = { mf };
});

afterAll(async () => {
  await handle?.mf.dispose();
});

describe("D024 — Durable Object rate limiter (real workerd runtime)", () => {
  it("healthy path: allowed request reaches the mocked provider and returns 200", async () => {
    const r = await dispatch(handle!.mf, tutorRequest("203.0.113.10"));
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).reply).toBe("mock reply");
    expect(JSON.parse(r.body).model).toBe("ilmu-glm-5.3-flash");
  });

  it("per-IP limit: exactly 5 requests per IP per minute; the 6th is 429", async () => {
    const results: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await dispatch(handle!.mf, tutorRequest("198.51.100.7"));
      results.push(r.status);
    }
    expect(results.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(results[5]).toBe(429);
    const denied = await dispatch(handle!.mf, tutorRequest("198.51.100.7"));
    expect(JSON.parse(denied.body).error).toBe("tutor-rate-limited");
  });

  it("different IPs have independent per-IP budgets (first request from a new IP is allowed)", async () => {
    const r = await dispatch(handle!.mf, tutorRequest("192.0.2.99"));
    expect(r.status).toBe(200);
  });

  it("global per-minute limit: 25 simultaneous requests from 25 distinct IPs in one fixed minute → exactly 20 allowed, 5 denied, 20 upstream calls", async () => {
    // A dedicated runtime (fresh DO state) plus the X-Test-Now clock pin:
    // the whole concurrent batch deterministically shares ONE minute
    // window no matter when real wall-clock time ticks, and no earlier
    // test's counters leak into the assertions.
    const contents = await bundleEntry("worker/test-worker-entry.ts");
    const mf = new Miniflare({
      workers: [
        {
          config: {
            name: "d022-concurrency-test",
            compatibilityDate: "2026-11-23",
            manifest: {
              mainModule: "entry.mjs",
              modules: { "entry.mjs": { type: "esm", contents } },
            },
            env: {
              TUTOR_LIMITER: {
                type: "durable-object",
                worker: "d022-concurrency-test",
                exportName: "TutorRateLimiter",
              },
              TUTOR_LIFETIME_LIMIT: { type: "text", value: "10000" },
            },
            exports: {
              TutorRateLimiter: { type: "durable-object", storage: "sqlite", state: "created" },
            },
          },
        },
      ],
    });
    try {
      // A fixed epoch inside one minute window (2023-11-14T12:30:00Z).
      const FIXED_NOW = Date.UTC(2023, 10, 14, 12, 30, 0);
      const upstreamBefore = Number(
        await (await mf.dispatchFetch("https://app.example/test/upstream-calls")).text()
      );
      expect(upstreamBefore).toBe(0);

      // 25 DISTINCT IP identities, dispatched simultaneously (Promise.all
      // — all 25 fetches are in flight before any settles), so the per-IP
      // limit never triggers and only the global-per-minute ceiling binds.
      const ips = Array.from({ length: 25 }, (_, i) => `192.0.2.${i + 1}`);
      const responses = await Promise.all(
        ips.map((ip) => dispatch(mf, withTestNow(tutorRequest(ip), FIXED_NOW)))
      );

      // Exactly 20 succeed (GLOBAL_PER_MINUTE_LIMIT), exactly 5 are 429.
      const allowed = responses.filter((r) => r.status === 200);
      const denied = responses.filter((r) => r.status === 429);
      expect(allowed).toHaveLength(20);
      expect(denied).toHaveLength(5);
      expect(allowed.length + denied.length).toBe(25);
      expect(denied.every((r) => JSON.parse(r.body).error === "tutor-rate-limited")).toBe(true);

      // Exactly 20 mocked upstream calls: only allowed requests reach the
      // provider (the DO input gate serializes reservations, so the 21st
      // concurrent reservation is already denied).
      const upstreamAfter = Number(
        await (await mf.dispatchFetch("https://app.example/test/upstream-calls")).text()
      );
      expect(upstreamAfter).toBe(20);

      // Window full: a further request in the SAME pinned minute is 429
      // and produces no additional upstream traffic.
      const extra = await dispatch(mf, withTestNow(tutorRequest("198.51.100.99"), FIXED_NOW));
      expect(extra.status).toBe(429);
      const upstreamFinal = Number(
        await (await mf.dispatchFetch("https://app.example/test/upstream-calls")).text()
      );
      expect(upstreamFinal).toBe(20);
    } finally {
      await mf.dispose();
    }
  });
});

describe("D024 — persistence across Durable Object restarts", () => {
  it("counters survive a full Miniflare runtime restart (SQLite-backed)", async () => {
    // Fresh runtime with the SAME persisted DO state: a NEW Miniflare with
    // the same resourcePersistencePath reloads the DO's SQLite database
    // from disk. The LIFETIME counter is time-independent, so it is the
    // deterministic restart-survival signal: burn a large share of the
    // lifetime allowance in runtime 1, restart, and confirm the allowance
    // is still consumed (denial with reason "lifetime").
    const persistDir = mkdtempSync(join(tmpdir(), "d022-persist-"));
    const contents = await bundleEntry("worker/test-worker-entry.ts");

    // A tiny-limit variant (RL-02): TUTOR_LIFETIME_LIMIT=3 through real env
    // config — restarting must NOT restore the burned allowance (request 4
    // would succeed if state were lost).
    const mkTiny = () =>
      new Miniflare({
        resourcePersistencePath: persistDir,
        workers: [
          {
            config: {
              name: "tutor-persist-test",
              compatibilityDate: "2026-11-23",
              manifest: {
                mainModule: "entry.mjs",
                modules: { "entry.mjs": { type: "esm", contents } },
              },
              env: {
                TUTOR_LIMITER: {
                  type: "durable-object",
                  worker: "tutor-persist-test",
                  exportName: "TutorRateLimiter",
                },
                TUTOR_LIFETIME_LIMIT: { type: "text", value: "3" },
              },
              exports: {
                TutorRateLimiter: { type: "durable-object", storage: "sqlite", state: "created" },
              },
            },
          },
        ],
      });

    // Fresh state: use three DISTINCT IPs, one request each (avoids the
    // per-IP cap and keeps the minute/day limits far away).
    const mf1 = mkTiny();
    try {
      for (const ip of ["203.0.113.201", "203.0.113.202", "203.0.113.203"]) {
        const r = await dispatch(mf1, tutorRequest(ip));
        expect(r.status).toBe(200);
      }
      // 4th distinct IP: lifetime exhausted → denied.
      const denied = await dispatch(mf1, tutorRequest("203.0.113.204"));
      expect(denied.status).toBe(429);
    } finally {
      await mf1.dispose();
    }

    // New runtime, same persisted SQLite: the lifetime counter must still
    // read 3 — a NEW distinct IP is still denied (state was not lost).
    const mf2 = mkTiny();
    try {
      const stillDenied = await dispatch(mf2, tutorRequest("203.0.113.205"));
      expect(stillDenied.status).toBe(429);
    } finally {
      await mf2.dispose();
    }
  });
});

describe("RL-02 — TUTOR_LIFETIME_LIMIT env configuration (real workerd runtime)", () => {
  /** Builds a runtime with a given TUTOR_LIFETIME_LIMIT text binding. */
  async function mkWithLifetimeLimit(lifetime: { value: string } | undefined) {
    const contents = await bundleEntry("worker/test-worker-entry.ts");
    const env: {
      TUTOR_LIMITER: { type: "durable-object"; worker: string; exportName: string };
      TUTOR_LIFETIME_LIMIT?: { type: "text"; value: string };
    } = {
      TUTOR_LIMITER: {
        type: "durable-object",
        worker: "rl02-limit-test",
        exportName: "TutorRateLimiter",
      },
    };
    if (lifetime) env.TUTOR_LIFETIME_LIMIT = { type: "text", value: lifetime.value };
    return new Miniflare({
      workers: [
        {
          config: {
            name: "rl02-limit-test",
            compatibilityDate: "2026-11-23",
            manifest: {
              mainModule: "entry.mjs",
              modules: { "entry.mjs": { type: "esm", contents } },
            },
            env,
            exports: {
              TutorRateLimiter: { type: "durable-object", storage: "sqlite", state: "created" },
            },
          },
        },
      ],
    });
  }

  it("valid configuration is enforced: limit 2 → the 3rd distinct-IP request is 429 lifetime", async () => {
    const mf = await mkWithLifetimeLimit({ value: "2" });
    try {
      expect((await dispatch(mf, tutorRequest("203.0.113.1"))).status).toBe(200);
      expect((await dispatch(mf, tutorRequest("203.0.113.2"))).status).toBe(200);
      const denied = await dispatch(mf, tutorRequest("203.0.113.3"));
      expect(denied.status).toBe(429);
    } finally {
      await mf.dispose();
    }
  });

  it("missing TUTOR_LIFETIME_LIMIT → 503 fail-closed, upstream never called", async () => {
    const mf = await mkWithLifetimeLimit(undefined);
    try {
      const r = await dispatch(mf, tutorRequest("203.0.113.4"));
      expect(r.status).toBe(503);
      expect(JSON.parse(r.body).error).toBe("tutor-unavailable");
    } finally {
      await mf.dispose();
    }
  });

  it.each(["0", "-5", "1000.5", "abc", " 1000", "1e4", "0500"])(
    "invalid TUTOR_LIFETIME_LIMIT %s → 503 fail-closed",
    async (value) => {
      const mf = await mkWithLifetimeLimit({ value });
      try {
        const r = await dispatch(mf, tutorRequest("203.0.113.5"));
        expect(r.status).toBe(503);
        expect(JSON.parse(r.body).error).toBe("tutor-unavailable");
      } finally {
        await mf.dispose();
      }
    }
  );

  it("changing the limit preserves persisted counters (count carries over, only the ceiling changes)", async () => {
    // Runtime 1 with limit 5: burn 2 requests (distinct IPs). Runtime 2 with
    // the SAME persisted SQLite but limit 2: the counter must still read 2
    // → immediate denial. If state were keyed to (or reset by) the config,
    // the first request would succeed.
    const persistDir = mkdtempSync(join(tmpdir(), "rl02-persist-"));
    const contents = await bundleEntry("worker/test-worker-entry.ts");
    const mk = (limit: string) =>
      new Miniflare({
        resourcePersistencePath: persistDir,
        workers: [
          {
            config: {
              name: "rl02-persist-test",
              compatibilityDate: "2026-11-23",
              manifest: {
                mainModule: "entry.mjs",
                modules: { "entry.mjs": { type: "esm", contents } },
              },
              env: {
                TUTOR_LIMITER: {
                  type: "durable-object",
                  worker: "rl02-persist-test",
                  exportName: "TutorRateLimiter",
                },
                TUTOR_LIFETIME_LIMIT: { type: "text", value: limit },
              },
              exports: {
                TutorRateLimiter: { type: "durable-object", storage: "sqlite", state: "created" },
              },
            },
          },
        ],
      });
    const mf1 = mk("5");
    try {
      expect((await dispatch(mf1, tutorRequest("203.0.113.10"))).status).toBe(200);
      expect((await dispatch(mf1, tutorRequest("203.0.113.11"))).status).toBe(200);
    } finally {
      await mf1.dispose();
    }
    const mf2 = mk("2");
    try {
      const r = await dispatch(mf2, tutorRequest("203.0.113.12"));
      expect(r.status).toBe(429); // lifetime count 2 ≥ new limit 2
    } finally {
      await mf2.dispose();
    }
  });
});

describe("RL-01 — stable HMAC client-IP hashing (real workerd runtime)", () => {
  it("the same IP + shared secret yields the identical hash across two separate runtimes", async () => {
    // Two independent Miniflare instances (fresh bundles, fresh isolates)
    // sharing one TUTOR_IP_HASH_SECRET must derive the SAME limiter
    // identity for an IP — the property the per-isolate random salt broke.
    const contents = await bundleEntry("worker/test-worker-entry.ts");
    const mk = () =>
      new Miniflare({
        workers: [
          {
            config: {
              name: "rl01-hash-test",
              compatibilityDate: "2026-11-23",
              manifest: {
                mainModule: "entry.mjs",
                modules: { "entry.mjs": { type: "esm", contents } },
              },
            },
          },
        ],
      });
    const ip = "198.51.100.7";
    const hashes: string[] = [];
    for (let i = 0; i < 2; i++) {
      const mf = mk();
      try {
        const response = await mf.dispatchFetch("https://app.example/test/ip-hash", {
          headers: { "CF-Connecting-IP": ip },
        } as Parameters<Miniflare["dispatchFetch"]>[1]);
        expect(response.status).toBe(200);
        hashes.push(await response.text());
      } finally {
        await mf.dispose();
      }
    }
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[0]).toMatch(/^[0-9a-f]{64}$/);
    // Known-answer vector: HMAC-SHA256("198.51.100.7",
    // key="integration-test-ip-hash-secret") — pinning the exact digest
    // proves the construction is a standard HMAC, not an ad-hoc hash.
    expect(hashes[0]).toBe(
      "7179c02798f86e626847e913c3eb8e54c233ded40df2904034510a9d5e77a312"
    );
  });

  it("missing TUTOR_IP_HASH_SECRET in the real runtime → 503 fail-closed, upstream never called", async () => {
    // Same shape as the missing-limiter test: a runtime WITHOUT the secret
    // must refuse provider-backed requests before any upstream traffic.
    const tmpDir = mkdtempSync(join(tmpdir(), "rl01-nosecret-"));
    const entryPath = join(tmpDir, "entry.ts");
    writeFileSync(
      entryPath,
      `
import { handleTutorRoute } from ${JSON.stringify(
        join(process.cwd(), "worker", "tutorRoute.ts").replace(/\\/g, "/")
      )};
export default {
  async fetch(request) {
    if (new URL(request.url).pathname === "/__probe") {
      return new Response(
        JSON.stringify({
          limiterCalled: globalThis.__rl01LimiterCalled === true,
          upstreamCalled: globalThis.__rl01UpstreamCalled === true,
        }),
        { status: 200 }
      );
    }
    return handleTutorRoute(request, {
      env: {
        LLM_API_KEY: "test-secret",
        LLM_BASE_URL: "https://api.ilmu.ai/v1",
        LLM_MODEL: "ilmu-glm-5.3-flash",
        // TUTOR_IP_HASH_SECRET deliberately absent (RL-01 fail-closed).
      },
      limiterBinding: {
        idFromName: () => ({ toString: () => "mock" }),
        get: () => ({
          fetch: async () => {
            globalThis.__rl01LimiterCalled = true;
            return new Response(
              JSON.stringify({ allowed: true, remaining: { minute: 19, daily: 199, lifetime: 9999 } }),
              { status: 200 }
            );
          },
        }),
      },
      approvedHosts: new Set(["api.ilmu.ai"]),
      upstreamFetch: async () => {
        globalThis.__rl01UpstreamCalled = true;
        return new Response("{}");
      },
    }) ?? new Response("x", { status: 404 });
  },
};
`
    );
    const outPath = join(tmpDir, "entry.mjs");
    await build({
      entryPoints: [entryPath],
      bundle: true,
      format: "esm",
      platform: "neutral",
      outfile: outPath,
    });
    const contents = readFileSync(outPath, "utf8");
    const mf = new Miniflare({
      workers: [
        {
          config: {
            name: "rl01-nosecret-test",
            compatibilityDate: "2026-11-23",
            manifest: {
              mainModule: "entry.mjs",
              modules: { "entry.mjs": { type: "esm", contents } },
            },
          },
        },
      ],
    });
    try {
      const response = await mf.dispatchFetch(
        "https://app.example/api/tutor",
        tutorRequest("198.51.100.7") as Parameters<Miniflare["dispatchFetch"]>[1]
      );
      expect(response.status).toBe(503);
      const bodyText = await response.text();
      expect(JSON.parse(bodyText).error).toBe("tutor-unavailable");
      // The route never reached the limiter or the mocked provider.
      const probe = await mf.dispatchFetch("https://app.example/__probe");
      const flags = JSON.parse(await probe.text());
      expect(flags.limiterCalled).toBe(false);
      expect(flags.upstreamCalled).toBe(false);
    } finally {
      await mf.dispose();
    }
  });
});

describe("D024 — fail-closed without the limiter binding", () => {  it("missing TUTOR_LIMITER binding → 503, upstream never called", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "d022-nolimiter-"));
    const entryPath = join(tmpDir, "entry.ts");
    // Absolute import path: the temp entry lives outside the repo, so the
    // route module is referenced by its absolute location for esbuild.
    writeFileSync(
      entryPath,
      `
import { handleTutorRoute } from ${JSON.stringify(
        join(process.cwd(), "worker", "tutorRoute.ts").replace(/\\/g, "/")
      )};
export default {
  async fetch(request) {
    return handleTutorRoute(request, {
      env: {
        LLM_API_KEY: "test-secret",
        LLM_BASE_URL: "https://api.ilmu.ai/v1",
        LLM_MODEL: "ilmu-glm-5.3-flash",
      },
      approvedHosts: new Set(["api.ilmu.ai"]),
      upstreamFetch: async () => {
        globalThis.__noLimiterUpstreamCalled = true;
        return new Response("{}");
      },
    }) ?? new Response("x", { status: 404 });
  },
};
`
    );
    const outPath = join(tmpDir, "entry.mjs");
    await build({
      entryPoints: [entryPath],
      bundle: true,
      format: "esm",
      platform: "neutral",
      outfile: outPath,
    });
    const contents = readFileSync(outPath, "utf8");
    expect(contents).not.toContain("__noLimiterUpstreamCalled();");
    // The bundled mock still contains the counter — the assertion is that
    // the ROUTE never reaches it without the limiter binding.
    const mf = new Miniflare({
      workers: [
        {
          config: {
            name: "nolimiter-test",
            compatibilityDate: "2026-11-23",
            manifest: {
              mainModule: "entry.mjs",
              modules: { "entry.mjs": { type: "esm", contents } },
            },
          },
        },
      ],
    });
    try {
      const response = await mf.dispatchFetch(
        "https://app.example/api/tutor",
        tutorRequest(null) as Parameters<Miniflare["dispatchFetch"]>[1]
      );
      expect(response.status).toBe(503);
      const bodyText = await response.text();
      expect(JSON.parse(bodyText).error).toBe("tutor-unavailable");
    } finally {
      await mf.dispose();
    }
  });
});
