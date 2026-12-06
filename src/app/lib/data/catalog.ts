import { supabase } from '../supabase';
import type { Category, Subcategory, CanvasSize, FrameType } from './types';

// ===== CATEGORIES SERVICE =====

export const categoriesService = {
  async getAll(): Promise<Category[]> {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name');

    if (error) {
      console.error('Error fetching categories:', error);
      return [];
    }

    return data || [];
  },

  async create(category: Omit<Category, 'id'>): Promise<Category | null> {
    const { data, error } = await supabase
      .from('categories')
      .insert([category])
      .select()
      .single();

    if (error) {
      console.error('Error creating category:', error);
      return null;
    }

    return data;
  },

  async update(id: string, updates: Partial<Category>): Promise<boolean> {
    const { error } = await supabase
      .from('categories')
      .update(updates)
      .eq('id', id);

    return !error;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', id);

    return !error;
  }
};

// ===== SUBCATEGORIES SERVICE =====

export const subcategoriesService = {
  async getAll(): Promise<Subcategory[]> {
    const { data, error } = await supabase
      .from('subcategories')
      .select('*')
      .order('name');

    if (error) {
      console.error('Error fetching subcategories:', error);
      return [];
    }

    return data || [];
  },

  async create(subcategory: Omit<Subcategory, 'id'>): Promise<Subcategory | null> {
    const { data, error } = await supabase
      .from('subcategories')
      .insert([subcategory])
      .select()
      .single();

    if (error) {
      console.error('Error creating subcategory:', error);
      return null;
    }

    return data;
  },

  async update(id: string, updates: Partial<Subcategory>): Promise<boolean> {
    const { error } = await supabase
      .from('subcategories')
      .update(updates)
      .eq('id', id);

    return !error;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('subcategories')
      .delete()
      .eq('id', id);

    return !error;
  }
};

// ===== CANVAS SIZES SERVICE =====

export const canvasSizesService = {
  async getAll(): Promise<CanvasSize[]> {
    
    const { data, error } = await supabase
      .from('canvas_sizes')
      .select('*')
      .order('width');

    if (error) {
      console.error('❌ [Canvas Sizes] Error fetching sizes:', error);
      console.error('❌ [Canvas Sizes] Error code:', error.code);
      console.error('❌ [Canvas Sizes] Error message:', error.message);
      return [];
    }

    if (data && data.length > 0) {
    }

    return (data || []).map((s: any) => ({
      id: s.id,
      width: s.width,
      height: s.height,
      price: s.price,
      discount: s.discount || 0,
      isActive: s.is_active !== false,
      supportsPrintCanvas: s.supports_print_canvas !== false,
      supportsPrintHartie: s.supports_print_hartie !== false,
      stock: s.stock ?? 0, // Use nullish coalescing to preserve 0 values
      framePrices: s.frame_prices || {}
    }));
  },

  async create(size: Omit<CanvasSize, 'id'>): Promise<CanvasSize | null> {
    const { data, error } = await supabase
      .from('canvas_sizes')
      .insert([{
        width: size.width,
        height: size.height,
        price: size.price,
        discount: size.discount || 0,
        supports_print_canvas: size.supportsPrintCanvas !== false,
        supports_print_hartie: size.supportsPrintHartie !== false,
        is_active: size.isActive,
        stock: size.stock ?? 0, // Use nullish coalescing to preserve 0 values
        frame_prices: size.framePrices || {}
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating size:', error);
      return null;
    }

    return data ? {
      id: data.id,
      width: data.width,
      height: data.height,
      price: data.price,
      discount: data.discount || 0,
      isActive: data.is_active,
      supportsPrintCanvas: data.supports_print_canvas !== false,
      supportsPrintHartie: data.supports_print_hartie !== false,
      stock: data.stock ?? 0, // Use nullish coalescing to preserve 0 values
      framePrices: data.frame_prices || {}
    } : null;
  },

  async update(id: string, updates: Partial<CanvasSize>): Promise<CanvasSize | null> {
    const dbUpdates: any = {};
    if (updates.width !== undefined) dbUpdates.width = updates.width;
    if (updates.height !== undefined) dbUpdates.height = updates.height;
    if (updates.price !== undefined) dbUpdates.price = updates.price;
    if (updates.discount !== undefined) dbUpdates.discount = updates.discount;
    if (updates.supportsPrintCanvas !== undefined) dbUpdates.supports_print_canvas = updates.supportsPrintCanvas;
    if (updates.supportsPrintHartie !== undefined) dbUpdates.supports_print_hartie = updates.supportsPrintHartie;
    if (updates.isActive !== undefined) dbUpdates.is_active = updates.isActive;
    if (updates.stock !== undefined) dbUpdates.stock = updates.stock; // Add stock count
    if (updates.framePrices !== undefined) dbUpdates.frame_prices = updates.framePrices;

    const { data, error } = await supabase
      .from('canvas_sizes')
      .update(dbUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ Error updating size:', error);
      return null;
    }

    return data ? {
      id: data.id,
      width: data.width,
      height: data.height,
      price: data.price,
      discount: data.discount || 0,
      isActive: data.is_active,
      supportsPrintCanvas: data.supports_print_canvas !== false,
      supportsPrintHartie: data.supports_print_hartie !== false,
      stock: data.stock ?? 0, // Use nullish coalescing to preserve 0 values
      framePrices: data.frame_prices || {}
    } : null;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('canvas_sizes')
      .delete()
      .eq('id', id);

    return !error;
  }
};

// ===== FRAME TYPES SERVICE =====

export const frameTypesService = {
  async getAll(): Promise<FrameType[]> {
    const { data, error } = await supabase
      .from('frame_types')
      .select('*')
      .order('order');

    if (error) {
      console.error('Error fetching frame types:', error);
      return [];
    }

    return (data || []).map(f => ({
      id: f.id,
      name: f.name,
      isActive: f.is_active !== false,
      order: f.order || 0
    }));
  },

  async create(frameType: Omit<FrameType, 'id'>): Promise<FrameType | null> {
    const { data, error } = await supabase
      .from('frame_types')
      .insert([{
        name: frameType.name,
        is_active: frameType.isActive,
        order: frameType.order
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating frame type:', error);
      return null;
    }

    return data ? {
      id: data.id,
      name: data.name,
      isActive: data.is_active,
      order: data.order
    } : null;
  },

  async update(id: string, updates: Partial<FrameType>): Promise<boolean> {
    const dbUpdates: any = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.isActive !== undefined) dbUpdates.is_active = updates.isActive;
    if (updates.order !== undefined) dbUpdates.order = updates.order;

    const { error } = await supabase
      .from('frame_types')
      .update(dbUpdates)
      .eq('id', id);

    return !error;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('frame_types')
      .delete()
      .eq('id', id);

    return !error;
  }
};
