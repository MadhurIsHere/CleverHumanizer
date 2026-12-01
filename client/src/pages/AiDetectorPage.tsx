import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, FileUp, ScanSearch, Trash2, Wand2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, countWords, decodeToolHandoff, encodeToolHandoff, pollJob } from '../lib/api';
import { DetectorGauge, getScoreBand } from '../components/DetectorGauge';

const SAMPLE_DETECTOR_TEXT =
  'In today’s rapidly evolving digital landscape, artificial intelligence has become an indispensable tool for businesses of all sizes. It is important to note that companies leveraging these technologies often experience significant improvements in operational efficiency. Moreover, the implementation of automated solutions allows organizations to streamline their workflows and reduce unnecessary costs. However, it is crucial to remember that technology alone cannot guarantee success. Ultimately, businesses must foster a culture of innovation, ensuring that employees are properly trained and motivated to truly embrace the transformative potential of these powerful digital tools.';

interface SentenceDetail {
  index: number;
  start: number;
  end: number;
  text: string;
  color: 'green' | 'yellow' | 'orange' | 'red';
  verdict: string;
  ai_score: number;
  word_count: number;
  reasons: string[];
}

interface DetectorResult {
  ai_score: number;
  ai_probability_percent: number;
  human_probability_percent: number;
  verdict: string;
  word_count: number;
  sentence_count: number;
  processing_ms: number;
  explanation: { signals: string[] };
  sentence_details: SentenceDetail[];
}

