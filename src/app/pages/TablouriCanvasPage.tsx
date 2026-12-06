import React, { useState, useEffect, useRef } from 'react';
import { PageHero } from '../components/PageHero';
import { Link, useSearchParams } from 'react-router';
import { SlidersHorizontal, X, Search, RectangleVertical, RectangleHorizontal, Check } from 'lucide-react';
import { unsplashService, UnsplashImage } from '../services/unsplashService';
import { unsplashSearchesService } from '../lib/supabaseDataService';
import { imagePreloader } from '../services/imagePreloader';
import { useSeo } from '../hooks/useSeo';

const COLOR_OPTIONS = [
  { name: 'Roșu', color: '#EF4444' },
  { name: 'Portocaliu', color: '#F97316' },
  { name: 'Galben', color: '#EAB308' },
  { name: 'Verde', color: '#22C55E' },
  { name: 'Albastru', color: '#3B82F6' },
  { name: 'Mov', color: '#A855F7' },
  { name: 'Roz', color: '#EC4899' },
  { name: 'Maro', color: '#92400E' },
  { name: 'Negru', color: '#000000' },
  { name: 'Alb', color: '#FFFFFF' },
  { name: 'Gri', color: '#6B7280' },
  { name: 'Bej', color: '#D4C5B9' },
];

