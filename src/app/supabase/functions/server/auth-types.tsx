// Shared types, request validation and ports (store / gateway) for the admin auth module.

export const ADMIN_ROLES = ["full-admin", "account-manager", "production"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export const isAdminRole = (value: unknown): value is AdminRole =>
  typeof value === "string" && (ADMIN_ROLES as readonly string[]).includes(value);

export interface AdminUserRow {
  id: string;
  username: string;
  /** Legacy plaintext (until first login) or pbkdf2 hash. Never sent to clients. */
  password: string | null;
  full_name: string;
  email: string | null;
  role: AdminRole;
  is_active: boolean;
  auth_user_id: string | null;
}

export type NewAdminRow = Omit<AdminUserRow, "id">;

export interface PublicAdminUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
}

export interface AdminPrincipal {
  authUserId: string;
  adminUserId: string;
  username: string;
  role: AdminRole;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at: number;
  token_type: string;
}

export interface AppMetadata {
  role: AdminRole;
  admin_user_id: string;
  username: string;
}

export class PortError extends Error {
  constructor(public readonly code: "duplicate" | "email_exists" | "not_found" | "failed", message: string = code) {
    super(message);
  }
}

/** Persistence port for public.admin_users (service role). */
export interface AdminStore {
  findByUsername(username: string): Promise<AdminUserRow | null>;
  findById(id: string): Promise<AdminUserRow | null>;
  list(): Promise<AdminUserRow[]>;
  /** Throws PortError("duplicate") on unique violations. */
  insert(row: NewAdminRow): Promise<AdminUserRow>;
  update(id: string, patch: Partial<NewAdminRow>): Promise<AdminUserRow | null>;
  remove(id: string): Promise<void>;
  countActiveFullAdmins(): Promise<number>;
}

export interface GatewayUser {
  id: string;
  email: string | null;
  appMetadata: Record<string, unknown>;
}

/** Port for Supabase Auth (GoTrue). */
export interface AuthGateway {
  /** Throws PortError("email_exists") when the email is already registered. */
  createUser(input: { email: string; password: string; appMetadata: AppMetadata }): Promise<GatewayUser>;
  /** Throws PortError("not_found") / PortError("email_exists"). */
  updateUser(
    id: string,
    patch: { email?: string; password?: string; appMetadata?: AppMetadata; banned?: boolean },
  ): Promise<void>;
  deleteUser(id: string): Promise<void>;
  findUserByEmail(email: string): Promise<GatewayUser | null>;
  getUserById(id: string): Promise<GatewayUser | null>;
  /** Password grant with the anon key. Returns null on invalid credentials. */
  signIn(email: string, password: string): Promise<{ session: AuthSession; user: GatewayUser } | null>;
  /** Validates an access token (supabase.auth.getUser(token)). */
  getUser(token: string): Promise<GatewayUser | null>;
}

// ---------------------------------------------------------------- validation

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

const USERNAME_RE = /^[A-Za-z0-9._-]{3,64}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 256;

export const isValidEmail = (v: string): boolean => v.length <= 254 && EMAIL_RE.test(v);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validateLogin(body: unknown): Validation<{ username: string; password: string }> {
  if (!isRecord(body) || typeof body.username !== "string" || typeof body.password !== "string") {
    return { ok: false, error: "invalid_request" };
  }
  const username = body.username.trim();
  if (!username || username.length > 64 || !body.password || body.password.length > MAX_PASSWORD) {
    return { ok: false, error: "invalid_request" };
  }
  return { ok: true, value: { username, password: body.password } };
}

export interface UserInput {
  username?: string;
  password?: string;
  fullName?: string;
  email?: string;
  role?: AdminRole;
  isActive?: boolean;
}

/** Validates create (`partial=false`, all required except isActive) or update (`partial=true`) payloads. */
export function validateUserInput(body: unknown, partial: boolean): Validation<UserInput> {
  if (!isRecord(body)) return { ok: false, error: "invalid_request" };
  const out: UserInput = {};

  const need = (key: string) => !partial && body[key] === undefined;

  if (body.username !== undefined || need("username")) {
    if (typeof body.username !== "string" || !USERNAME_RE.test(body.username.trim())) return { ok: false, error: "invalid_username" };
    out.username = body.username.trim();
  }
  if (body.password !== undefined && !(partial && body.password === "")) {
    if (typeof body.password !== "string" || body.password.length < MIN_PASSWORD || body.password.length > MAX_PASSWORD) {
      return { ok: false, error: "invalid_password" };
    }
    out.password = body.password;
  } else if (need("password")) {
    return { ok: false, error: "invalid_password" };
  }
  if (body.fullName !== undefined || need("fullName")) {
    if (typeof body.fullName !== "string" || !body.fullName.trim() || body.fullName.length > 120) return { ok: false, error: "invalid_full_name" };
    out.fullName = body.fullName.trim();
  }
  if (body.email !== undefined || need("email")) {
    if (typeof body.email !== "string" || !isValidEmail(body.email.trim())) return { ok: false, error: "invalid_email" };
    out.email = body.email.trim();
  }
  if (body.role !== undefined || need("role")) {
    if (!isAdminRole(body.role)) return { ok: false, error: "invalid_role" };
    out.role = body.role;
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") return { ok: false, error: "invalid_request" };
    out.isActive = body.isActive;
  }
  return { ok: true, value: out };
}

export const toPublicUser = (row: AdminUserRow): PublicAdminUser => ({
  id: row.id,
  username: row.username,
  fullName: row.full_name,
  email: row.email ?? "",
  role: row.role,
  isActive: row.is_active,
});

/** Deterministic, always-valid fallback email for Supabase Auth. */
export const derivedAuthEmail = (username: string): string => `${username.toLowerCase()}@admin.bluehand.local`;
