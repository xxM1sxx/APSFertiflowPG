import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import AuthLayout from '../components/AuthLayout';
import { signIn } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const { data, error } = await signIn(email, password);
      
      if (error) {
        throw error;
      }

      if (data.session) {
        navigate('/dashboard');
      }
    } catch (err: any) {
      setError(err.message || 'Login gagal. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout 
      title="Login ke SiLagung" 
      subtitle="Sistem Informasi Smart Farming"
    >
      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
        {error && <div className="error-message text-sm sm:text-base">{error}</div>}
        
        <div className="form-group">
          <label htmlFor="email" className="form-label text-sm sm:text-base">Email</label>
          <input
            id="email"
            type="email"
            className="form-input text-sm sm:text-base px-3 sm:px-4 py-2 sm:py-3"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="Masukkan email Anda"
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="password" className="form-label text-sm sm:text-base">Password</label>
          <input
            id="password"
            type="password"
            className="form-input text-sm sm:text-base px-3 sm:px-4 py-2 sm:py-3"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="Masukkan password Anda"
          />
        </div>
        
        <button 
          type="submit" 
          className={`auth-button text-sm sm:text-base px-4 sm:px-6 py-2 sm:py-3 ${loading ? 'loading' : ''}`}
          disabled={loading}
        >
          {loading ? 'Memproses...' : 'Login'}
        </button>
      </form>
      
      <div className="auth-footer mt-6 sm:mt-8">
        <p className="text-sm sm:text-base">
          Belum punya akun?{' '}
          <button 
            type="button"
            onClick={() => navigate('/register')}
            className="auth-link text-sm sm:text-base font-medium"
          >
            Daftar
          </button>
        </p>
      </div>
    </AuthLayout>
  );
}