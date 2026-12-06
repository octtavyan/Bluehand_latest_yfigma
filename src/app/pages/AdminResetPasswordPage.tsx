import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Lock, CheckCircle, AlertCircle, ArrowLeft } from 'lucide-react';
import { serverFetch } from '../lib/serverApi';
import { logoImage } from '../../assets/figma/inlineLogos';

export const AdminResetPasswordPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError('Parola trebuie să aibă minim 8 caractere.');
    if (password !== confirm) return setError('Parolele nu coincid.');
    setLoading(true);
    try {
      const res = await serverFetch('/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setDone(true);
      else if (data.error === 'too_many_attempts') setError('Prea multe încercări. Încearcă mai târziu.');
      else setError('Link-ul este invalid sau a expirat. Solicită unul nou.');
    } catch {
      setError('Parola nu a putut fi schimbată. Încearcă din nou.');
    } finally {
      setLoading(false);
    }
  };

  const field = (label: string, value: string, set: (v: string) => void) => (
    <div>
      <label className="block text-sm text-gray-700 mb-2">{label}</label>
      <div className="relative">
        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <input
          type="password"
          value={value}
          onChange={(e) => set(e.target.value)}
          className="w-full pl-12 pr-4 py-3 border-2 border-gray-300 rounded-lg focus:border-[#86C2FF] focus:outline-none"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#86C2FF] to-[#6BADEF] flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="bg-white rounded-2xl shadow-2xl p-8">
          <div className="text-center mb-8">
            <Link to="/" className="flex items-center justify-center mx-auto mb-4">
              <img src={logoImage} alt="Bluehand Logo" className="h-16 w-auto object-contain" />
            </Link>
            <h2 className="text-2xl text-gray-900 mb-2">Parolă nouă</h2>
          </div>

          {done ? (
            <div className="text-center space-y-4">
              <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
              <p className="text-gray-800">Parola a fost schimbată.</p>
              <Link to="/admin/login" className="inline-block px-6 py-3 bg-[#86C2FF] text-white rounded-lg hover:bg-[#6BADEF]">
                Autentificare
              </Link>
            </div>
          ) : !token ? (
            <div className="text-center space-y-4">
              <p className="text-gray-700">Link invalid.</p>
              <Link to="/admin/forgot-password" className="text-[#4F8EF7] hover:underline">Solicită un link nou</Link>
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
                {field('Parolă nouă', password, setPassword)}
                {field('Confirmă parola', confirm, setConfirm)}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-6 py-3 bg-[#86C2FF] text-white rounded-lg hover:bg-[#6BADEF] transition-colors shadow-lg disabled:opacity-60"
                >
                  {loading ? 'Se salvează...' : 'Schimbă parola'}
                </button>
              </form>
            </>
          )}

          {!done && (
            <Link to="/admin/login" className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-600 hover:text-gray-900">
              <ArrowLeft className="w-4 h-4" /> Înapoi la autentificare
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};
