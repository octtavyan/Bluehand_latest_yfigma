// Admin authentication for the BlueHand Canvas edge function.
//
// CONTRACT (all errors are `{ success: false, error: <code> }`):
//  POST /auth/login          body {username,password} (anon bearer ok)
//     200 {success:true, session:{access_token,refresh_token,expires_in,expires_at,token_type},
//          user:{id,username,fullName,email,role,isActive}}
//     401 invalid_credentials | 429 too_many_attempts (+Retry-After header, `retryAfter` seconds in body) | 400 invalid_request | 502 provisioning_failed
//     The session is a Supabase Auth session: client calls supabase.auth.setSession(...); the JWT carries
//     app_metadata.role in (full-admin|account-manager|production) which RLS policies check.
//  GET    /admin/users        full-admin only  -> {success:true, users:[{id,username,fullName,email,role,isActive}]}
//  POST   /admin/users        {username,password,fullName,email,role,isActive?} -> 201 {success:true,user}
//  PUT    /admin/users/:id    any subset of the fields above (empty password = unchanged) -> {success:true,user}
//  DELETE /admin/users/:id    -> {success:true}; 409 cannot_delete_self | last_full_admin
//  POST   /send-password-verification  {userEmail,userName,changedBy} (full-admin) -> {success, error?, isDomainError?, userMessage?}
//  Other errors: 401 unauthorized|session_outdated, 403 forbidden, 404 not_found, 409 username_taken, 400 invalid_*.
//  Passwords and hashes are never returned. Admin routes elsewhere need `Authorization: Bearer <access_token>`.

import type { Context, Hono } from "npm:hono@4.3.11";
import {
  ADMIN_ROLES,
  type AdminPrincipal,
  type AdminRole,
  type AdminStore,
  type AdminUserRow,
  type AppMetadata,
  type AuthGateway,
  derivedAuthEmail,
  type GatewayUser,
  isAdminRole,
  isValidEmail,
  PortError,
  toPublicUser,
  validateLogin,
  validateUserInput,
} from "./auth-types.tsx";
import type { AttemptLimiter } from "./rate-limit.tsx";
import { bearerToken, clientIp, hashPassword, isHashedPassword, verifyPassword } from "./security.tsx";

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 500 | 502;

export interface PasswordNotice {
  userEmail: string;
  userName: string;
  changedBy: string;
}

export interface AuthDeps {
  /** Route prefix, e.g. "/make-server-bbc0c500". */
  prefix: string;
  store: AdminStore;
  gateway: AuthGateway;
  /** Keyed by username+ip. */
  loginLimiter: AttemptLimiter;
  /** Keyed by ip only (looser). */
  ipLimiter: AttemptLimiter;
  hash?: (password: string) => Promise<string>;
  sendPasswordNotice?: (notice: PasswordNotice) => Promise<Record<string, unknown>>;
}

export interface AuthGuards {
  /** Returns the principal or a ready-to-return error response. */
  requireAdmin(c: Context, allowedRoles?: readonly AdminRole[]): Promise<AdminPrincipal | Response>;
  requireFullAdmin(c: Context): Promise<AdminPrincipal | Response>;
  /** Principal when a valid admin bearer is present, otherwise null (never responds). */
  optionalAdmin(c: Context): Promise<AdminPrincipal | null>;
}

type AuthOutcome = { principal: AdminPrincipal } | { status: 401 | 403; error: string };

const fail = (c: Context, status: ErrorStatus, error: string, extra: Record<string, unknown> = {}): Response =>
  c.json({ success: false, error, ...extra }, status);

const metadataFor = (u: Pick<AdminUserRow, "id" | "username" | "role">): AppMetadata => ({
  role: u.role,
  admin_user_id: u.id,
  username: u.username,
});

const metadataMatches = (actual: Record<string, unknown>, want: AppMetadata): boolean =>
  actual.role === want.role && actual.admin_user_id === want.admin_user_id && actual.username === want.username;

