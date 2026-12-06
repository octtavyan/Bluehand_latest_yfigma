
// REMOVED: Painting interface - using Unsplash only

export interface Category {
  id: string;
  name: string;
  slug?: string;
}

export interface Subcategory {
  id: string;
  name: string;
  slug?: string;
}

export interface CanvasSize {
  id: string;
  width: number;
  height: number;
  price: number;
  discount: number;
  isActive: boolean;
  supportsPrintCanvas?: boolean;
  supportsPrintHartie?: boolean;
  stock?: number; // Inventory stock count
  framePrices?: Record<string, {
    price: number;
    discount: number;
    availableForCanvas?: boolean;
    availableForPrint?: boolean;
  }>;
}

export interface FrameType {
  id: string;
  name: string;
  isActive: boolean;
  order: number;
}

export interface Order {
  id: string;
  orderNumber?: string;
  fgoInvoiceNumber?: string;
  fgoInvoiceSerie?: string;
  fgoInvoiceLink?: string;
  fgoInvoiceGeneratedAt?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryCity?: string;
  deliveryCounty?: string;
  deliveryPostalCode?: string;
  deliveryOption: string;
  paymentMethod: string;
  paymentStatus?: string;
  items: any[];
  subtotal: number;
  deliveryCost: number;
  total: number;
  status: string;
  notes?: string;
  createdAt: string;
  personType?: 'fizica' | 'juridica';
  companyName?: string;
  cui?: string;
  regCom?: string;
  companyCounty?: string;
  companyCity?: string;
  companyAddress?: string;
  invoiceUrl?: string; // Cloudinary URL for generated invoice PDF
}

export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  address?: string;
  createdAt: string;
  totalOrders: number;
  totalSpent: number;
}

export interface AdminUser {
  id: string;
  username: string;
  password: string;
  fullName: string;
  email: string;
  role: 'full-admin' | 'account-manager' | 'production';
  isActive: boolean;
}

export interface HeroSlide {
  id: string;
  title: string;
  buttonText: string;
  buttonLink: string;
  backgroundImage: string;
  imageUrls?: {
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
