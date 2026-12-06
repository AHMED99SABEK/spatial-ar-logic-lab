/**
 * G04 regression tests — security headers, API 404s and Retry-After.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import worker, { type Env } from "./index";
import {
  API_SECURITY_HEADERS,
  STATIC_CSP,
  XR_PROBE_SCRIPT_HASH,
  renderHeadersFile,
} from "./securityHeaders";
import { retryAfterSeconds } from "./tutorRateLimiter";

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));

function makeEnv(): Env & { ASSETS: { fetch: ReturnType<typeof vi.fn> } } {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response("<!doctype html>", { status: 200, headers: { "Content-Type": "text/html" } })),
    },
  } as unknown as Env & { ASSETS: { fetch: ReturnType<typeof vi.fn> } };
}

function expectApiHeaders(response: Response): void {
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
    expect(response.headers.get(name)).toBe(value);
  }
}

describe("G04: Worker routing + API headers", () => {
  it.each(["/api/unknown", "/api/tutor/extra", "/api/", "/api"])(
    "unknown API route %s → JSON 404 (never the SPA fallback)",
    async (path) => {
      const env = makeEnv();
      const response = await worker.fetch(new Request(`https://lab.example${path}`), env);
      expect(response.status).toBe(404);
      expect(response.headers.get("Content-Type")).toBe("application/json");
      expect(await response.json()).toEqual({ error: "not-found" });
      expect(env.ASSETS.fetch).not.toHaveBeenCalled();
      expectApiHeaders(response);
    }
  );

  it("tutor route responses carry the API security headers (405 path)", async () => {
    const response = await worker.fetch(new Request("https://lab.example/api/tutor"), makeEnv());
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expectApiHeaders(response);
  });

  it("tutor route fail-closed 503 still carries the headers", async () => {
    const response = await worker.fetch(
      new Request("https://lab.example/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      makeEnv()
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expectApiHeaders(response);
  });

  it("non-API paths fall through to static assets untouched", async () => {
    const env = makeEnv();
    const response = await worker.fetch(new Request("https://lab.example/apiary"), env);
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
  });
});

describe("G04: static asset headers (public/_headers)", () => {
  const headersFile = readFileSync(root("public/_headers"), "utf8");

  it("_headers is exactly the rendered STATIC_SECURITY_HEADERS (no drift)", () => {
    expect(headersFile).toBe(renderHeadersFile());
  });

  it("CSP allows the MediaPipe/WASM path but no JS eval or inline script", () => {
    expect(STATIC_CSP).toContain("'wasm-unsafe-eval'");
    expect(STATIC_CSP).not.toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(STATIC_CSP).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(STATIC_CSP).toContain("frame-ancestors 'none'");
    expect(STATIC_CSP).toContain("object-src 'none'");
  });

  it("the XR probe's inline script hash matches public/xr-probe.html", () => {
    const html = readFileSync(root("public/xr-probe.html"), "utf8");
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    const digest = createHash("sha256").update(script, "utf8").digest("base64");
    expect(XR_PROBE_SCRIPT_HASH).toBe(`'sha256-${digest}'`);
  });

  it("Permissions-Policy keeps camera and WebXR for this origin only", () => {
    expect(headersFile).toContain("camera=(self)");
    expect(headersFile).toContain("xr-spatial-tracking=(self)");
    expect(headersFile).toContain("microphone=()");
  });
});

describe("G04: Retry-After", () => {
  const minuteStart = Date.UTC(2026, 11, 6, 10, 15, 0);

  it("per-ip / global-minute wait until the next minute window", () => {
    expect(retryAfterSeconds("per-ip", minuteStart + 12_300)).toBe(48);
    expect(retryAfterSeconds("global-minute", minuteStart)).toBe(60);
    expect(retryAfterSeconds("global-minute", minuteStart + 59_999)).toBe(1);
  });

  it("global-daily waits until the next UTC midnight", () => {
    const now = Date.UTC(2026, 11, 6, 23, 59, 30);
    expect(retryAfterSeconds("global-daily", now)).toBe(30);
    expect(retryAfterSeconds("global-daily", Date.UTC(2026, 11, 6, 0, 0, 0))).toBe(86_400);
  });

  it("lifetime exhaustion never resets → no Retry-After", () => {
    expect(retryAfterSeconds("lifetime", minuteStart)).toBeNull();
  });
});
