import React from 'react';
import { PageHero } from '../components/PageHero';
import { LegalContent } from '../components/LegalContent';
import { Seo } from '../components/Seo';

export const GDPRPage: React.FC = () => (
  <div className="min-h-screen bg-[#FAFAF8]">
    <Seo title="Politica de Confidențialitate" description="Cum colectăm, folosim și protejăm datele tale personale la comenzile de tablouri canvas BlueHand Canvas (GDPR)." path="/gdpr" />
    <PageHero title="Politica de Confidențialitate GDPR" subtitle="Aflați cum protejăm și gestionăm datele dumneavoastră personale" />
    <div className="max-w-[1800px] mx-auto px-4 sm:px-5 py-8 md:py-12">
      <div className="max-w-4xl mx-auto bg-white rounded-3xl border border-gray-100 p-6 sm:p-10 md:p-14">
        <LegalContent type="gdpr" />
      </div>
    </div>
  </div>
);
