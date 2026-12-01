import React, { useEffect, useState } from 'react';
import { Check, CheckCheck, Copy, SpellCheck, Wand2, RefreshCw } from 'lucide-react';
import { apiFetch, countWords, decodeToolHandoff, pollJob } from '../lib/api';

const SAMPLE_GRAMMAR_TEXT =
  'Yesterday me and my freind goes to the new coffee shop on main street. The barista, who were very nice, recommended a latte, but, I didn’t liked it. Their was too much sugar in it, and the music were really loud. We decided to leave and than go home.';

interface GrammarIssue {
  start: number;
  end: number;
  fix: string;
  category: 'grammar' | 'spelling' | 'punctuation' | 'capitalization' | 'clarity' | 'style';
  severity: 'error' | 'warn' | 'suggest';
  explanation: string;
}

interface GrammarResult {
  text: string;
  language: string;
  goal: string;
  tone: string;
  issues: GrammarIssue[];
  scores: {
    style: number;
    clarity: number;
    grammar: number;
    writing: number;
    readability: number;
  };
  statistics: {
    words: number;
    sentences: number;
    long_sentences: number;
    average_sentence_words: number;
    issues: Record<string, number>;
  };
}

export const GrammarCheckerPage: React.FC = () => {
  const [text, setText] = useState('');
  const [goal, setGoal] = useState<'general' | 'academic' | 'business' | 'professional' | 'casual' | 'creative'>('general');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GrammarResult | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [rewritingMode, setRewritingMode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handed = decodeToolHandoff(window.location.hash);
    if (handed) {
      setText(handed);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const wordCount = countWords(text);

  const handleCheck = async () => {
    setError(null);
    if (wordCount < 10) {
      setError('Please enter at least 10 words to check grammar.');
      return;
    }
    if (wordCount > 10000) {
      setError('Please keep requests under 10,000 words.');
      return;
    }
    setLoading(true);
    try {
      const queued = await apiFetch<{ job_id: string }>('/rewrite', {
        method: 'POST',
        body: JSON.stringify({
          text,
          html: `<p>${text}</p>`,
          style: 'casual',
          type_generation: 'grammar',
          is_grammar: true,
          grammar_goal: goal,
        }),
      });
      const done = await pollJob<{ data: GrammarResult }>(`/humanize-jobs/${queued.job_id}`);
      setResult(done.data);
      setCategoryFilter('all');
    } catch (err: any) {
      setError(err.message || 'Grammar check failed.');
    } finally {
      setLoading(false);
    }
  };

  const applyOneIssue = (idx: number) => {
    if (!result) return;
    const iss = result.issues[idx];
    const nextText = text.slice(0, iss.start) + iss.fix + text.slice(iss.end);
    const delta = iss.fix.length - (iss.end - iss.start);
    const nextIssues = result.issues
      .filter((_, i) => i !== idx)
      .map((other) =>
        other.start >= iss.end
          ? { ...other, start: other.start + delta, end: other.end + delta }
          : other
      );
    setText(nextText);
    setResult({ ...result, issues: nextIssues });
  };

  const acceptAll = () => {
    if (!result) return;
    setText(result.text);
    setResult({ ...result, issues: [], scores: { ...result.scores, grammar: 98, writing: 96 } });
  };

  const handleSentenceRewrite = async (mode: string) => {
    const firstSent = text.split(/(?<=[.!?])\s+/)[0] || text;
    if (!firstSent.trim()) return;
    setRewritingMode(mode);
    try {
      const res = await apiFetch<{ text: string }>('/api/grammar/rewrite', {
        method: 'POST',
        body: JSON.stringify({ sentence: firstSent, mode, goal }),
      });
      if (res.text) {
        setText(text.replace(firstSent, res.text));
      }
    } finally {
      setRewritingMode(null);
    }
  };

  const filteredIssues =
    result?.issues.filter((i) => categoryFilter === 'all' || i.category === categoryFilter) || [];

  return (
    <div className="ch-container" style={{ paddingBottom: 44 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <SpellCheck size={13} />
          <span>4+1 Quality Scoring · Instant Issue Fixes</span>
        </span>
        <h1 className="ch-h1">
          Free AI <mark className="ch-mark">Grammar Checker</mark> &amp; Writing Polish
        </h1>
        <p className="ch-hero-sub">
          Fix grammar, spelling, punctuation, capitalization, and clarity with explanations and one-click sentence rewrites.
        </p>
      </section>

      <section className="ch-workbench">
        <div className="ch-workbench-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ fontSize: 13.5, fontWeight: 700 }}>Goal:</label>
            <div className="ch-tabs">
              {(['general', 'academic', 'business', 'professional', 'casual', 'creative'] as const).map((g) => (
                <button key={g} type="button" className={`ch-tab ${goal === g ? 'active' : ''}`} onClick={() => setGoal(g)}>
                  {g[0].toUpperCase() + g.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="ch-btn ch-btn--sm"
            onClick={() => {
              setText(SAMPLE_GRAMMAR_TEXT);
              setError(null);
            }}
          >
            <Wand2 size={14} />
            <span>Try sample with errors</span>
          </button>
        </div>

        <div className="ch-split-grid">
          <div className="ch-pane ch-pane--left">
            <textarea
              className="ch-textarea"
              placeholder="Write or paste at least 10 words to check grammar and style..."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {error && (
              <div className="ch-alert ch-alert--error" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
            <div className="ch-pane-footer">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="ch-mono-meta" style={{ alignSelf: 'center' }}>Rewrite 1st sentence:</span>
                {['improve', 'simplify', 'shorten', 'formal', 'natural'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className="ch-btn ch-btn--sm"
                    disabled={!text.trim() || Boolean(rewritingMode)}
                    onClick={() => handleSentenceRewrite(mode)}
                  >
                    {rewritingMode === mode ? <RefreshCw size={12} /> : null}
                    <span>{mode}</span>
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="ch-mono-meta">{wordCount.toLocaleString()} / 10,000 words</span>
                <button type="button" className="ch-btn ch-btn--primary" onClick={handleCheck} disabled={loading || wordCount === 0}>
                  {loading ? 'Checking…' : 'Check Grammar'}
                </button>
              </div>
            </div>
          </div>

          <div className="ch-pane" style={{ background: 'var(--surface2)' }}>
            {result ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
                <div className="ch-card" style={{ padding: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div>
                      <span className="ch-mono-meta">OVERALL WRITING SCORE</span>
                      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green)' }}>
                        {result.scores.writing} / 100
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {result.issues.length > 0 && (
                        <button type="button" className="ch-btn ch-btn--sm ch-btn--primary" onClick={acceptAll}>
                          <CheckCheck size={14} />
                          <span>Accept All ({result.issues.length})</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ch-btn ch-btn--sm"
                        onClick={async () => {
                          await navigator.clipboard.writeText(result.text);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1800);
                        }}
                      >
                        {copied ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copied ? 'Copied' : 'Copy fixed'}</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                    {(['grammar', 'clarity', 'style', 'readability'] as const).map((k) => (
                      <div key={k} style={{ fontSize: 12.5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{k}</span>
                          <span className="ch-mono-meta">{result.scores[k]}%</span>
                        </div>
                        <div className="ch-progress-track" style={{ height: 6 }}>
                          <div className="ch-progress-fill" style={{ width: `${result.scores[k]}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="ch-tabs">
                  {(['all', 'grammar', 'spelling', 'punctuation', 'capitalization', 'style', 'clarity'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`ch-tab ${categoryFilter === cat ? 'active' : ''}`}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {cat[0].toUpperCase() + cat.slice(1)} (
                      {cat === 'all' ? result.issues.length : result.issues.filter((i) => i.category === cat).length})
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 270, overflowY: 'auto' }}>
                  {filteredIssues.length === 0 ? (
                    <div className="ch-alert ch-alert--success">
                      No open issues in this category — your text looks clean!
                    </div>
                  ) : (
                    filteredIssues.map((iss, idx) => {
                      const originalIdx = result.issues.indexOf(iss);
                      const fragment = text.slice(iss.start, iss.end);
                      return (
                        <div key={`${iss.start}-${idx}`} className="ch-card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                              <span className="ch-chip" style={{ fontSize: 11, textTransform: 'uppercase' }}>
                                {iss.category}
                              </span>
                              <span style={{ textDecoration: 'line-through', color: 'var(--danger)', fontSize: 13.5 }}>
                                {fragment}
                              </span>
                              <span>→</span>
                              <strong style={{ color: 'var(--green-deep)', fontSize: 14 }}>
                                {iss.fix || '(remove)'}
                              </strong>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{iss.explanation}</div>
                          </div>
                          <button type="button" className="ch-btn ch-btn--sm ch-btn--primary" onClick={() => applyOneIssue(originalIdx)}>
                            Accept
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                Click “Check Grammar” to inspect errors, scores, and 1-click fixes.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

