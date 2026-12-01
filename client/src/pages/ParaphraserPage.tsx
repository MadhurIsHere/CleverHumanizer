import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Sparkles, Lock, Wand2, Trash2, Check, Copy } from 'lucide-react';
import { apiFetch, countWords, decodeToolHandoff, pollJob } from '../lib/api';

const PARAPHRASE_STYLES = [
  'standard', 'fluency', 'formal', 'simple', 'academic', 'creative', 'humanize', 'casual',
  'professional', 'shorten', 'expand', 'engaging', 'persuasive', 'friendly', 'confident',
  'vivid', 'high_school', 'middle_school', 'empathetic', 'diplomatic', 'lawyer', 'engineer', 'doctor',
];

const SAMPLE_PARAPHRASE =
  'In today’s rapidly evolving digital landscape, artificial intelligence plays a pivotal role in how organizations operate. It is important to note that using innovative technology can significantly enhance productivity and streamline workflows. Moreover, teams that embrace these tools can navigate complex challenges and deliver consistent value across the organization.';

interface TokenDiff {
  text: string;
  changed?: boolean;
  original?: string;
  alternatives?: string[];
}

interface ParaphraseSentence {
  original: string;
  paraphrase: string;
  tokens: TokenDiff[];
}

interface ParaphraseResult {
  text: string;
  language: string;
  style: string;
  paragraphs: ParaphraseSentence[][];
}

