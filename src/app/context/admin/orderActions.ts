import type React from 'react';
import { ordersService, canvasSizesService } from '../../lib/supabaseDataService';
import { toast } from 'sonner';
import { CacheService, CACHE_KEYS, CACHE_TTL } from '../../lib/cacheService';
import { serverFetch } from '../../lib/serverApi';
import type { OrderStatus, CanvasSize, AdminUser, OrderNote, OrderItem } from '../adminTypes';

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

export const createOrderActions = ({ orders, setOrders, sizes, setSizes, currentUser, updateSize }: {
  orders: OrderItem[];
  setOrders: SetState<OrderItem[]>;
  sizes: CanvasSize[];
  setSizes: SetState<CanvasSize[]>;
  currentUser: AdminUser | null;
  updateSize: (sizeId: string, updates: Partial<CanvasSize>, options?: { silent?: boolean }) => Promise<void>;
}) => {
  const decrementStockForOrder = async (order: OrderItem) => {
    try {
      
      // Extract size information from order items
      for (const item of order.canvasItems) {
        
        // Parse size (e.g., "30 × 40" or "30x40")
        const sizeMatch = item.size?.match(/(\d+)\s*[×x]\s*(\d+)/);
        if (!sizeMatch) {
          console.warn('⚠️ [STOCK] Could not parse size from:', item.size);
          continue;
        }
        
        const width = parseInt(sizeMatch[1]);
        const height = parseInt(sizeMatch[2]);
        
        
        // Find the matching size in our sizes array
        const matchingSize = sizes.find(s => s.width === width && s.height === height);
        if (!matchingSize) {
          console.warn(`⚠️ Size ${width}×${height} not found in inventory`);
          continue;
        }
        
        
        // Decrement stock
        const currentStock = matchingSize.stock || 0;
        const newStock = Math.max(0, currentStock - 1); // Don't go below 0
        
        
        // Update the size stock silently (no toast)
        await updateSize(matchingSize.id, { stock: newStock }, { silent: true });
        
      }
      
      
      // Reload sizes data to ensure UI is updated
      const freshSizesData = await canvasSizesService.getAll();
      const convertedSizes = freshSizesData.map(s => ({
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
      }));
      setSizes(convertedSizes);
      CacheService.set(CACHE_KEYS.SIZES, freshSizesData, CACHE_TTL.SIZES);
    } catch (error) {
      console.error('❌ Error decrementing stock:', error);
      // Don't throw - we don't want to block order status update if stock update fails
    }
  };

  const updateOrderStatus = async (orderId: string, newStatus: OrderStatus, reason?: string, changedBy?: string) => {
    try {
      const order = orders.find(o => o.id === orderId);
      
      // 📦 Decrement stock when order is delivered
      if (newStatus === 'delivered' && order) {
        await decrementStockForOrder(order);
      }
      
      // 🔄 Sync invoices when status changes to ensure FGO and PDF match
      if (order?.orderNumber) {
        try {
          const syncResponse = await serverFetch(
            `/invoice/sync`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ orderNumber: order.orderNumber })
            }
          );
          
          if (!syncResponse.ok) {
            console.warn('⚠️ [ORDER STATUS] Invoice sync failed, continuing with status update');
          }
        } catch (syncError) {
          console.error('❌ [ORDER STATUS] Error syncing invoices:', syncError);
          // Continue with status update even if sync fails
        }
      }
      
      // Preserve existing notes when updating status
      const updateData: any = {
        status: newStatus
      };
      
      // If there's a reason, add it as a status change note to the existing notes
      if (reason && reason.trim() && order) {
        const statusChangeNote: OrderNote = {
          id: `status-${Date.now()}`,
          text: `Status changed to "${newStatus}": ${reason}`,
          createdAt: new Date(),
          createdBy: changedBy || currentUser?.fullName || 'System',
          createdByRole: currentUser?.role || 'full-admin',
          isRead: false,
          readBy: [],
          status: 'closed' // Status change notes are automatically closed
        };
        
        const updatedNotes = [...(order.orderNotes || []), statusChangeNote];
        updateData.notes = JSON.stringify(updatedNotes);
      }
      
      await ordersService.update(orderId, updateData);
      
      // Update local state
      setOrders(prev => prev.map(o => {
        if (o.id === orderId) {
          const updates: any = {
            ...o,
            status: newStatus,
            statusHistory: [
              ...o.statusHistory,
              {
                status: newStatus,
                timestamp: new Date(),
                changedBy: changedBy || 'System',
                reason: reason || '',
              }
            ],
          };
          
          // Only add note if user provided a reason
          if (reason && reason.trim() && order) {
            const statusChangeNote: OrderNote = {
              id: `status-${Date.now()}`,
              text: `Status changed to "${newStatus}": ${reason}`,
              createdAt: new Date(),
              createdBy: changedBy || currentUser?.fullName || 'System',
              createdByRole: currentUser?.role || 'full-admin',
              isRead: false,
              readBy: [],
              status: 'closed'
            };
            updates.orderNotes = [...(o.orderNotes || []), statusChangeNote];
          }
          
          return updates;
        }
        return o;
      }));
      
      // Invalidate orders cache to ensure fresh data on next load
      CacheService.invalidate(CACHE_KEYS.ORDERS);
    } catch (error) {
      throw error;
    }
  };

  const deleteOrder = async (orderId: string) => {
    try {
      await ordersService.delete(orderId);
      setOrders(prev => prev.filter(order => order.id !== orderId));
    } catch (error) {
      throw error;
    }
  };

  const updateOrderNotes = async (orderId: string, notes: string) => {
    try {
      await ordersService.update(orderId, { notes });
      setOrders(prev => prev.map(order => 
        order.id === orderId ? { ...order, notes } : order
      ));
    } catch (error) {
      throw error;
    }
  };

  const addOrderNote = async (orderId: string, text: string) => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) return;

      const newNote: OrderNote = {
        id: `note-${Date.now()}`,
        text,
        createdAt: new Date(),
        createdBy: currentUser?.fullName || 'System',
        createdByRole: currentUser?.role || 'full-admin',
        isRead: false,
        readBy: [],
        status: 'open'
      };
      
      const updatedNotes = [...(order.orderNotes || []), newNote];
      
      // Store as JSON in the notes field for persistence
      await ordersService.update(orderId, { 
        notes: JSON.stringify(updatedNotes)
      });
      
      setOrders(prev => prev.map(o => {
        if (o.id === orderId) {
          return { ...o, orderNotes: updatedNotes };
        }
        return o;
      }));

      // Invalidate orders cache to ensure fresh data on next load
      CacheService.invalidate(CACHE_KEYS.ORDERS);

      // Send notification to full-admin and account-manager users
      if (currentUser?.role !== 'full-admin') {
        toast.info(`Notă nouă adăugată la comanda ${order.id.slice(0, 8)}`);
      }
    } catch (error) {
      throw error;
    }
  };

  const markNoteAsRead = async (orderId: string, noteId: string) => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) return;

      const updatedNotes = (order.orderNotes || []).map(note => 
        note.id === noteId 
          ? { ...note, isRead: true, readBy: [...(note.readBy || []), currentUser?.fullName || 'System'] } 
          : note
      );
      
      await ordersService.update(orderId, { 
        notes: JSON.stringify(updatedNotes)
      });
      
      setOrders(prev => prev.map(o => 
        o.id === orderId ? { ...o, orderNotes: updatedNotes } : o
      ));

      // Invalidate orders cache to ensure fresh data on next load
      CacheService.invalidate(CACHE_KEYS.ORDERS);
    } catch (error) {
      throw error;
    }
  };

  const closeOrderNote = async (orderId: string, noteId: string) => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) return;

      const updatedNotes = (order.orderNotes || []).map(note => 
        note.id === noteId 
          ? { ...note, status: 'closed' as const, closedAt: new Date(), closedBy: currentUser?.fullName || 'System' } 
          : note
      );
      
      await ordersService.update(orderId, { 
        notes: JSON.stringify(updatedNotes)
      });
      
      setOrders(prev => prev.map(o => 
        o.id === orderId ? { ...o, orderNotes: updatedNotes } : o
      ));

      // Invalidate orders cache to ensure fresh data on next load
      CacheService.invalidate(CACHE_KEYS.ORDERS);
    } catch (error) {
      console.error('Error closing order note:', error);
      throw error;
    }
  };

  return { updateOrderStatus, deleteOrder, updateOrderNotes, addOrderNote, markNoteAsRead, closeOrderNote };
};
