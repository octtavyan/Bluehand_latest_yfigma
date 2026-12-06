import React from 'react';
import { PageHero } from '../components/PageHero';
import { LegalContent } from '../components/LegalContent';
import { Seo } from '../components/Seo';

export const TermsPage: React.FC = () => (
  <div className="min-h-screen bg-[#FAFAF8]">
    <Seo title="Termeni și Condiții" description="Termenii și condițiile de comandă, livrare, plată și retur pentru tablourile canvas BlueHand Canvas." path="/termeni-si-conditii" />
    <PageHero title="Termeni și Condiții" subtitle="Vă rugăm să citiți cu atenție acești termeni și condiții înainte de a plasa o comandă" />
    <div className="max-w-[1800px] mx-auto px-4 sm:px-5 py-8 md:py-12">
      <div className="max-w-4xl mx-auto bg-white rounded-3xl border border-gray-100 p-6 sm:p-10 md:p-14">
        <LegalContent type="terms" />
      </div>
    </div>
  </div>
);
