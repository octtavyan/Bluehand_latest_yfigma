// Admin password reset: POST /auth/forgot-password and POST /auth/reset-password.
//
// forgot-password always answers 200 {success:true} no matter what, so it cannot be used to discover
// which e-mail addresses belong to admins. The reset link is only ever mailed to the address stored on
// a matching active admin account. When the address does not match, the full-admin(s) get a security
// alert with the attempted address and the caller's IP instead.

import type { Hono } from "npm:hono@4.3.11";
import type { AdminStore, AuthGateway } from "./auth-types.tsx";
import { isValidEmail, MAX_PASSWORD, MIN_PASSWORD } from "./auth-types.tsx";
import type { AttemptLimiter } from "./rate-limit.tsx";
import { clientIp, escapeHtml, hashPassword, sha256Hex, toBase64 } from "./security.tsx";
import type { EmailSettings } from "./password-notice.tsx";

const TOKEN_TTL_MS = 30 * 60_000;
const tokenKey = async (token: string) => `pwreset_${await sha256Hex(token)}`;

export interface ResetDeps {
  prefix: string;
  store: AdminStore;
  gateway: AuthGateway;
  kv: { get(key: string): Promise<any>; set(key: string, value: unknown): Promise<void>; del(key: string): Promise<void> };
  loadEmailSettings: () => Promise<EmailSettings | null>;
  siteUrl: () => string;
  ipLimiter: AttemptLimiter;
  emailLimiter: AttemptLimiter;
  resetLimiter: AttemptLimiter;
  sendPasswordNotice?: (n: { userEmail: string; userName: string; changedBy: string }) => Promise<Record<string, unknown>>;
}

async function sendMail(settings: EmailSettings | null, to: string, subject: string, html: string): Promise<boolean> {
  if (!settings?.apiKey) return false;
  const from = `${settings.fromName || "BlueHand Canvas"} <${settings.fromEmail || "onboarding@resend.dev"}>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return res.ok;
}

const newToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export function registerPasswordResetRoutes(app: Hono, deps: ResetDeps): void {
  const p = (path: string) => `${deps.prefix}${path}`;

  app.post(p("/auth/forgot-password"), async (c) => {
    const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    const ip = clientIp(c.req.raw.headers);
    const done = () => c.json({ success: true });

    if (!isValidEmail(email)) return done();
    const emailKey = await sha256Hex(email);
    if (!deps.ipLimiter.check(ip).allowed || !deps.emailLimiter.check(emailKey).allowed) return done();
    deps.ipLimiter.recordFailure(ip);
    deps.emailLimiter.recordFailure(emailKey);

    const work = (async () => {
      try {
        const settings = await deps.loadEmailSettings();
        const admins = (await deps.store.list()).filter((u) => u.is_active);
        const norm = (v: string | null | undefined) => v?.trim().toLowerCase() ?? "";
        const match = admins.find((u) => norm(u.email) === email);

        if (match) {
          const token = newToken();
          await deps.kv.set(await tokenKey(token), { adminId: match.id, exp: Date.now() + TOKEN_TTL_MS });
          const link = `${deps.siteUrl().replace(/\/+$/, "")}/admin/reset-password?token=${token}`;
          await sendMail(
            settings,
            match.email!.trim(),
            "Resetare parolă BlueHand Canvas",
            `<p>Bună, ${escapeHtml(match.full_name ?? match.username)},</p>` +
              `<p>Am primit o cerere de resetare a parolei pentru contul tău de administrare.</p>` +
              `<p><a href="${link}">Resetează parola</a></p>` +
              `<p>Linkul este valabil 30 de minute și poate fi folosit o singură dată. Dacă nu ai cerut tu resetarea, ignoră acest mesaj.</p>`,
          );
          return;
        }

        const recipients = [
          ...new Set(
            admins.filter((u) => u.role === "full-admin" && isValidEmail(norm(u.email))).map((u) => u.email!.trim()),
          ),
        ];
        await Promise.all(recipients.map((to) =>
          sendMail(
            settings,
            to,
            "Alertă de securitate: cerere de resetare parolă",
            `<p>Cineva a încercat să reseteze o parolă de administrare folosind adresa de email <strong>${escapeHtml(email)}</strong>, care nu corespunde niciunui cont.</p>` +
              `<p>Adresă IP: <strong>${escapeHtml(ip)}</strong><br>Data: ${escapeHtml(new Date().toISOString())}</p>` +
              `<p>Nu a fost trimis niciun link de resetare. Dacă ai fost tu, folosește adresa de email a contului tău.</p>`,
          )
        ));
      } catch (error) {
        console.error("forgot-password failed", error);
      }
    })();

    const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(work);
    else await work;
    return done();
  });

  app.post(p("/auth/reset-password"), async (c) => {
    const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
    const token = typeof body?.token === "string" ? body.token : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const ip = clientIp(c.req.raw.headers);
    const bad = (error: string, status: 400 | 429 = 400) => c.json({ success: false, error }, status);

    if (!deps.resetLimiter.check(ip).allowed) return bad("too_many_attempts", 429);
    if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) return bad("invalid_password");
    if (!/^[\w-]{20,100}$/.test(token)) {
      deps.resetLimiter.recordFailure(ip);
      return bad("invalid_token");
    }

    try {
      const key = await tokenKey(token);
      const record = await deps.kv.get(key) as { adminId?: string; exp?: number } | undefined;
      if (!record?.adminId || !record.exp || record.exp < Date.now()) {
        deps.resetLimiter.recordFailure(ip);
        if (record) await deps.kv.del(key);
        return bad("invalid_token");
      }
      const user = await deps.store.findById(record.adminId);
      if (!user || !user.is_active) {
        await deps.kv.del(key);
        return bad("invalid_token");
      }
      await deps.kv.del(key);
      const patch: { password: string; auth_user_id?: null } = { password: await hashPassword(password) };
      if (user.auth_user_id) {
        try {
          await deps.gateway.updateUser(user.auth_user_id, { password });
        } catch (error) {
          if ((error as { code?: string })?.code !== "not_found") throw error;
          patch.auth_user_id = null;
        }
      }
      await deps.store.update(user.id, patch);
      if (user.email && deps.sendPasswordNotice) {
        deps.sendPasswordNotice({ userEmail: user.email, userName: user.full_name ?? user.username, changedBy: "resetare parolă" })
          .catch(() => {});
      }
      deps.resetLimiter.recordSuccess(ip);
      return c.json({ success: true });
    } catch (error) {
      console.error("reset-password failed", error);
      return c.json({ success: false, error: "server_error" }, 500 as never);
    }
  });
}
