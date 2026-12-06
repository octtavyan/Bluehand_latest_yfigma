import type { CanvasSize, FrameType, CategoryData, SubcategoryData } from './adminTypes';

// Fallbacks shown until Supabase data loads; intentionally partial.
export const DEFAULT_SIZES = [
  { id: 'size-1', width: 10, height: 14, price: 69.00, discount: 0, isActive: true },
  { id: 'size-2', width: 20, height: 30, price: 59.65, discount: 24, isActive: true },
  { id: 'size-3', width: 30, height: 40, price: 89.99, discount: 26, isActive: true },
  { id: 'size-4', width: 30, height: 50, price: 129.99, discount: 24, isActive: true },
  { id: 'size-5', width: 35, height: 50, price: 139.99, discount: 29, isActive: true },
  { id: 'size-6', width: 40, height: 60, price: 140.99, discount: 30, isActive: true },
  { id: 'size-7', width: 50, height: 70, price: 176.66, discount: 23, isActive: true },
  { id: 'size-8', width: 50, height: 80, price: 249.00, discount: 0, isActive: true },
  { id: 'size-9', width: 50, height: 90, price: 263.00, discount: 0, isActive: true },
  { id: 'size-10', width: 60, height: 90, price: 266.66, discount: 11, isActive: true },
  { id: 'size-11', width: 70, height: 100, price: 299.99, discount: 13, isActive: true },
  { id: 'size-12', width: 80, height: 120, price: 377.69, discount: 17, isActive: true },
  { id: 'size-13', width: 90, height: 120, price: 466.00, discount: 0, isActive: true },
  { id: 'size-14', width: 100, height: 150, price: 580.00, discount: 0, isActive: true },
  { id: 'size-15', width: 100, height: 160, price: 691.00, discount: 0, isActive: true },
  { id: 'size-16', width: 140, height: 160, price: 888.54, discount: 8, isActive: true },
  { id: 'size-17', width: 140, height: 200, price: 1190.00, discount: 0, isActive: true },
] as unknown as CanvasSize[];

export const DEFAULT_FRAME_TYPES = [
  { id: 'frame-1', name: 'Fara Rama', price: 0, discount: 0, isActive: true, order: 1 },
  { id: 'frame-2', name: 'Alba', price: 50.00, discount: 0, isActive: true, order: 2 },
  { id: 'frame-3', name: 'Neagra', price: 50.00, discount: 0, isActive: true, order: 3 },
  { id: 'frame-4', name: 'Rosie', price: 60.00, discount: 10, isActive: true, order: 4 },
  { id: 'frame-5', name: 'Lemn Natural', price: 75.00, discount: 0, isActive: true, order: 5 },
] as unknown as FrameType[];

export const DEFAULT_CATEGORIES: CategoryData[] = [
  { id: 'category-1', name: 'Living' },
  { id: 'category-2', name: 'Dormitor' },
  { id: 'category-3', name: 'Sufragerie' },
  { id: 'category-4', name: 'Bucătărie' },
  { id: 'category-5', name: 'Birou' },
  { id: 'category-6', name: 'Baie' },
];

export const DEFAULT_SUBCATEGORIES: SubcategoryData[] = [
  { id: 'subcategory-1', name: 'Modern' },
  { id: 'subcategory-2', name: 'Clasic' },
  { id: 'subcategory-3', name: 'Minimalist' },
  { id: 'subcategory-4', name: 'Abstract' },
  { id: 'subcategory-5', name: 'Romantic' },
  { id: 'subcategory-6', name: 'Relaxant' },
  { id: 'subcategory-7', name: 'Inspirațional' },
  { id: 'subcategory-8', name: 'Neutru' },
  { id: 'subcategory-9', name: 'Elegant' },
  { id: 'subcategory-10', name: 'Traditional' },
  { id: 'subcategory-11', name: 'Contemporan' },
  { id: 'subcategory-12', name: 'Rustic' },
  { id: 'subcategory-13', name: 'Culinar' },
  { id: 'subcategory-14', name: 'Fresh' },
  { id: 'subcategory-15', name: 'Vintage' },
  { id: 'subcategory-16', name: 'Colorat' },
  { id: 'subcategory-17', name: 'Motivațional' },
  { id: 'subcategory-18', name: 'Professional' },
  { id: 'subcategory-19', name: 'Creativ' },
  { id: 'subcategory-20', name: 'Minimal' },
  { id: 'subcategory-21', name: 'Relaxare' },
  { id: 'subcategory-22', name: 'Spa' },
  { id: 'subcategory-23', name: 'Marin' },
  { id: 'subcategory-24', name: 'Natura' },
];
