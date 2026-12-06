import { supabase } from '../supabase';
import type { Client } from './types';

// ===== CLIENTS SERVICE =====

export const clientsService = {
  async getAll(): Promise<Client[]> {
    try {
      
      const { data, error } = await supabase
        .from('clients')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        // Check if it's a "table doesn't exist" error
        if (error.message?.includes('relation') || error.message?.includes('does not exist') || error.code === 'PGRST116') {
          return [];
        }
        
        // Log detailed error information
        console.error('❌ Error fetching clients:', {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code
        });
        return [];
      }


      return (data || []).map(c => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        address: c.address,
        createdAt: c.created_at,
        totalOrders: c.total_orders || 0,
        totalSpent: c.total_spent || 0
      }));
    } catch (error: any) {
      // Catch network errors (CORS, connection issues, etc.)
      console.error('❌ Exception fetching clients:', error);
      console.error('❌ Error type:', error.constructor.name);
      console.error('❌ Error message:', error.message);
      
      if (error.message?.includes('Failed to fetch')) {
        console.error('🚨 Network error - possible causes:');
        console.error('   1. CORS configuration issue');
        console.error('   2. Network connectivity problem');
        console.error('   3. Supabase service unavailable');
      }
      
      return [];
    }
  },

  async getByEmail(email: string): Promise<Client | null> {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      // Check if it's a "table doesn't exist" error
      if (error.message?.includes('relation') || error.message?.includes('does not exist')) {
        return null;
      }
      
      console.error('Error fetching client by email:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      name: data.name,
      email: data.email,
      phone: data.phone,
      address: data.address,
      createdAt: data.created_at,
      totalOrders: data.total_orders || 0,
      totalSpent: data.total_spent || 0
    };
  },

  async create(client: Omit<Client, 'id' | 'createdAt'> | Omit<Client, 'id' | 'createdAt' | 'totalOrders' | 'totalSpent'>): Promise<Client | null> {
    const { data, error } = await supabase
      .from('clients')
      .insert([{
        name: client.name,
        email: client.email,
        phone: client.phone,
        address: client.address,
        total_orders: 'totalOrders' in client ? client.totalOrders : 0,
        total_spent: 'totalSpent' in client ? client.totalSpent : 0
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating client:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      name: data.name,
      email: data.email,
      phone: data.phone,
      address: data.address,
      createdAt: data.created_at,
      totalOrders: data.total_orders || 0,
      totalSpent: data.total_spent || 0
    };
  },

  async update(id: string, updates: Partial<Client>): Promise<Client | null> {
    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.email !== undefined) dbUpdates.email = updates.email;
    if (updates.phone !== undefined) dbUpdates.phone = updates.phone;
    if (updates.address !== undefined) dbUpdates.address = updates.address;
    if (updates.totalOrders !== undefined) dbUpdates.total_orders = updates.totalOrders;
    if (updates.totalSpent !== undefined) dbUpdates.total_spent = updates.totalSpent;

    const { data, error } = await supabase
      .from('clients')
      .update(dbUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Error updating client:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      name: data.name,
      email: data.email,
      phone: data.phone,
      address: data.address,
      createdAt: data.created_at,
      totalOrders: data.total_orders || 0,
      totalSpent: data.total_spent || 0
    };
  },

  async delete(id: string): Promise<void> {
    const { error } = await supabase
      .from('clients')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting client:', error);
      throw error;
    }
  }
};