export function createAuthGuards(deps: Pick<AuthDeps, "store" | "gateway">): AuthGuards {
  const cache = new WeakMap<Request, Promise<AuthOutcome>>();

  async function authenticate(c: Context): Promise<AuthOutcome> {
    const token = bearerToken(c.req.header("Authorization"));
    if (!token) return { status: 401, error: "unauthorized" };
    let user: GatewayUser | null;
    try {
      user = await deps.gateway.getUser(token);
    } catch {
      return { status: 401, error: "unauthorized" };
    }
    if (!user) return { status: 401, error: "unauthorized" };
    const claimRole = user.appMetadata.role;
    const adminId = user.appMetadata.admin_user_id;
    if (!isAdminRole(claimRole) || typeof adminId !== "string") return { status: 403, error: "forbidden" };
    const row = await deps.store.findById(adminId);
    if (!row || !row.is_active || row.auth_user_id !== user.id) return { status: 403, error: "forbidden" };
    // The database is authoritative; a token minted before a role change must be refreshed.
    if (row.role !== claimRole) return { status: 401, error: "session_outdated" };
    return { principal: { authUserId: user.id, adminUserId: row.id, username: row.username, role: row.role } };
  }

  const resolve = (c: Context): Promise<AuthOutcome> => {
    const key = c.req.raw;
    let pending = cache.get(key);
    if (!pending) {
      pending = authenticate(c);
      cache.set(key, pending);
    }
    return pending;
  };

  async function requireAdmin(c: Context, allowedRoles: readonly AdminRole[] = ADMIN_ROLES) {
    const outcome = await resolve(c);
    if ("error" in outcome) return fail(c, outcome.status, outcome.error);
    if (!allowedRoles.includes(outcome.principal.role)) return fail(c, 403, "forbidden");
    return outcome.principal;
  }

  return {
    requireAdmin,
    requireFullAdmin: (c) => requireAdmin(c, ["full-admin"]),
    optionalAdmin: async (c) => {
      const outcome = await resolve(c);
      return "principal" in outcome ? outcome.principal : null;
    },
  };
}

