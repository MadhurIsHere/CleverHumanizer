import React, { useEffect, useState } from 'react';
import { History, Trash2, ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, encodeToolHandoff } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

interface HistoryItem {
  id: string;
  kind: string;
  style: string;
  status: string;
  wordCount: number;
  previewInput: string;
  previewOutput: string;
  createdAt: string;
}

export const HistoryPage: React.FC = () => {
  const { authenticated, user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: HistoryItem[] }>('/api/history');
      setItems(res.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [authenticated]);

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/history/${id}`, { method: 'DELETE' });
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const targetRouteForKind = (kind: string) => {
    if (kind === 'ai-detector') return '/ai-detector';
    if (kind === 'paraphraser') return '/paraphrase-tool';
    if (kind === 'grammar') return '/grammar-checker';
    if (kind === 'ai-image-detector') return '/ai-image-detector';
    return '/';
  };

  return (
    <div className="ch-container" style={{ paddingBottom: 48 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <History size={13} />
          <span>{authenticated ? `Signed in as ${user?.email}` : 'Guest Session History'}</span>
        </span>
        <h1 className="ch-h1">
          Saved Writing &amp; <mark className="ch-mark">Detection</mark> History
        </h1>
        {!authenticated && (
          <p className="ch-hero-sub">
            You are viewing jobs from your active browser session.{' '}
            <Link to="/login" style={{ color: 'var(--green-deep)', fontWeight: 700, textDecoration: 'underline' }}>
              Sign in
            </Link>{' '}
            to view account history (try <code>demo@cleverhumanizer.ai</code>).
          </p>
        )}
      </section>

      {loading ? (
        <div className="ch-card" style={{ textAlign: 'center', padding: 36 }}>
          Loading saved jobs…
        </div>
      ) : items.length === 0 ? (
        <div className="ch-card" style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ margin: '0 0 14px', color: 'var(--muted)' }}>
            No completed jobs in this scope yet. Run a Humanizer, Detector, Paraphraser, Grammar, or Image check!
          </p>
          <Link to="/" className="ch-btn ch-btn--primary">
            Open AI Humanizer
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {items.map((item) => (
            <div key={item.id} className="ch-card" style={{ padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="ch-badge-new">{item.kind}</span>
                  <span className="ch-chip">{item.style}</span>
                  <span className="ch-mono-meta">{new Date(item.createdAt).toLocaleString()}</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {item.kind !== 'ai-image-detector' && (
                    <button
                      type="button"
                      className="ch-btn ch-btn--sm"
                      onClick={() => navigate(`${targetRouteForKind(item.kind)}${encodeToolHandoff(item.previewInput)}`)}
                    >
                      <span>Re-open</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                  <button type="button" className="ch-icon-btn" style={{ width: 32, height: 32 }} onClick={() => handleDelete(item.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div className="ch-grid-2" style={{ gap: 12 }}>
                <div style={{ background: 'var(--bg)', padding: 10, borderRadius: 10, fontSize: 13.5 }}>
                  <div className="ch-mono-meta" style={{ marginBottom: 4 }}>INPUT</div>
                  {item.previewInput}
                </div>
                <div style={{ background: 'var(--surface2)', padding: 10, borderRadius: 10, fontSize: 13.5, border: '1px solid var(--line)' }}>
                  <div className="ch-mono-meta" style={{ marginBottom: 4 }}>OUTPUT</div>
                  {item.previewOutput || 'Completed'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

