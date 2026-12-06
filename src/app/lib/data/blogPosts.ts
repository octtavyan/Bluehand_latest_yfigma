import { supabase } from '../supabase';
import type { BlogPost } from './types';

// ===== BLOG POSTS SERVICE =====

export const blogPostsService = {
  async getAll(): Promise<BlogPost[]> {
    // ⚡ OPTIMIZED: Fetch only lightweight fields (exclude full content to prevent timeout)
    // Full content is loaded on-demand when viewing individual blog post
    const { data, error } = await supabase
      .from('blog_posts')
      .select('id, title, slug, excerpt, image, category, author, publish_date, is_published, views, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(100); // Limit to 100 most recent posts

    if (error) {
      console.error('❌ Error fetching blog posts:', error);
      throw error; // Throw to trigger retry logic
    }

    // Map snake_case database fields to camelCase JavaScript fields
    return (data || []).map(p => ({
      id: p.id,
      title: p.title || '',
      slug: p.slug || '',
      excerpt: p.excerpt || '',
      content: '', // Empty content in listing - loaded on-demand
      image: p.image || '',
      category: p.category || '',
      author: p.author || '',
      publishDate: p.publish_date || '',
      isPublished: p.is_published ?? false,
      views: p.views || 0,
      createdAt: p.created_at || '',
      updatedAt: p.updated_at || ''
    }));
  },

  async getBySlug(slug: string): Promise<BlogPost | null> {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('slug', slug)
      .single();

    if (error) {
      console.error('Error fetching blog post:', error);
      return null;
    }

    if (!data) return null;

    // Map snake_case database fields to camelCase JavaScript fields
    return {
      id: data.id,
      title: data.title || '',
      slug: data.slug || '',
      excerpt: data.excerpt || '',
      content: data.content || '',
      image: data.image || '',
      category: data.category || '',
      author: data.author || '',
      publishDate: data.publish_date || data.publishDate || '',
      isPublished: data.is_published !== undefined ? data.is_published : (data.isPublished || false),
      views: data.views || 0,
      createdAt: data.created_at || data.createdAt || '',
      updatedAt: data.updated_at || data.updatedAt || ''
    };
  },

  async getById(id: string): Promise<BlogPost | null> {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching blog post by ID:', error);
      return null;
    }

    if (!data) return null;

    // Map snake_case database fields to camelCase JavaScript fields
    return {
      id: data.id,
      title: data.title || '',
      slug: data.slug || '',
      excerpt: data.excerpt || '',
      content: data.content || '',
      image: data.image || '',
      category: data.category || '',
      author: data.author || '',
      publishDate: data.publish_date || data.publishDate || '',
      isPublished: data.is_published !== undefined ? data.is_published : (data.isPublished || false),
      views: data.views || 0,
      createdAt: data.created_at || data.createdAt || '',
      updatedAt: data.updated_at || data.updatedAt || ''
    };
  },

  async create(post: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt' | 'views'>): Promise<BlogPost | null> {
    const { data, error } = await supabase
      .from('blog_posts')
      .insert([{
        title: post.title,
        slug: post.slug,
        excerpt: post.excerpt,
        content: post.content,
        image: post.image,
        category: post.category,
        author: post.author,
        publish_date: post.publishDate,
        is_published: post.isPublished,
        views: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }])
      .select()
      .single();

    if (error) {
      console.error('Error creating blog post:', error);
      return null;
    }

    if (!data) return null;

    // Map snake_case database fields to camelCase JavaScript fields
    return {
      id: data.id,
      title: data.title || '',
      slug: data.slug || '',
      excerpt: data.excerpt || '',
      content: data.content || '',
      image: data.image || '',
      category: data.category || '',
      author: data.author || '',
      publishDate: data.publish_date || data.publishDate || '',
      isPublished: data.is_published !== undefined ? data.is_published : (data.isPublished || false),
      views: data.views || 0,
      createdAt: data.created_at || data.createdAt || '',
      updatedAt: data.updated_at || data.updatedAt || ''
    };
  },

  async update(id: string, updates: Partial<BlogPost>): Promise<BlogPost | null> {
    // Map camelCase fields to snake_case for database
    const dbUpdates: any = {
      updated_at: new Date().toISOString()
    };
    
    if (updates.isPublished !== undefined) dbUpdates.is_published = updates.isPublished;
    if (updates.title !== undefined) dbUpdates.title = updates.title;
    if (updates.slug !== undefined) dbUpdates.slug = updates.slug;
    if (updates.excerpt !== undefined) dbUpdates.excerpt = updates.excerpt;
    if (updates.content !== undefined) dbUpdates.content = updates.content;
    if (updates.image !== undefined) dbUpdates.image = updates.image;
    if (updates.category !== undefined) dbUpdates.category = updates.category;
    if (updates.author !== undefined) dbUpdates.author = updates.author;
    if (updates.publishDate !== undefined) dbUpdates.publish_date = updates.publishDate;
    if (updates.views !== undefined) dbUpdates.views = updates.views;
    
    
    const { data, error } = await supabase
      .from('blog_posts')
      .update(dbUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('❌ Error updating blog post:', error);
      return null;
    }

    if (!data) return null;


    // Map snake_case database fields back to camelCase JavaScript fields
    return {
      id: data.id,
      title: data.title || '',
      slug: data.slug || '',
      excerpt: data.excerpt || '',
      content: data.content || '',
      image: data.image || '',
      category: data.category || '',
      author: data.author || '',
      publishDate: data.publish_date || data.publishDate || '',
      isPublished: data.is_published !== undefined ? data.is_published : (data.isPublished || false),
      views: data.views || 0,
      createdAt: data.created_at || data.createdAt || '',
      updatedAt: data.updated_at || data.updatedAt || ''
    };
  },

  async delete(id: string): Promise<boolean> {
    const { error } = await supabase
      .from('blog_posts')
      .delete()
      .eq('id', id);

    return !error;
  }
};
