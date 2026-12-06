import type React from 'react';
import { ordersService, canvasSizesService, frameTypesService, categoriesService, clientsService, blogPostsService, heroSlidesService, adminUsersService, subcategoriesService } from '../../lib/supabaseDataService';
import { CacheService, CACHE_KEYS, CACHE_TTL } from '../../lib/cacheService';
import type { UserRole, OrderStatus, CanvasSize, FrameType, AdminUser, OrderNote, OrderItem, Client, CategoryData, SubcategoryData, HeroSlide, BlogPost } from '../adminTypes';

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

export interface LoadSetters {
  setIsLoading: SetState<boolean>;
  setSizes: SetState<CanvasSize[]>;
  setFrameTypes: SetState<FrameType[]>;
  setClients: SetState<Client[]>;
  setOrders: SetState<OrderItem[]>;
  setBlogPosts: SetState<BlogPost[]>;
  setHeroSlides: SetState<HeroSlide[]>;
  setUsers: SetState<AdminUser[]>;
  setCategories: SetState<CategoryData[]>;
  setSubcategories: SetState<SubcategoryData[]>;
}

// State setters are applied in the original order so partial loads behave as before
export const loadAdminData = async (includeAdmin: boolean, s: LoadSetters) => {
  const { setIsLoading, setSizes, setFrameTypes, setClients, setOrders, setBlogPosts, setHeroSlides, setUsers, setCategories, setSubcategories } = s;
    setIsLoading(true);
    
    try {
      // Helper function to add delay between requests to prevent overwhelming Supabase
      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      // Helper function to retry failed requests with exponential backoff
      const retryWithBackoff = async <T,>(
        fn: () => Promise<T>,
        retries = 3,
        delayMs = 1000
      ): Promise<T> => {
        try {
          return await fn();
        } catch (error: any) {
          if (retries === 0) {
            console.error('All retries exhausted:', error?.message || error);
            throw error;
          }
          await delay(delayMs);
          return retryWithBackoff(fn, retries - 1, delayMs * 2);
        }
      };

      // Try cache first for each resource
      const cachedClients = CacheService.get<any[]>(CACHE_KEYS.CLIENTS);
      const cachedOrders = CacheService.get<any[]>(CACHE_KEYS.ORDERS);
      const cachedBlogPosts = CacheService.get<any[]>(CACHE_KEYS.BLOG_POSTS);
      const cachedHeroSlides = CacheService.get<any[]>(CACHE_KEYS.HERO_SLIDES);
      const cachedUsers = CacheService.get<any[]>(CACHE_KEYS.USERS);
      const cachedSizes = CacheService.get<any[]>(CACHE_KEYS.SIZES);
      const cachedCategories = CacheService.get<any[]>(CACHE_KEYS.CATEGORIES);
      const cachedSubcategories = CacheService.get<any[]>(CACHE_KEYS.SUBCATEGORIES);

      // Load canvas sizes
      let sizesData;
      if (cachedSizes) {
        sizesData = cachedSizes;
      } else {
        sizesData = await retryWithBackoff(() => canvasSizesService.getAll());
        CacheService.set(CACHE_KEYS.SIZES, sizesData, CACHE_TTL.SIZES);
      }
      const convertedSizes = sizesData.length > 0 ? sizesData.map(s => ({
        id: s.id,
        width: s.width,
        height: s.height,
        price: s.price,
        discount: s.discount || 0,
        isActive: s.isActive !== undefined ? s.isActive : true,
        supportsPrintCanvas: s.supportsPrintCanvas ?? true,
        supportsPrintHartie: s.supportsPrintHartie ?? true,
        stock: s.stock ?? 0, // Use nullish coalescing to preserve 0 values
        framePrices: s.framePrices || {}
      })) : [];
      
      // DEBUG: Check for duplicate sizes (same width/height but different IDs)
      const sizeMap = new Map();
      convertedSizes.forEach(size => {
        const key = `${size.width}x${size.height}`;
        if (!sizeMap.has(key)) {
          sizeMap.set(key, []);
        }
        sizeMap.get(key).push(size.id);
      });
      
      const duplicates = Array.from(sizeMap.entries()).filter(([key, ids]) => ids.length > 1);
      if (duplicates.length > 0) {
        console.error('DUPLICATE SIZES FOUND IN DATABASE!', duplicates.map(([key, ids]) => ({ size: key, ids, count: ids.length })));
      }
      
      setSizes(convertedSizes);

      // Load frame types (from cache or Supabase)
      let frameTypesData;
      const cachedFrameTypes = CacheService.get<any[]>(CACHE_KEYS.FRAME_TYPES);
      if (cachedFrameTypes) {
        frameTypesData = cachedFrameTypes;
      } else {
        frameTypesData = await retryWithBackoff(() => frameTypesService.getAll());
        CacheService.set(CACHE_KEYS.FRAME_TYPES, frameTypesData, CACHE_TTL.FRAME_TYPES);
        }
      const convertedFrameTypes = frameTypesData.length > 0 ? frameTypesData.map(f => ({
        id: f.id,
        name: f.name,
        price: f.price,
        discount: f.discount || 0,
        isActive: f.isActive !== undefined ? f.isActive : true,
        order: f.order || 0
      })) : [];
      setFrameTypes(convertedFrameTypes);

      // REMOVED: paintings loading - using Unsplash only

      if (includeAdmin) {
      // Load clients (from cache or Supabase)
      let clientsData;
      if (cachedClients) {
        clientsData = cachedClients;
      } else {
        clientsData = await retryWithBackoff(() => clientsService.getAll());
        CacheService.set(CACHE_KEYS.CLIENTS, clientsData, CACHE_TTL.CLIENTS);
        }
      const convertedClients = clientsData.map(c => ({
        id: c.id,
        fullName: c.name,
        email: c.email,
        phone: c.phone,
        address: c.address || '',
        city: '',
        county: '',
        postalCode: '',
        registeredDate: new Date(c.createdAt),
        totalOrders: c.totalOrders,
        totalSpent: c.totalSpent
      }));
      setClients(convertedClients);

      // Load orders (from cache or Supabase)
      let ordersData;
      if (cachedOrders) {
        ordersData = cachedOrders;
      } else {
        ordersData = await retryWithBackoff(() => ordersService.getAll());
        CacheService.set(CACHE_KEYS.ORDERS, ordersData, CACHE_TTL.ORDERS);
        }
      
      const convertedOrders = ordersData.map(o => {
        // Find the matching client by email to get the correct clientId
        const matchingClient = convertedClients.find(c => c.email === o.customerEmail);
        
        // Parse order notes from JSON if available (only in full mode)
        let orderNotes: OrderNote[] = [];
        if (o.notes) {
          try {
            const parsed = JSON.parse(o.notes);
            if (Array.isArray(parsed)) {
              orderNotes = parsed.map(note => ({
                ...note,
                createdAt: new Date(note.createdAt),
                closedAt: note.closedAt ? new Date(note.closedAt) : undefined
              }));
            }
          } catch (e) {
            // If parsing fails, it's likely legacy text notes - convert to new format
            if (typeof o.notes === 'string' && o.notes.trim()) {
              // Converting legacy text note
              orderNotes = [{
                id: `legacy-${Date.now()}`,
                text: o.notes,
                createdAt: new Date(o.createdAt || Date.now()),
                createdBy: 'System',
                createdByRole: 'full-admin',
                isRead: true, // Mark legacy notes as read
                readBy: [],
                status: 'closed' // Mark legacy notes as closed
              }];
            } else {
              orderNotes = [];
            }
          }
        }
        
        return {
          id: o.id,
          orderNumber: o.orderNumber, // BHC-YYYYMMDD-XXXX format
          clientId: matchingClient ? matchingClient.id : o.customerEmail, // Use client ID if found, otherwise use email as fallback
          clientName: o.customerName,
          clientEmail: o.customerEmail,
          clientPhone: o.customerPhone || '', // May be empty in lightweight mode
          address: o.deliveryAddress || '', // May be empty in lightweight mode
          city: o.deliveryCity || '',
          county: o.deliveryCounty || '',
          postalCode: o.deliveryPostalCode || '',
          orderDate: new Date(o.createdAt),
          status: o.status as OrderStatus,
          statusHistory: [{
            status: o.status as OrderStatus,
            timestamp: new Date(o.createdAt),
            changedBy: 'System',
            reason: 'Order created'
          }],
          canvasItems: (o.items && Array.isArray(o.items) && o.items.length > 0) ? o.items : [], // Empty in lightweight mode
          totalPrice: o.total,
          deliveryMethod: (o.deliveryOption || 'standard') as any,
          paymentMethod: (o.paymentMethod || 'card') as any,
          paymentStatus: (o.paymentStatus || 'unpaid') as any,
          notes: o.notes || '',
          orderNotes,
          personType: o.personType,
          companyName: o.companyName || '',
          cui: o.cui || '',
          regCom: o.regCom || '',
          companyCounty: o.companyCounty || '',
          companyCity: o.companyCity || '',
          companyAddress: o.companyAddress || ''
        };
      });
      
      // Deduplicate orders by ID (keep only the first occurrence)
      const uniqueOrders = convertedOrders.filter((order, index, self) =>
        index === self.findIndex(o => o.id === order.id)
      );
      
      // IMPORTANT: Merge with existing orders to preserve detailed data loaded by loadOrderDetails
      // If an order already exists in state with full items (not placeholders) or has more notes, keep the existing version
      setOrders(prev => {
        return uniqueOrders.map(newOrder => {
          const existingOrder = prev.find(o => o.id === newOrder.id);
          
          if (!existingOrder) {
            // New order, just add it
            return newOrder;
          }
          
          // Check if existing order has full canvas items (not placeholders)
          const hasFullItems = existingOrder.canvasItems && 
                               existingOrder.canvasItems.length > 0 && 
                               existingOrder.canvasItems[0]?.type !== 'placeholder';
          
          // Check if existing order has more notes than the new data (state is more recent)
          const existingNotesCount = existingOrder.orderNotes?.length || 0;
          const newNotesCount = newOrder.orderNotes?.length || 0;
          const hasMoreNotes = existingNotesCount > newNotesCount;
          
          // Preserve existing order if it has detailed items OR more notes
          if (hasFullItems || hasMoreNotes) {
            return existingOrder; // Keep the detailed version
          }
          
          // Otherwise use the new order from database (it might have been updated)
          return newOrder;
        });
      });

      }

      // Load blog posts (from cache or Supabase)
      let blogPostsData;
      if (cachedBlogPosts) {
        blogPostsData = cachedBlogPosts;
      } else {
        blogPostsData = await retryWithBackoff(() => blogPostsService.getAll());
        CacheService.set(CACHE_KEYS.BLOG_POSTS, blogPostsData, CACHE_TTL.BLOG_POSTS);
        }
      setBlogPosts(blogPostsData);

      // Load hero slides (from cache or Supabase)
      let heroSlidesData;
      if (cachedHeroSlides) {
        heroSlidesData = cachedHeroSlides;
      } else {
        heroSlidesData = await retryWithBackoff(() => heroSlidesService.getAll());
        CacheService.set(CACHE_KEYS.HERO_SLIDES, heroSlidesData, CACHE_TTL.HERO_SLIDES);
        }
      setHeroSlides(heroSlidesData);

      if (includeAdmin) {
      // Load admin users (from cache or Supabase)
      let usersData;
      if (cachedUsers) {
        usersData = cachedUsers;
      } else {
        usersData = await retryWithBackoff(() => adminUsersService.getAll());
        
        CacheService.set(CACHE_KEYS.USERS, usersData, CACHE_TTL.USERS);
        }
      
      // Always set users from database (even if empty array)
      setUsers(usersData.map(u => ({
        id: u.id,
        username: u.username,
        password: u.password,
        fullName: u.fullName,
        email: u.email,
        role: u.role as UserRole,
        isActive: u.isActive
      })));

      // Sizes already loaded earlier (before paintings) - skip duplicate loading

      }

      // Load categories (from cache or Supabase)
      let categoriesData;
      if (cachedCategories) {
        categoriesData = cachedCategories;
      } else {
        categoriesData = await retryWithBackoff(() => categoriesService.getAll());
        CacheService.set(CACHE_KEYS.CATEGORIES, categoriesData, CACHE_TTL.CATEGORIES);
        }
      if (categoriesData.length > 0) {
        setCategories(categoriesData.map(c => ({
          id: c.id,
          name: c.name
        })));
      }

      // Load subcategories (from cache or Supabase)
      let subcategoriesData;
      if (cachedSubcategories) {
        subcategoriesData = cachedSubcategories;
      } else {
        subcategoriesData = await retryWithBackoff(() => subcategoriesService.getAll());
        CacheService.set(CACHE_KEYS.SUBCATEGORIES, subcategoriesData, CACHE_TTL.SUBCATEGORIES);
        }
      if (subcategoriesData.length > 0) {
        setSubcategories(subcategoriesData.map(s => ({
          id: s.id,
          name: s.name
        })));
      }
    } catch (error) {
      console.error('Error loading data:', error);
      if (error instanceof Error) {
        console.error('Stack trace:', error.stack);
      }
    } finally {
      setIsLoading(false);
    }
};
