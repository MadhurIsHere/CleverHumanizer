import React, { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { countWords } from '../lib/api';

export const EmbedWidgetPage: React.FC = () => {
  const { widgetId } = useParams<{ widgetId: string }>();
  const [searchParams] = useSearchParams();
  const initialTheme = searchParams.get('theme') === 'dark' ? 'dark' : 'light';

  const cardRef = useRef<HTMLDivElement>(null);
  const channelRef = useRef<string | null>(null);
  const parentOriginRef = useRef<string | null>(null);

  const [tool, setTool] = useState<'humanize' | 'detect'>('humanize');
  const [token, setToken] = useState<string | null>(null);
  const [showCredit, setShowCredit] = useState(true);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [output, setOutput] = useState('');
  const [detectScore, setDetectScore] = useState<{ ai_score: number; verdict: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const sendResize = () => {
    if (!cardRef.current || !parentOriginRef.current || !channelRef.current) return;
    const h = Math.round(cardRef.current.getBoundingClientRect().height * 100) / 100;
    window.parent.postMessage(
      { type: 'clever:resize', channel: channelRef.current, height: h },
      parentOriginRef.current
    );
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', initialTheme);
  }, [initialTheme]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'clever:init' && typeof event.data.channel === 'string') {
        parentOriginRef.current = event.origin;
        channelRef.current = event.data.channel;
        sendResize();
      }
    };
    window.addEventListener('message', onMessage);
    const ro = cardRef.current ? new ResizeObserver(sendResize) : null;
    if (cardRef.current && ro) ro.observe(cardRef.current);
    return () => {
      window.removeEventListener('message', onMessage);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function boot() {
      setConnecting(true);
      setErrorMsg('');
      try {
        const res = await fetch('/v1/widget/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ widget_id: widgetId, origin: window.location.origin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || 'Widget unavailable');
        if (!active) return;
        setToken(data.token);
        setTool(data.tool === 'detect' ? 'detect' : 'humanize');
        setShowCredit(data.show_credit !== false);
      } catch (err: any) {
        if (active) setErrorMsg(err.message || 'Unable to connect widget session.');
      } finally {
        if (active) setConnecting(false);
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, [widgetId]);

  useEffect(() => {
    sendResize();
  }, [output, detectScore, errorMsg, privacyOpen]);

  const wordCount = countWords(text);

  const handleSubmit = async () => {
    if (!token) return;
    setErrorMsg('');
    setStatusMsg('Queued…');
    const minW = tool === 'detect' ? 80 : 30;
    if (wordCount < minW) {
      setStatusMsg('');
      setErrorMsg(`Please enter ${minW}–5,000 words.`);
      return;
    }

    setLoading(true);
    try {
      const startRes = await fetch(`/v1/${tool}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text, style: 'normal', credit: 'visible' }),
      });
      const started = await startRes.json();
      if (!startRes.ok) throw new Error(started?.error?.message || 'Submission failed');

      setStatusMsg(tool === 'detect' ? 'Scoring sentences…' : 'Humanizing text…');
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 450));
        const pollRes = await fetch(`/v1/jobs/${started.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const pollData = await pollRes.json();
        if (pollData.status === 'succeeded') {
          if (tool === 'detect') {
            setDetectScore({ ai_score: pollData.result.ai_score, verdict: pollData.result.verdict });
            setOutput(`Detected ${pollData.result.ai_score}% AI signals across ${pollData.result.sentence_count} sentences.`);
          } else {
            setOutput(pollData.result.text || '');
          }
          setStatusMsg('');
          return;
        }
        if (pollData.status === 'failed' || pollData.status === 'cancelled') {
          throw new Error('Processing failed.');
        }
      }
      throw new Error('Timed out');
    } catch (err: any) {
      setStatusMsg('');
      setErrorMsg(err.message || 'Widget error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: 8, background: 'transparent' }}>
      <div
        ref={cardRef}
        className="ch-card"
        style={{ padding: 18, borderRadius: 18, boxShadow: 'var(--shadow)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="ch-logo-mark" style={{ width: 24, height: 24, fontSize: 12 }}>
              C
            </span>
            <strong style={{ fontSize: 16 }}>
              Clever <mark className="ch-mark">{tool === 'detect' ? 'AI Detector' : 'Humanizer'}</mark>
            </strong>
          </div>
          <span className="ch-badge-new">FREE</span>
        </div>

        <label className="ch-mono-meta" style={{ display: 'block', marginBottom: 6 }}>
          YOUR TEXT ({tool === 'detect' ? 'MIN 80' : 'MIN 30'} WORDS)
        </label>
        <textarea
          className="ch-input"
          style={{ minHeight: 130, resize: 'vertical', marginBottom: 8 }}
          placeholder="Paste your text here…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <span className="ch-mono-meta">{wordCount} words</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {text && (
              <button type="button" className="ch-btn ch-btn--sm" onClick={() => { setText(''); setOutput(''); setDetectScore(null); }}>
                Clear
              </button>
            )}
            <button
              type="button"
              className="ch-btn ch-btn--sm ch-btn--primary"
              disabled={connecting || loading || !token}
              onClick={handleSubmit}
            >
              {connecting ? 'Loading…' : loading ? 'Processing…' : tool === 'detect' ? 'Detect AI' : 'Humanize'}
            </button>
          </div>
        </div>

        {statusMsg && <p className="ch-mono-meta">{statusMsg}</p>}
        {errorMsg && <div className="ch-alert ch-alert--error" style={{ marginBottom: 10 }}>{errorMsg}</div>}

        {(output || detectScore) && (
          <div style={{ paddingTop: 12, borderTop: '1px solid var(--line)', marginTop: 8 }}>
            {detectScore && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong>AI Probability:</strong>
                <span className="ch-chip">{detectScore.ai_score}% ({detectScore.verdict})</span>
              </div>
            )}
            <p style={{ margin: '0 0 10px', fontSize: 14.5, lineHeight: 1.6 }}>{output}</p>
            <button
              type="button"
              className="ch-btn ch-btn--sm"
              onClick={async () => {
                await navigator.clipboard.writeText(output);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? 'Copied!' : 'Copy text'}
            </button>
          </div>
        )}

        <div
          style={{
            marginTop: 14,
            paddingTop: 10,
            borderTop: '1px solid var(--line)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 12,
            color: 'var(--muted)',
          }}
        >
          {showCredit ? (
            <span>
              Powered by <a href="/" target="_top" style={{ fontWeight: 700, textDecoration: 'underline' }}>Clever AI</a>
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer', fontSize: 12 }}
            onClick={() => setPrivacyOpen((v) => !v)}
          >
            Text privacy {privacyOpen ? '▲' : '▼'}
          </button>
        </div>
        {privacyOpen && (
          <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--muted)' }}>
            Texts processed via this embed run through the isolated widget session API and postMessage container.
          </p>
        )}
      </div>
    </div>
  );
};

