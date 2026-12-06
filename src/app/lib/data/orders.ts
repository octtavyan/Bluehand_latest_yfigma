import { supabase } from '../supabase';
import { serverFetch } from '../serverApi';
import type { Order } from './types';

// ===== ORDERS SERVICE =====

export const ordersService = {
  // Generate unique order number in format: BHC-YYYYMMDD-XXXX
  async generateOrderNumber(): Promise<string> {
    try {
      const res = await serverFetch('/orders/generate-number', { method: 'POST' });
      if (res.ok) {
        const body = await res.json();
        if (body.success && body.orderNumber) return body.orderNumber;
      }
    } catch {
      // fall back to the local computation
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const datePrefix = `BHC-${year}${month}${day}`;
    
    // Get today's orders to determine the next sequence number
    const todayStart = new Date(year, now.getMonth(), now.getDate()).toISOString();
    const { data } = await supabase
      .from('orders')
      .select('order_number')
      .gte('created_at', todayStart)
      .like('order_number', `${datePrefix}%`)
      .order('created_at', { ascending: false })
      .limit(1);
    
    let sequence = 1;
    if (data && data.length > 0 && data[0].order_number) {
      // Extract sequence number from last order
      const lastOrderNumber = data[0].order_number;
      const lastSequence = parseInt(lastOrderNumber.split('-')[2] || '0');
      sequence = lastSequence + 1;
    }
    
    return `${datePrefix}-${String(sequence).padStart(4, '0')}`;
  },

  async getAll(): Promise<Order[]> {
    
    try {
      // ⚡ Select ALL columns to debug
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error('❌ FULL ERROR DETAILS:', error);
        console.error('❌ Error code:', error.code);
        console.error('❌ Error message:', error.message);
        console.error('❌ Error details:', error.details);
        console.error('❌ Error hint:', error.hint);
        
        // Check if it's a timeout error
        if (error.code === '57014') {
          console.warn('⚠️ Orders query timeout - trying with limit...');
          
          // Fallback: Try with smaller limit
          const { data: fallbackData, error: fallbackError } = await supabase
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(50);
            
          if (fallbackError || !fallbackData) {
            console.error('❌ Fallback query also failed, returning empty array');
            return [];
          }
          
          return fallbackData.map(o => ({
            id: o.id,
            orderNumber: o.order_number,
            customerName: o.client_name,
            customerEmail: o.client_email,
            customerPhone: o.client_phone || '',
            deliveryAddress: o.address || '',
            deliveryCity: o.city || '',
            deliveryCounty: o.county || '',
            deliveryPostalCode: o.postal_code || '',
            deliveryOption: o.delivery_method || '',
            paymentMethod: o.payment_method || '',
            paymentStatus: o.payment_status || '',
            items: Array.isArray(o.canvas_items) ? o.canvas_items : [],
            subtotal: o.total_price,
            deliveryCost: 0,
            total: o.total_price,
            status: o.order_status || o.status, // Try both
            notes: '',
            createdAt: o.created_at,
            personType: o.person_type,
            companyName: '',
            cui: '',
            regCom: '',
            companyCounty: '',
            companyCity: '',
            companyAddress: ''
          }));
        }
        
        // Check if it's a "table doesn't exist" error
        if (error.message?.includes('relation') || error.message?.includes('does not exist') || error.code === 'PGRST116') {
          return [];
        }
        
        console.error('❌ Error fetching orders:', error);
        return [];
      }

      
      // Return optimized version with canvas_items array included for count display
      return (data || []).map(o => ({
        id: o.id,
        orderNumber: o.order_number,
        customerName: o.customer_name, // FIXED: was o.client_name
        customerEmail: o.customer_email, // FIXED: was o.client_email
        customerPhone: o.customer_phone || '', // FIXED: was o.client_phone
        deliveryAddress: o.delivery_address || '', // FIXED: was o.address
        deliveryCity: o.delivery_city || '', // FIXED: was o.city
        deliveryCounty: o.delivery_county || '', // FIXED: was o.county
        deliveryPostalCode: o.delivery_postal_code || '', // FIXED: was o.postal_code
        deliveryOption: o.delivery_option || '', // FIXED: was o.delivery_method
        paymentMethod: o.payment_method || '',
        paymentStatus: o.payment_status || '',
        items: Array.isArray(o.items) ? o.items : [], // FIXED: was o.canvas_items
        subtotal: o.subtotal || 0, // FIXED: was o.total_price
        deliveryCost: o.delivery_cost || 0, // FIXED: was hardcoded 0
        total: o.total || 0, // FIXED: was o.total_price
        status: o.status || 'new', // FIXED: was o.order_status || o.status
        notes: o.notes || '',
        createdAt: o.created_at,
        personType: o.person_type,
        companyName: o.company_name || '',
        cui: o.cui || '',
        regCom: o.reg_com || '',
        companyCounty: o.company_county || '',
        companyCity: o.company_city || '',
        companyAddress: o.company_address || ''
      }));
    } catch (error: any) {
      console.error('❌ Exception fetching orders:', error);
      return [];
    }
  },

  async getTotalCount(): Promise<number> {
    try {
      const { count, error } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true });

      if (error) {
        console.error('❌ Error fetching orders count:', error);
        return 0;
      }

      return count || 0;
    } catch (error: any) {
      console.error('❌ Exception fetching orders count:', error);
      return 0;
    }
  },

  async getById(id: string): Promise<Order | null> {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching order:', error);
      return null;
    }

    return data ? {
      id: data.id,
      orderNumber: data.order_number,
      customerName: data.customer_name, // FIXED: was data.client_name
      customerEmail: data.customer_email, // FIXED: was data.client_email
      customerPhone: data.customer_phone, // FIXED: was data.client_phone
      deliveryAddress: data.delivery_address, // FIXED: was data.address
      deliveryCity: data.delivery_city, // FIXED: was data.city
      deliveryCounty: data.delivery_county, // FIXED: was data.county
      deliveryPostalCode: data.delivery_postal_code, // FIXED: was data.postal_code
      deliveryOption: data.delivery_option, // FIXED: was data.delivery_method
      paymentMethod: data.payment_method,
      paymentStatus: data.payment_status,
      items: data.items || [], // FIXED: was data.canvas_items
      subtotal: data.subtotal || 0, // FIXED: was data.total_price
      deliveryCost: data.delivery_cost || 0, // FIXED: was hardcoded 0
      total: data.total || 0, // FIXED: was data.total_price
      status: data.status || 'new', // FIXED: was data.order_status
      notes: data.notes,
      createdAt: data.created_at,
      personType: data.person_type,
      companyName: data.company_name,
      cui: data.cui,
      regCom: data.reg_com,
      companyCounty: data.company_county,
      companyCity: data.company_city,
      companyAddress: data.company_address,
      invoiceUrl: data.invoice_url
    } : null;
  },

  async create(order: Partial<Order>): Promise<Order | null> {
    const orderNumber = await this.generateOrderNumber();

    // Anonymous visitors may only INSERT orders: the id is generated here and no row is read back.
    const row = {
      id: crypto.randomUUID(),
      order_number: orderNumber,
      customer_name: order.customerName,
      customer_email: order.customerEmail,
      customer_phone: order.customerPhone,
      delivery_address: order.deliveryAddress,
      delivery_city: order.deliveryCity,
      delivery_county: order.deliveryCounty,
      delivery_postal_code: order.deliveryPostalCode,
      delivery_option: order.deliveryOption,
      payment_method: order.paymentMethod,
      payment_status: order.paymentStatus || 'unpaid',
      items: order.items,
      subtotal: order.subtotal,
      delivery_cost: order.deliveryCost,
      total: order.total,
      status: 'new',
      notes: order.notes,
      person_type: order.personType,
      company_name: order.companyName,
      cui: order.cui,
      reg_com: order.regCom,
      company_county: order.companyCounty,
      company_city: order.companyCity,
      company_address: order.companyAddress
    };

    const { error } = await supabase.from('orders').insert(row);
    if (error) {
      console.error('Error creating order:', error);
      return null;
    }
    return this.mapFromDB({ ...row, created_at: new Date().toISOString() });
  },

  async updateStatus(id: string, status: string): Promise<boolean> {
    const { error } = await supabase
      .from('orders')
      .update({ status })
      .eq('id', id);

    return !error;
  },

  async update(id: string, updates: Partial<Order>): Promise<boolean> {
    const dbUpdates: any = {};
    if (updates.status !== undefined) dbUpdates.status = updates.status;
    if (updates.notes !== undefined) dbUpdates.notes = updates.notes;
    if (updates.paymentStatus !== undefined) dbUpdates.payment_status = updates.paymentStatus;
    if (updates.invoiceUrl !== undefined) dbUpdates.invoice_url = updates.invoiceUrl;

    const { error } = await supabase
      .from('orders')
      .update(dbUpdates)
      .eq('id', id);

    return !error;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('orders')
      .delete()
      .eq('id', id);

    return !error;
  },

  mapFromDB(o: any): Order {
    return {
      id: o.id,
      orderNumber: o.order_number,
      customerName: o.customer_name, // FIXED: was o.client_name
      customerEmail: o.customer_email, // FIXED: was o.client_email
      customerPhone: o.customer_phone, // FIXED: was o.client_phone
      deliveryAddress: o.delivery_address,
      deliveryCity: o.delivery_city,
      deliveryCounty: o.delivery_county,
      deliveryPostalCode: o.delivery_postal_code,
      deliveryOption: o.delivery_option,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      items: o.items || [],
      subtotal: o.subtotal,
      deliveryCost: o.delivery_cost,
      total: o.total,
      status: o.status,
      notes: o.notes,
      createdAt: o.created_at,
      personType: o.person_type,
      companyName: o.company_name,
      cui: o.cui,
      regCom: o.reg_com,
      companyCounty: o.company_county,
      companyCity: o.company_city,
      companyAddress: o.company_address,
      invoiceUrl: o.invoice_url
    };
  },

  // Update invoice URL for an order
  async updateInvoiceUrl(id: string, invoiceUrl: string): Promise<boolean> {
    const { error } = await supabase
      .from('orders')
      .update({ invoice_url: invoiceUrl })
      .eq('id', id);

    if (error) {
      console.error('❌ Error updating invoice URL:', error);
      return false;
    }
    
    return true;
  }
};
