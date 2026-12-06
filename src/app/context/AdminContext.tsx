import React, { createContext, useContext, useState, useEffect } from 'react';
import { ordersService, clientsService, adminUsersService } from '../lib/supabaseDataService'; // ✅ SWITCHED TO SUPABASE FOR DEVELOPMENT (removed paintingsService - Unsplash only)
import { supabase } from '../lib/supabase'; // Use centralized Supabase client
import { toast } from 'sonner';
import { notificationService } from '../services/notificationService';
import { CacheService, CACHE_KEYS, CACHE_TTL } from '../lib/cacheService';
import { loadAdminData } from './admin/loadData';
import { createCatalogActions } from './admin/catalogActions';
import { createOrderActions } from './admin/orderActions';
import { createAwbActions } from './admin/awbActions';
import {
  findSizeById, findSizeByDimensions, countUnreadNotes, countTotalNotes,
  getSizesByIds as getSizesByIdsFrom,
  getDiscountForSize as getDiscountForSizeFrom,
  getFrameTypeById as getFrameTypeByIdFrom,
  getFrameTypesByIds as getFrameTypesByIdsFrom,
  getFramePriceForSize as getFramePriceForSizeFrom,
} from './admin/helpers';

import { serverFetch, isServerUnavailable } from '../lib/serverApi';
import type { UserRole, OrderStatus, CanvasSize, FrameType, AdminUser, OrderNote, OrderItem, Client, CategoryData, SubcategoryData, HeroSlide, BlogPost } from './adminTypes';
export * from './adminTypes';
import { DEFAULT_SIZES, DEFAULT_FRAME_TYPES, DEFAULT_CATEGORIES, DEFAULT_SUBCATEGORIES } from './adminDefaults';

