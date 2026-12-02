/**
 * Worker auth utilities — D014. PBKDF2-SHA256 password hashing and
 * HMAC-signed session tokens, both using WebCrypto (available in Workers).
 * Hash format: pbkdf2$<iters>$<salt-b64>$<hash-b64> (matches the seed).
 * Token format: base64url(payload).base64url(hmac-sha256(payload))
 * with payload = {sub: userId, email, roles: string[], exp: unix-seconds}.
 */

const PBKDF2_ITERS = 100_000;
const encoder = new TextEncoder();

function b64encode(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const c of b) s += String.fromCharCode(c);
  return btoa(s);
}

function b64urlEncode(bytes: ArrayBuffer | Uint8Array): string {
  return b64encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64decode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: PBKDF2_ITERS, hash: "SHA-256" },
    key, 256
  );
  return `pbkdf2$${PBKDF2_ITERS}$${b64encode(encoder.encode(salt))}$${b64encode(bits)}`;
}

/** Constant-time-ish comparison of two strings. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const salt = new TextDecoder().decode(b64decode(parts[2]));
  const candidate = await hashPassword(password, salt);
  return timingSafeEqual(candidate, stored);
}

export interface SessionClaims {
  sub: string;
  email: string;
  roles: string[];
  exp: number;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
}

export async function issueToken(
  claims: SessionClaims,
  secret: string
): Promise<string> {
  const body = b64urlEncode(encoder.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(body));
  return `${body}.${b64urlEncode(sig)}`;
}

export async function verifyToken(token: string, secret: string): Promise<SessionClaims | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify(
    "HMAC", await hmacKey(secret), b64decode(sig), encoder.encode(body)
  );
  if (!ok) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(b64decode(body))) as SessionClaims;
    if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Extract Bearer claims from a request, or null. */
export function bearerFrom(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7);
}
