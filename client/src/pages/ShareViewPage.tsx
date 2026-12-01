import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiFetch } from '../lib/api';

export const ShareViewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<{ tool: string; input_text: string; output_text: string; expires_at: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch(`/share/${id}`)
      .then(setData)
      .catch((err: any) => setError(err.message || 'Share link expired or not found.'));
  }, [id]);

  return (
    <div className="ch-container--narrow" style={{ padding: '44px 20px' }}>
      <div className="ch-card">
        {error ? (
          <div style={{ textAlign: 'center' }}>
            <h2>Link Unavailable</h2>
            <p style={{ color: 'var(--muted)' }}>{error}</p>
            <Link to="/" className="ch-btn ch-btn--primary">Back to AI Humanizer</Link>
          </div>
        ) : !data ? (
          <p>Loading shared result…</p>
        ) : (
          <div>
            <span className="ch-eyebrow">24-HOUR SHARED RESULT · {data.tool.toUpperCase()}</span>
            <p className="ch-mono-meta">Expires: {new Date(data.expires_at).toLocaleString()}</p>
            <h3>Output</h3>
            <div style={{ background: 'var(--surface2)', padding: 14, borderRadius: 12, border: '1px solid var(--line)', whiteSpace: 'pre-wrap' }}>
              {data.output_text}
            </div>
            <h3>Original Input</h3>
            <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 12, whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>
              {data.input_text}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

