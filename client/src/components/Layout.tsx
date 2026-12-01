import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  History,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { apiFetch } from '../lib/api';

const WHATS_NEW_ITEMS = [
  {
    date: 'Release 1.4',
    title: 'AI Image Detector with 5-Check Forensics',
    body: 'Upload or paste photos to check C2PA Content Credentials, camera EXIF vs generator metadata, invisible watermarks, and statistical pixel signals — plus PDF forensic reports.',
  },
  {
    date: 'Release 1.3',
    title: '23 Paraphrase Styles + Interactive Synonym Popovers',
    body: 'Click any altered word in Paraphraser output to swap contextual alternatives live, freeze up to 50 terms, or regenerate individual sentences.',
  },
  {
    date: 'Release 1.2',
    title: 'Embeddable Widgets & Hybrid AI Backend',
    body: 'Drop live Humanizer and AI Detector iframes onto any page via postMessage auto-resize, powered by SQLite job history and pluggable Gemini/OpenAI or local fallback.',
  },
];

export const Layout: React.FC = () => {
  const { user, authenticated, logout, remainingWords } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('ds-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [toolsOpen, setToolsOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [whatsNewSeen, setWhatsNewSeen] = useState(() => localStorage.getItem('popup_seen_1') === '1');
  const [cookieDismissed, setCookieDismissed] = useState(() => localStorage.getItem('cookies-banner') === '1');
  const [nlEmail, setNlEmail] = useState('');
  const [nlStatus, setNlStatus] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ds-theme', theme);
  }, [theme]);

  useEffect(() => {
    setToolsOpen(false);
  }, [location.pathname]);

  const openWhatsNew = () => {
    setWhatsNewOpen(true);
    setWhatsNewSeen(true);
    localStorage.setItem('popup_seen_1', '1');
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlEmail.trim()) return;
    try {
      const res = await apiFetch<{ message: string }>('/subscribe', {
        method: 'POST',
        body: JSON.stringify({ email: nlEmail.trim() }),
      });
      setNlStatus(res.message);
      setNlEmail('');
    } catch (err: any) {
      setNlStatus(err.message || 'Unable to subscribe.');
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="ch-header">
        <div className="ch-header-inner">
          <Link to="/" className="ch-logo">
            <span className="ch-logo-mark">C</span>
            <span>Clever AI Humanizer</span>
          </Link>

          <nav className="ch-nav" aria-label="Main Navigation">
            <NavLink to="/" end className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              AI Humanizer
            </NavLink>
            <NavLink to="/ai-detector" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              AI Detector
            </NavLink>
            <NavLink to="/paraphrase-tool" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              Paraphraser
            </NavLink>
            <NavLink to="/grammar-checker" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              Grammar
            </NavLink>
            <NavLink to="/ai-image-detector" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              <span>Image AI</span>
              <span className="ch-badge-new">NEW</span>
            </NavLink>

            <div className="ch-dropdown-wrap">
              <button
                type="button"
                className={`ch-nav-link ${location.pathname.startsWith('/tools') ? 'active' : ''}`}
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
              >
                <span>Tools</span>
                <ChevronDown size={14} />
              </button>
              {toolsOpen && (
                <div className="ch-dropdown">
                  <Link className="ch-dropdown-item" to="/tools/pdf-tools">
                    <span>PDF Tools</span>
                    <span className="ch-badge-new">LIVE</span>
                  </Link>
                  <Link className="ch-dropdown-item" to="/tools/student-tools">
                    <span>Student Tools</span>
                    <span className="ch-mono-meta">APA/GPA</span>
                  </Link>
                  <Link className="ch-dropdown-item" to="/tools/image-resizer">
                    <span>Image Resizer & Compressor</span>
                  </Link>
                  <Link className="ch-dropdown-item" to="/tools/translate">
                    <span>Translator & Summarizer</span>
                  </Link>
                  <Link className="ch-dropdown-item" to="/tools">
                    <span>Browse All Free Tools →</span>
                  </Link>
                </div>
              )}
            </div>

            <NavLink to="/api" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              API
            </NavLink>
            <NavLink to="/history" className={({ isActive }) => `ch-nav-link ${isActive ? 'active' : ''}`}>
              <History size={14} />
              <span>History</span>
            </NavLink>
          </nav>

          <div className="ch-actions">
            <span className="ch-chip ch-mono-meta" title="Remaining word quota">
              {remainingWords.toLocaleString()}w
            </span>

            <button
              type="button"
              className="ch-icon-btn"
              onClick={openWhatsNew}
              title="What's new"
              aria-label="What's new"
            >
              <Bell size={16} />
              {!whatsNewSeen && (
                <span
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    width: 7,
                    height: 7,
                    borderRadius: 99,
                    background: 'var(--green)',
                  }}
                />
              )}
            </button>

            <button
              type="button"
              className="ch-icon-btn"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            {authenticated ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="ch-btn ch-btn--sm"
                  onClick={() => navigate('/history')}
                  title={user?.email}
                >
                  <User size={14} />
                  <span>{user?.name || user?.email?.split('@')[0]}</span>
                </button>
                <button
                  type="button"
                  className="ch-icon-btn"
                  onClick={logout}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Link to="/login" className="ch-btn ch-btn--sm">
                  Sign in
                </Link>
                <Link to="/register" className="ch-btn ch-btn--sm ch-btn--primary">
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main style={{ flex: 1 }}>
        <Outlet />
      </main>

      <footer className="ch-footer">
        <div className="ch-container">
          <div className="ch-footer-grid">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, marginBottom: 8 }}>
                <span className="ch-logo-mark" style={{ width: 28, height: 28, fontSize: 13 }}>
                  C
                </span>
                <span>Clever AI Humanizer</span>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 14, margin: '0 0 12px', maxWidth: 300 }}>
                Naturalize AI drafts, detect synthetic text & imagery, paraphrase in 23 styles, and fix grammar seamlessly.
              </p>
              <form onSubmit={handleSubscribe} style={{ display: 'flex', gap: 8, maxWidth: 330 }}>
                <input
                  type="email"
                  className="ch-input"
                  style={{ padding: '8px 12px', fontSize: 13.5 }}
                  placeholder="Updates email..."
                  value={nlEmail}
                  onChange={(e) => setNlEmail(e.target.value)}
                />
                <button type="submit" className="ch-btn ch-btn--sm ch-btn--primary">
                  Subscribe
                </button>
              </form>
              {nlStatus && (
                <p style={{ fontSize: 12.5, color: 'var(--green-deep)', marginTop: 6 }}>{nlStatus}</p>
              )}
            </div>

            <div>
              <h4>Writing Suite</h4>
              <ul>
                <li><Link to="/">AI Humanizer</Link></li>
                <li><Link to="/ai-detector">AI Text Detector</Link></li>
                <li><Link to="/paraphrase-tool">Paraphrasing Tool</Link></li>
                <li><Link to="/grammar-checker">Grammar Checker</Link></li>
                <li><Link to="/ai-image-detector">AI Image Detector</Link></li>
              </ul>
            </div>

            <div>
              <h4>Free Utilities</h4>
              <ul>
                <li><Link to="/tools">All Free Tools</Link></li>
                <li><Link to="/tools/pdf-tools">PDF Merge & Split</Link></li>
                <li><Link to="/tools/image-resizer">Image Resizer</Link></li>
                <li><Link to="/tools/citation-generator">Citation Generator</Link></li>
                <li><Link to="/tools/translate">Translator</Link></li>
              </ul>
            </div>

            <div>
              <h4>Platform</h4>
              <ul>
                <li><Link to="/api">API & Embed Widgets</Link></li>
                <li><Link to="/history">Saved History</Link></li>
                <li><Link to="/login">Sign in</Link></li>
                <li><Link to="/register">Create Account</Link></li>
              </ul>
            </div>
          </div>

          <div
            style={{
              marginTop: 28,
              paddingTop: 18,
              borderTop: '1px solid var(--line)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              fontSize: 13,
              color: 'var(--muted)',
            }}
          >
            <span>Clever AI Suite · Full-Stack React + Express + Prisma SQLite</span>
            <span>No fixed paywall · Hybrid LLM + Algorithmic Fallback</span>
          </div>
        </div>
      </footer>

      {whatsNewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 16,
          }}
          onClick={() => setWhatsNewOpen(false)}
        >
          <div className="ch-card" style={{ maxWidth: 480, width: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 18 }}>
                <Sparkles size={18} color="var(--green)" />
                <span>What&apos;s New</span>
              </div>
              <button type="button" className="ch-icon-btn" onClick={() => setWhatsNewOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {WHATS_NEW_ITEMS.map((item) => (
                <div key={item.date} style={{ paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
                  <span className="ch-mono-meta" style={{ color: 'var(--green-deep)' }}>
                    {item.date}
                  </span>
                  <h4 style={{ margin: '4px 0 4px', fontSize: 15 }}>{item.title}</h4>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!cookieDismissed && (
        <div
          style={{
            position: 'fixed',
            bottom: 16,
            right: 16,
            zIndex: 50,
            maxWidth: 360,
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 14,
            boxShadow: 'var(--shadow-pop)',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            fontSize: 13,
          }}
        >
          <span>🍪 Local session cookies store your writing preferences and quota.</span>
          <button
            type="button"
            className="ch-btn ch-btn--sm ch-btn--primary"
            onClick={() => {
              localStorage.setItem('cookies-banner', '1');
              setCookieDismissed(true);
            }}
          >
            OK, got it!
          </button>
        </div>
      )}
    </div>
  );
};
