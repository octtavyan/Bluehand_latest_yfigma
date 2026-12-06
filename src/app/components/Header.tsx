import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router';
import { Search, ShoppingCart, Menu, X, ArrowUpRight, Loader2 } from 'lucide-react';
import { unsplashService, UnsplashImage } from '../services/unsplashService';
import { useCart } from '../context/CartContext';
import { logoImage } from '../../assets/figma/inlineLogos';

export const Header: React.FC = () => {
  const { getCartCount } = useCart();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [menuQuery, setMenuQuery] = useState('');
  const [menuResults, setMenuResults] = useState<UnsplashImage[]>([]);
  const [menuTotal, setMenuTotal] = useState(0);
  const [menuStatus, setMenuStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const menuReqRef = useRef(0);

  const cartCount = getCartCount();

  useEffect(() => {
    if (!isMenuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeMenu();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [isMenuOpen]);

  useEffect(() => {
    const q = menuQuery.trim();
    const reqId = ++menuReqRef.current;
    if (q.length < 2) {
      setMenuResults([]);
      setMenuTotal(0);
      setMenuStatus('idle');
      return;
    }
    setMenuStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const res = await unsplashService.searchPhotos(q, 1, 6);
        if (reqId !== menuReqRef.current) return;
        setMenuResults(res.results);
        setMenuTotal(res.total);
        setMenuStatus('done');
      } catch {
        if (reqId !== menuReqRef.current) return;
        setMenuStatus('error');
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [menuQuery]);

  const closeMenu = () => {
    setIsMenuOpen(false);
    setMenuQuery('');
  };

  const handleMenuSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = menuQuery.trim();
    if (!q) return;
    navigate(`/tablouri-canvas?q=${encodeURIComponent(q)}`);
    closeMenu();
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/products?search=${encodeURIComponent(searchQuery)}`);
      setSearchQuery('');
      setIsMenuOpen(false);
    }
  };

  const navItems = [
    { label: 'Printuri si Canvas', href: '/tablouri-canvas' },
    { label: 'Personalizate', href: '/configureaza-tablou' },
    { label: 'Blog', href: '/blog' },
    { label: 'Contact', href: '/contact' },
  ];

  return (
    <header className="bg-[#FAFAF8]/80 backdrop-blur-xl backdrop-saturate-150 border-b border-black/5 sticky top-0 z-50">
      <div className="max-w-[1800px] mx-auto px-4 sm:px-5">
        <div className="flex items-center justify-between h-16">
          <Link to="/" className="flex items-center">
            <img 
              src={logoImage} 
              alt="Bluehand Logo" 
              className="h-6 w-auto"
            />
          </Link>

          <nav className="hidden lg:flex items-center space-x-6 flex-1 justify-center">
            {navItems.map(item => (
              <Link
                key={item.href}
                to={item.href}
                className="text-gray-600 hover:text-gray-900 hover:bg-white hover:shadow-soft rounded-full px-4 py-2 text-[15px] font-medium transition-all"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center space-x-4">
            <form onSubmit={handleSearch} className="hidden md:flex items-center">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Caută..."
                  className="pl-10 pr-4 py-2 bg-black/[0.04] border border-transparent rounded-full focus:bg-white focus:border-[#6994FF] focus:outline-none focus:ring-4 focus:ring-[#6994FF]/15 w-56 lg:w-64 transition-all"
                />
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
              </div>
            </form>

            <Link to="/cart" className="relative p-2.5 hover:bg-black/5 rounded-full transition-colors">
              <ShoppingCart className="w-6 h-6 text-gray-700" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#6994FF] text-white text-[11px] font-semibold w-5 h-5 rounded-full flex items-center justify-center ring-2 ring-[#FAFAF8]">
                  {cartCount}
                </span>
              )}
            </Link>

            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="lg:hidden p-2 hover:bg-gray-100 rounded-lg transition-colors"
              aria-label="Toggle menu"
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {createPortal(
        <div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-label="Meniu"
          aria-hidden={!isMenuOpen}
          {...((!isMenuOpen ? { inert: "" } : {}) as object)}
          className={`fixed inset-0 z-[70] lg:hidden flex flex-col bg-[#FAFAF8]/75 backdrop-blur-3xl backdrop-saturate-200 transition-[opacity,visibility] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
            isMenuOpen ? 'opacity-100 visible' : 'opacity-0 invisible'
          }`}
        >
          <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#6994FF]/25 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 -left-24 h-72 w-72 rounded-full bg-[#6994FF]/15 blur-3xl" />

          <div className="relative flex h-16 shrink-0 items-center justify-between px-4 sm:px-5">
            <Link to="/" onClick={() => closeMenu()} className="flex items-center">
              <img src={logoImage} alt="Bluehand Logo" className="h-6 w-auto" />
            </Link>
            <div className="flex items-center gap-1">
              <Link
                to="/cart"
                onClick={() => closeMenu()}
                aria-label="Coș"
                className="relative rounded-full p-2.5 transition-colors hover:bg-black/5"
              >
                <ShoppingCart className="h-6 w-6 text-gray-700" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#6994FF] text-[11px] font-semibold text-white ring-2 ring-[#FAFAF8]">
                    {cartCount}
                  </span>
                )}
              </Link>
              <button
                onClick={() => closeMenu()}
                className="rounded-full bg-black/[0.06] p-2.5 transition-colors hover:bg-black/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5 text-gray-800" />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 flex-col overflow-y-auto px-6 pb-10 pt-4 sm:px-10">
            <form
              onSubmit={handleMenuSearch}
              role="search"
              className={`relative transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                isMenuOpen ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
              }`}
              style={{ transitionDelay: isMenuOpen ? '80ms' : '0ms' }}
            >
              <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
              <input
                type="search"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                placeholder="Caută printuri și canvas..."
                aria-label="Caută printuri și canvas"
                enterKeyHint="search"
                className="w-full rounded-2xl border border-white/60 bg-white/60 py-3.5 pl-12 pr-4 text-base text-gray-900 placeholder:text-gray-500 shadow-soft backdrop-blur-xl focus:border-[#6994FF] focus:outline-none focus:ring-4 focus:ring-[#6994FF]/15"
              />
            </form>

            {menuQuery.trim().length >= 2 && (
              <section aria-live="polite" className="mt-6">
                {menuStatus === 'loading' && menuResults.length === 0 && (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="aspect-square animate-pulse rounded-2xl bg-black/[0.06]" />
                    ))}
                  </div>
                )}
                {menuStatus === 'error' && (
                  <p className="py-6 text-center text-sm text-gray-600">
                    Căutarea nu a funcționat. Încearcă din nou în câteva momente.
                  </p>
                )}
                {menuStatus === 'done' && menuResults.length === 0 && (
                  <p className="py-6 text-center text-sm text-gray-600">
                    Niciun rezultat pentru „{menuQuery.trim()}”. Încearcă alt cuvânt.
                  </p>
                )}
                {menuResults.length > 0 && (
                  <>
                    <div className="mb-3 flex items-center justify-between text-sm text-gray-600">
                      <span>
                        Printuri și Canvas{menuStatus === 'done' && ` · ${menuTotal.toLocaleString('ro-RO')} rezultate`}
                      </span>
                      {menuStatus === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />}
                    </div>
                    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                      {menuResults.map((image) => (
                        <li key={image.id}>
                          <Link
                            to={`/produs/unsplash-${image.id}`}
                            onClick={() => {
                              sessionStorage.setItem(`unsplash-${image.id}`, JSON.stringify(image));
                              closeMenu();
                            }}
                            className="group block overflow-hidden rounded-2xl bg-black/[0.06] shadow-soft"
                            style={{ backgroundColor: image.color }}
                          >
                            <img
                              src={image.urls.small}
                              alt={image.alt_description || menuQuery.trim()}
                              loading="lazy"
                              className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link
                      to={`/tablouri-canvas?q=${encodeURIComponent(menuQuery.trim())}`}
                      onClick={closeMenu}
                      className="mt-4 flex items-center justify-between rounded-2xl bg-[#6994FF] px-5 py-3.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#5580f0]"
                    >
                      Vezi toate rezultatele
                      <ArrowUpRight className="h-5 w-5" />
                    </Link>
                  </>
                )}
              </section>
            )}

            <nav className={`mt-8 ${menuQuery.trim().length >= 2 ? 'hidden' : ''}`}>
              {navItems.map((item, i) => (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => closeMenu()}
                  className={`group flex items-center justify-between border-b border-black/10 py-5 text-[32px] font-semibold leading-tight tracking-tight text-gray-900 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none sm:text-[40px] ${
                    isMenuOpen ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0'
                  }`}
                  style={{ transitionDelay: isMenuOpen ? `${140 + i * 60}ms` : '0ms' }}
                >
                  <span className="transition-transform group-hover:translate-x-1 group-active:text-[#6994FF]">
                    {item.label}
                  </span>
                  <ArrowUpRight className="h-6 w-6 text-gray-400 transition-colors group-hover:text-[#6994FF]" />
                </Link>
              ))}
            </nav>

            <p
              className={`mt-auto pt-10 text-sm text-gray-500 transition-opacity duration-500 motion-reduce:transition-none ${
                isMenuOpen ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ transitionDelay: isMenuOpen ? '450ms' : '0ms' }}
            >
              Tablouri canvas personalizate, printate și livrate în toată țara.
            </p>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};