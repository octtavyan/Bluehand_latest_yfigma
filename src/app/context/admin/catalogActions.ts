import type React from 'react';
import { canvasSizesService, frameTypesService, categoriesService, blogPostsService, heroSlidesService, subcategoriesService } from '../../lib/supabaseDataService';
import { toast } from 'sonner';
import { CacheService, CACHE_KEYS } from '../../lib/cacheService';
import type { CanvasSize, FrameType, CategoryData, SubcategoryData, HeroSlide, BlogPost } from '../adminTypes';
import { generateSlug } from './helpers';

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

export const createCatalogActions = ({ setSizes, setFrameTypes, setCategories, setSubcategories, setHeroSlides, setBlogPosts }: {
  setSizes: SetState<CanvasSize[]>;
  setFrameTypes: SetState<FrameType[]>;
  setCategories: SetState<CategoryData[]>;
  setSubcategories: SetState<SubcategoryData[]>;
  setHeroSlides: SetState<HeroSlide[]>;
  setBlogPosts: SetState<BlogPost[]>;
}) => {
  const addSize = async (sizeData: Omit<CanvasSize, 'id'>) => {
    try {
      const newSize = await canvasSizesService.create(sizeData);
      setSizes(prev => [...prev, newSize]);
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.SIZES);
      
      toast.success('Dimensiune adăugată cu succes!');
    } catch (error) {
      console.error('Error adding size:', error);
      toast.error('Eroare la adăugarea dimensiunii');
      throw error;
    }
  };

  const updateSize = async (sizeId: string, updates: Partial<CanvasSize>, options?: { silent?: boolean }) => {
    try {
      const updatedSize = await canvasSizesService.update(sizeId, updates);
      setSizes(prev => prev.map(size => 
        size.id === sizeId ? updatedSize : size
      ));
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.SIZES);
      
      if (!options?.silent) {
        toast.success('Dimensiune actualizată cu succes!');
      }
    } catch (error) {
      console.error('Error updating size:', error);
      toast.error('Eroare la actualizarea dimensiunii');
      throw error;
    }
  };

  const deleteSize = async (sizeId: string) => {
    try {
      await canvasSizesService.delete(sizeId);
      setSizes(prev => prev.filter(size => size.id !== sizeId));
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.SIZES);
      
      toast.success('Dimensiune ștearsă cu succes!');
    } catch (error) {
      console.error('Error deleting size:', error);
      toast.error('Eroare la ștergerea dimensiunii');
      throw error;
    }
  };

  const addFrameType = async (frameTypeData: Omit<FrameType, 'id'>) => {
    try {
      const newFrameType = await frameTypesService.create(frameTypeData);
      setFrameTypes(prev => [...prev, newFrameType]);
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.FRAME_TYPES);
      
      toast.success('Tip ramă adăugat cu succes!');
    } catch (error) {
      console.error('Error adding frame type:', error);
      toast.error('Eroare la adăugarea tipului de ramă');
      throw error;
    }
  };

  const updateFrameType = async (frameTypeId: string, updates: Partial<FrameType>) => {
    try {
      const updatedFrameType = await frameTypesService.update(frameTypeId, updates);
      setFrameTypes(prev => prev.map(frameType => 
        frameType.id === frameTypeId ? updatedFrameType : frameType
      ));
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.FRAME_TYPES);
      
      toast.success('Tip ramă actualizat cu succes!');
    } catch (error) {
      console.error('Error updating frame type:', error);
      toast.error('Eroare la actualizarea tipului de ramă');
      throw error;
    }
  };

  const deleteFrameType = async (frameTypeId: string) => {
    try {
      await frameTypesService.delete(frameTypeId);
      setFrameTypes(prev => prev.filter(frameType => frameType.id !== frameTypeId));
      
      // Clear cache to force fresh data on next load
      CacheService.delete(CACHE_KEYS.FRAME_TYPES);
      
      toast.success('Tip ramă șters cu succes!');
    } catch (error) {
      console.error('Error deleting frame type:', error);
      toast.error('Eroare la ștergerea tipului de ramă');
      throw error;
    }
  };

  const addCategory = async (category: string) => {
    try {
      const slug = generateSlug(category);
      
      const newCategory: CategoryData = {
        id: `category-${Date.now()}`,
        name: category,
        slug: slug,
      };
      
      // Save to Supabase
      const created = await categoriesService.create(newCategory);
      setCategories(prev => [...prev, created]);
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.CATEGORIES);
      
      toast.success('Categoria a fost adăugată cu succes');
    } catch (error) {
      console.error('Error adding category:', error);
      toast.error('Eroare la adăugarea categoriei');
    }
  };

  const updateCategory = async (categoryId: string, newName: string) => {
    try {
      const slug = generateSlug(newName);
      
      // Update in Supabase
      const updated = await categoriesService.update(categoryId, { name: newName, slug: slug });
      setCategories(prev => prev.map(category => 
        category.id === categoryId ? updated : category
      ));
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.CATEGORIES);
      
      toast.success('Categoria a fost actualizată cu succes');
    } catch (error) {
      console.error('Error updating category:', error);
      toast.error('Eroare la actualizarea categoriei');
    }
  };

  const deleteCategory = async (categoryId: string) => {
    try {
      // Delete from Supabase
      await categoriesService.delete(categoryId);
      setCategories(prev => prev.filter(category => category.id !== categoryId));
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.CATEGORIES);
      
      toast.success('Categoria a fost ștearsă cu succes');
    } catch (error) {
      console.error('Error deleting category:', error);
      toast.error('Eroare la ștergerea categoriei');
    }
  };

  // Subcategory management (now using Supabase)
  const addSubcategory = async (subcategory: string) => {
    try {
      const slug = generateSlug(subcategory);
      
      const newSubcategory: SubcategoryData = {
        id: `subcategory-${Date.now()}`,
        name: subcategory,
        slug: slug,
      };
      
      // Save to Supabase
      const created = await subcategoriesService.create(newSubcategory);
      setSubcategories(prev => [...prev, created]);
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.SUBCATEGORIES);
      
      toast.success('Stilul a fost adăugat cu succes');
    } catch (error) {
      console.error('Error adding subcategory:', error);
      toast.error('Eroare la adăugarea stilului');
    }
  };

  const updateSubcategory = async (subcategoryId: string, newName: string) => {
    try {
      const slug = generateSlug(newName);
      
      // Update in Supabase
      const updated = await subcategoriesService.update(subcategoryId, { name: newName, slug: slug });
      setSubcategories(prev => prev.map(subcategory => 
        subcategory.id === subcategoryId ? updated : subcategory
      ));
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.SUBCATEGORIES);
      
      toast.success('Stilul a fost actualizat cu succes');
    } catch (error) {
      console.error('Error updating subcategory:', error);
      toast.error('Eroare la actualizarea stilului');
    }
  };

  const deleteSubcategory = async (subcategoryId: string) => {
    try {
      // Delete from Supabase
      await subcategoriesService.delete(subcategoryId);
      setSubcategories(prev => prev.filter(subcategory => subcategory.id !== subcategoryId));
      
      // Clear cache
      CacheService.delete(CACHE_KEYS.SUBCATEGORIES);
      
      toast.success('Stilul a fost șters cu succes');
    } catch (error) {
      console.error('Error deleting subcategory:', error);
      toast.error('Eroare la ștergerea stilului');
    }
  };

  // Hero slides management (now using dataService with Supabase support)
  const addHeroSlide = async (slideData: Omit<HeroSlide, 'id'>) => {
    try {
      const created = await heroSlidesService.create(slideData);
      setHeroSlides(prev => [...prev, created]);
      toast.success('Slide-ul a fost adăugat cu succes');
    } catch (error) {
      console.error('Error adding hero slide:', error);
      toast.error('Eroare la adăugarea slide-ului');
      throw error;
    }
  };

  const updateHeroSlide = async (slideId: string, updates: Partial<HeroSlide>) => {
    try {
      const updated = await heroSlidesService.update(slideId, updates);
      setHeroSlides(prev => prev.map(slide => 
        slide.id === slideId ? updated : slide
      ));
      toast.success('Slide-ul a fost actualizat cu succes');
    } catch (error) {
      console.error('Error updating hero slide:', error);
      toast.error('Eroare la actualizarea slide-ului');
      throw error;
    }
  };

  const deleteHeroSlide = async (slideId: string) => {
    try {
      await heroSlidesService.delete(slideId);
      setHeroSlides(prev => prev.filter(slide => slide.id !== slideId));
      toast.success('Slide-ul a fost șters cu succes');
    } catch (error) {
      console.error('Error deleting hero slide:', error);
      toast.error('Eroare la ștergerea slide-ului');
      throw error;
    }
  };

  // Blog posts management (now using dataService with Supabase support)
  const addBlogPost = async (postData: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt' | 'views'>) => {
    try {
      const created = await blogPostsService.create(postData);
      setBlogPosts(prev => [created, ...prev]);
      toast.success('Articolul a fost adăugat cu succes');
    } catch (error) {
      console.error('Error adding blog post:', error);
      toast.error('Eroare la adăugarea articolului');
      throw error;
    }
  };

  const updateBlogPost = async (postId: string, updates: Partial<BlogPost>) => {
    try {
      const updated = await blogPostsService.update(postId, updates);
      
      if (!updated) {
        throw new Error('Failed to update blog post');
      }
      
      setBlogPosts(prev => prev.map(post => 
        post.id === postId ? updated : post
      ));
      toast.success('Articolul a fost actualizat cu succes');
    } catch (error) {
      console.error('Error updating blog post:', error);
      toast.error('Eroare la actualizarea articolului');
      throw error;
    }
  };

  const deleteBlogPost = async (postId: string) => {
    try {
      await blogPostsService.delete(postId);
      setBlogPosts(prev => prev.filter(post => post.id !== postId));
      toast.success('Articolul a fost șters cu succes');
    } catch (error) {
      console.error('Error deleting blog post:', error);
      toast.error('Eroare la ștergerea articolului');
      throw error;
    }
  };

  return {
    addSize, updateSize, deleteSize,
    addFrameType, updateFrameType, deleteFrameType,
    addCategory, updateCategory, deleteCategory,
    addSubcategory, updateSubcategory, deleteSubcategory,
    addHeroSlide, updateHeroSlide, deleteHeroSlide,
    addBlogPost, updateBlogPost, deleteBlogPost,
  };
};
