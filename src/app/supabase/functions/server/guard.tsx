// Request-level access control driven by route-policy.tsx. Registered once, before any route.

import type { MiddlewareHandler } from "npm:hono@4.3.11";
import type { AuthGuards } from "./auth.tsx";
import { type Access, accessFor, PUBLIC_KV_KEYS } from "./route-policy.tsx";
import { bearerToken, hmacSha256Hex, timingSafeEqual } from "./security.tsx";
import { checkSharedSecret, verifyRevolutSignature } from "./webhook.tsx";

export interface OrderRef {
  customerEmail: string | null;
  createdAt: string;
}

export interface GuardDeps {
  prefix: string;
  guards: AuthGuards;
  serviceKey: () => string | undefined;
  ipnSecret: () => string | undefined;
  kv: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
  findOrder(orderNumber: string): Promise<OrderRef | null>;
  now?: () => number;
}

/** A customer may trigger confirmation e-mail / invoice only shortly after creating that order. */
export const PUBLIC_ORDER_WINDOW_MS = 30 * 60_000;

export const invoiceAccessToken = async (serviceKey: string, orderNumber: string): Promise<string> =>
  (await hmacSha256Hex(serviceKey, `invoice-access:${orderNumber}`)).slice(0, 40);

const deny = (status: 401 | 403, error: string) => Response.json({ success: false, error }, { status });

export async function checkPublicOrderAccess(
  deps: GuardDeps,
  routeKey: string,
  body: unknown,
): Promise<boolean> {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const orderNumber = typeof b.orderNumber === "string" ? b.orderNumber : "";
  const email = typeof b.customerEmail === "string" ? b.customerEmail.trim().toLowerCase() : "";
  if (!orderNumber || !email || orderNumber.length > 64) return false;
  const order = await deps.findOrder(orderNumber);
  if (!order?.customerEmail || order.customerEmail.trim().toLowerCase() !== email) return false;
  const age = (deps.now?.() ?? Date.now()) - Date.parse(order.createdAt);
  if (!Number.isFinite(age) || age < -60_000 || age > PUBLIC_ORDER_WINDOW_MS) return false;
  const onceKey = `public_once:${routeKey}:${orderNumber}`;
  if (await deps.kv.get(onceKey)) return false;
  await deps.kv.set(onceKey, { at: new Date().toISOString() });
  return true;
}

export function accessGuard(deps: GuardDeps): MiddlewareHandler {
  const isInternal = async (authHeader: string | undefined): Promise<boolean> => {
    const key = deps.serviceKey();
    const token = bearerToken(authHeader);
    return !!key && !!token && await timingSafeEqual(key, token);
  };

  return async (c, next) => {
    if (!c.req.path.startsWith(deps.prefix)) return next();
    const rel = c.req.path.slice(deps.prefix.length) || "/";
    const access: Access = accessFor(c.req.method, rel);
    const authHeader = c.req.header("Authorization");

    const adminOr = async (roles: Parameters<AuthGuards["requireAdmin"]>[1]) => {
      const who = await deps.guards.requireAdmin(c, roles);
      return who instanceof Response ? who : null;
    };

    switch (access) {
      case "public":
      case "self":
        return next();
      case "public-masked":
        await deps.guards.optionalAdmin(c);
        return next();
      case "admin":
        return (await adminOr(undefined)) ?? next();
      case "full-admin":
        return (await adminOr(["full-admin"])) ?? next();
      case "internal-or-full-admin":
        if (await isInternal(authHeader)) return next();
        return (await adminOr(["full-admin"])) ?? next();
      case "webhook":
        if (!(await checkSharedSecret(deps.ipnSecret(), c.req.header("x-ipn-secret")))) return deny(401, "unauthorized");
        return next();
      case "revolut-webhook": {
        const settings = (await deps.kv.get("revolut_settings").catch(() => null)) as { webhookSecret?: string } | null;
        // Without a stored secret the handler itself answers "not configured".
        if (!settings?.webhookSecret) return next();
        const raw = await c.req.raw.clone().text();
        const ok = await verifyRevolutSignature(
          settings.webhookSecret,
          raw,
          c.req.header("Revolut-Signature"),
          c.req.header("Revolut-Request-Timestamp"),
          deps.now?.() ?? Date.now(),
        );
        return ok ? next() : deny(401, "invalid_signature");
      }
      case "kv-read": {
        const key = c.req.query("key") ?? "";
        if (PUBLIC_KV_KEYS.has(key)) return next();
        return (await adminOr(["full-admin"])) ?? next();
      }
      case "invoice-token": {
        if (await isInternal(authHeader)) return next();
        const orderNumber = decodeURIComponent(rel.split("/").filter(Boolean)[rel.includes("/view/") ? 2 : 1] ?? "");
        const token = c.req.query("token");
        const key = deps.serviceKey();
        if (token && key && orderNumber && await timingSafeEqual(token, await invoiceAccessToken(key, orderNumber))) return next();
        return (await adminOr(undefined)) ?? next();
      }
      case "order-bound": {
        if (await isInternal(authHeader)) return next();
        const principal = await deps.guards.optionalAdmin(c);
        if (principal) return next();
        const body = await c.req.raw.clone().json().catch(() => null);
        return (await checkPublicOrderAccess(deps, rel, body)) ? next() : deny(403, "forbidden");
      }
    }
  };
}