interface AdminContextType {
  currentUser: AdminUser | null;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<boolean>;
  logout: () => void;
  orders: OrderItem[];
  clients: Client[];
  users: AdminUser[];
  sizes: CanvasSize[];
  frameTypes: FrameType[];
  categories: CategoryData[];
  subcategories: SubcategoryData[];
  heroSlides: HeroSlide[];
  blogPosts: BlogPost[];
  isLoading: boolean;
  refreshData: () => Promise<void>;
  checkForNewOrders: () => Promise<void>;
  loadOrderDetails: (orderId: string) => Promise<void>;
  addCategory: (category: string) => Promise<void>;
  updateCategory: (categoryId: string, newName: string) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  addSubcategory: (subcategory: string) => Promise<void>;
  updateSubcategory: (subcategoryId: string, newName: string) => Promise<void>;
  deleteSubcategory: (subcategoryId: string) => Promise<void>;
  // REMOVED: painting CRUD functions - using Unsplash only
  addHeroSlide: (slide: Omit<HeroSlide, 'id'>) => Promise<void>;
  updateHeroSlide: (slideId: string, updates: Partial<HeroSlide>) => Promise<void>;
  deleteHeroSlide: (slideId: string) => Promise<void>;
  addBlogPost: (post: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt' | 'views'>) => Promise<void>;
  updateBlogPost: (postId: string, updates: Partial<BlogPost>) => Promise<void>;
  deleteBlogPost: (postId: string) => Promise<void>;
  addOrder: (order: Omit<OrderItem, 'id' | 'orderDate' | 'status' | 'statusHistory'>, options?: { skipReload?: boolean }) => Promise<string>;
  updateOrderStatus: (orderId: string, newStatus: OrderStatus, reason?: string, changedBy?: string) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  updateClient: (clientId: string, updates: Partial<Client>) => Promise<void>;
  deleteClient: (clientId: string) => Promise<void>;
  addUser: (user: Omit<AdminUser, 'id'>) => Promise<void>;
  updateUser: (userId: string, updates: Partial<AdminUser>) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;
  getClientOrders: (clientId: string) => OrderItem[];
  updateOrderNotes: (orderId: string, notes: string) => Promise<void>;
  addOrderNote: (orderId: string, text: string) => Promise<void>;
  markNoteAsRead: (orderId: string, noteId: string) => void;
  closeOrderNote: (orderId: string, noteId: string) => void;
  addSize: (size: Omit<CanvasSize, 'id'>) => Promise<void>;
  updateSize: (sizeId: string, updates: Partial<CanvasSize>) => Promise<void>;
  deleteSize: (sizeId: string) => Promise<void>;
  getSizeByDimensions: (width: number, height: number) => CanvasSize | undefined;
  getSizeById: (sizeId: string) => CanvasSize | undefined;
  getSizesByIds: (sizeIds: string[]) => CanvasSize[];
  getDiscountForSize: (sizeId: string) => number;
  addFrameType: (frameType: Omit<FrameType, 'id'>) => Promise<void>;
  updateFrameType: (frameTypeId: string, updates: Partial<FrameType>) => Promise<void>;
  deleteFrameType: (frameTypeId: string) => Promise<void>;
  getFrameTypeById: (frameTypeId: string) => FrameType | undefined;
  getFrameTypesByIds: (frameTypeIds: string[]) => FrameType[];
  getFramePriceForSize: (sizeId: string, frameTypeId: string) => { 
    price: number; 
    discount: number;
    availableForCanvas?: boolean;
    availableForPrint?: boolean;
  };
  getUnreadNotesCount: (orderId: string) => number;
  getTotalNotesCount: (orderId: string) => number;
  // FAN Courier AWB functions
  generateAWB: (orderId: string) => Promise<{ success: boolean; awb?: string; error?: string }>;
  updateAWBTracking: (orderId: string) => Promise<void>;
  downloadAWBLabel: (orderId: string) => Promise<void>;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(() => {
    try {
      const stored = localStorage.getItem('admin_current_user');
      return stored ? { ...JSON.parse(stored), password: '' } : null;
    } catch {
      return null;
    }
  });
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  // REMOVED: paintings state - using Unsplash only
  const [isLoading, setIsLoading] = useState(true);
  
  const [users, setUsers] = useState<AdminUser[]>([]);

  const [sizes, setSizes] = useState<CanvasSize[]>(DEFAULT_SIZES);

  const [frameTypes, setFrameTypes] = useState<FrameType[]>(DEFAULT_FRAME_TYPES);

  const [categories, setCategories] = useState<CategoryData[]>(DEFAULT_CATEGORIES);

  const [subcategories, setSubcategories] = useState<SubcategoryData[]>(DEFAULT_SUBCATEGORIES);

  // Hero slides - loaded from Supabase or localStorage
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);

