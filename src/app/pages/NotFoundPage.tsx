import React from 'react';
import { Link } from 'react-router';
import { Seo } from '../components/Seo';

export const NotFoundPage: React.FC = () => (
  <div className="min-h-[60vh] bg-[#FAFAF8] flex items-center justify-center px-4 py-20">
    <Seo title="Pagina nu a fost găsită" noindex nofollow />
    <div className="text-center max-w-md">
      <p className="text-6xl font-semibold text-[#6994FF] mb-4">404</p>
      <h1 className="text-2xl text-gray-900 mb-3">Pagina nu a fost găsită</h1>
      <p className="text-gray-600 mb-8">Linkul accesat nu există sau a fost mutat. Poți continua cu colecția noastră de tablouri.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="px-6 py-3 bg-[#6994FF] text-white rounded-lg hover:bg-[#5078E6] transition-colors">Acasă</Link>
        <Link to="/tablouri-canvas" className="px-6 py-3 border border-gray-300 text-gray-800 rounded-lg hover:bg-white transition-colors">Tablouri canvas</Link>
      </div>
    </div>
  </div>
);
