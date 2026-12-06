import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Image as ImageIcon, Heart, Sparkles } from 'lucide-react';
import { useHeroSlides } from '../hooks/useHeroSlides';
import { Seo } from '../components/Seo';
import { unsplashService, UnsplashImage } from '../services/unsplashService';

const SLIDE_MS = 8000;

const FEATURES = [
  { icon: ImageIcon, title: 'Calitate Premium', text: 'Printare de înaltă calitate pe canvas premium, rezistent în timp' },
  { icon: Heart, title: 'Personalizare Completă', text: 'Alege dimensiunea, orientarea și încadrarea perfectă pentru tine' },
  { icon: Sparkles, title: 'Livrare Rapidă', text: 'Produsele tale vor ajunge în siguranță în câteva zile' },
];

const PROCESS = [
  { title: 'Materiale de Calitate', text: 'Folosim doar cele mai bune materiale pentru a asigura durabilitatea și calitatea superioară a fiecărui tablou.' },
  { title: 'Personalizare Simplă', text: 'Procesul nostru intuitiv îți permite să creezi tabloul perfect în doar câțiva pași simpli.' },
  { title: 'Suport Dedicat', text: 'Echipa noastră este mereu aici pentru a te ajuta cu orice întrebare sau cerință specială.' },
];

export const HomePage: React.FC = () => {
  const { heroSlides } = useHeroSlides();
  const slides = useMemo(() => [...heroSlides].sort((a, b) => a.order - b.order), [heroSlides]);
  const [current, setCurrent] = useState(0);
  const [images, setImages] = useState<UnsplashImage[]>([]);

  useEffect(() => {
    if (slides.length < 2) return;
    const t = setTimeout(() => setCurrent((c) => (c + 1) % slides.length), SLIDE_MS);
    return () => clearTimeout(t);
  }, [current, slides.length]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const { unsplashSettingsService } = await import('../lib/supabaseDataService');
        const settings = await unsplashSettingsService.get();
        const queries = [...(settings?.curatedQueries || ['nature', 'abstract', 'architecture', 'minimal', 'landscape'])].sort(() => Math.random() - 0.5);
        const target = 8;
        let all: UnsplashImage[] = [];
        const add = (list: UnsplashImage[]) => {
          const ids = new Set(all.map((i) => i.id));
          all = [...all, ...list.filter((i) => !ids.has(i.id))];
        };
        const used = Math.min(3, queries.length);
        for (let i = 0; i < used && all.length < target; i++) {
          try {
            add((await unsplashService.searchPhotos(queries[i], 1, Math.ceil(target / used))).results);
          } catch (e) {
            console.error(e);
          }
        }
        for (const q of ['art', 'wallpaper', 'design']) {
          if (all.length >= target) break;
          try {
            add((await unsplashService.searchPhotos(q, 1, target - all.length)).results);
          } catch (e) {
            console.error(e);
          }
        }
        if (!cancelled) setImages(all.sort(() => Math.random() - 0.5).slice(0, target));
      } catch (e) {
        console.error('Error loading Unsplash images:', e);
      }
    };
    const id = setTimeout(load, 100);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, []);

  const slide = slides[current];
  const go = (dir: 1 | -1) => setCurrent((c) => (c + dir + slides.length) % slides.length);

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-gray-900">
      <Seo path="/" />
      {/* Hero */}
      <section className="px-3 sm:px-5 pt-3 sm:pt-5">
        <div className="relative max-w-[1800px] mx-auto h-[540px] sm:h-[620px] lg:h-[720px] rounded-[1.75rem] sm:rounded-[2.5rem] overflow-hidden bg-[#0E1B3D]">
          {slides.length === 0 ? (
            <div className="absolute inset-0 bg-gradient-to-br from-[#6994FF] to-[#2E4FB8]" />
          ) : (
            slides.map((s, i) => (
              <div
                key={s.id}
                aria-hidden={i !== current}
                className={`absolute inset-0 transition-opacity duration-1000 ${i === current ? 'opacity-100' : 'opacity-0'}`}
              >
                <div
                  className={`absolute inset-0 bg-cover bg-center transition-transform ease-out ${i === current ? 'scale-100' : 'scale-110'}`}
                  style={{
                    transitionDuration: '8s',
                    backgroundImage: `url(${s.imageUrls?.medium || s.imageUrls?.thumbnail || s.backgroundImage})`,
                  }}
                />
              </div>
            ))
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0A1230]/85 via-[#0A1230]/45 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A1230]/60 via-transparent to-transparent" />

          <div className="relative h-full max-w-[1800px] mx-auto px-6 sm:px-12 lg:px-20 flex flex-col justify-center">
            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-white/12 backdrop-blur-md ring-1 ring-white/25 px-3.5 py-1.5 text-xs font-medium tracking-wide text-white/90 mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-[#6994FF] shadow-[0_0_0_4px_rgba(105,148,255,0.3)]" />
              Tablouri Canvas Personalizate
            </span>
            <h1 key={slide?.id ?? 'fallback'} className="animate-fade-in max-w-3xl text-4xl sm:text-5xl lg:text-[4.5rem] font-semibold tracking-[-0.03em] leading-[1.05] text-white">
              {slide?.title || 'Tablouri Canvas Personalizate'}
            </h1>
            <div className="mt-8 sm:mt-10 flex flex-wrap items-center gap-3">
              <Link
                to={slide?.buttonLink || '/tablouri-canvas'}
                className="group inline-flex items-center gap-2 rounded-full bg-white text-gray-900 pl-6 pr-2 py-2 font-semibold hover:bg-gray-100 transition-colors"
              >
                {slide?.buttonText || 'Vezi Galeria'}
                <span className="w-10 h-10 rounded-full bg-[#6994FF] text-white flex items-center justify-center group-hover:translate-x-0.5 transition-transform">
                  <ArrowRight className="w-5 h-5" />
                </span>
              </Link>
              <Link
                to="/configureaza-tablou"
                className="inline-flex items-center gap-2 rounded-full ring-1 ring-white/40 text-white px-6 py-3.5 font-medium backdrop-blur-sm hover:bg-white/10 transition-colors"
              >
                Personalizează
              </Link>
            </div>
          </div>

          {slides.length > 1 && (
            <div className="absolute bottom-6 sm:bottom-8 left-6 sm:left-12 lg:left-20 right-6 sm:right-12 lg:right-20 flex items-center justify-between gap-6">
              <div className="flex items-center gap-2 flex-1 max-w-xs">
                {slides.map((s, i) => (
                  <button
                    key={s.id}
                    onClick={() => setCurrent(i)}
                    aria-label={`Slide ${i + 1}`}
                    className="relative h-6 flex-1 flex items-center"
                  >
                    <span className="block w-full h-[3px] rounded-full bg-white/30 overflow-hidden">
                      <span
                        key={i === current ? `a-${current}` : `i-${i}`}
                        className="block h-full bg-white origin-left"
                        style={{
                          transform: i < current ? 'scaleX(1)' : i === current ? undefined : 'scaleX(0)',
                          animation: i === current ? `hero-progress ${SLIDE_MS}ms linear forwards` : undefined,
                        }}
                      />
                    </span>
                  </button>
                ))}
              </div>
              <div className="hidden sm:flex items-center gap-2">
                <span className="text-sm text-white/80 tabular-nums mr-2">
                  {String(current + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
                </span>
                <button onClick={() => go(-1)} aria-label="Anterior" className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-md ring-1 ring-white/25 text-white flex items-center justify-center hover:bg-white/25 transition-colors">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button onClick={() => go(1)} aria-label="Următor" className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-md ring-1 ring-white/25 text-white flex items-center justify-center hover:bg-white/25 transition-colors">
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Features */}
      <section className="px-3 sm:px-5 pt-3 sm:pt-5">
        <div className="max-w-[1800px] mx-auto grid md:grid-cols-3 gap-3 sm:gap-5">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <div key={title} className="rounded-[1.75rem] bg-white ring-1 ring-black/5 p-7 sm:p-8">
              <div className="flex items-start justify-between mb-10">
                <span className="w-12 h-12 rounded-2xl bg-[#6994FF]/12 text-[#3f6be0] flex items-center justify-center">
                  <Icon className="w-6 h-6" />
                </span>
                <span className="text-sm text-gray-400 tabular-nums">0{i + 1}</span>
              </div>
              <h3 className="text-xl font-semibold tracking-tight mb-2">{title}</h3>
              <p className="text-gray-600 leading-relaxed">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Two paths */}
      <section className="px-3 sm:px-5 pt-3 sm:pt-5">
        <div className="max-w-[1800px] mx-auto grid lg:grid-cols-5 gap-3 sm:gap-5">
          <Link
            to="/tablouri-canvas"
            className="group lg:col-span-3 relative overflow-hidden rounded-[1.75rem] sm:rounded-[2.25rem] bg-gradient-to-br from-[#6994FF] to-[#2E4FB8] p-8 sm:p-12 min-h-[320px] flex flex-col justify-between text-white"
          >
            <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-white/10 blur-2xl group-hover:scale-110 transition-transform duration-700" />
            <ArrowUpRight className="relative w-10 h-10 self-end opacity-80 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
            <div className="relative">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-[-0.025em] leading-[1.1] max-w-xl mb-6">
                Descoperă colecția noastră completă de tablouri canvas existente!
              </h2>
              <span className="inline-flex items-center gap-2 rounded-full bg-white text-gray-900 px-6 py-3 font-semibold">
                Vezi Galeria <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </Link>
          <Link
            to="/configureaza-tablou"
            className="group lg:col-span-2 relative overflow-hidden rounded-[1.75rem] sm:rounded-[2.25rem] bg-[#0E1B3D] p-8 sm:p-12 min-h-[320px] flex flex-col justify-between text-white"
          >
            <ArrowUpRight className="w-10 h-10 self-end opacity-70 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
            <div>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.025em] leading-[1.1] mb-3">Creează propriul tău tablou</h2>
              <p className="text-white/70 mb-6">Încarcă fotografia ta, alege dimensiunea și încadrează-o perfect.</p>
              <span className="inline-flex items-center gap-2 rounded-full bg-[#6994FF] text-white px-6 py-3 font-semibold">
                Personalizează <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* Showcase */}
      {images.length > 0 && (
        <section className="px-3 sm:px-5 pt-20 sm:pt-28">
          <div className="max-w-[1800px] mx-auto">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-10 px-2 sm:px-4">
              <div>
                <p className="text-sm font-medium text-[#3f6be0] mb-3">Inspirație</p>
                <h2 className="text-4xl sm:text-5xl font-semibold tracking-[-0.03em] leading-[1.05] max-w-2xl">
                  Sau creează propriul tău tablou
                </h2>
              </div>
              <p className="text-gray-600 max-w-md">
                Alege din mii de imagini de înaltă calitate și transformă-le în tablouri canvas personalizate
              </p>
            </div>
            <div className="columns-2 md:columns-4 gap-3 sm:gap-5 [&>*]:mb-3 sm:[&>*]:mb-5">
              {images.map((image, i) => (
                <Link
                  key={image.id}
                  to={`/produs/unsplash-${image.id}`}
                  onClick={() => sessionStorage.setItem(`unsplash-${image.id}`, JSON.stringify(image))}
                  className={`group relative block break-inside-avoid overflow-hidden rounded-2xl sm:rounded-3xl bg-gray-200 ${
                    i % 3 === 0 ? 'aspect-[3/4]' : i % 3 === 1 ? 'aspect-square' : 'aspect-[4/5]'
                  }`}
                >
                  <img
                    src={image.urls.small}
                    alt={image.alt_description || 'Imagine'}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  <span className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white text-gray-900 flex items-center justify-center opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                    <ArrowUpRight className="w-5 h-5" />
                  </span>
                </Link>
              ))}
            </div>
            <div className="mt-10 flex justify-center">
              <Link to="/tablouri-canvas" className="inline-flex items-center gap-2 rounded-full ring-1 ring-gray-300 hover:bg-gray-900 hover:text-white hover:ring-gray-900 px-7 py-3.5 font-medium transition-colors">
                Explorează Mai Multe Imagini <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Process */}
      <section className="px-3 sm:px-5 py-20 sm:py-28">
        <div className="max-w-[1800px] mx-auto rounded-[1.75rem] sm:rounded-[2.5rem] bg-white ring-1 ring-black/5 px-6 sm:px-14 py-12 sm:py-16">
          <div className="grid md:grid-cols-3 gap-10 md:gap-0 md:divide-x divide-gray-200">
            {PROCESS.map((p, i) => (
              <div key={p.title} className="md:px-10 first:md:pl-0 last:md:pr-0">
                <p className="text-6xl sm:text-7xl font-semibold tracking-tighter text-[#6994FF]/35 mb-6 tabular-nums">0{i + 1}</p>
                <h3 className="text-xl font-semibold tracking-tight mb-2">{p.title}</h3>
                <p className="text-gray-600 leading-relaxed">{p.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
