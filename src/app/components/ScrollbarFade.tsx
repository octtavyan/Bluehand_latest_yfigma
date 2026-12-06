import { useEffect, useRef, useState, type FC } from 'react';

const HIDE_DELAY = 900;
const MIN_THUMB = 40;

export const ScrollbarFade: FC = () => {
  const [thumb, setThumb] = useState({ top: 0, height: 0 });
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef<number>();
  const dragging = useRef<{ startY: number; startScroll: number } | null>(null);
  const hovering = useRef(false);

  useEffect(() => {
    const root = document.documentElement;

    const update = () => {
      const vh = window.innerHeight;
      const total = root.scrollHeight;
      if (total <= vh + 1) {
        setThumb({ top: 0, height: 0 });
        return false;
      }
      const height = Math.max(MIN_THUMB, (vh / total) * vh);
      const top = (window.scrollY / (total - vh)) * (vh - height);
      setThumb({ top, height });
      return true;
    };

    const show = () => {
      if (!update()) return;
      setVisible(true);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => {
        if (!dragging.current && !hovering.current) setVisible(false);
      }, HIDE_DELAY);
    };

    const onScroll = () => show();
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.clientX >= window.innerWidth - 24) show();
    };
    const onMove = (e: PointerEvent) => {
      const d = dragging.current;
      if (!d) return;
      const vh = window.innerHeight;
      const total = root.scrollHeight;
      const height = Math.max(MIN_THUMB, (vh / total) * vh);
      const ratio = (total - vh) / (vh - height);
      window.scrollTo({ top: d.startScroll + (e.clientY - d.startY) * ratio });
    };
    const onUp = () => {
      if (dragging.current) {
        dragging.current = null;
        show();
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', update);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    const timers = new WeakMap<Element, number>();
    const onScroll = (e: Event) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      t.setAttribute('data-scrolling', '');
      const prev = timers.get(t);
      if (prev) window.clearTimeout(prev);
      timers.set(t, window.setTimeout(() => t.removeAttribute('data-scrolling'), HIDE_DELAY));
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true } as EventListenerOptions);
  }, []);

  if (thumb.height === 0) return null;

  return (
    <div
      className="fixed right-0 top-0 bottom-0 w-3 z-[9999] pointer-events-none max-lg:hidden"
      aria-hidden="true"
    >
      <div
        onPointerDown={(e) => {
          e.preventDefault();
          dragging.current = { startY: e.clientY, startScroll: window.scrollY };
        }}
        onPointerEnter={() => { hovering.current = true; }}
        onPointerLeave={() => { hovering.current = false; }}
        className="absolute right-[3px] w-1.5 rounded-full bg-[#6994FF]/70 hover:w-2 transition-[opacity,width] duration-500"
        style={{
          top: thumb.top,
          height: thumb.height,
          opacity: visible ? 1 : 0,
          pointerEvents: visible ? 'auto' : 'none',
        }}
      />
    </div>
  );
};
