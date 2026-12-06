import React, { useState } from 'react';
import { Link } from 'react-router';
import { Mail, CheckCircle, AlertCircle, ArrowLeft } from 'lucide-react';
import { serverFetch } from '../lib/serverApi';
import { logoImage } from '../../assets/figma/inlineLogos';

export const AdminForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await serverFetch('/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!res.ok) throw new Error('failed');
      setSent(true);
    } catch {
      setError('Cererea nu a putut fi trimisă. Încearcă din nou.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#86C2FF] to-[#6BADEF] flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <div className="text-center mb-8">
            <Link to="/" className="flex items-center justify-center mx-auto mb-4">
              <img src={logoImage} alt="Bluehand Logo" className="h-16 w-auto object-contain" />
            </Link>
            <h2 className="text-2xl text-gray-900 mb-2">Resetare parolă</h2>
            <p className="text-gray-600 text-sm">Introdu adresa de email a contului</p>
          </div>

          {sent ? (
            <div className="text-center space-y-4">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
              <p className="text-gray-800">Link-ul de resetare a fost trimis.</p>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start space-x-3">
                  <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <p className="text-red-800 text-sm">{error}</p>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-6">
                <div>
                  <label className="block text-sm text-gray-700 mb-2">Adresă de email</label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-12 pr-4 py-3 border-2 border-gray-300 rounded-lg focus:border-[#86C2FF] focus:outline-none"
                      placeholder="email@exemplu.ro"
                      required
                      autoFocus
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-6 py-3 bg-[#86C2FF] text-white rounded-lg hover:bg-[#6BADEF] transition-colors shadow-lg disabled:opacity-60"
                >
                  {loading ? 'Se trimite...' : 'Trimite'}
                </button>
              </form>
            </>
          )}

          <Link to="/admin/login" className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-600 hover:text-gray-900">
            <ArrowLeft className="w-4 h-4" /> Înapoi la autentificare
          </Link>
        </div>
      </div>
    </div>
  );
};
