import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/auth';

export default function LoginPage() {
  const nav = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState('thuky@meetingos.local');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await login(email, password);
      nav('/', { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ maxWidth: 420, margin: '64px auto', padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>DUT - QLDA 23.15 - Group 12</h2>
      <p style={{ marginTop: 0, color: '#555' }}>Đăng nhập</p>
      <form onSubmit={onSubmit}>
        <label style={{ display: 'block', marginBottom: 8 }}>
          Email
          <input value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%', padding: 10 }} />
        </label>
        <label style={{ display: 'block', marginBottom: 8 }}>
          Mật khẩu
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={{ width: '100%', padding: 10 }}
          />
        </label>
        {error && <div style={{ margin: '8px 0', color: '#b00020' }}>{error}</div>}
        <button disabled={loading} style={{ width: '100%', padding: 10 }}>
          {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>
      </form>
      <div style={{ marginTop: 12, fontSize: 12, color: '#666' }}>
        Tài khoản mặc định: <code>admin@meetingos.local</code>, <code>thuky@meetingos.local</code>,{' '}
        <code>lanhdao@meetingos.local</code>… mật khẩu <code>Admin@123</code>
      </div>
    </div>
  );
}

