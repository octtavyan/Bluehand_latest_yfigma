import { useEffect } from 'react';
import { applySeo, type SeoOptions } from '../lib/seo';

export function useSeo(opts: SeoOptions) {
  const key = JSON.stringify(opts);
  useEffect(() => {
    applySeo(opts);
  }, [key]);
}
