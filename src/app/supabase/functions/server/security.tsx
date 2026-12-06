// Dependency-free security primitives (Web Crypto only): password hashing,
// constant-time comparison, HMAC helpers and small request helpers.

const encoder = new TextEncoder();

export const PBKDF2_ITERATIONS = 600_000;
const HASH_PREFIX = "pbkdf2-sha256";
const SALT_BYTES = 16;
const KEY_BYTES = 32;

export const toBase64 = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

export const fromBase64 = (value: string): Uint8Array => {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const toHex = (bytes: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

/** Constant-time comparison of two byte arrays (length difference is not hidden, content is). */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Constant-time string comparison; both sides are digested first so lengths do not leak. */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return timingSafeEqualBytes(new Uint8Array(ha), new Uint8Array(hb));
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    key,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/** Format: pbkdf2-sha256$<iterations>$<salt b64>$<hash b64> */
export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, salt, iterations);
  return `${HASH_PREFIX}$${iterations}$${toBase64(salt)}$${toBase64(hash)}`;
}

export const isHashedPassword = (stored: string): boolean => stored.startsWith(`${HASH_PREFIX}$`);

/** bcrypt-looking values are not supported here and must never be treated as plaintext. */
const isForeignHash = (stored: string): boolean => /^\$2[abxy]\$\d{2}\$/.test(stored);

export interface PasswordCheck {
  ok: boolean;
  /** True when the stored value is legacy plaintext or uses weaker parameters and should be re-hashed. */
  needsRehash: boolean;
}

export async function verifyPassword(stored: string | null, supplied: string): Promise<PasswordCheck> {
  if (!stored) {
    // Do comparable work so a missing value is not distinguishable by timing.
    await pbkdf2(supplied, new Uint8Array(SALT_BYTES), 1_000);
    return { ok: false, needsRehash: false };
  }
  if (isHashedPassword(stored)) {
    const [, iterRaw, saltB64, hashB64] = stored.split("$");
    const iterations = Number(iterRaw);
    if (!Number.isInteger(iterations) || iterations < 1_000 || iterations > 5_000_000 || !saltB64 || !hashB64) {
      return { ok: false, needsRehash: false };
    }
    let salt: Uint8Array;
    let expected: Uint8Array;
    try {
      salt = fromBase64(saltB64);
      expected = fromBase64(hashB64);
    } catch {
      return { ok: false, needsRehash: false };
    }
    const actual = await pbkdf2(supplied, salt, iterations);
    const ok = timingSafeEqualBytes(actual, expected);
    return { ok, needsRehash: ok && iterations < PBKDF2_ITERATIONS };
  }
  if (isForeignHash(stored)) return { ok: false, needsRehash: false };
  const ok = await timingSafeEqual(stored, supplied);
  return { ok, needsRehash: ok };
}

export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("cf-connecting-ip") || headers.get("x-real-ip") || "unknown";
}

export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
