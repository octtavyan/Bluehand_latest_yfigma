// Supabase-backed implementations of the AdminStore / AuthGateway ports.
// Uses the service-role key (auto-provided in the edge runtime) and the anon key for password grants.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.8";
import {
  type AdminStore,
  type AdminUserRow,
  type AuthGateway,
  type AuthSession,
  type GatewayUser,
  PortError,
} from "./auth-types.tsx";

const COLUMNS = "id,username,password,full_name,email,role,is_active,auth_user_id";
const BAN_FOREVER = "876000h";

interface AuthErrorLike {
  status?: number;
  code?: string;
  message?: string;
}

const isEmailExists = (e: AuthErrorLike) =>
  e.code === "email_exists" || e.code === "user_already_exists" || /already (been )?registered|already exists/i.test(e.message ?? "");
const isNotFound = (e: AuthErrorLike) => e.status === 404 || e.code === "user_not_found";

export function createServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase service credentials are not available");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function createAdminStore(client: () => SupabaseClient = createServiceClient): AdminStore {
  const table = () => client().from("admin_users");
  const one = async (query: PromiseLike<{ data: AdminUserRow | null; error: { code?: string; message: string } | null }>) => {
    const { data, error } = await query;
    if (error) throw new PortError(error.code === "23505" ? "duplicate" : "failed", error.message);
    return data;
  };
  return {
    findByUsername: (username) => one(table().select(COLUMNS).eq("username", username).maybeSingle()),
    findById: (id) => one(table().select(COLUMNS).eq("id", id).maybeSingle()),
    async list() {
      const { data, error } = await table().select(COLUMNS).order("username");
      if (error) throw new PortError("failed", error.message);
      return (data ?? []) as AdminUserRow[];
    },
    async insert(row) {
      const inserted = await one(table().insert(row).select(COLUMNS).single());
      if (!inserted) throw new PortError("failed");
      return inserted;
    },
    update: (id, patch) => one(table().update(patch).eq("id", id).select(COLUMNS).maybeSingle()),
    async remove(id) {
      const { error } = await table().delete().eq("id", id);
      if (error) throw new PortError("failed", error.message);
    },
    async countActiveFullAdmins() {
      const { count, error } = await table()
        .select("id", { count: "exact", head: true })
        .eq("role", "full-admin")
        .eq("is_active", true);
      if (error) throw new PortError("failed", error.message);
      return count ?? 0;
    },
  };
}

export function createAuthGateway(
  service: () => SupabaseClient = createServiceClient,
): AuthGateway {
  const anon = (): SupabaseClient => {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !key) throw new Error("SUPABASE_ANON_KEY is not available");
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  };
  const toUser = (u: { id: string; email?: string | null; app_metadata?: Record<string, unknown> }): GatewayUser => ({
    id: u.id,
    email: u.email ?? null,
    appMetadata: u.app_metadata ?? {},
  });

  return {
    async createUser({ email, password, appMetadata }) {
      const { data, error } = await service().auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: appMetadata,
      });
      if (error || !data.user) {
        if (error && isEmailExists(error)) throw new PortError("email_exists");
        throw new PortError("failed", error?.message);
      }
      return toUser(data.user);
    },
    async updateUser(id, patch) {
      const { error } = await service().auth.admin.updateUserById(id, {
        ...(patch.email ? { email: patch.email, email_confirm: true } : {}),
        ...(patch.password ? { password: patch.password } : {}),
        ...(patch.appMetadata ? { app_metadata: patch.appMetadata } : {}),
        ...(patch.banned === undefined ? {} : { ban_duration: patch.banned ? BAN_FOREVER : "none" }),
      });
      if (error) {
        if (isNotFound(error)) throw new PortError("not_found");
        if (isEmailExists(error)) throw new PortError("email_exists");
        throw new PortError("failed", error.message);
      }
    },
    async deleteUser(id) {
      const { error } = await service().auth.admin.deleteUser(id);
      if (error && !isNotFound(error)) throw new PortError("failed", error.message);
    },
    async findUserByEmail(email) {
      const wanted = email.toLowerCase();
      for (let page = 1; page <= 10; page++) {
        const { data, error } = await service().auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw new PortError("failed", error.message);
        const hit = data.users.find((u) => u.email?.toLowerCase() === wanted);
        if (hit) return toUser(hit);
        if (data.users.length < 200) break;
      }
      return null;
    },
    async getUserById(id) {
      const { data, error } = await service().auth.admin.getUserById(id);
      if (error) {
        if (isNotFound(error)) return null;
        throw new PortError("failed", error.message);
      }
      return data.user ? toUser(data.user) : null;
    },
    async signIn(email, password) {
      const { data, error } = await anon().auth.signInWithPassword({ email, password });
      if (error || !data.session) {
        if (!error || error.status === 400 || error.code === "invalid_credentials") return null;
        throw new PortError("failed", error.message);
      }
      const s = data.session;
      const session: AuthSession = {
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_in: s.expires_in,
        expires_at: s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in,
        token_type: s.token_type,
      };
      return { session, user: toUser(data.user) };
    },
    async getUser(token) {
      const { data, error } = await service().auth.getUser(token);
      return error || !data.user ? null : toUser(data.user);
    },
  };
}
