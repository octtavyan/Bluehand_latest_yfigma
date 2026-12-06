import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { applySeo } from '../lib/seo';

export const RouteSeo: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    applySeo({ path: pathname, noindex: pathname.startsWith('/admin'), nofollow: true });
  }, [pathname]);
  return null;
};
