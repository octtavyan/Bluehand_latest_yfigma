import React, { useState, useEffect } from 'react';
import { Save, FileText, Shield, RotateCcw, Eye, Pencil, Loader2 } from 'lucide-react';
import { toast } from 'sonner@2.0.3';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { serverFetch } from '../../lib/serverApi';
import { LegalBody, LEGAL_KEYS, fetchLegalText, LegalType } from '../../components/LegalContent';

const TABS: { id: LegalType; label: string; icon: typeof FileText; href: string }[] = [
  { id: 'terms', label: 'Termeni și Condiții', icon: FileText, href: '/termeni-si-conditii' },
  { id: 'gdpr', label: 'GDPR', icon: Shield, href: '/gdpr' },
];

export const AdminLegalPagesPage: React.FC = () => {
  const [active, setActive] = useState<LegalType>('terms');
  const [texts, setTexts] = useState<Record<LegalType, string>>({ terms: '', gdpr: '' });
  const [saved, setSaved] = useState<Record<LegalType, string>>({ terms: '', gdpr: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [terms, gdpr] = await Promise.all([fetchLegalText('terms'), fetchLegalText('gdpr')]);
      if (!alive) return;
      const next = { terms: terms || LEGAL_KEYS.terms.fallback, gdpr: gdpr || LEGAL_KEYS.gdpr.fallback };
      setTexts(next);
      setSaved(next);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const tab = TABS.find((t) => t.id === active)!;
  const dirty = texts[active] !== saved[active];

  const save = async () => {
    if (!texts[active].trim()) return toast.error('Conținutul este gol. Folosește "Resetează" pentru textul implicit.');
    setSaving(true);
    try {
      const res = await serverFetch(`/kv/set?key=${LEGAL_KEYS[active].key}`, {
        method: 'POST',
        body: JSON.stringify({ value: texts[active] }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setSaved((s) => ({ ...s, [active]: texts[active] }));
      toast.success('Salvat. Pagina publică este actualizată.');
    } catch (e) {
      console.error('Error saving legal page', e);
      toast.error('Eroare la salvare. Conținutul tău a rămas în editor.');
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!confirm('Revii la textul implicit? Textul salvat va fi șters.')) return;
    try {
      const res = await serverFetch(`/kv/delete?key=${LEGAL_KEYS[active].key}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(String(res.status));
      const fallback = LEGAL_KEYS[active].fallback;
      setTexts((t) => ({ ...t, [active]: fallback }));
      setSaved((s) => ({ ...s, [active]: fallback }));
      toast.success('Text implicit restaurat.');
    } catch (e) {
      console.error('Error resetting legal page', e);
      toast.error('Eroare la resetare.');
    }
  };

  return (
    <AdminLayout>
      <div className="mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl text-gray-900 mb-2">Pagini Juridice</h1>
        <p className="text-sm sm:text-base text-gray-600">Lipește textul paginii și salvează. Apare automat pe site.</p>
      </div>

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 mb-6">
        <nav className="flex border-b border-gray-200">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => { setActive(id); setPreview(false); }}
              className={`flex items-center space-x-2 px-6 py-4 border-b-2 -mb-px transition-colors ${
                active === id ? 'border-[#6994FF] text-[#6994FF]' : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 sm:p-6">
          {loading ? (
            <div className="flex items-center justify-center py-24 text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin mr-2" /> Se încarcă...
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg text-gray-900">{tab.label}</h2>
                <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm">
                  <button onClick={() => setPreview(false)} className={`px-3 py-1.5 flex items-center gap-1.5 ${!preview ? 'bg-[#6994FF] text-white' : 'text-gray-700'}`}>
                    <Pencil className="w-4 h-4" /> Text
                  </button>
                  <button onClick={() => setPreview(true)} className={`px-3 py-1.5 flex items-center gap-1.5 ${preview ? 'bg-[#6994FF] text-white' : 'text-gray-700'}`}>
                    <Eye className="w-4 h-4" /> Previzualizare
                  </button>
                </div>
              </div>

              {preview ? (
                <div className="min-h-[300px] max-h-[65vh] overflow-y-auto border border-gray-200 rounded-lg p-6 sm:p-8">
                  <LegalBody text={texts[active]} />
                </div>
              ) : (
                <>
                  <textarea
                    value={texts[active]}
                    onChange={(e) => setTexts((t) => ({ ...t, [active]: e.target.value }))}
                    rows={24}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6994FF] text-sm leading-relaxed"
                    placeholder="Lipește aici textul paginii..."
                  />
                  <p className="text-xs text-gray-500 mt-2">
                    Rând gol = paragraf nou. Rândurile care încep cu „1. Titlu” sau sunt scrise cu MAJUSCULE devin titluri, iar cele care încep cu „-” devin listă. Dacă lipești HTML, este afișat ca atare.
                  </p>
                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 mt-6">
                <a href={tab.href} target="_blank" rel="noopener noreferrer" className="text-sm text-[#4F8EF7] hover:underline">
                  Deschide pagina publică
                </a>
                <div className="flex items-center gap-3">
                  <button onClick={reset} className="flex items-center space-x-2 px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 transition-colors">
                    <RotateCcw className="w-4 h-4" />
                    <span>Resetează la implicit</span>
                  </button>
                  <button
                    onClick={save}
                    disabled={saving || !dirty}
                    className="flex items-center space-x-2 px-6 py-3 bg-[#6994FF] text-white rounded-lg hover:bg-[#5078E6] transition-colors disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                    <span>{dirty ? 'Salvează' : 'Salvat'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </AdminLayout>
  );
};
