import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  FileUp,
  Sparkles,
  Trash2,
  Check,
  Wand2,
  ShieldCheck,
  Zap,
  Save,
} from 'lucide-react';
import {
  apiFetch,
  computeWordDiff,
  countWords,
  decodeToolHandoff,
  pollJob,
} from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { ResultActionsBar } from '../components/ResultActionsBar';

const SAMPLE_AI_TEXT =
  'In today’s rapidly evolving digital landscape, artificial intelligence has become an indispensable tool for businesses of all sizes. It is important to note that companies leveraging these technologies often experience significant improvements in operational efficiency. Moreover, the implementation of automated solutions allows organizations to streamline their workflows and reduce unnecessary costs. However, it is crucial to remember that technology alone cannot guarantee success. Ultimately, businesses must foster a culture of innovation, ensuring that employees are properly trained and motivated to truly embrace the transformative potential of these powerful digital tools.';

export const HomePage: React.FC = () => {
  const { remainingWords, setRemainingWords } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [inputText, setInputText] = useState('');
  const [style, setStyle] = useState<'casual' | 'deep' | 'academic'>('casual');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [variants, setVariants] = useState<string[]>([]);
  const [scoreStats, setScoreStats] = useState<{ before?: number; after?: number; burstiness?: number } | null>(null);
  const [activeVariant, setActiveVariant] = useState(0);
  const [editedOutput, setEditedOutput] = useState('');
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [guestTextId, setGuestTextId] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const handed = decodeToolHandoff(window.location.hash);
    if (handed) {
      setInputText(handed);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  useEffect(() => {
    if (!loading) return;
    setProgress(8);
    const id = setInterval(() => {
      setProgress((p) => (p < 92 ? Math.min(92, p + Math.max(2, (92 - p) * 0.14)) : p));
    }, 180);
    return () => clearInterval(id);
  }, [loading]);

  const wordCount = countWords(inputText);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ text: string }>('/parse-document', {
        method: 'POST',
        body: fd,
      });
      setInputText(res.text || '');
    } catch (err: any) {
      setError(err.message || 'Could not read uploaded document.');
    } finally {
      e.target.value = '';
    }
  };

  const handleHumanize = async () => {
    setError(null);
    if (wordCount < 30) {
      setError('Please enter at least 30 words to humanize.');
      return;
    }
    if (wordCount > 10000) {
      setError('Please keep requests under 10,000 words.');
      return;
    }

    setLoading(true);
    setSavedNotice(false);
    try {
      const queued = await apiFetch<{ job_id: string }>('/rewrite', {
        method: 'POST',
        body: JSON.stringify({
          text: inputText,
          html: `<p>${inputText}</p>`,
          style,
          type_generation: 'humanize',
        }),
      });

      const done = await pollJob<{
        data: {
          text: string;
          text2?: string;
          guest_text_id?: number;
          ai_score_before?: number;
          ai_score_after?: number;
          burstiness_stddev?: number;
        };
        remaining_words?: number;
      }>(`/humanize-jobs/${queued.job_id}`, { maxWaitMs: 120000 });

      const list = [done.data.text, done.data.text2].filter((x): x is string => Boolean(x && x.trim()));
      setProgress(100);
      setVariants(list);
      setScoreStats({
        before: done.data.ai_score_before,
        after: done.data.ai_score_after,
        burstiness: done.data.burstiness_stddev,
      });
      setActiveVariant(0);
      setEditedOutput(list[0] || '');
      setGuestTextId(done.data.guest_text_id ?? null);
      if (typeof done.remaining_words === 'number') {
        setRemainingWords(done.remaining_words);
      }
    } catch (err: any) {
      setError(err.message || 'Humanization failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!guestTextId) return;
    setSavingEdit(true);
    try {
      await apiFetch('/save-rewritten-html', {
        method: 'POST',
        body: JSON.stringify({ text_id: guestTextId, rewritten_html: `<p>${editedOutput}</p>` }),
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSavingEdit(false);
    }
  };

  const activeText = editMode ? editedOutput : variants[activeVariant] ?? '';
  const diffTokens = !editMode && highlightDiff && activeText ? computeWordDiff(inputText, activeText) : null;

  return (
    <div className="ch-container" style={{ paddingBottom: 40 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <Sparkles size={13} />
          <span>100% Free · 50,000 Words Included</span>
        </span>
        <h1 className="ch-h1">
          Turn AI Text into Natural, <mark className="ch-mark">Human</mark> Writing
        </h1>
        <p className="ch-hero-sub">
          Rewrite robotic AI drafts into clean, authentic prose with varied sentence rhythm, multi-variant choices, and instant AI score verification.
        </p>
      </section>

      <section className="ch-workbench">
        <div className="ch-workbench-bar">
          <div className="ch-tabs" role="tablist" aria-label="Humanizer Style">
            <button
              type="button"
              className={`ch-tab ${style === 'casual' ? 'active' : ''}`}
              onClick={() => setStyle('casual')}
            >
              Normal
            </button>
            <button
              type="button"
              className={`ch-tab ${style === 'deep' ? 'active' : ''}`}
              onClick={() => setStyle('deep')}
            >
              Deep Anti-Detect
            </button>
            <button
              type="button"
              className={`ch-tab ${style === 'academic' ? 'active' : ''}`}
              onClick={() => setStyle('academic')}
            >
              Clear &amp; Structured
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ch-btn ch-btn--sm"
              onClick={() => {
                setInputText(SAMPLE_AI_TEXT);
                setError(null);
              }}
            >
              <Wand2 size={14} />
              <span>Try a sample</span>
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx,.txt,.md"
              hidden
              onChange={handleUpload}
            />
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
              placeholder="Paste your AI-generated text here (minimum 30 words)..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
            />

            <div className="ch-pane-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="ch-btn ch-btn--sm ch-btn--ghost"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) setInputText(clip);
                    } catch {
                      // clipboard restricted
                    }
                  }}
                >
                  <ClipboardPaste size={14} />
                  <span>Paste</span>
                </button>
                {inputText && (
                  <button
                    type="button"
                    className="ch-btn ch-btn--sm ch-btn--ghost"
                    onClick={() => {
                      setInputText('');
                      setVariants([]);
                      setError(null);
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="ch-mono-meta" style={{ color: wordCount > 0 && wordCount < 30 ? 'var(--warn)' : undefined }}>
                  {wordCount.toLocaleString()} / 10,000 words
                </span>
                <button
                  type="button"
                  className="ch-btn ch-btn--primary"
                  onClick={handleHumanize}
                  disabled={loading || wordCount === 0}
                >
                  {loading ? 'Humanizing…' : 'Humanize AI'}
                </button>
              </div>
            </div>
          </div>

          <div className="ch-pane" style={{ background: 'var(--surface2)' }}>
            {variants.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                <div className="ch-tabs">
                  {variants.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      className={`ch-tab ${activeVariant === i && !editMode ? 'active' : ''}`}
                      onClick={() => {
                        setActiveVariant(i);
                        setEditedOutput(variants[i]);
                        setEditMode(false);
                      }}
                    >
                      Variant {i + 1}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {typeof scoreStats?.before === 'number' && typeof scoreStats?.after === 'number' && (
                    <span className="ch-chip" style={{ background: 'var(--green-tint)', color: 'var(--green-deep)', borderColor: 'var(--green)' }}>
                      AI Signals: {scoreStats.before}% → {scoreStats.after}%
                    </span>
                  )}
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={highlightDiff}
                      onChange={(e) => setHighlightDiff(e.target.checked)}
                    />
                    <span>Highlight changes</span>
                  </label>
                  <button
                    type="button"
                    className={`ch-btn ch-btn--sm ${editMode ? 'ch-btn--primary' : ''}`}
                    onClick={() => setEditMode((v) => !v)}
                  >
                    {editMode ? 'Done editing' : 'Edit text'}
                  </button>
                  {editMode && guestTextId && (
                    <button type="button" className="ch-btn ch-btn--sm" onClick={handleSaveEdit} disabled={savingEdit}>
                      {savedNotice ? <Check size={14} color="var(--green)" /> : <Save size={14} />}
                      <span>{savedNotice ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {loading ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12, padding: 24 }}>
                <div className="ch-progress-track">
                  <div className="ch-progress-fill" style={{ width: `${Math.round(progress)}%` }} />
                </div>
                <p className="ch-mono-meta" style={{ textAlign: 'center', margin: 0 }}>
                  Rewriting sentences for natural cadence… ({Math.round(progress)}%)
                </p>
              </div>
            ) : editMode ? (
              <textarea
                className="ch-textarea"
                value={editedOutput}
                onChange={(e) => setEditedOutput(e.target.value)}
              />
            ) : diffTokens ? (
              <div className="ch-output-box">
                {diffTokens.map((seg, i) =>
                  seg.type === 'ins' ? (
                    <span key={i} className="ch-diff-ins">
                      {seg.text}
                    </span>
                  ) : (
                    <React.Fragment key={i}>{seg.text}</React.Fragment>
                  )
                )}
              </div>
            ) : activeText ? (
              <div className="ch-output-box">{activeText}</div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
                <div>
                  <Sparkles size={26} style={{ opacity: 0.45, marginBottom: 8 }} />
                  <p style={{ margin: 0, fontSize: 14.5 }}>
                    Your humanized text will appear here with highlighted improvements and alternate variants.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="ch-alert ch-alert--error" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}

            <div className="ch-pane-footer">
              <span className="ch-mono-meta">
                {activeText ? `${countWords(activeText)} words` : `Quota left: ${remainingWords.toLocaleString()} words`}
              </span>
              {activeText && (
                <ResultActionsBar
                  tool="humanize"
                  inputText={inputText}
                  outputText={activeText}
                  guestTextId={guestTextId}
                  handoffTarget={{ path: '/ai-detector', label: 'Check AI Score' }}
                />
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="ch-section">
        <h2 className="ch-section-title">How Clever AI Humanizer Works</h2>
        <div className="ch-grid-3">
          <div className="ch-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Wand2 size={20} color="var(--green)" />
              <h3 style={{ margin: 0, fontSize: 17 }}>1. Varied Rhythm &amp; Cadence</h3>
            </div>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--muted)' }}>
              Eliminates repetitive transitional formulas and robotic sentence uniformity while keeping your facts intact.
            </p>
          </div>
          <div className="ch-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <ShieldCheck size={20} color="var(--green)" />
              <h3 style={{ margin: 0, fontSize: 17 }}>2. Transparent Word Diffs</h3>
            </div>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--muted)' }}>
              Toggle green inline diffs, compare two distinct rewrites, edit directly, and verify against our AI Detector in one click.
            </p>
          </div>
          <div className="ch-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <Zap size={20} color="var(--green)" />
              <h3 style={{ margin: 0, fontSize: 17 }}>3. Async Queue &amp; History</h3>
            </div>
            <p style={{ margin: 0, fontSize: 14.5, color: 'var(--muted)' }}>
              Backed by our Express job queue and Prisma SQLite history so your drafts, edits, and 24-hour share links stay organized.
            </p>
          </div>
        </div>
      </section>

      <section className="ch-section ch-container--narrow">
        <h2 className="ch-section-title">Frequently Asked Questions</h2>
        {[
          {
            q: 'Does it preserve my original meaning and factual details?',
            a: 'Yes. Both our LLM-backed and local algorithmic passes rewrite sentence structure, transitions, and vocabulary without fabricating extra claims.',
          },
          {
            q: 'What is the difference between Normal and Clear & Structured?',
            a: 'Normal favors natural conversational cadence and organic contractions, whereas Clear & Structured preserves formal clarity suitable for reports and essays.',
          },
          {
            q: 'How do I check the humanized output for AI signals?',
            a: 'Click “Check AI Score” right below the output pane to pass the exact text to the AI Detector via #tool-handoff without re-pasting.',
          },
        ].map((item, idx) => (
          <div
            key={idx}
            className="ch-card"
            style={{ marginBottom: 10, padding: '14px 18px', cursor: 'pointer' }}
            onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 15.5 }}>
              <span>{item.q}</span>
              <span>{openFaq === idx ? '−' : '+'}</span>
            </div>
            {openFaq === idx && (
              <p style={{ margin: '10px 0 0', fontSize: 14.5, color: 'var(--muted)' }}>{item.a}</p>
            )}
          </div>
        ))}
      </section>
    </div>
  );
};