export function registerAuthRoutes(app: Hono, deps: AuthDeps): AuthGuards {
  const guards = createAuthGuards(deps);
  const { store, gateway } = deps;
  const hash = deps.hash ?? ((pw: string) => hashPassword(pw));
  const p = (path: string) => `${deps.prefix}${path}`;
  let dummyHash: Promise<string> | null = null;
  const getDummyHash = () => (dummyHash ??= hash(crypto.randomUUID()));

  const candidateEmails = (u: AdminUserRow): string[] => {
    const real = u.email?.trim().toLowerCase();
    return [...new Set([...(real && isValidEmail(real) ? [real] : []), derivedAuthEmail(u.username)])];
  };

  /** Finds or creates the Auth user that belongs to this admin row. */
  async function linkAuthUser(user: AdminUserRow, password: string): Promise<GatewayUser | null> {
    if (user.auth_user_id) {
      const existing = await gateway.getUserById(user.auth_user_id);
      if (existing) return existing;
    }
    const meta = metadataFor(user);
    for (const email of candidateEmails(user)) {
      try {
        return await gateway.createUser({ email, password, appMetadata: meta });
      } catch (error) {
        if (!(error instanceof PortError) || error.code !== "email_exists") throw error;
        const found = await gateway.findUserByEmail(email);
        // Adopt an Auth user left behind by an interrupted earlier provisioning of the same admin.
        if (found && found.appMetadata.admin_user_id === user.id) return found;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ login
  app.post(p("/auth/login"), async (c) => {
    const parsed = validateLogin(await c.req.json().catch(() => null));
    if (!parsed.ok) return fail(c, 400, "invalid_request");
    const { username, password } = parsed.value;
    const ip = clientIp(c.req.raw.headers);
    const userKey = `${username.toLowerCase()}|${ip}`;
    const ipKey = ip;

    for (const [limiter, key] of [[deps.loginLimiter, userKey], [deps.ipLimiter, ipKey]] as const) {
      const decision = limiter.check(key);
      if (!decision.allowed) {
        c.header("Retry-After", String(decision.retryAfterSec));
        return fail(c, 429, "too_many_attempts", { retryAfter: decision.retryAfterSec });
      }
    }
    const reject = () => {
      deps.loginLimiter.recordFailure(userKey);
      deps.ipLimiter.recordFailure(ipKey);
      return fail(c, 401, "invalid_credentials");
    };

    try {
      const row = await store.findByUsername(username);
      // Always burn one hash verification so unknown users cost the same as known ones.
      const check = await verifyPassword(row?.password ?? (await getDummyHash()), password);
      // Legacy plaintext rows verify instantly; burn a hash too so they look like everyone else.
      if (row?.password && !isHashedPassword(row.password)) await verifyPassword(await getDummyHash(), password);
      if (!row || !row.password || !check.ok || !row.is_active) return reject();

      const authUser = await linkAuthUser(row, password);
      if (!authUser?.email) return fail(c, 502, "provisioning_failed");

      const meta = metadataFor(row);
      let signed = await gateway.signIn(authUser.email, password);
      if (!signed || !metadataMatches(authUser.appMetadata, meta)) {
        await gateway.updateUser(authUser.id, { password, appMetadata: meta });
        signed = await gateway.signIn(authUser.email, password);
      }
      if (!signed) return fail(c, 502, "provisioning_failed");

      const patch: Partial<AdminUserRow> = {};
      if (row.auth_user_id !== authUser.id) patch.auth_user_id = authUser.id;
      if (check.needsRehash) patch.password = await hash(password);
      if (Object.keys(patch).length > 0) await store.update(row.id, patch);

      deps.loginLimiter.recordSuccess(userKey);
      deps.ipLimiter.recordSuccess(ipKey);
      return c.json({ success: true, session: signed.session, user: toPublicUser(row) });
    } catch {
      return fail(c, 500, "server_error");
    }
  });

  // ------------------------------------------------------- user management
  const adminUsers = p("/admin/users");

  app.get(adminUsers, async (c) => {
    const who = await guards.requireFullAdmin(c);
    if (who instanceof Response) return who;
    try {
      return c.json({ success: true, users: (await store.list()).map(toPublicUser) });
    } catch {
      return fail(c, 500, "server_error");
    }
  });

  app.post(adminUsers, async (c) => {
    const who = await guards.requireFullAdmin(c);
    if (who instanceof Response) return who;
    const parsed = validateUserInput(await c.req.json().catch(() => null), false);
    if (!parsed.ok) return fail(c, 400, parsed.error);
    const input = parsed.value;
    let created: AdminUserRow | null = null;
    try {
      if (await store.findByUsername(input.username!)) return fail(c, 409, "username_taken");
      created = await store.insert({
        username: input.username!,
        password: await hash(input.password!),
        full_name: input.fullName!,
        email: input.email!,
        role: input.role!,
        is_active: input.isActive ?? true,
        auth_user_id: null,
      });
      const authUser = await linkAuthUser(created, input.password!);
      if (!authUser) throw new Error("provisioning_failed");
      if (!created.is_active) await gateway.updateUser(authUser.id, { banned: true });
      created = (await store.update(created.id, { auth_user_id: authUser.id })) ?? created;
      return c.json({ success: true, user: toPublicUser(created) }, 201);
    } catch (error) {
      if (created) await store.remove(created.id).catch(() => undefined);
      if (error instanceof PortError && error.code === "duplicate") return fail(c, 409, "username_taken");
      return fail(c, 502, "provisioning_failed");
    }
  });

  app.put(`${adminUsers}/:id`, async (c) => {
    const who = await guards.requireFullAdmin(c);
    if (who instanceof Response) return who;
    const id = c.req.param("id");
    const parsed = validateUserInput(await c.req.json().catch(() => null), true);
    if (!parsed.ok) return fail(c, 400, parsed.error);
    const input = parsed.value;
    try {
      const row = await store.findById(id);
      if (!row) return fail(c, 404, "not_found");

      const nextRole = input.role ?? row.role;
      const nextActive = input.isActive ?? row.is_active;
      if (id === who.adminUserId && !nextActive) return fail(c, 409, "cannot_deactivate_self");
      const losesFullAdmin = row.role === "full-admin" && row.is_active && (nextRole !== "full-admin" || !nextActive);
      if (losesFullAdmin && (await store.countActiveFullAdmins()) <= 1) return fail(c, 409, "last_full_admin");
      if (input.username && input.username !== row.username) {
        const clash = await store.findByUsername(input.username);
        if (clash && clash.id !== id) return fail(c, 409, "username_taken");
      }

      const patch: Partial<AdminUserRow> = {};
      if (input.username !== undefined) patch.username = input.username;
      if (input.fullName !== undefined) patch.full_name = input.fullName;
      if (input.email !== undefined) patch.email = input.email;
      if (input.role !== undefined) patch.role = input.role;
      if (input.isActive !== undefined) patch.is_active = input.isActive;
      if (input.password !== undefined) patch.password = await hash(input.password);

      if (row.auth_user_id) {
        const next = { ...row, ...patch };
        const authPatch = {
          password: input.password,
          appMetadata: metadataFor(next),
          banned: input.isActive !== undefined ? !input.isActive : undefined,
        };
        try {
          const emailChanged = input.email !== undefined && input.email.toLowerCase() !== (row.email ?? "").toLowerCase();
          try {
            await gateway.updateUser(row.auth_user_id, { ...authPatch, ...(emailChanged ? { email: input.email!.toLowerCase() } : {}) });
          } catch (error) {
            if (!(error instanceof PortError) || error.code !== "email_exists") throw error;
            await gateway.updateUser(row.auth_user_id, { ...authPatch, email: derivedAuthEmail(next.username) });
          }
        } catch (error) {
          if (!(error instanceof PortError) || error.code !== "not_found") return fail(c, 502, "sync_failed");
          patch.auth_user_id = null; // Auth user vanished; it is re-provisioned at next login.
        }
      }

      const updated = await store.update(id, patch);
      if (!updated) return fail(c, 404, "not_found");
      return c.json({ success: true, user: toPublicUser(updated) });
    } catch (error) {
      if (error instanceof PortError && error.code === "duplicate") return fail(c, 409, "username_taken");
      return fail(c, 500, "server_error");
    }
  });

  app.delete(`${adminUsers}/:id`, async (c) => {
    const who = await guards.requireFullAdmin(c);
    if (who instanceof Response) return who;
    const id = c.req.param("id");
    try {
      const row = await store.findById(id);
      if (!row) return fail(c, 404, "not_found");
      if (id === who.adminUserId) return fail(c, 409, "cannot_delete_self");
      if (row.role === "full-admin" && row.is_active && (await store.countActiveFullAdmins()) <= 1) {
        return fail(c, 409, "last_full_admin");
      }
      await store.remove(id);
      if (row.auth_user_id) await gateway.deleteUser(row.auth_user_id).catch(() => undefined);
      return c.json({ success: true });
    } catch {
      return fail(c, 500, "server_error");
    }
  });

  // ------------------------------------- password-changed notification mail
  app.post(p("/send-password-verification"), async (c) => {
    const who = await guards.requireFullAdmin(c);
    if (who instanceof Response) return who;
    const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
    const userEmail = typeof body?.userEmail === "string" ? body.userEmail.trim() : "";
    if (!isValidEmail(userEmail)) return fail(c, 400, "invalid_email");
    if (!deps.sendPasswordNotice) return fail(c, 500, "email_not_configured");
    const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : fallback);
    try {
      const result = await deps.sendPasswordNotice({
        userEmail,
        userName: str(body?.userName, "Utilizator"),
        changedBy: str(body?.changedBy, "Administrator"),
      });
      return c.json(result);
    } catch {
      return fail(c, 500, "server_error");
    }
  });

  return guards;
}
