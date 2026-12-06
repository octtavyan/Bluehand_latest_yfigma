import React from 'react';
import { Link } from 'react-router';

interface ProductCardProps {
  product: any; // Can be Product or Painting
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  // Check if it's a painting from CMS (has 'sizes' array) or old product format
  const isPainting = product.sizes && Array.isArray(product.sizes);
  
  // Use medium quality for list view (better quality, still optimized)
  const imageUrl = isPainting 
    ? (product.imageUrls?.medium || product.imageUrl || product.image)
    : product.image;
  const title = isPainting ? product.name : product.title;
  const minPrice = isPainting 
    ? Math.min(...product.sizes.map((s: any) => s.price))
    : product.price;
  
  return (
    <Link
      to={`/product/${product.id}`}
      className="group block bg-white rounded-2xl sm:rounded-3xl overflow-hidden ring-1 ring-black/5 shadow-soft hover:shadow-soft-lg hover:-translate-y-1 transition-all duration-300"
    >
      <div className="aspect-[3/4] overflow-hidden bg-gray-100 m-1.5 sm:m-2 rounded-xl sm:rounded-[1.25rem]">
        <img
          src={imageUrl}
          alt={title}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
        />
      </div>
      {/* Mobile: Show minimal info */}
      <div className="px-3 pb-3 pt-1.5 sm:px-5 sm:pb-5 sm:pt-3">
        <h3 className="text-gray-900 font-semibold tracking-tight mb-1 line-clamp-1 sm:line-clamp-2 text-xs sm:text-base">{title}</h3>
        <p className="text-[10px] sm:text-xs text-gray-400 mb-1">ID: {product.id}</p>
        {/* Hide subcategory on mobile */}
        {isPainting && product.subcategory && (
          <p className="text-xs sm:text-sm text-gray-500 mb-2 hidden sm:block">{product.subcategory}</p>
        )}
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center rounded-full bg-[#6994FF]/10 text-[#3f6be0] font-semibold px-2.5 py-1 text-xs sm:text-sm tabular-nums">de la {minPrice.toFixed(2)} lei</span>
        </div>
      </div>
    </Link>
  );
};