export const ParaphraserPage: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [style, setStyle] = useState('standard');
  const [strength, setStrength] = useState<'minimal' | 'medium' | 'strong' | 'complete'>('medium');
  const [length, setLength] = useState<'shorter' | 'same' | 'longer'>('same');
  const [freezeInput, setFreezeInput] = useState('');
  const [freezeWords, setFreezeWords] = useState<string[]>([]);
  const [instructions, setInstructions] = useState('');

  const [loading, setLoading] = useState(false);
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParaphraseResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Interactive popovers
  const [wordPopover, setWordPopover] = useState<{
    pIdx: number;
    sIdx: number;
    tIdx: number;
    word: string;
    alts: string[];
    loading: boolean;
  } | null>(null);

  const [sentVariants, setSentVariants] = useState<{
    pIdx: number;
    sIdx: number;
    items: Array<{ mode: string; text: string }>;
    loading: boolean;
  } | null>(null);

  useEffect(() => {
    const handed = decodeToolHandoff(window.location.hash);
    if (handed) {
      setInputText(handed);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const wordCount = countWords(inputText);

  const addFreezeWord = () => {
    const w = freezeInput.trim();
    if (!w || freezeWords.includes(w) || freezeWords.length >= 50) return;
    setFreezeWords((prev) => [...prev, w]);
    setFreezeInput('');
  };

  const handleParaphrase = async () => {
    setError(null);
    if (wordCount < 10) {
      setError('Please enter at least 10 words to paraphrase.');
      return;
    }
    if (wordCount > 10000) {
      setError('Please keep requests under 10,000 words.');
      return;
    }
    setLoading(true);
    setWordPopover(null);
    setSentVariants(null);
    try {
      const queued = await apiFetch<{ job_id: string }>('/rewrite', {
        method: 'POST',
        body: JSON.stringify({
          text: inputText,
          html: `<p>${inputText}</p>`,
          style,
          type_generation: 'paraphraser',
          is_paraphraser: true,
          paraphrase_strength: strength,
          paraphrase_length: length,
          paraphrase_freeze: freezeWords,
          paraphrase_instructions: instructions,
        }),
      });
      const done = await pollJob<{ data: ParaphraseResult }>(`/humanize-jobs/${queued.job_id}`);
      setResult(done.data);
    } catch (err: any) {
      setError(err.message || 'Paraphrasing failed.');
    } finally {
      setLoading(false);
    }
  };

  const openWordAlternatives = async (pIdx: number, sIdx: number, tIdx: number, tok: TokenDiff, sentenceText: string) => {
    setWordPopover({ pIdx, sIdx, tIdx, word: tok.text, alts: tok.alternatives || [], loading: true });
    try {
      const res = await apiFetch<{ alternatives: string[] }>('/api/paraphrase/word-alts', {
        method: 'POST',
        body: JSON.stringify({ word: tok.text, sentence: sentenceText }),
      });
      setWordPopover((prev) => (prev ? { ...prev, alts: res.alternatives, loading: false } : null));
    } catch {
      setWordPopover((prev) => (prev ? { ...prev, loading: false } : null));
    }
  };

  const applyWordSwap = (newWord: string) => {
    if (!result || !wordPopover) return;
    const { pIdx, sIdx, tIdx } = wordPopover;
    const next = structuredClone(result);
    const sent = next.paragraphs[pIdx][sIdx];
    const oldTok = sent.tokens[tIdx].text;
    const trailingPunct = oldTok.match(/[.,!?;:]+$/)?.[0] || '';
    const capNew = /^[A-Z]/.test(oldTok) ? newWord[0].toUpperCase() + newWord.slice(1) : newWord;
    sent.tokens[tIdx].text = capNew + trailingPunct;
    sent.tokens[tIdx].changed = true;
    sent.paraphrase = sent.tokens.map((t) => t.text).join('');
    next.text = next.paragraphs.map((p) => p.map((s) => s.paraphrase).join(' ')).join('\n\n');
    setResult(next);
    setWordPopover(null);
  };

  const openSentenceVariants = async (pIdx: number, sIdx: number, sentenceText: string) => {
    setSentVariants({ pIdx, sIdx, items: [], loading: true });
    try {
      const res = await apiFetch<{ variants: Array<{ mode: string; text: string }> }>('/api/paraphrase/variants', {
        method: 'POST',
        body: JSON.stringify({ sentence: sentenceText, modes: ['natural', 'restructured', 'concise'], style }),
      });
      setSentVariants({ pIdx, sIdx, items: res.variants, loading: false });
    } catch {
      setSentVariants(null);
    }
  };

  const applySentenceVariant = (newSentText: string) => {
    if (!result || !sentVariants) return;
    const next = structuredClone(result);
    const sent = next.paragraphs[sentVariants.pIdx][sentVariants.sIdx];
    sent.paraphrase = newSentText;
    sent.tokens = newSentText.split(/(\s+)/).map((t) => ({ text: t, changed: false }));
    next.text = next.paragraphs.map((p) => p.map((s) => s.paraphrase).join(' ')).join('\n\n');
    setResult(next);
    setSentVariants(null);
  };

  const handleRefine = async (mode: string) => {
    if (!result?.text) return;
    setRefining(true);
    try {
      const res = await apiFetch<ParaphraseResult>('/api/paraphrase/refine', {
        method: 'POST',
        body: JSON.stringify({
          text: result.text,
          mode,
          style,
          strength,
          length: mode === 'shorter' ? 'shorter' : mode === 'longer' ? 'longer' : length,
          freeze: freezeWords,
          instructions,
        }),
      });
      setResult(res);
    } finally {
      setRefining(false);
    }
  };

  // Key facts preservation check (numbers & capitalized proper nouns)
  const keyFactCheck = useMemo(() => {
    if (!inputText || !result?.text) return null;
    const nums = Array.from(new Set(inputText.match(/\b\d+(?:[.,]\d+)?%?\b/g) || []));
    const preserved = nums.filter((n) => result.text.includes(n));
    return { total: nums.length, preserved: preserved.length };
  }, [inputText, result]);

  return (
    <div className="ch-container" style={{ paddingBottom: 44 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <Sparkles size={13} />
          <span>23 Writing Styles · Freeze Terms · Token Synonyms</span>
        </span>
        <h1 className="ch-h1">
          Interactive <mark className="ch-mark">AI Paraphrasing</mark> Workbench
        </h1>
        <p className="ch-hero-sub">
          Click any highlighted phrase for live synonym alternatives, regenerate individual sentences, or lock key terms.
        </p>
      </section>

      <section className="ch-workbench">
        <div className="ch-workbench-bar" style={{ gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 13.5, fontWeight: 700 }}>Style:</label>
            <select
              className="ch-input"
              style={{ width: 'auto', padding: '7px 12px' }}
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            >
              {PARAPHRASE_STYLES.map((st) => (
                <option key={st} value={st}>
                  {st.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>

            <label style={{ fontSize: 13.5, fontWeight: 700, marginLeft: 6 }}>Strength:</label>
            <div className="ch-tabs">
              {(['minimal', 'medium', 'strong', 'complete'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`ch-tab ${strength === s ? 'active' : ''}`}
                  onClick={() => setStrength(s)}
                >
                  {s[0].toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>

            <label style={{ fontSize: 13.5, fontWeight: 700, marginLeft: 6 }}>Length:</label>
            <div className="ch-tabs">
              {(['shorter', 'same', 'longer'] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  className={`ch-tab ${length === len ? 'active' : ''}`}
                  onClick={() => setLength(len)}
                >
                  {len[0].toUpperCase() + len.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="ch-btn ch-btn--sm"
            onClick={() => {
              setInputText(SAMPLE_PARAPHRASE);
              setError(null);
            }}
          >
            <Wand2 size={14} />
            <span>Try a sample</span>
          </button>
        </div>

        {/* Freeze words + instructions row */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: '1px solid var(--line)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            background: 'var(--bg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Lock size={14} color="var(--muted)" />
            <input
              type="text"
              className="ch-input"
              style={{ width: 170, padding: '6px 10px', fontSize: 13 }}
              placeholder="Freeze word/phrase..."
              value={freezeInput}
              onChange={(e) => setFreezeInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addFreezeWord())}
            />
            <button type="button" className="ch-btn ch-btn--sm" onClick={addFreezeWord}>
              Lock
            </button>
          </div>
          {freezeWords.map((w) => (
            <span key={w} className="ch-chip" style={{ fontSize: 12 }}>
              <span>{w}</span>
              <button
                type="button"
                style={{ border: 0, background: 'transparent', cursor: 'pointer', padding: 0, color: 'var(--muted)' }}
                onClick={() => setFreezeWords((prev) => prev.filter((x) => x !== w))}
              >
                ×
              </button>
            </span>
          ))}
          <input
            type="text"
            className="ch-input"
            style={{ flex: 1, minWidth: 200, padding: '6px 10px', fontSize: 13 }}
            placeholder="Optional custom instructions (e.g., 'keep active voice')..."
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </div>

        <div className="ch-split-grid">
          <div className="ch-pane ch-pane--left">
            <textarea
              className="ch-textarea"
              placeholder="Enter at least 10 words to paraphrase..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
            />
            {error && (
              <div className="ch-alert ch-alert--error" style={{ marginTop: 10 }}>
                {error}
              </div>
            )}
            <div className="ch-pane-footer">
              <button
                type="button"
                className="ch-btn ch-btn--sm ch-btn--ghost"
                onClick={() => {
                  setInputText('');
                  setResult(null);
                }}
              >
                <Trash2 size={14} />
                <span>Clear</span>
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="ch-mono-meta">{wordCount.toLocaleString()} / 10,000 words</span>
                <button
                  type="button"
                  className="ch-btn ch-btn--primary"
                  onClick={handleParaphrase}
                  disabled={loading || wordCount === 0}
                >
                  {loading ? 'Paraphrasing…' : 'Paraphrase'}
                </button>
              </div>
            </div>
          </div>

          <div className="ch-pane" style={{ background: 'var(--surface2)' }}>
            {result ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                <div style={{ fontSize: 15.5, lineHeight: 1.75 }}>
                  {result.paragraphs.map((para, pIdx) => (
                    <p key={pIdx} style={{ margin: '0 0 12px' }}>
                      {para.map((sent, sIdx) => (
                        <React.Fragment key={sIdx}>
                          <span>
                            {sent.tokens.map((tok, tIdx) =>
                              tok.changed ? (
                                <mark
                                  key={tIdx}
                                  className="ch-para-mark"
                                  title="Click for word alternatives"
                                  onClick={() => openWordAlternatives(pIdx, sIdx, tIdx, tok, sent.paraphrase)}
                                >
                                  {tok.text}
                                </mark>
                              ) : (
                                <React.Fragment key={tIdx}>{tok.text}</React.Fragment>
                              )
                            )}
                          </span>
                          <button
                            type="button"
                            className="ch-icon-btn"
                            style={{ width: 22, height: 22, marginLeft: 4, marginRight: 8, verticalAlign: 'middle', display: 'inline-flex' }}
                            title="Alternate sentence rewrites"
                            onClick={() => openSentenceVariants(pIdx, sIdx, sent.paraphrase)}
                          >
                            <RefreshCw size={11} />
                          </button>
                        </React.Fragment>
                      ))}
                    </p>
                  ))}
                </div>

                {wordPopover && (
                  <div className="ch-card" style={{ padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <strong style={{ fontSize: 13 }}>Alternatives for “{wordPopover.word}”</strong>
                      <button type="button" className="ch-btn ch-btn--sm" onClick={() => setWordPopover(null)}>
                        Close
                      </button>
                    </div>
                    {wordPopover.loading ? (
                      <span className="ch-mono-meta">Loading synonyms…</span>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {wordPopover.alts.map((alt) => (
                          <button key={alt} type="button" className="ch-btn ch-btn--sm" onClick={() => applyWordSwap(alt)}>
                            {alt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {sentVariants && (
                  <div className="ch-card" style={{ padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <strong style={{ fontSize: 13 }}>Choose sentence variation</strong>
                      <button type="button" className="ch-btn ch-btn--sm" onClick={() => setSentVariants(null)}>
                        Close
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {sentVariants.items.map((v) => (
                        <button
                          key={v.mode}
                          type="button"
                          className="ch-card"
                          style={{ padding: 10, textAlign: 'left', cursor: 'pointer' }}
                          onClick={() => applySentenceVariant(v.text)}
                        >
                          <span className="ch-mono-meta" style={{ color: 'var(--green-deep)' }}>
                            {v.mode.toUpperCase()}
                          </span>
                          <div style={{ fontSize: 14, marginTop: 2 }}>{v.text}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {keyFactCheck && keyFactCheck.total > 0 && (
                  <div className="ch-mono-meta">
                    Key numbers preserved: {keyFactCheck.preserved}/{keyFactCheck.total}
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <span className="ch-mono-meta" style={{ alignSelf: 'center', marginRight: 4 }}>
                    Quick refine:
                  </span>
                  {['more fluent', 'shorter', 'more formal', 'simpler'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="ch-btn ch-btn--sm"
                      disabled={refining}
                      onClick={() => handleRefine(m)}
                    >
                      {m}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ch-btn ch-btn--sm ch-btn--primary"
                    style={{ marginLeft: 'auto' }}
                    onClick={async () => {
                      await navigator.clipboard.writeText(result.text);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', textAlign: 'center', padding: 24 }}>
                Click “Paraphrase” to see highlighted token changes and interactive word alternatives.
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

