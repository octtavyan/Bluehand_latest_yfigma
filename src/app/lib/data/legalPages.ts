import { supabase } from '../supabase';

// ===== LEGAL PAGES SERVICE =====

export interface LegalPage {
  id?: string;
  type: 'terms' | 'gdpr';
  content: string;
  updatedAt?: string;
}

export const legalPagesService = {
  async get(type: 'terms' | 'gdpr'): Promise<string> {
    const { data, error } = await supabase
      .from('legal_pages')
      .select('content')
      .eq('type', type)
      .limit(1)
      .single();

    if (error) {
      console.error(`Error fetching ${type} legal page:`, error);
      return '';
    }

    return data?.content || '';
  },

  async save(type: 'terms' | 'gdpr', content: string): Promise<boolean> {
    try {
      // Check if page exists
      const { data: existing } = await supabase
        .from('legal_pages')
        .select('id')
        .eq('type', type)
        .limit(1)
        .single();

      if (existing) {
        // Update existing
        const { error } = await supabase
          .from('legal_pages')
          .update({
            content,
            updated_at: new Date().toISOString()
          })
          .eq('type', type);

        if (error) {
          console.error(`Error updating ${type}:`, error);
          return false;
        }
      } else {
        // Insert new
        const { error } = await supabase
          .from('legal_pages')
          .insert([{
            type,
            content,
            updated_at: new Date().toISOString()
          }]);

        if (error) {
          console.error(`Error inserting ${type}:`, error);
          return false;
        }
      }

      return true;
    } catch (error) {
      console.error(`Error saving ${type} legal page:`, error);
      return false;
    }
  }
};
