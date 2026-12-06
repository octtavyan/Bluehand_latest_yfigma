import { supabase } from '../supabase';
import { serverFetch, isServerUnavailable } from '../serverApi';
import type { AdminUser } from './types';

// ===== ADMIN USERS SERVICE =====

const mapAdminUser = (u: any): AdminUser => ({
  id: u.id,
  username: u.username,
  password: '',
  fullName: u.fullName ?? u.full_name,
  email: u.email,
  role: u.role,
  isActive: (u.isActive ?? u.is_active) !== false
});

const adminUsersRequest = async (path: string, init?: RequestInit): Promise<Response | null> => {
  try {
    const res = await serverFetch(`/admin/users${path}`, init);
    return isServerUnavailable(res) ? null : res;
  } catch {
    return null;
  }
};

// Server routes (hashed passwords, never returned). Falls back to direct table access
// only while the hardened edge function is not deployed.
export const adminUsersService = {
  async getAll(): Promise<AdminUser[]> {
    const res = await adminUsersRequest('');
    if (res) {
      if (!res.ok) return [];
      const body = await res.json();
      return (body.users || []).map(mapAdminUser);
    }
    const { data, error } = await supabase.from('admin_users').select('*').order('username');
    if (error) return [];
    return (data || []).map(u => ({ ...mapAdminUser(u), password: u.password }));
  },

  async create(user: Omit<AdminUser, 'id'>): Promise<AdminUser | null> {
    const res = await adminUsersRequest('', { method: 'POST', body: JSON.stringify(user) });
    if (res) {
      if (!res.ok) return null;
      const body = await res.json();
      return body.user ? mapAdminUser(body.user) : null;
    }
    const { data, error } = await supabase
      .from('admin_users')
      .insert([{
        username: user.username,
        password: user.password,
        full_name: user.fullName,
        email: user.email,
        role: user.role,
        is_active: user.isActive
      }])
      .select()
      .single();
    return error || !data ? null : mapAdminUser(data);
  },

  async update(id: string, updates: Partial<AdminUser>): Promise<AdminUser | null> {
    const res = await adminUsersRequest(`/${id}`, { method: 'PUT', body: JSON.stringify(updates) });
    if (res) {
      if (!res.ok) return null;
      const body = await res.json();
      return body.user ? mapAdminUser(body.user) : null;
    }
    const dbUpdates: Record<string, unknown> = {};
    if (updates.username !== undefined) dbUpdates.username = updates.username;
    if (updates.password) dbUpdates.password = updates.password;
    if (updates.fullName !== undefined) dbUpdates.full_name = updates.fullName;
    if (updates.email !== undefined) dbUpdates.email = updates.email;
    if (updates.role !== undefined) dbUpdates.role = updates.role;
    if (updates.isActive !== undefined) dbUpdates.is_active = updates.isActive;
    const { data, error } = await supabase.from('admin_users').update(dbUpdates).eq('id', id).select().single();
    return error || !data ? null : mapAdminUser(data);
  },

  async delete(id: string): Promise<boolean> {
    const res = await adminUsersRequest(`/${id}`, { method: 'DELETE' });
    if (res) return res.ok;
    const { error } = await supabase.from('admin_users').delete().eq('id', id);
    return !error;
  }
};
