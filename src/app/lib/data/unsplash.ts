import { supabase } from '../supabase';

// ===== UNSPLASH SETTINGS SERVICE =====

export interface UnsplashSettings {
  id?: string;
  curatedQueries: string[];
  randomImageCount: number;
}

export const DEFAULT_RANDOM_IMAGE_COUNT = 24;
const clampCount = (n: unknown) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(60, Math.max(4, v)) : DEFAULT_RANDOM_IMAGE_COUNT;
};

export const unsplashSettingsService = {
  async get(): Promise<UnsplashSettings | null> {
    const { data, error } = await supabase
      .from('unsplash_settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return {
        curatedQueries: ['nature', 'abstract', 'architecture', 'minimal', 'landscape', 'urban', 'mountains', 'ocean'],
        randomImageCount: DEFAULT_RANDOM_IMAGE_COUNT
      };
    }

    return {
      id: data.id,
      curatedQueries: data.curated_queries || [],
      randomImageCount: data.random_image_count == null ? DEFAULT_RANDOM_IMAGE_COUNT : clampCount(data.random_image_count)
    };
  },

  async save(settings: UnsplashSettings): Promise<boolean> {
    try {
      const base = { curated_queries: settings.curatedQueries };
      const full = { ...base, random_image_count: clampCount(settings.randomImageCount) };

      const { data: existing } = await supabase
        .from('unsplash_settings')
        .select('id')
        .limit(1)
        .maybeSingle();

      const write = (row: Record<string, unknown>) =>
        existing
          ? supabase.from('unsplash_settings').update(row).eq('id', existing.id)
          : supabase.from('unsplash_settings').insert([row]);

      const { error } = await write(full);
      if (!error) return true;

      // Coloana random_image_count poate lipsi până la aplicarea migrării
      console.warn('Saving with random_image_count failed, retrying without it:', error.message);
      const { error: retryError } = await write(base);
      return !retryError;
    } catch (error) {
      console.error('Error saving Unsplash settings:', error);
      return false;
    }
  }
};

// ===== UNSPLASH SEARCHES SERVICE =====

export interface UnsplashSearchStat {
  query: string;
  count: number;
}

export const unsplashSearchesService = {
  async getStats(): Promise<{ topSearches: UnsplashSearchStat[]; totalSearches: number }> {
    try {
      // Get all searches
      const { data, error } = await supabase
        .from('unsplash_searches')
        .select('query');

      if (error) {
        console.error('❌ Error fetching search stats:', error);
        return { topSearches: [], totalSearches: 0 };
      }

      if (!data || data.length === 0) {
        return { topSearches: [], totalSearches: 0 };
      }

      // Count occurrences of each query
      const queryCount: { [key: string]: number } = {};
      data.forEach(item => {
        queryCount[item.query] = (queryCount[item.query] || 0) + 1;
      });

      // Convert to array and sort by count
      const topSearches = Object.entries(queryCount)
        .map(([query, count]) => ({ query, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20); // Top 20

      return {
        topSearches,
        totalSearches: data.length
      };
    } catch (error) {
      console.error('❌ Error calculating search stats:', error);
      return { topSearches: [], totalSearches: 0 };
    }
  },

  async record(query: string, results: any[], totalResults: number): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('unsplash_searches')
        .insert([{
          query,
          results,
          total_results: totalResults
        }]);

      if (error) {
        console.error('❌ Error recording search:', error);
        return false;
      }

      return true;
    } catch (error) {
      console.error('❌ Error in record search:', error);
      return false;
    }
  }
};
