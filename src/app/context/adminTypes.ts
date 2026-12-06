export type UserRole = 'full-admin' | 'account-manager' | 'production';
export type OrderStatus = 'new' | 'queue' | 'in-production' | 'delivered' | 'returned' | 'closed';

export interface CanvasSize {
  id: string;
  width: number;
  height: number;
  price: number;
  discount: number;
  isActive: boolean;
  supportsPrintCanvas: boolean; // NEW: Size supports Print Canvas
  supportsPrintHartie: boolean; // NEW: Size supports Print Hartie
  stock?: number; // Inventory stock count
  framePrices?: Record<string, { 
    price: number; 
    discount: number;
    availableForCanvas?: boolean;
    availableForPrint?: boolean;
  }>; // Frame prices per size with availability flags
}

export interface FrameType {
  id: string;
  name: string;
  isActive: boolean;
  order: number; // Display order
}

export interface AdminUser {
  id: string;
  username: string;
  password: string;
  role: UserRole;
  fullName: string;
  email: string;
  isActive: boolean;
}

export interface OrderStatusHistory {
  status: OrderStatus;
  timestamp: Date;
  changedBy: string;
  reason: string;
}

export interface OrderNote {
  id: string;
  text: string;
  createdAt: Date;
  createdBy: string;
  createdByRole: UserRole;
  isRead: boolean;
  readBy?: string[];
  status: 'open' | 'closed';
  closedAt?: Date;
  closedBy?: string;
}

export interface CanvasItemBase {
  price: number;
}

export interface PersonalizedCanvasItem extends CanvasItemBase {
  type: 'personalized';
  originalImage: string; // Legacy - thumbnail for backwards compatibility
  croppedImage: string;  // Legacy - thumbnail for backwards compatibility
  imageUrls?: { // New optimized images
    original: string;
    medium: string;
    thumbnail: string;
  };
  croppedImageUrls?: { // New optimized cropped images
    original: string;
    medium: string;
    thumbnail: string;
  };
  size: string;
  orientation: 'portrait' | 'landscape';
}

export interface PaintingCanvasItem extends CanvasItemBase {
  type: 'painting';
  paintingId: string;
  paintingTitle: string;
  image: string;
  size: string;
  quantity: number;
  printType?: 'Print Canvas' | 'Print Hartie'; // Print type selection
  frameType?: string; // Frame type ID
}

export type CanvasItemType = PersonalizedCanvasItem | PaintingCanvasItem;

export interface OrderItem {
  id: string;
  orderNumber?: string; // BHC-YYYYMMDD-XXXX format
  clientId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  address: string;
  city: string;
  county: string;
  postalCode: string;
  orderDate: Date;
  status: OrderStatus;
  statusHistory: OrderStatusHistory[];
  canvasItems: CanvasItemType[];
  totalPrice: number;
  deliveryMethod: 'express' | 'standard' | 'economic';
  paymentMethod: 'card' | 'cash';
  paymentStatus: 'paid' | 'unpaid';
  notes: string; // Legacy - keep for backwards compatibility
  orderNotes?: OrderNote[]; // New structured notes system
  // Company/Invoice fields (optional)
  personType?: 'fizica' | 'juridica';
  companyName?: string;
  cui?: string;
  regCom?: string;
  companyCounty?: string;
  companyCity?: string;
  companyAddress?: string;
  // FAN Courier AWB fields (optional - for shipping integration)
  awbNumber?: string;
  awbGeneratedAt?: string;
  awbStatus?: 'pending' | 'in_transit' | 'delivered' | 'returned' | 'cancelled';
  awbTrackingUrl?: string;
  awbLastUpdate?: string;
  // Shipping details for AWB generation
  packageWeight?: number; // kg
  packageDimensions?: {
    length: number; // cm
    height: number; // cm
    width: number; // cm
  };
  // FGO Invoice fields (optional - for fiscal invoice integration)
  fgoInvoiceNumber?: string; // e.g., "0001"
  fgoInvoiceSerie?: string; // e.g., "TIN" or "TINY"
  fgoInvoiceLink?: string; // Link to view/download the FGO invoice
  fgoInvoiceGeneratedAt?: string; // Timestamp when FGO invoice was generated
}

export interface Client {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  county: string;
  postalCode: string;
  registeredDate: Date;
  totalOrders: number;
  totalSpent: number;
}

export interface CategoryData {
  id: string;
  name: string;
  slug?: string;
}

export interface SubcategoryData {
  id: string;
  name: string;
  slug?: string;
}

// REMOVED: CanvasPainting interface - using Unsplash only

export interface HeroSlide {
  id: string;
  title: string;
  buttonText: string;
  buttonLink: string;
  backgroundImage: string; // Legacy - thumbnail or full URL
  imageUrls?: {            // Optimized versions
    original: string;
    medium: string;
    thumbnail: string;
  };
  order: number;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  image: string;
  category: string;
  author: string;
  publishDate: string;
  isPublished: boolean;
  views: number;
  createdAt: string;
  updatedAt: string;
}
