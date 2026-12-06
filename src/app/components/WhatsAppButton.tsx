import React from 'react';
import { useLocation } from 'react-router';
import { MessageCircle } from 'lucide-react';

export const WhatsAppButton: React.FC = () => {
  const { pathname } = useLocation();
  const hideOnMobile = pathname === '/configureaza-tablou';
  return (
    <a
      href="https://wa.me/40752109002"
      target="_blank"
      rel="noopener noreferrer"
      className={`${hideOnMobile ? 'max-lg:hidden ' : ''}fixed bottom-6 right-6 z-50 bg-green-500 hover:bg-green-600 text-white rounded-full p-4 shadow-lg transition-all duration-300 hover:scale-110 flex items-center justify-center group`}
      aria-label="Contactează-ne pe WhatsApp"
    >
      <MessageCircle className="w-6 h-6" />
      <span className="absolute right-full mr-3 bg-gray-900 text-white px-3 py-2 rounded-lg text-sm whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
        Contactează-ne pe WhatsApp
      </span>
    </a>
  );
};
