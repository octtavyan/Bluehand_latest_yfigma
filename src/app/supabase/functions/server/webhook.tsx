// Verification of inbound notifications from payment providers.

import { hmacSha256Hex, timingSafeEqual } from "./security.tsx";

export const REVOLUT_TOLERANCE_MS = 5 * 60_000;

/**
 * Revolut Business webhooks: header `Revolut-Signature: v1=<hex>[,v1=<hex>...]`,
 * `Revolut-Request-Timestamp: <ms>`, signed payload `v1.<timestamp>.<raw body>` (HMAC-SHA256).
 */
export async function verifyRevolutSignature(
  signingSecret: string,
  rawBody: string,
  signatureHeader: string | null | undefined,
  timestampHeader: string | null | undefined,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!signingSecret || !signatureHeader || !timestampHeader) return false;
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(nowMs - ts) > REVOLUT_TOLERANCE_MS) return false;
  const expected = `v1=${await hmacSha256Hex(signingSecret, `v1.${timestampHeader}.${rawBody}`)}`;
  let ok = false;
  for (const candidate of signatureHeader.split(",")) {
    if (await timingSafeEqual(candidate.trim(), expected)) ok = true;
  }
  return ok;
}

/** Optional shared secret for Netopia/Pipedream notifications: enforced only when configured. */
export async function checkSharedSecret(configured: string | undefined, provided: string | null | undefined): Promise<boolean> {
  if (!configured) return true;
  return !!provided && await timingSafeEqual(configured, provided);
}
