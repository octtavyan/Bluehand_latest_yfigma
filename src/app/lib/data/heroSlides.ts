import { supabase } from '../supabase';
import { CacheService, CACHE_KEYS } from '../cacheService';
import type { HeroSlide } from './types';

// ===== HERO SLIDES SERVICE =====

export const heroSlidesService = {
  async getAll(): Promise<HeroSlide[]> {
    try {
      const { data, error } = await supabase
        .from('hero_slides')
        .select('*')
        .order('order');

      if (error) {
        console.error('❌ [Hero Slides] Error fetching hero slides:', error);
        console.error('❌ [Hero Slides] Error details:', JSON.stringify(error, null, 2));
        console.error('❌ [Hero Slides] Error code:', error.code);
        console.error('❌ [Hero Slides] Error message:', error.message);
        return [];
      }


      if (!data || data.length === 0) {
        console.warn('⚠️ [Hero Slides] No slides found in database!');
        return [];
      }

      const mapped = (data || []).map(s => {
        return {
          id: s.id,
          title: s.title,
          buttonText: s.button_text,
          buttonLink: s.button_link,
          backgroundImage: s.background_image,
          imageUrls: s.image_urls,
          order: s.order
        };
      });
      
      return mapped;
    } catch (err) {
      console.error('❌ [Hero Slides] Unexpected error:', err);
      return [];
    }
  },

  async create(slide: Omit<HeroSlide, 'id'>): Promise<HeroSlide | null> {
    const { data, error } = await supabase
      .from('hero_slides')
      .insert([{
        title: slide.title,
        button_text: slide.buttonText,
        button_link: slide.buttonLink,
        background_image: slide.backgroundImage,
        image_urls: slide.imageUrls,
        order: slide.order
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating hero slide:', error);
      return null;
    }

    return data ? {
      id: data.id,
      title: data.title,
      buttonText: data.button_text,
      buttonLink: data.button_link,
      backgroundImage: data.background_image,
      imageUrls: data.image_urls,
      order: data.order
    } : null;
  },

  async update(id: string, updates: Partial<HeroSlide>): Promise<HeroSlide | null> {
    const dbUpdates: any = {};
    if (updates.title !== undefined) dbUpdates.title = updates.title;
    if (updates.buttonText !== undefined) dbUpdates.button_text = updates.buttonText;
    if (updates.buttonLink !== undefined) dbUpdates.button_link = updates.buttonLink;
    if (updates.backgroundImage !== undefined) dbUpdates.background_image = updates.backgroundImage;
    if (updates.imageUrls !== undefined) dbUpdates.image_urls = updates.imageUrls;
    if (updates.order !== undefined) dbUpdates.order = updates.order;


    const { data, error } = await supabase
      .from('hero_slides')
      .update(dbUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ [Hero Slides] Error updating:', error);
      throw error;
    }

    
    // Invalidate cache after update
    CacheService.delete(CACHE_KEYS.HERO_SLIDES);
    
    return data ? {
      id: data.id,
      title: data.title,
      buttonText: data.button_text,
      buttonLink: data.button_link,
      backgroundImage: data.background_image,
      imageUrls: data.image_urls,
      order: data.order
    } : null;
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('hero_slides')
      .delete()
      .eq('id', id);

    return !error;
  }
};
