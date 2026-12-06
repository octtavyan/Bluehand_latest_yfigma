import React from 'react';

interface PageHeroProps {
  title: string;
  subtitle?: string;
  dense?: boolean;
  children?: React.ReactNode;
}

export const PageHero: React.FC<PageHeroProps> = ({ title, subtitle, dense = false, children }) => (
  <div className="px-3 sm:px-5 pt-3 sm:pt-5">
    <div className="relative max-w-[1800px] mx-auto overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] bg-gradient-to-br from-[#7BA2FF] via-[#6994FF] to-[#5A82F2] px-6 sm:px-10 py-5 md:py-7">
      <div className="absolute -right-16 -top-24 w-72 h-72 rounded-full bg-white/30 blur-3xl pointer-events-none" />
      <div className="relative">
        <h1 className={`text-2xl md:text-4xl font-semibold tracking-[-0.025em] leading-tight text-white ${subtitle ? 'mb-1' : ''}`}>{title}</h1>
        {subtitle && (
          <p className={`text-sm md:text-base text-white/85 max-w-2xl ${dense ? 'hidden sm:block' : ''}`}>
            {subtitle}
          </p>
        )}
        {children}
      </div>
    </div>
  </div>
);
