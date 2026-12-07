/**
 * G04: HTTP security headers.
 *
 * Two surfaces:
 *  - Static assets (the SPA, MediaPipe WASM/model, GLB models, the XR
 *    probe page) are served by Workers Static Assets WITHOUT invoking the
 *    Worker (run_worker_first covers /api/* only), so their headers live in
 *    `public/_headers` (copied into dist/). STATIC_CSP below is the single
 *    source of that policy; a unit test asserts `_headers` matches it.
 *  - /api/* responses are produced by the Worker and get API_HEADERS via
 *    `withApiSecurityHeaders`.
 *
 * Policy notes (what the app actually needs):
 *  - script-src 'self' — Vite emits external module scripts only; MediaPipe
 *    injects its WASM glue as a same-origin <script> from /vision/wasm.
 *  - 'wasm-unsafe-eval' — WebAssembly compilation (MediaPipe hand tracking).
 *    It does NOT allow JS eval.
 *  - the sha256 source is the exact inline script of /xr-probe.html (the
 *    static WebXR capability probe); no other inline script is allowed.
 *  - style-src 'unsafe-inline' — runtime-inserted styles from UI libraries;
 *    scripts stay strict.
 *  - img/connect blob: data: — GLB-embedded textures are decoded through
 *    blob: URLs; the GLTF loader may resolve data: buffers.
 *  - worker-src 'self' blob: — reserved for MediaPipe/three worker paths.
 *  - Permissions-Policy grants camera + WebXR + motion sensors to this
 *    origin only (hand tracking, the WebXR prototype); everything else off.
 */

export const XR_PROBE_SCRIPT_HASH = "'sha256-J9VZiFN8nGlaCfWL1lhc7KqqPfwsI+wOnEmNjPoGoFA='";

export const STATIC_CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' ${XR_PROBE_SCRIPT_HASH}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const PERMISSIONS_POLICY = [
  "camera=(self)",
  "xr-spatial-tracking=(self)",
  "accelerometer=(self)",
  "gyroscope=(self)",
  "magnetometer=(self)",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
  "serial=()",
  "bluetooth=()",
  "display-capture=()",
].join(", ");

/** Headers shared by every response (static and API). */
export const COMMON_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": PERMISSIONS_POLICY,
};

/** Static-asset headers (mirrored in public/_headers). */
export const STATIC_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  ...COMMON_SECURITY_HEADERS,
  "Content-Security-Policy": STATIC_CSP,
};

/** JSON API responses never render content: the tightest policy. */
export const API_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  ...COMMON_SECURITY_HEADERS,
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

/** Returns a copy of the response with the API security headers applied. */
export function withApiSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(API_SECURITY_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** JSON 404 for unknown /api/* routes (never the SPA's index.html). */
export function apiNotFound(): Response {
  return new Response(JSON.stringify({ error: "not-found" }), {
    status: 404,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

/** Renders STATIC_SECURITY_HEADERS in Cloudflare `_headers` syntax. */
export function renderHeadersFile(): string {
  const lines = Object.entries(STATIC_SECURITY_HEADERS).map(([k, v]) => `  ${k}: ${v}`);
  return ["/*", ...lines, ""].join("\n");
}
