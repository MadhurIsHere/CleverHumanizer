import React, { useEffect, useRef, useState } from 'react';
import { Code2, Copy, Check, Plus, Trash2, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/AuthContext';

interface WidgetRecord {
  id: string;
  publicId: string;
  name: string;
  tool: 'humanize' | 'detect';
  themeDefault: string;
  usageCount: number;
  userId?: string | null;
}

const SHOWCASE_DETECTOR_ID = '26906f8d9c0446e492aa39626cceff26';
const SHOWCASE_HUMANIZER_ID = 'ee6c9758164d412aaa4c58c9c67b68c6';

export const ApiAndWidgetsPage: React.FC = () => {
  const { authenticated } = useAuth();
  const [widgetTheme, setWidgetTheme] = useState<'light' | 'dark'>('light');
  const [heights, setHeights] = useState<Record<string, number>>({ det: 360, hum: 360 });
  const detFrameRef = useRef<HTMLIFrameElement>(null);
  const humFrameRef = useRef<HTMLIFrameElement>(null);

  const [widgets, setWidgets] = useState<WidgetRecord[]>([]);
  const [newName, setNewName] = useState('');
  const [newTool, setNewTool] = useState<'humanize' | 'detect'>('humanize');
  const [creating, setCreating] = useState(false);

  const [waitEmail, setWaitEmail] = useState('');
  const [waitCase, setWaitCase] = useState('');
  const [waitMsg, setWaitMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadWidgets = async () => {
    try {
      const res = await apiFetch<{ widgets: WidgetRecord[] }>('/api/widgets');
      setWidgets(res.widgets || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadWidgets();
  }, [authenticated]);

  // Listen to clever:resize postMessages from our embedded iframes
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'clever:resize' && typeof event.data.height === 'number') {
        if (event.data.channel === 'showcase-det') {
          setHeights((h) => ({ ...h, det: Math.max(290, event.data.height + 16) }));
        } else if (event.data.channel === 'showcase-hum') {
          setHeights((h) => ({ ...h, hum: Math.max(290, event.data.height + 16) }));
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const initFrameHandshake = (frame: HTMLIFrameElement | null, channel: string) => {
    frame?.contentWindow?.postMessage(
      { type: 'clever:init', channel, scheme: widgetTheme },
      window.location.origin
    );
  };

  const handleCreateWidget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await apiFetch('/api/widgets', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), tool: newTool, themeDefault: widgetTheme }),
      });
      setNewName('');
      await loadWidgets();
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteWidget = async (id: string) => {
    await apiFetch(`/api/widgets/${id}`, { method: 'DELETE' });
    await loadWidgets();
  };

  const handleWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waitEmail.trim()) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/waitlist', {
        method: 'POST',
        body: JSON.stringify({ email: waitEmail.trim(), use_case: waitCase }),
      });
      setWaitMsg(res.message);
      setWaitEmail('');
      setWaitCase('');
    } catch (err: any) {
      setWaitMsg(err.message || 'Unable to join waitlist.');
    }
  };

  const embedSnippet = (pubId: string) =>
    `<iframe src="${window.location.origin}/embed/${pubId}?theme=${widgetTheme}" style="width:100%;min-height:360px;border:0;border-radius:18px" allow="clipboard-write"></iframe>`;

  return (
    <div className="ch-container" style={{ paddingBottom: 48 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <Code2 size={13} />
          <span>REST API &amp; Embeddable Widgets</span>
        </span>
        <h1 className="ch-h1">
          Clever <mark className="ch-mark">API &amp; Widgets</mark> for Your Website
        </h1>
        <p className="ch-hero-sub">
          Embed live Humanizer and AI Detector cards on your own site via isolated iframe + postMessage auto-resize or integrate our async JSON job API.
        </p>
      </section>

      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
        <div className="ch-tabs">
          <button
            type="button"
            className={`ch-tab ${widgetTheme === 'light' ? 'active' : ''}`}
            onClick={() => setWidgetTheme('light')}
          >
            Light Widget Theme
          </button>
          <button
            type="button"
            className={`ch-tab ${widgetTheme === 'dark' ? 'active' : ''}`}
            onClick={() => setWidgetTheme('dark')}
          >
            Dark Widget Theme
          </button>
        </div>
      </div>

      <div className="ch-grid-2" style={{ marginBottom: 36 }}>
        <div className="ch-card" style={{ padding: 14 }}>
          <div className="ch-mono-meta" style={{ marginBottom: 8 }}>LIVE EMBED #1 · AI DETECTOR</div>
          <iframe
            ref={detFrameRef}
            src={`/embed/${SHOWCASE_DETECTOR_ID}?theme=${widgetTheme}`}
            title="Live AI Detector Widget"
            onLoad={() => initFrameHandshake(detFrameRef.current, 'showcase-det')}
            style={{ width: '100%', height: heights.det, border: 0, transition: 'height 0.2s ease' }}
          />
        </div>

        <div className="ch-card" style={{ padding: 14 }}>
          <div className="ch-mono-meta" style={{ marginBottom: 8 }}>LIVE EMBED #2 · AI HUMANIZER</div>
          <iframe
            ref={humFrameRef}
            src={`/embed/${SHOWCASE_HUMANIZER_ID}?theme=${widgetTheme}`}
            title="Live AI Humanizer Widget"
            onLoad={() => initFrameHandshake(humFrameRef.current, 'showcase-hum')}
            style={{ width: '100%', height: heights.hum, border: 0, transition: 'height 0.2s ease' }}
          />
        </div>
      </div>

      <div className="ch-grid-2" style={{ marginBottom: 36 }}>
        <div className="ch-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Layers size={18} color="var(--green)" />
            <h2 style={{ margin: 0, fontSize: 19 }}>Your Embed Widgets</h2>
          </div>

          {authenticated ? (
            <form onSubmit={handleCreateWidget} style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="ch-input"
                style={{ flex: 1, minWidth: 160 }}
                placeholder="Widget name (e.g., Blog Detector)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <select
                className="ch-input"
                style={{ width: 130 }}
                value={newTool}
                onChange={(e) => setNewTool(e.target.value as 'humanize' | 'detect')}
              >
                <option value="humanize">Humanizer</option>
                <option value="detect">AI Detector</option>
              </select>
              <button type="submit" className="ch-btn ch-btn--primary" disabled={creating}>
                <Plus size={14} />
                <span>Create</span>
              </button>
            </form>
          ) : (
            <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 14 }}>
              <Link to="/login" style={{ color: 'var(--green-deep)', fontWeight: 700, textDecoration: 'underline' }}>
                Sign in
              </Link>{' '}
              to create and manage custom widget keys. Showing showcase embed snippets below:
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {widgets.map((w) => (
              <div key={w.id} style={{ padding: 12, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--surface2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div>
                    <strong style={{ fontSize: 14.5 }}>{w.name}</strong>
                    <span className="ch-chip" style={{ marginLeft: 8, fontSize: 11 }}>{w.tool}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="ch-btn ch-btn--sm"
                      onClick={async () => {
                        await navigator.clipboard.writeText(embedSnippet(w.publicId));
                        setCopiedId(w.publicId);
                        setTimeout(() => setCopiedId(null), 1600);
                      }}
                    >
                      {copiedId === w.publicId ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === w.publicId ? 'Copied!' : 'Copy HTML'}</span>
                    </button>
                    {authenticated && w.publicId !== SHOWCASE_DETECTOR_ID && w.publicId !== SHOWCASE_HUMANIZER_ID && (
                      <button type="button" className="ch-icon-btn" style={{ width: 30, height: 30 }} onClick={() => handleDeleteWidget(w.id)}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
                <pre style={{ margin: 0, fontSize: 11.5, overflowX: 'auto', fontFamily: 'var(--font-mono)', color: 'var(--muted)' }}>
                  {embedSnippet(w.publicId)}
                </pre>
              </div>
            ))}
          </div>
        </div>

        <div className="ch-card">
          <h2 style={{ margin: '0 0 10px', fontSize: 19 }}>Async REST API Architecture</h2>
          <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 12px' }}>
            Every core pipeline uses HTTP <code>202</code> queued job creation followed by UUID polling:
          </p>
          <pre
            style={{
              background: 'var(--bg)',
              padding: 12,
              borderRadius: 12,
              border: '1px solid var(--line)',
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              overflowX: 'auto',
              margin: '0 0 16px',
            }}
          >{`POST /rewrite            -> 202 { job_id }
GET  /humanize-jobs/:id  -> 200 { status, data }

POST /ai-detector/jobs   -> 202 { job_id }
GET  /ai-detector/jobs/:id

POST /v1/widget/sessions -> 200 { token }
POST /v1/{humanize|detect} (Bearer token)`}</pre>

          <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Join Developer API Waitlist</h3>
          <form onSubmit={handleWaitlist} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input
              type="email"
              className="ch-input"
              placeholder="developer@company.com"
              value={waitEmail}
              onChange={(e) => setWaitEmail(e.target.value)}
            />
            <input
              type="text"
              className="ch-input"
              placeholder="Use case (e.g., CMS detector plugin)"
              value={waitCase}
              onChange={(e) => setWaitCase(e.target.value)}
            />
            <button type="submit" className="ch-btn ch-btn--primary">
              Request API Access
            </button>
            {waitMsg && <div className="ch-alert ch-alert--success">{waitMsg}</div>}
          </form>
        </div>
      </div>
    </div>
  );
};

