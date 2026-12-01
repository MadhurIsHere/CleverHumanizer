import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('demo@cleverhumanizer.ai');
  const [password, setPassword] = useState('DemoPass123!');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate('/history');
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ch-container--narrow" style={{ padding: '48px 20px 72px', maxWidth: 500 }}>
      <div className="ch-card" style={{ padding: '36px 34px', borderRadius: 'var(--radius-lg)' }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <span className="ch-eyebrow">CLEVER AI HUMANIZER</span>
          <h1 style={{ margin: '4px 0 8px', fontSize: 30, fontWeight: 800 }}>Sign in</h1>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--muted)' }}>
            Sign in to sync your rewrite history, detector reports, and custom embed widgets.
          </p>
        </div>

        <div className="ch-alert ch-alert--success" style={{ marginBottom: 18, fontSize: 13 }}>
          Pre-filled demo account: <strong>demo@cleverhumanizer.ai</strong> / <code>DemoPass123!</code>
        </div>

        {error && (
          <div className="ch-alert ch-alert--error" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Email</label>
            <input
              type="email"
              className="ch-input"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Password</label>
            <input
              type="password"
              className="ch-input"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="ch-btn ch-btn--primary" style={{ marginTop: 6, width: '100%' }} disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--line)', textAlign: 'center', fontSize: 14.5, color: 'var(--muted)' }}>
          Don&apos;t have an account?{' '}
          <Link to="/register" style={{ color: 'var(--green-deep)', fontWeight: 700, textDecoration: 'underline' }}>
            Sign up
          </Link>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [marketing, setMarketing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register(email, password, confirm, marketing);
      navigate('/history');
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ch-container--narrow" style={{ padding: '48px 20px 72px', maxWidth: 500 }}>
      <div className="ch-card" style={{ padding: '36px 34px', borderRadius: 'var(--radius-lg)' }}>
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
          <span className="ch-eyebrow">CLEVER AI HUMANIZER</span>
          <h1 style={{ margin: '4px 0 8px', fontSize: 30, fontWeight: 800 }}>Create account</h1>
          <p style={{ margin: 0, fontSize: 15, color: 'var(--muted)' }}>
            Save unlimited job history across Humanizer, Detector, Paraphraser, Grammar, and Image forensics.
          </p>
        </div>

        {error && (
          <div className="ch-alert ch-alert--error" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Email</label>
            <input type="email" className="ch-input" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Password</label>
            <input type="password" className="ch-input" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Confirm Password</label>
            <input type="password" className="ch-input" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
            <span>Email me product news and release notes.</span>
          </label>
          <button type="submit" className="ch-btn ch-btn--primary" style={{ marginTop: 6, width: '100%' }} disabled={loading}>
            {loading ? 'Creating account…' : 'Sign up'}
          </button>
        </form>

        <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--line)', textAlign: 'center', fontSize: 14.5, color: 'var(--muted)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--green-deep)', fontWeight: 700, textDecoration: 'underline' }}>
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
};