export const TablouriCanvasPage: React.FC = () => {
  const [seoParams] = useSearchParams();
  const seoQuery = seoParams.get('q')?.trim();
  useSeo(
    seoQuery
      ? { title: `Tablouri canvas: ${seoQuery}`, description: `Rezultate pentru „${seoQuery}” - imagini transformabile în tablouri canvas personalizate.`, path: '/tablouri-canvas', noindex: true }
      : {
          title: 'Tablouri Canvas – Colecție de Imagini',
          description: 'Răsfoiește mii de imagini și transformă-le în tablouri canvas: peisaje, natură, abstract, arhitectură. Alege dimensiunea și rama, livrare în toată România.',
          path: '/tablouri-canvas',
        }
  );
  const [selectedOrientation, setSelectedOrientation] = useState<string>('all');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  
  // Unsplash integration
  const [unsplashQuery, setUnsplashQuery] = useState('');
  const [unsplashImages, setUnsplashImages] = useState<UnsplashImage[]>([]);
  const [isLoadingUnsplash, setIsLoadingUnsplash] = useState(false);
  const [showUnsplashResults, setShowUnsplashResults] = useState(false);
  const [unsplashError, setUnsplashError] = useState<string | null>(null);
  const [unsplashPage, setUnsplashPage] = useState(1);
  const [hasMoreUnsplash, setHasMoreUnsplash] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [filterOnly, setFilterOnly] = useState(false);
  const requestIdRef = useRef(0);
  const filterQueriesRef = useRef<string[]>([]);
  const firstFilterRun = useRef(true);
  
  useEffect(() => {
    if (!showMobileFilters) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowMobileFilters(false); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [showMobileFilters]);

  const hasActiveFilters = selectedOrientation !== 'all' || selectedColor !== 'all';
  const activeFilterCount = (selectedOrientation !== 'all' ? 1 : 0) + (selectedColor !== 'all' ? 1 : 0);

  // Random curated images for main section
  const [randomUnsplashImages, setRandomUnsplashImages] = useState<UnsplashImage[]>([]);
  const [isLoadingRandom, setIsLoadingRandom] = useState(true);
  const [randomPage, setRandomPage] = useState(1);
  const [hasMoreRandom, setHasMoreRandom] = useState(true);
  const [isLoadingMoreRandom, setIsLoadingMoreRandom] = useState(false);

  // Check if we have a saved search state (when returning from product detail)
  const [searchParams] = useSearchParams();
  useEffect(() => {
    const urlQuery = searchParams.get('q')?.trim();
    if (urlQuery) {
      sessionStorage.removeItem('unsplash-search-state');
      setUnsplashQuery(urlQuery);
      searchUnsplash(urlQuery);
      return;
    }
    const savedSearchState = sessionStorage.getItem('unsplash-search-state');
    if (savedSearchState) {
      try {
        const { query, showResults } = JSON.parse(savedSearchState);
        setUnsplashQuery(query);
        if (showResults && query) {
          // Restore search results
          searchUnsplash(query);
        }
        // Clear the state after restoring
        sessionStorage.removeItem('unsplash-search-state');
      } catch (error) {
        console.error('Error restoring search state:', error);
      }
    }
  }, [searchParams]);

  // Load random curated images on mount based on admin settings
  useEffect(() => {
    loadRandomCuratedImages();
  }, []);

  const loadRandomCuratedImages = async () => {
    try {
      setIsLoadingRandom(true);
      
      // Try to use preloaded images first
      const preloadedImages = await imagePreloader.getPreloadedImages();
      
      if (preloadedImages && preloadedImages.length > 0) {
        // Use preloaded images - instant display!
        setRandomUnsplashImages(preloadedImages);
        setIsLoadingRandom(false);
        return;
      }
      
      // Use hardcoded settings (no more Supabase calls)
      const curatedQueries = ['nature', 'abstract', 'architecture', 'minimal', 'landscape'];
      const imageCount = 24;
      
      // Shuffle queries to get variety
      const shuffledQueries = [...curatedQueries].sort(() => Math.random() - 0.5);
      
      let allImages: any[] = [];
      let queryIndex = 0;
      
      // Keep fetching from different queries until we have enough images
      while (allImages.length < imageCount && queryIndex < shuffledQueries.length) {
        const query = shuffledQueries[queryIndex];
        const imagesNeeded = imageCount - allImages.length;
        
        try {
          const result = await unsplashService.searchPhotos(query, 1, imagesNeeded);
          
          // Add new unique images (avoid duplicates by ID)
          const existingIds = new Set(allImages.map(img => img.id));
          const newImages = result.results.filter(img => !existingIds.has(img.id));
          allImages = [...allImages, ...newImages];
        } catch (error) {
          console.error(`Error fetching images for query "${query}":`, error);
        }
        
        queryIndex++;
      }
      
      // If we still don't have enough images after trying all queries, try generic fallbacks
      if (allImages.length < imageCount) {
        const fallbackQueries = ['art', 'wallpaper', 'design', 'color', 'pattern'];
        
        for (const fallbackQuery of fallbackQueries) {
          if (allImages.length >= imageCount) break;
          
          const imagesNeeded = imageCount - allImages.length;
          try {
            const result = await unsplashService.searchPhotos(fallbackQuery, 1, imagesNeeded);
            const existingIds = new Set(allImages.map(img => img.id));
            const newImages = result.results.filter(img => !existingIds.has(img.id));
            allImages = [...allImages, ...newImages];
          } catch (error) {
            console.error(`Error fetching fallback images for "${fallbackQuery}":`, error);
          }
        }
      }
      
      // Shuffle the final collection for variety
      const shuffledImages = allImages.sort(() => Math.random() - 0.5);
      setRandomUnsplashImages(shuffledImages);
    } catch (error) {
      console.error('Error loading random curated images:', error);
      // Silent fail - not critical
    } finally {
      setIsLoadingRandom(false);
    }
  };

  const buildOptions = () => {
    const options: any = {};
    if (selectedOrientation !== 'all') {
      options.orientation = unsplashService.mapOrientationToUnsplashParam(selectedOrientation);
    }
    if (selectedColor !== 'all') {
      options.color = unsplashService.mapColorToUnsplashParam(selectedColor);
    }
    return options;
  };

  const FILTER_TOPICS = ['nature', 'abstract', 'architecture', 'minimal', 'landscape', 'art', 'city'];

  const discoverFiltered = async (page: number) => {
    const reqId = ++requestIdRef.current;
    try {
      if (page === 1) {
        setIsLoadingUnsplash(true);
        filterQueriesRef.current = [...FILTER_TOPICS].sort(() => Math.random() - 0.5).slice(0, 4);
      } else {
        setIsLoadingMore(true);
      }
      setUnsplashError(null);
      setFilterOnly(true);
      setShowUnsplashResults(true);
      const perQuery = 6;
      const options = buildOptions();
      const settled = await Promise.allSettled(
        filterQueriesRef.current.map((q) => unsplashService.searchPhotos(q, page, perQuery, options))
      );
      if (reqId !== requestIdRef.current) return;
      const fulfilled = settled.filter(
        (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof unsplashService.searchPhotos>>> => r.status === 'fulfilled'
      );
      if (fulfilled.length === 0) throw new Error('All filter requests failed');
      const fetched = fulfilled.flatMap((r) => r.value.results);
      setUnsplashImages((prev) => {
        const base = page === 1 ? [] : prev;
        const ids = new Set(base.map((i) => i.id));
        const unique: UnsplashImage[] = [];
        for (const img of fetched) {
          if (!ids.has(img.id)) {
            ids.add(img.id);
            unique.push(img);
          }
        }
        return [...base, ...unique];
      });
      setUnsplashPage(page);
      setHasMoreUnsplash(fulfilled.some((r) => r.value.results.length === perQuery && r.value.total_pages > page));
    } catch (error) {
      if (reqId !== requestIdRef.current) return;
      console.error('Error loading filtered images:', error);
      setUnsplashError('Eroare la încărcarea imaginilor. Vă rugăm încercați din nou mai târziu.');
    } finally {
      if (reqId === requestIdRef.current) {
        setIsLoadingUnsplash(false);
        setIsLoadingMore(false);
      }
    }
  };

  const loadCuratedImages = async () => {
    const reqId = ++requestIdRef.current;
    try {
      setIsLoadingUnsplash(true);
      setUnsplashError(null);
      const images = await unsplashService.getCuratedPhotos(1, 20);
      if (reqId !== requestIdRef.current) return;
      setUnsplashImages(images);
    } catch (error) {
      if (reqId !== requestIdRef.current) return;
      console.error('Error loading curated Unsplash images:', error);
      setUnsplashError('Eroare la încărcarea imaginilor Unsplash. Vă rugăm încercați din nou mai târziu.');
    } finally {
      if (reqId === requestIdRef.current) setIsLoadingUnsplash(false);
    }
  };

  const searchUnsplash = async (query: string) => {
    if (!query.trim()) {
      setUnsplashPage(1);
      setHasMoreUnsplash(true);
      if (hasActiveFilters) {
        discoverFiltered(1);
      } else {
        setFilterOnly(false);
        setShowUnsplashResults(true);
        loadCuratedImages();
      }
      return;
    }

    const reqId = ++requestIdRef.current;
    try {
      setIsLoadingUnsplash(true);
      setUnsplashError(null);
      setFilterOnly(false);
      setShowUnsplashResults(true);

      const result = await unsplashService.searchPhotos(query, 1, 20, buildOptions());
      if (reqId !== requestIdRef.current) return;
      setUnsplashImages(result.results);
      setUnsplashPage(1);
      setHasMoreUnsplash(result.total_pages > 1);

      unsplashSearchesService.record(
        query.trim(),
        result.results.slice(0, 10),
        result.total
      ).catch(() => {});
    } catch (error) {
      if (reqId !== requestIdRef.current) return;
      console.error('Error searching Unsplash:', error);
      setUnsplashError('Eroare la căutarea imaginilor. Vă rugăm încercați din nou mai târziu.');
    } finally {
      if (reqId === requestIdRef.current) setIsLoadingUnsplash(false);
    }
  };

  const handleUnsplashSearch = (e: React.FormEvent) => {
    e.preventDefault();
    searchUnsplash(unsplashQuery);
  };

  const clearSearch = () => {
    requestIdRef.current++;
    setUnsplashQuery('');
    setUnsplashPage(1);
    setHasMoreUnsplash(true);
    if (hasActiveFilters) {
      discoverFiltered(1);
    } else {
      setShowUnsplashResults(false);
      setUnsplashImages([]);
      setFilterOnly(false);
      setIsLoadingUnsplash(false);
    }
  };

  const clearAll = () => {
    requestIdRef.current++;
    setUnsplashQuery('');
    setSelectedOrientation('all');
    setSelectedColor('all');
    setShowUnsplashResults(false);
    setUnsplashImages([]);
    setUnsplashPage(1);
    setHasMoreUnsplash(true);
    setFilterOnly(false);
    setIsLoadingUnsplash(false);
  };

  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    if (unsplashQuery.trim()) {
      searchUnsplash(unsplashQuery);
    } else if (selectedOrientation !== 'all' || selectedColor !== 'all') {
      discoverFiltered(1);
    } else if (filterOnly) {
      setShowUnsplashResults(false);
      setUnsplashImages([]);
      setFilterOnly(false);
    }
  }, [selectedOrientation, selectedColor]);

  const loadMoreUnsplash = async () => {
    if (!hasMoreUnsplash || isLoadingMore) return;

    if (filterOnly) {
      discoverFiltered(unsplashPage + 1);
      return;
    }

    try {
      setIsLoadingMore(true);
      const nextPage = unsplashPage + 1;
      let newImages: UnsplashImage[] = [];
      let hasMore = false;

      if (unsplashQuery.trim()) {
        const result = await unsplashService.searchPhotos(unsplashQuery, nextPage, 20, buildOptions());
        newImages = result.results;
        hasMore = result.total_pages > nextPage;
      } else {
        newImages = await unsplashService.getCuratedPhotos(nextPage, 20);
        hasMore = newImages.length === 20;
      }

      setUnsplashImages((prev) => {
        const existingIds = new Set(prev.map(img => img.id));
        return [...prev, ...newImages.filter(img => !existingIds.has(img.id))];
      });
      setUnsplashPage(nextPage);
      setHasMoreUnsplash(hasMore);
    } catch (error) {
      console.error('Error loading more Unsplash images:', error);
      setUnsplashError('Eroare la încărcarea imaginilor suplimentare. Vă rugăm încercați din nou mai târziu.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  const loadMoreRandom = async () => {
    if (!hasMoreRandom || isLoadingMoreRandom) return;

    try {
      setIsLoadingMoreRandom(true);
      
      const nextPage = randomPage + 1;
      
      // Load more based on whether we're searching or viewing curated
      let newImages: UnsplashImage[] = [];
      
      // Use hardcoded settings (no more Supabase calls)
      const curatedQueries = ['nature', 'abstract', 'architecture', 'minimal', 'landscape'];
      const imageCount = 24;
      
      // Shuffle queries to get variety
      const shuffledQueries = [...curatedQueries].sort(() => Math.random() - 0.5);
      
      let queryIndex = 0;
      
      // Keep fetching from different queries until we have enough images
      while (newImages.length < imageCount && queryIndex < shuffledQueries.length) {
        const query = shuffledQueries[queryIndex];
        const imagesNeeded = imageCount - newImages.length;
        
        try {
          const result = await unsplashService.searchPhotos(query, nextPage, imagesNeeded);
          
          // Add new unique images (avoid duplicates by ID)
          const existingIds = new Set(newImages.map(img => img.id));
          const uniqueNewImages = result.results.filter(img => !existingIds.has(img.id));
          newImages = [...newImages, ...uniqueNewImages];
        } catch (error) {
          console.error(`Error fetching images for query "${query}":`, error);
        }
        
        queryIndex++;
      }
      
      // If we still don't have enough images after trying all queries, try generic fallbacks
      if (newImages.length < imageCount) {
        const fallbackQueries = ['art', 'wallpaper', 'design', 'color', 'pattern'];
        
        for (const fallbackQuery of fallbackQueries) {
          if (newImages.length >= imageCount) break;
          
          const imagesNeeded = imageCount - newImages.length;
          try {
            const result = await unsplashService.searchPhotos(fallbackQuery, nextPage, imagesNeeded);
            const existingIds = new Set(newImages.map(img => img.id));
            const uniqueNewImages = result.results.filter(img => !existingIds.has(img.id));
            newImages = [...newImages, ...uniqueNewImages];
          } catch (error) {
            console.error(`Error fetching fallback images for "${fallbackQuery}":`, error);
          }
        }
      }
      
      // Deduplicate images by ID
      setRandomUnsplashImages((prev) => {
        const existingIds = new Set(prev.map(img => img.id));
        const uniqueNewImages = newImages.filter(img => !existingIds.has(img.id));
        return [...prev, ...uniqueNewImages];
      });
      
      setRandomPage(nextPage);
      setHasMoreRandom(newImages.length === imageCount); // Assume more if we got a full page
    } catch (error) {
      console.error('Error loading more random Unsplash images:', error);
      setUnsplashError('Eroare la încărcarea imaginilor suplimentare. Vă rugăm încercați din nou mai târziu.');
    } finally {
      setIsLoadingMoreRandom(false);
    }
  };

  
  // Define sortedPaintings as empty array since paintings are offline
  const sortedPaintings: any[] = [];
  
  const filteredSearchUnsplashImages = unsplashImages;
  const filteredRandomUnsplashImages = randomUnsplashImages;
  
  return (
    <div className="min-h-screen bg-[#FAFAF8]">
      <PageHero
        title="Printuri și Canvas"
        subtitle="Alege dintre sute de imagini sau caută inspirația perfectă pentru tabloul tău."
      >
        <form onSubmit={handleUnsplashSearch} className="mt-5 flex items-center gap-2 sm:gap-3 max-w-3xl">
          <div className="relative flex-1">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={unsplashQuery}
              onChange={(e) => setUnsplashQuery(e.target.value)}
              placeholder="Peisaje, abstract, natură..."
              aria-label="Caută imagini"
              className="w-full h-14 sm:h-16 pl-14 pr-28 rounded-full bg-white text-gray-900 text-base sm:text-lg placeholder:text-gray-400 shadow-lg shadow-[#2E4FB8]/20 focus:outline-none focus:ring-4 focus:ring-white/40"
            />
            {unsplashQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Șterge căutarea"
                className="absolute right-[5.5rem] sm:right-32 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-10 sm:h-12 px-5 sm:px-7 rounded-full bg-[#0E1B3D] text-white font-semibold hover:bg-[#1B2C5E] transition-colors"
            >
              Caută
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowMobileFilters(true)}
            aria-haspopup="dialog"
            className="relative h-14 sm:h-16 px-5 sm:px-7 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur ring-1 ring-white/50 text-white font-semibold flex items-center gap-2 transition-colors flex-shrink-0"
          >
            <SlidersHorizontal className="w-5 h-5" />
            <span className="hidden sm:inline">Filtre</span>
            {activeFilterCount > 0 && (
              <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-white text-[#3f6be0] text-xs font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </form>
      </PageHero>
      <div className="max-w-[1800px] mx-auto">
        <div className="flex flex-col lg:flex-row">
          {/* Main Content Area - Right Side */}
          <div className="flex-1 px-4 sm:px-5 py-6">
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 mb-6">
                {selectedOrientation !== 'all' && (
                  <button onClick={() => setSelectedOrientation('all')} className="inline-flex items-center gap-1.5 rounded-full bg-[#6994FF]/12 text-[#3f6be0] text-sm font-medium pl-3.5 pr-2.5 py-1.5 hover:bg-[#6994FF]/20 transition-colors">
                    {selectedOrientation === 'portrait' ? 'Portret' : 'Peisaj'} <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {selectedColor !== 'all' && (
                  <button onClick={() => setSelectedColor('all')} className="inline-flex items-center gap-1.5 rounded-full bg-[#6994FF]/12 text-[#3f6be0] text-sm font-medium pl-3.5 pr-2.5 py-1.5 hover:bg-[#6994FF]/20 transition-colors">
                    {selectedColor} <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button onClick={() => { setSelectedOrientation('all'); setSelectedColor('all'); }} className="text-sm text-gray-500 hover:text-gray-900 underline underline-offset-2 ml-1">
                  Șterge filtrele
                </button>
              </div>
            )}

            {/* Unsplash Results Section */}
            {showUnsplashResults && (
              <div className="mb-8 md:mb-12">
                <div className="flex items-center justify-between mb-4 md:mb-6">
                  <h2 className="text-xl md:text-2xl text-gray-900">
                    {unsplashQuery ? `Rezultate pentru "${unsplashQuery}"` : filterOnly ? 'Imagini filtrate' : 'Imagini Populare'}
                  </h2>
                  <button
                    onClick={clearAll}
                    className="text-sm text-gray-600 hover:text-gray-900 flex items-center gap-1"
                  >
                    <X className="w-4 h-4" />
                    Ascunde
                  </button>
                </div>
                
                {isLoadingUnsplash ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="animate-spin w-8 h-8 border-4 border-gray-200 border-t-[#86C2FF] rounded-full"></div>
                  </div>
                ) : unsplashError ? (
                  <div className="text-center py-12 bg-gray-50 rounded-lg">
                    <p className="text-gray-600">{unsplashError}</p>
                  </div>
                ) : filteredSearchUnsplashImages.length === 0 ? (
                  <div className="text-center py-12 bg-gray-50 rounded-lg">
                    <p className="text-gray-600">Nu au fost găsite imagini pentru această căutare. Încearcă alte cuvinte sau schimbă filtrele.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-6 mb-12">
                    {filteredSearchUnsplashImages.map((image) => (
                      <Link 
                        key={image.id} 
                        to={`/produs/unsplash-${image.id}`}
                        onClick={() => {
                          // Store the Unsplash image data in sessionStorage for detail page
                          sessionStorage.setItem(`unsplash-${image.id}`, JSON.stringify(image));
                          // Store search state so we can return to search results
                          sessionStorage.setItem('unsplash-search-state', JSON.stringify({
                            query: unsplashQuery,
                            showResults: true
                          }));
                        }}
                        className="group"
                      >
                        <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden mb-3 relative">
                          <img
                            src={image.urls.small}
                            alt={image.alt_description || 'Unsplash image'}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                        
                        <h3 className="text-gray-900 group-hover:text-[#86C2FF] transition-colors line-clamp-2 mb-1 text-sm sm:text-base">
                          {image.alt_description || image.description || 'Imagine Unsplash'}
                        </h3>

                        <p className="text-xs text-gray-500">
                          de {image.user.name}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
                
                {/* Load More Button */}
                {!isLoadingUnsplash && !unsplashError && hasMoreUnsplash && filteredSearchUnsplashImages.length > 0 && (
                  <div className="text-center">
                    <button
                      onClick={loadMoreUnsplash}
                      disabled={isLoadingMore}
                      className="px-6 py-3 bg-[#7B93FF] text-white rounded-lg hover:bg-[#6A82EE] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isLoadingMore ? 'Se încarcă...' : 'Încarcă Mai Multe'}
                    </button>
                  </div>
                )}
                
                {/* Separator - Show when there are database paintings to display */}
                {sortedPaintings.length > 0 && (
                  <>
                    <div className="h-px bg-gray-200 my-8"></div>
                    <h2 className="text-xl text-gray-900 mb-6">Tablouri Canvas din Colecția Noastră</h2>
                  </>
                )}
              </div>
            )}

            {filteredRandomUnsplashImages.length === 0 && !showUnsplashResults && !isLoadingRandom ? (
              <div className="sticky top-24 bg-white rounded-lg border border-gray-200 shadow-sm p-8 text-center">
                <p className="text-gray-500 text-lg mb-4">Nu am putut încărca imaginile</p>
                <button
                  onClick={() => {
                    setSelectedOrientation('all');
                    setSelectedColor('all');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-2 bg-[#86C2FF] text-white rounded-lg hover:bg-[#6FB0EE] transition-colors"
                >
                  Șterge filtrele
                </button>
              </div>
            ) : (
              <>
                {/* Random Unsplash Images Section - show when no search is active AND (no filters OR when filters match) */}
                {!showUnsplashResults && randomUnsplashImages.length > 0 && filteredRandomUnsplashImages.length > 0 && (
                  <div className="mb-8 md:mb-12">
                    {isLoadingRandom ? (
                      <div className="flex items-center justify-center py-12">
                        <div className="animate-spin w-8 h-8 border-4 border-gray-200 border-t-[#86C2FF] rounded-full"></div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-6 mb-6">
                        {filteredRandomUnsplashImages.map((image) => (
                          <Link 
                            key={image.id} 
                            to={`/produs/unsplash-${image.id}`}
                            onClick={() => {
                              sessionStorage.setItem(`unsplash-${image.id}`, JSON.stringify(image));
                              // Store return path
                              sessionStorage.setItem('unsplash-return-path', '/tablouri-canvas');
                            }}
                            className="group"
                          >
                            <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden mb-3 relative">
                              <img
                                src={image.urls.small}
                                alt={image.alt_description || 'Unsplash image'}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            </div>
                            
                            <h3 className="text-gray-900 group-hover:text-[#86C2FF] transition-colors line-clamp-2 mb-1 text-sm sm:text-base">
                              {image.alt_description || image.description || 'Imagine Unsplash'}
                            </h3>

                            <p className="text-xs text-gray-500">
                              de {image.user.name}
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                    
                    {/* Load More Button for Random Images */}
                    {!isLoadingRandom && hasMoreRandom && filteredRandomUnsplashImages.length > 0 && (
                      <div className="text-center mb-8">
                        <button
                          onClick={loadMoreRandom}
                          disabled={isLoadingMoreRandom}
                          className="px-6 py-3 bg-[#7B93FF] text-white rounded-lg hover:bg-[#6A82EE] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isLoadingMoreRandom ? 'Se încarcă...' : 'Încarcă Mai Multe'}
                        </button>
                      </div>
                    )}
                    
                    {/* Only show separator if there are database paintings to show */}
                    {sortedPaintings.length > 0 && (
                      <>
                        <div className="h-px bg-gray-200 my-8"></div>
                        <h2 className="text-xl text-gray-900 mb-6">Tablouri Canvas din Colecția Noastră</h2>
                      </>
                    )}
                  </div>
                )}
                
                {/* Database paintings section - only show if there are paintings */}
                {sortedPaintings.length > 0 && (
                  <>
                    <div className="hidden lg:block mb-6 text-gray-600">
                      {sortedPaintings.length} {sortedPaintings.length === 1 ? 'tablou găsit' : 'tablouri găsite'}
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4 sm:gap-6">
                      {sortedPaintings.map((painting) => {
                        const finalPrice = painting.price * (1 - painting.discount / 100);
                        
                        return (
                          <Link 
                            key={painting.id} 
                            to={`/produs/${painting.id}`}
                            className="group"
                          >
                            <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden mb-3 relative">
                              <img
                                src={painting.imageUrls?.medium || painting.image}
                                alt={painting.title}
                                loading="lazy"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              {painting.isBestseller && (
                                <span className="absolute top-2 right-2 px-2 py-1 bg-yellow-400 text-yellow-900 text-xs rounded shadow-md">
                                  Bestseller
                                </span>
                              )}
                              {painting.discount > 0 && (
                                <span className="absolute top-2 left-2 px-2 py-1 bg-red-500 text-white text-xs rounded shadow-md">
                                  -{painting.discount}%
                                </span>
                              )}
                            </div>
                            
                            <h3 className="text-gray-900 group-hover:text-[#86C2FF] transition-colors line-clamp-2 mb-1 text-sm sm:text-base">
                              {painting.title}
                            </h3>

                            <div className="flex items-baseline gap-2 text-sm sm:text-base">
                              {painting.discount > 0 ? (
                                <>
                                  <span className="text-gray-900">
                                    {finalPrice.toFixed(2)} RON
                                  </span>
                                  <span className="text-xs sm:text-sm text-gray-400 line-through">
                                    {painting.price.toFixed(2)} RON
                                  </span>
                                </>
                              ) : (
                                <span className="text-gray-900">
                                  {painting.price.toFixed(2)} RON
                                </span>
                              )}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      {/* Filters drawer */}
      <div className={`fixed inset-0 z-[60] ${showMobileFilters ? '' : 'pointer-events-none'}`} aria-hidden={!showMobileFilters}>
        <div
          onClick={() => setShowMobileFilters(false)}
          className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${showMobileFilters ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Filtre"
          className={`absolute right-0 top-0 h-full w-[88%] max-w-[400px] bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
            showMobileFilters ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
            <h2 className="text-lg font-semibold text-gray-900">Filtre</h2>
            <button onClick={() => setShowMobileFilters(false)} aria-label="Închide" className="w-10 h-10 rounded-full hover:bg-gray-100 flex items-center justify-center">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-8">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Orientare</h3>
              <div className="grid grid-cols-2 gap-3">
                {([
                  { id: 'portrait', label: 'Portret', Icon: RectangleVertical },
                  { id: 'landscape', label: 'Peisaj', Icon: RectangleHorizontal },
                ] as const).map(({ id, label, Icon }) => {
                  const active = selectedOrientation === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setSelectedOrientation(active ? 'all' : id)}
                      aria-pressed={active}
                      className={`flex flex-col items-center gap-2 py-4 rounded-2xl border-2 transition-colors ${
                        active ? 'border-[#6994FF] bg-[#6994FF]/10 text-[#3f6be0]' : 'border-gray-200 text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                      <span className="text-sm font-medium">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-gray-900 mb-3">Culoare</h3>
              <div className="grid grid-cols-4 gap-x-3 gap-y-4">
                {COLOR_OPTIONS.map((c) => {
                  const active = selectedColor === c.name;
                  return (
                    <button
                      key={c.name}
                      onClick={() => setSelectedColor(active ? 'all' : c.name)}
                      aria-pressed={active}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span
                        className={`w-11 h-11 rounded-full border flex items-center justify-center transition-all ${
                          active ? 'ring-2 ring-[#6994FF] ring-offset-2 border-transparent' : 'border-gray-200'
                        }`}
                        style={{ backgroundColor: c.color }}
                      >
                        {active && <Check className={`w-5 h-5 ${c.name === 'Alb' || c.name === 'Bej' ? 'text-gray-800' : 'text-white'}`} />}
                      </span>
                      <span className="text-xs text-gray-600">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="px-6 py-4 border-t border-gray-100 flex gap-3">
            <button
              onClick={() => { setSelectedOrientation('all'); setSelectedColor('all'); }}
              disabled={!hasActiveFilters}
              className="px-5 min-h-[48px] rounded-xl border border-gray-300 text-gray-700 font-medium disabled:opacity-40"
            >
              Șterge
            </button>
            <button
              onClick={() => setShowMobileFilters(false)}
              className="flex-1 min-h-[48px] rounded-xl bg-[#6994FF] hover:bg-[#5578DD] text-white font-semibold transition-colors"
            >
              Vezi rezultatele
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};