export const AiDetectorPage: React.FC = () => {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DetectorResult | null>(null);
  const [selectedSent, setSelectedSent] = useState<SentenceDetail | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    const handed = decodeToolHandoff(window.location.hash);
    if (handed) {
      setText(handed);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const wordCount = countWords(text);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ text: string }>('/parse-document', { method: 'POST', body: fd });
      setText(res.text || '');
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Could not extract document text.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDetect = async () => {
    setError(null);
    if (wordCount < 30) {
      setError('Minimum 30 words required for reliable sentence-by-sentence AI detection.');
      return;
    }
    if (wordCount > 10000) {
      setError('Maximum 10,000 words allowed per scan.');
      return;
    }

    cancelRef.current = false;
    setLoading(true);
    try {
      const queued = await apiFetch<{ job_id: string }>('/ai-detector/jobs', {
        method: 'POST',
        body: JSON.stringify({ text, type_generation: 'detector' }),
      });
      setActiveJobId(queued.job_id);
      const done = await pollJob<{ result: DetectorResult }>(`/ai-detector/jobs/${queued.job_id}`, {
        shouldStop: () => cancelRef.current,
      });
      setResult(done.result);
      setSelectedSent(done.result.sentence_details?.[0] || null);
    } catch (err: any) {
      if (err.message !== 'Cancelled') {
        setError(err.message || 'AI detection failed.');
      }
    } finally {
      setLoading(false);
      setActiveJobId(null);
    }
  };

  const handleCancel = async () => {
    cancelRef.current = true;
    if (activeJobId) {
      try {
        await apiFetch(`/ai-detector/jobs/${activeJobId}/cancel`, { method: 'POST', body: '{}' });
      } catch {
        // ignore
      }
    }
    setLoading(false);
    setActiveJobId(null);
  };

  const copyReport = async () => {
    if (!result) return;
    const report = [
      'Clever AI Detector Report',
      `AI Score: ${result.ai_score}% AI / ${result.human_probability_percent}% Human (${result.verdict.toUpperCase()})`,
      `Words: ${result.word_count} · Sentences: ${result.sentence_count}`,
      '',
      'Detected Signals:',
      ...result.explanation.signals.map((s) => `- ${s}`),
    ].join('\n');
    await navigator.clipboard.writeText(report);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1800);
  };

  return (
    <div className="ch-container" style={{ paddingBottom: 44 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <ScanSearch size={13} />
          <span>Sentence-Level Stylometric &amp; LLM Inspection</span>
        </span>
        <h1 className="ch-h1">
          Free <mark className="ch-mark">AI Content Detector</mark> with Sentence Highlights
        </h1>
        <p className="ch-hero-sub">
          Inspect bursts, phrasing clichés, and uniform cadence up to 10,000 words — color-coded from green human to red AI.
        </p>
      </section>

      <section className="ch-workbench">
        <div className="ch-workbench-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="ch-mono-meta">Min 30 words (80+ recommended) · Max 10,000 words</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="ch-btn ch-btn--sm"
              onClick={() => {
                setText(SAMPLE_DETECTOR_TEXT);
                setError(null);
              }}
            >
              <Wand2 size={14} />
              <span>Try AI Sample</span>
            </button>
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt,.md" hidden onChange={handleUpload} />
            <button type="button" className="ch-btn ch-btn--sm" onClick={() => fileRef.current?.click()}>
              <FileUp size={14} />
              <span>Upload doc</span>
            </button>
          </div>
        </div>

        <div className="ch-split-grid">
          <div className="ch-pane ch-pane--left">
            <textarea
              className="ch-textarea"
              placeholder="Paste text to check for AI signals (at least 30 words; 80+ recommended)..."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {error && (
              <div className="ch-alert ch-alert--error" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
            <div className="ch-pane-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {text && (
                  <button
                    type="button"
                    className="ch-btn ch-btn--sm ch-btn--ghost"
                    onClick={() => {
                      setText('');
                      setResult(null);
                      setError(null);
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Clear</span>
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="ch-mono-meta" style={{ color: wordCount > 0 && wordCount < 30 ? 'var(--warn)' : undefined }}>
                  {wordCount.toLocaleString()} / 10,000 words
                </span>
                {loading ? (
                  <button type="button" className="ch-btn" onClick={handleCancel}>
                    <X size={14} />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button type="button" className="ch-btn ch-btn--primary" onClick={handleDetect} disabled={wordCount === 0}>
                    Detect AI
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="ch-pane" style={{ background: 'var(--surface2)' }}>
            {result ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
                <div
                  className="ch-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 16,
                    padding: 16,
                  }}
                >
                  <DetectorGauge score={result.ai_score} />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontSize: 19, fontWeight: 800, marginBottom: 4 }}>
                      {result.ai_score >= 80
                        ? 'AI-Generated Signals Strong'
                        : result.ai_score >= 60
                        ? 'Likely AI-Generated'
                        : result.ai_score >= 40
                        ? 'Mixed AI & Human Writing'
                        : 'Likely Human-Written'}
                    </div>
                    <p className="ch-mono-meta" style={{ margin: '0 0 10px' }}>
                      {result.ai_probability_percent}% AI · {result.human_probability_percent}% Human · {result.sentence_count} sentences ({result.processing_ms}ms)
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {result.explanation.signals.slice(0, 4).map((sig, idx) => (
                        <span key={idx} className="ch-chip" style={{ fontSize: 12 }}>
                          {sig}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="ch-mono-meta" style={{ marginBottom: 6 }}>
                    SENTENCE BREAKDOWN (CLICK A SENTENCE TO INSPECT REASONS)
                  </div>
                  <div style={{ lineHeight: 1.75, fontSize: 15 }}>
                    {result.sentence_details.map((s) => {
                      const band = getScoreBand(s.ai_score);
                      const isSel = selectedSent?.index === s.index;
                      return (
                        <span
                          key={s.index}
                          onClick={() => setSelectedSent(s)}
                          className={`bg-band-${band}`}
                          style={{
                            padding: '2px 5px',
                            marginRight: 5,
                            borderRadius: 5,
                            cursor: 'pointer',
                            borderBottom: isSel ? '2px solid var(--ink)' : '1px solid transparent',
                          }}
                          title={`${s.ai_score}% AI score`}
                        >
                          {s.text}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {selectedSent && (
                  <div className="ch-card" style={{ padding: 14, background: 'var(--surface)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>Sentence #{selectedSent.index + 1}</strong>
                      <span className={`ch-chip band-${getScoreBand(selectedSent.ai_score)}`}>
                        {selectedSent.ai_score}% AI
                      </span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--muted)' }}>
                      {selectedSent.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="ch-pane-footer" style={{ marginTop: 'auto' }}>
                  <button type="button" className="ch-btn ch-btn--sm" onClick={copyReport}>
                    {copiedReport ? <Check size={14} color="var(--green)" /> : <Copy size={14} />}
                    <span>{copiedReport ? 'Copied Report' : 'Copy Report'}</span>
                  </button>
                  <button
                    type="button"
                    className="ch-btn ch-btn--sm ch-btn--primary"
                    onClick={() => navigate(`/${encodeToolHandoff(text)}`)}
                  >
                    <span>Humanize This Text</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                <div>
                  <ScanSearch size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
                  <p style={{ margin: 0, fontSize: 14.5 }}>
                    Paste at least 80 words or click “Try AI Sample” to inspect overall probability and sentence-level reasoning.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

