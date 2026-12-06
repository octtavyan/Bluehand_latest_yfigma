import { useSeo } from '../hooks/useSeo';
import type { SeoOptions } from '../lib/seo';

export const Seo: React.FC<SeoOptions> = (props) => {
  useSeo(props);
  return null;
};
