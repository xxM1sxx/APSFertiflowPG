import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import AuthLayout from '../components/AuthLayout';
import { signUp } from '../lib/supabase';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    // Validate required fields
    if (!name.trim()) {
      setError('Nama lengkap harus diisi');
      setLoading(false);
      return;
    }

    if (!phone.trim()) {
      setError('Nomor telepon harus diisi');
      setLoading(false);
      return;
    }

    // Validate phone number format (Indonesian)
    const phoneRegex = /^(\+62|62|0)8[1-9][0-9]{6,9}$/;
    if (!phoneRegex.test(phone)) {
      setError('Format nomor telepon tidak valid. Gunakan format: 08xxxxxxxxxx');
      setLoading(false);
      return;
    }

    // Validate password match
    if (password !== confirmPassword) {
      setError('Password tidak cocok');
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await signUp(email, password, {
        name,
        phone
      });
      
      if (error) {
        throw error;
      }

      setSuccess('Registrasi berhasil! Silakan login.');
      setTimeout(() => {
        navigate('/');
      }, 2000);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('confirmation email') || msg.toLowerCase().includes('sending confirmation')) {
        setError('Registrasi gagal karena Supabase masih mencoba kirim email konfirmasi. Aktifkan auto-confirm di Supabase Auth (GOTRUE_MAILER_AUTOCONFIRM=true) lalu restart service auth.');
      } else {
        setError(msg || 'Registrasi gagal. Silakan coba lagi.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout 
      title="Daftar ke SiLagung" 
      subtitle="Sistem Informasi Smart Farming"
    >
      <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
        {error && <div className="error-message text-sm sm:text-base">{error}</div>}
        {success && <div className="success-message text-sm sm:text-base">{success}</div>}
        
        <div className="form-group">
          <label htmlFor="name" className="form-label text-sm sm:text-base">Nama Lengkap</label>
          <input
            id="name"
            type="text"
            className="form-input text-sm sm:text-base px-3 sm:px-4 py-2 sm:py-3"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="Masukkan nama lengkap Anda"
          />
        </div>
        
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
          <label htmlFor="phone" className="form-label text-sm sm:text-base">Nomor Telepon</label>
          <input
            id="phone"
            type="tel"
            className="form-input text-sm sm:text-base px-3 sm:px-4 py-2 sm:py-3"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            placeholder="08xxxxxxxxxx"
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
            minLength={6}
            placeholder="Minimal 6 karakter"
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="confirmPassword" className="form-label text-sm sm:text-base">Konfirmasi Password</label>
          <input
            id="confirmPassword"
            type="password"
            className="form-input text-sm sm:text-base px-3 sm:px-4 py-2 sm:py-3"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={6}
            placeholder="Ulangi password Anda"
          />
        </div>
        
        <button 
          type="submit" 
          className="auth-button text-sm sm:text-base px-4 sm:px-6 py-2 sm:py-3 w-full"
          disabled={loading}
        >
          {loading ? 'Memproses...' : 'Daftar'}
        </button>
      </form>
      
      <div className="auth-footer mt-6 sm:mt-8">
        <p className="text-sm sm:text-base">
          Sudah punya akun?{' '}
          <button 
            type="button"
            onClick={() => navigate('/')}
            className="auth-link text-sm sm:text-base font-medium"
          >
            Login
          </button>
        </p>
      </div>
    </AuthLayout>
  );
}