  // Blog posts - loaded from Supabase or localStorage
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);

  // REMOVED: painting converter functions - using Unsplash only

  const loadData = (includeAdmin = false) =>
    loadAdminData(includeAdmin, { setIsLoading, setSizes, setFrameTypes, setClients, setOrders, setBlogPosts, setHeroSlides, setUsers, setCategories, setSubcategories });


  // Public data always loads; orders, clients and admin users load only for a signed-in admin
  const isAdminSession = !!currentUser;
  useEffect(() => {
    if (!isAdminSession) {
      CacheService.delete(CACHE_KEYS.USERS);
      CacheService.delete(CACHE_KEYS.CLIENTS);
      CacheService.delete(CACHE_KEYS.ORDERS);
    }
    loadData(isAdminSession);
  }, [isAdminSession]);

  // Refresh function to manually reload data
  const refreshData = async () => {
    await loadData(!!currentUser);
  };

  // Lightweight refresh: Only check for new orders (admin users only)
  const checkForNewOrders = async () => {
    if (!currentUser) return;
    
    try {
      // Get the timestamp of the most recent order we have
      const mostRecentOrder = orders.length > 0 
        ? orders.reduce((latest, order) => 
            order.orderDate > latest.orderDate ? order : latest
          )
        : null;
      
      const lastCheckTime = mostRecentOrder?.orderDate || new Date(Date.now() - 24 * 60 * 60 * 1000); // Last 24h if no orders
      
      // Fetch only orders created after our last check
      const allOrders = await ordersService.getAll();
      const newOrders = allOrders.filter(o => {
        const orderDate = new Date(o.createdAt);
        const isAfterLastCheck = orderDate > lastCheckTime;
        const notAlreadyInList = !orders.some(existingOrder => existingOrder.id === o.id);
        return isAfterLastCheck && notAlreadyInList;
      });
      
      if (newOrders.length > 0) {
        // Get current clients to match with new orders
        const currentClients = clients;
        
        // Convert new orders
        const convertedNewOrders = newOrders.map(o => {
          const matchingClient = currentClients.find(c => c.email === o.customerEmail);
          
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
              orderNotes = [];
            }
          }
          
          return {
            id: o.id,
            clientId: matchingClient ? matchingClient.id : o.customerEmail,
            clientName: o.customerName,
            clientEmail: o.customerEmail,
            clientPhone: o.customerPhone,
            address: o.deliveryAddress,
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
            canvasItems: o.items || [],
            totalPrice: o.total,
            deliveryMethod: o.deliveryOption as any,
            paymentMethod: o.paymentMethod as any,
            paymentStatus: o.paymentStatus as any,
            notes: o.notes || '',
            orderNotes,
            personType: o.personType,
            companyName: o.companyName,
            cui: o.cui,
            regCom: o.regCom,
            companyCounty: o.companyCounty,
            companyCity: o.companyCity,
            companyAddress: o.companyAddress
          };
        });
        
        // Add new orders to the beginning of the list (only if they don't already exist)
        setOrders(prev => [...convertedNewOrders, ...prev]);
        
        // Update cache with all orders including new ones
        CacheService.set(CACHE_KEYS.ORDERS, allOrders, CACHE_TTL.ORDERS);
        
        // Show notification
        toast.info(`${newOrders.length} comandă(ă) nouă detectată`);
        
        // Send browser notification
        if (notificationService.hasPermission() && convertedNewOrders.length > 0) {
          const firstOrder = convertedNewOrders[0];
          notificationService.showOrderNotification(
            firstOrder.id.slice(0, 8), 
            firstOrder.clientName, 
            firstOrder.totalPrice
          );
        }
      }
    } catch (error) {
      console.error('Error checking for new orders:', error);
    }
  };

  // Load full order details including items (called from order detail page)
  const loadOrderDetails = async (orderId: string) => {
    try {
      // Get the current order from state to preserve any recent updates
      const currentOrder = orders.find(o => o.id === orderId);
      
      // Fetch full order data from database including items
      const fullOrder = await ordersService.getById(orderId);
      
      if (!fullOrder) {
        console.warn(`Order ${orderId} not found`);
        return;
      }
      
      // Find matching client
      const matchingClient = clients.find(c => c.email === fullOrder.customerEmail);
      
      // Parse order notes from database
      let orderNotesFromDB: OrderNote[] = [];
      if (fullOrder.notes) {
        try {
          const parsed = JSON.parse(fullOrder.notes);
          if (Array.isArray(parsed)) {
            orderNotesFromDB = parsed.map(note => ({
              ...note,
              createdAt: new Date(note.createdAt),
              closedAt: note.closedAt ? new Date(note.closedAt) : undefined
            }));
          }
        } catch (e) {
          // If parsing fails, it's likely legacy text notes - convert to new format
          if (typeof fullOrder.notes === 'string' && fullOrder.notes.trim()) {
            // Converting legacy text note
            orderNotesFromDB = [{
              id: `legacy-${Date.now()}`,
              text: fullOrder.notes,
              createdAt: new Date(fullOrder.createdAt || Date.now()),
              createdBy: 'System',
              createdByRole: 'full-admin',
              isRead: true, // Mark legacy notes as read
              readBy: [],
              status: 'closed' // Mark legacy notes as closed
            }];
          } else {
            orderNotesFromDB = [];
          }
        }
      }
      
      // IMPORTANT: If the current order in state has more notes than DB, keep the state version
      // This handles race conditions where state was updated but DB write is still in progress
      const orderNotes = (currentOrder?.orderNotes && currentOrder.orderNotes.length > orderNotesFromDB.length)
        ? currentOrder.orderNotes
        : orderNotesFromDB;
      
      // Convert to OrderItem format
      const convertedOrder: OrderItem = {
        id: fullOrder.id,
        orderNumber: fullOrder.orderNumber, // BHC-YYYYMMDD-XXXX format
        clientId: matchingClient ? matchingClient.id : fullOrder.customerEmail,
        clientName: fullOrder.customerName,
        clientEmail: fullOrder.customerEmail,
        clientPhone: fullOrder.customerPhone,
        address: fullOrder.deliveryAddress,
        city: fullOrder.deliveryCity || '',
        county: fullOrder.deliveryCounty || '',
        postalCode: fullOrder.deliveryPostalCode || '',
        orderDate: new Date(fullOrder.createdAt),
        status: fullOrder.status as OrderStatus,
        statusHistory: currentOrder?.statusHistory || [{ // Preserve status history from state if available
          status: fullOrder.status as OrderStatus,
          timestamp: new Date(fullOrder.createdAt),
          changedBy: 'System',
          reason: 'Order created'
        }],
        canvasItems: fullOrder.items || [], // This is the key part - includes all items!
        totalPrice: fullOrder.total,
        deliveryMethod: fullOrder.deliveryOption as any,
        paymentMethod: fullOrder.paymentMethod as any,
        paymentStatus: fullOrder.paymentStatus as any,
        notes: fullOrder.notes || '',
        orderNotes,
        personType: fullOrder.personType,
        companyName: fullOrder.companyName,
        cui: fullOrder.cui,
        regCom: fullOrder.regCom,
        companyCounty: fullOrder.companyCounty,
        companyCity: fullOrder.companyCity,
        companyAddress: fullOrder.companyAddress
      };
      
      // Update the order in the orders array
      setOrders(prev => prev.map(o => o.id === orderId ? convertedOrder : o));
    } catch (error) {
      console.error('Error loading order details:', error);
      toast.error('Eroare la încărcarea detaliilor comenzii');
    }
  };

  // Save current user to localStorage
  useEffect(() => {
    try {
      if (currentUser) {
        const { password: _omit, ...safeUser } = currentUser;
        localStorage.setItem('admin_current_user', JSON.stringify(safeUser));
      } else {
        localStorage.removeItem('admin_current_user');
      }
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        toast.error('Spațiu de stocare insuficient.');
      }
      console.error('Error saving current user:', error);
    }
  }, [currentUser]);

  // Note: All other data (users, sizes, categories, subcategories, hero slides, blog posts, paintings, orders, clients)
  // are now persisted via dataServices which handle Supabase/localStorage automatically

  const login = async (username: string, password: string, _rememberMe?: boolean): Promise<boolean> => {
    // Preferred path: server-side login (hashed passwords, Supabase Auth session JWT).
    try {
      const res = await serverFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      if (!isServerUnavailable(res)) {
        if (!res.ok) return false;
        const body = await res.json();
        if (!body.success || !body.user || !body.session) return false;
        const { error } = await supabase.auth.setSession({
          access_token: body.session.access_token,
          refresh_token: body.session.refresh_token
        });
        if (error) return false;
        setCurrentUser({ ...body.user, role: body.user.role as UserRole, password: '' });
        return true;
      }
    } catch {
      // network error: fall through to the legacy path
    }

    // Legacy fallback, only while the hardened edge function is not deployed.
    const allUsers = await adminUsersService.getAll();
    const user = allUsers.find(u => u.isActive && u.username === username && u.password === password);
    if (!user) return false;
    setCurrentUser({ ...user, role: user.role as UserRole, password: '' });
    return true;
  };

  const logout = () => {
    void supabase.auth.signOut();
    setCurrentUser(null);
    setUsers([]);
    setOrders([]);
    setClients([]);
  };

  const addOrder = async (orderData: Omit<OrderItem, 'id' | 'orderDate' | 'status' | 'statusHistory'>, options?: { skipReload?: boolean }): Promise<string> => {
    try {
      // Client totals: best-effort. Once the DB trigger is installed, anonymous visitors can't touch
      // `clients` and the trigger maintains it instead.
      try {
        // Find or create client
        let client = await clientsService.getByEmail(orderData.clientEmail);
      
        if (client) {
          // Update existing client
          await clientsService.update(client.id, {
            name: orderData.clientName,
            phone: orderData.clientPhone,
            address: orderData.address,
            totalOrders: client.totalOrders + 1,
            totalSpent: client.totalSpent + orderData.totalPrice
          });
        } else {
          // Create new client
          client = await clientsService.create({
            name: orderData.clientName,
            email: orderData.clientEmail,
            phone: orderData.clientPhone,
            address: orderData.address,
            totalOrders: 1,
            totalSpent: orderData.totalPrice
          });
        }
      } catch {
        // ignored
      }

      // Determine payment status based on payment method
      // Card payments will be 'paid' status
      // Cash on delivery will be 'cod' status
      const paymentStatus: 'paid' | 'unpaid' | 'cod' = 
        orderData.paymentMethod === 'card' ? 'paid' : 
        orderData.paymentMethod === 'cash' ? 'cod' : 
        'unpaid';

      // Create order - ordersService will generate the order number
      const createdOrder = await ordersService.create({
        orderNumber: '', // Will be generated by ordersService
        customerName: orderData.clientName,
        customerEmail: orderData.clientEmail,
        customerPhone: orderData.clientPhone,
        deliveryAddress: orderData.address,
        deliveryCity: orderData.city,
        deliveryCounty: orderData.county,
        deliveryPostalCode: orderData.postalCode,
        deliveryOption: orderData.deliveryMethod,
        paymentMethod: orderData.paymentMethod,
        paymentStatus,
        items: orderData.canvasItems,
        subtotal: orderData.totalPrice,
        deliveryCost: 0,
        total: orderData.totalPrice,
        status: 'new',
        notes: orderData.notes,
        personType: orderData.personType,
        companyName: orderData.companyName,
        cui: orderData.cui,
        regCom: orderData.regCom,
        companyCounty: orderData.companyCounty,
        companyCity: orderData.companyCity,
        companyAddress: orderData.companyAddress,
      });

      if (!createdOrder) {
        throw new Error('Failed to create order');
      }

      const orderNumber = createdOrder.orderNumber;

      // Send browser notification if admin is logged in and has permission
      if (currentUser && notificationService.hasPermission()) {
        notificationService.showOrderNotification(orderNumber, orderData.clientName, orderData.totalPrice);
      }

      // Invalidate client cache since we may have created/updated a client
      CacheService.invalidate(CACHE_KEYS.CLIENTS);
      CacheService.invalidate(CACHE_KEYS.ORDERS);

      // Reload data only if not skipped (skip for customer checkouts to improve performance)
      if (!options?.skipReload) {
        await loadData();
      }
      
      // Return the order number so checkout can use it for emails
      return orderNumber;
    } catch (error) {
      console.error('Error creating order:', error);
      throw error;
    }
  };

  const catalog = createCatalogActions({ setSizes, setFrameTypes, setCategories, setSubcategories, setHeroSlides, setBlogPosts });
  const { updateSize } = catalog;
  const { updateOrderStatus, deleteOrder, updateOrderNotes, addOrderNote, markNoteAsRead, closeOrderNote } =
    createOrderActions({ orders, setOrders, sizes, setSizes, currentUser, updateSize });
  const { generateAWB, updateAWBTracking, downloadAWBLabel } = createAwbActions({ orders, setOrders, addOrderNote });

  const getUnreadNotesCount = (orderId: string) => countUnreadNotes(orders, orderId);

  const getTotalNotesCount = (orderId: string) => countTotalNotes(orders, orderId);

  const updateClient = async (clientId: string, updates: Partial<Client>) => {
    try {
      await clientsService.update(clientId, {
        name: updates.fullName,
        email: updates.email,
        phone: updates.phone,
        address: updates.address,
        totalOrders: updates.totalOrders,
        totalSpent: updates.totalSpent
      });
      
      setClients(prev => prev.map(client => 
        client.id === clientId ? { ...client, ...updates } : client
      ));
    } catch (error) {
      console.error('Error updating client:', error);
      throw error;
    }
  };

  const deleteClient = async (clientId: string) => {
    try {
      await clientsService.delete(clientId);
      setClients(prev => prev.filter(client => client.id !== clientId));
    } catch (error) {
      console.error('Error deleting client:', error);
      throw error;
    }
  };

  // REMOVED: All painting CRUD functions - using Unsplash only

  // User management (still localStorage only)
  const addUser = async (userData: Omit<AdminUser, 'id'>) => {
    try {
      const newUser = await adminUsersService.create(userData);
      if (newUser && newUser.id) {
        setUsers(prev => [...prev, newUser]);
        
        // Invalidate users cache
        CacheService.invalidate(CACHE_KEYS.USERS);
        
        toast.success('Utilizator adăugat cu succes!');
      }
    } catch (error) {
      console.error('Error adding user:', error);
      toast.error('Eroare la adăugarea utilizatorului');
      throw error;
    }
  };

  const updateUser = async (userId: string, updates: Partial<AdminUser>) => {
    try {
      const updatedUser = await adminUsersService.update(userId, updates);
      if (updatedUser && updatedUser.id) {
        setUsers(prev => prev.map(user => 
          user.id === userId ? updatedUser : user
        ));
        
        // Invalidate users cache
        CacheService.invalidate(CACHE_KEYS.USERS);
        
        toast.success('Utilizator actualizat cu succes!');
        
        // If current user updated their own info, update the currentUser state
        if (currentUser?.id === userId) {
          setCurrentUser(updatedUser);
        }
      }
    } catch (error) {
      console.error('Error updating user:', error);
      toast.error('Eroare la actualizarea utilizatorului');
      throw error;
    }
  };

  const deleteUser = async (userId: string) => {
    try {
      await adminUsersService.delete(userId);
      setUsers(prev => prev.filter(user => user.id !== userId));
      
      // Invalidate users cache
      CacheService.invalidate(CACHE_KEYS.USERS);
      
      toast.success('Utilizator șters cu succes!');
    } catch (error) {
      console.error('Error deleting user:', error);
      toast.error('Eroare la ștergerea utilizatorului');
      throw error;
    }
  };

  const getClientOrders = (clientId: string): OrderItem[] => {
    return orders.filter(order => order.clientId === clientId);
  };

  const getSizeByDimensions = (width: number, height: number): CanvasSize | undefined => findSizeByDimensions(sizes, width, height);

  const getSizeById = (sizeId: string): CanvasSize | undefined => findSizeById(sizes, sizeId);

  const getSizesByIds = (sizeIds: string[]): CanvasSize[] => getSizesByIdsFrom(sizes, sizeIds);

  const getDiscountForSize = (sizeId: string): number => getDiscountForSizeFrom(sizes, sizeId);

  const getFrameTypeById = (frameTypeId: string): FrameType | undefined => getFrameTypeByIdFrom(frameTypes, frameTypeId);

  const getFrameTypesByIds = (frameTypeIds: string[]): FrameType[] => getFrameTypesByIdsFrom(frameTypes, frameTypeIds);

  const getFramePriceForSize = (sizeId: string, frameTypeId: string) => getFramePriceForSizeFrom(sizes, sizeId, frameTypeId);


  return (
    <AdminContext.Provider
      value={{
        currentUser,
        login,
        logout,
        orders,
        clients,
        users,
        sizes,
        frameTypes,
        categories,
        subcategories,
        heroSlides,
        blogPosts,
        isLoading,
        refreshData,
        checkForNewOrders,
        loadOrderDetails,
        ...catalog,
        addOrder,
        updateOrderStatus,
        deleteOrder,
        updateClient,
        deleteClient,
        addUser,
        updateUser,
        deleteUser,
        getClientOrders,
        updateOrderNotes,
        addOrderNote,
        markNoteAsRead,
        closeOrderNote,
        getSizeByDimensions,
        getSizeById,
        getSizesByIds,
        getDiscountForSize,
        getFrameTypeById,
        getFrameTypesByIds,
        getFramePriceForSize,
        getUnreadNotesCount,
        getTotalNotesCount,
        generateAWB,
        updateAWBTracking,
        downloadAWBLabel,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (context === undefined) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};