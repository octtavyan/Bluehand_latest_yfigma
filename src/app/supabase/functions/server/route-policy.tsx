// Single source of truth for who may call which edge route. Anything not listed is full-admin only.

export type Access =
  | "public" // callable with the anon bearer, no secrets in responses
  | "public-masked" // public, but the handler returns the full object only to a full-admin
  | "webhook" // external notifier; optional IPN_SHARED_SECRET header
  | "revolut-webhook" // HMAC signature verified against the stored signing secret
  | "order-bound" // admin / internal / a customer proving a just-created order (one shot)
  | "invoice-token" // admin / internal / HMAC token in ?token=
  | "kv-read" // public only for the legal-page keys, otherwise full-admin
  | "internal-or-full-admin" // service-role bearer (server to server) or full-admin
  | "admin" // any active admin role
  | "full-admin"
  | "self"; // the route enforces its own auth (auth.tsx)

interface Rule {
  method: string;
  pattern: RegExp;
  access: Access;
}

const rule = (method: string, path: string, access: Access): Rule => ({
  method,
  pattern: new RegExp(`^${path.replace(/:[A-Za-z]+/g, "[^/]+")}$`),
  access,
});

export const RULES: readonly Rule[] = [
  rule("GET", "/health", "public"),
  rule("POST", "/auth/login", "self"),
  rule("POST", "/auth/forgot-password", "self"),
  rule("POST", "/auth/reset-password", "self"),
  rule("GET", "/admin/users", "self"),
  rule("POST", "/admin/users", "self"),
  rule("PUT", "/admin/users/:id", "self"),
  rule("DELETE", "/admin/users/:id", "self"),
  rule("POST", "/send-password-verification", "self"),

  rule("POST", "/debug/log-payment-return", "public"),
  rule("GET", "/payment-gateway/settings", "public"),
  rule("POST", "/payment-gateway/settings", "full-admin"),
  rule("POST", "/orders/generate-number", "public"),
  rule("POST", "/netopia/start-payment-v4", "public"),
  rule("POST", "/revolut/start-payment", "public"),
  rule("GET", "/netopia/status/:orderId", "public"),
  rule("POST", "/netopia/finalize-order", "public"),
  rule("POST", "/netopia/ipn-public", "webhook"),
  rule("POST", "/netopia/ipn", "webhook"),
  rule("POST", "/revolut/webhook", "revolut-webhook"),
  rule("POST", "/netopia/process-queue", "internal-or-full-admin"),
  rule("GET", "/netopia/ipn-queue", "full-admin"),
  rule("POST", "/netopia/cleanup-queue", "full-admin"),

  rule("GET", "/netopia/settings", "full-admin"),
  rule("POST", "/netopia/settings", "full-admin"),
  rule("GET", "/revolut/settings", "full-admin"),
  rule("POST", "/revolut/settings", "full-admin"),
  rule("GET", "/email/settings", "full-admin"),
  rule("POST", "/email/settings", "full-admin"),
  rule("POST", "/email/test", "full-admin"),
  rule("GET", "/fgo/settings", "full-admin"),
  rule("POST", "/fgo/settings", "full-admin"),
  rule("POST", "/fgo/test", "full-admin"),
  rule("GET", "/cloudinary/settings", "public-masked"),
  rule("POST", "/cloudinary/settings", "full-admin"),
  rule("GET", "/unsplash/settings", "public-masked"),
  rule("POST", "/unsplash/settings", "full-admin"),

  rule("POST", "/email/send-order-confirmation", "order-bound"),
  rule("POST", "/invoice/generate", "order-bound"),
  rule("POST", "/email/send-shipped-confirmation", "admin"),
  rule("POST", "/invoice/sync", "admin"),
  rule("GET", "/invoice/view/:orderNumber", "invoice-token"),
  rule("GET", "/invoice/:orderNumber/download", "invoice-token"),
  rule("GET", "/invoice/:orderNumber", "admin"),

  rule("GET", "/kv/get", "kv-read"),
  rule("GET", "/kv/health", "full-admin"),
  rule("POST", "/kv/set", "full-admin"),
  rule("DELETE", "/kv/delete", "full-admin"),
  rule("GET", "/kv/legal_pages_terms", "public"),
  rule("GET", "/kv/legal_pages_gdpr", "public"),

  rule("POST", "/cart/save", "public"),
  rule("GET", "/cart/load/:sessionId", "public"),
  rule("DELETE", "/cart/clear/:sessionId", "public"),
];

/** Keys the public site may read through GET /kv/get. */
export const PUBLIC_KV_KEYS: ReadonlySet<string> = new Set([
  "legal_terms_and_conditions",
  "legal_gdpr_policy",
  "legal_pages_terms",
  "legal_pages_gdpr",
]);

export function accessFor(method: string, relativePath: string): Access {
  const m = method.toUpperCase();
  if (m === "OPTIONS" || m === "HEAD") return "public";
  const path = relativePath.length > 1 ? relativePath.replace(/\/+$/, "") : relativePath;
  return RULES.find((r) => r.method === m && r.pattern.test(path))?.access ?? "full-admin";
}
