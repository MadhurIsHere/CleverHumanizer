import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PDFDocument } from 'pdf-lib';
import { ArrowLeft, Download, Upload } from 'lucide-react';
import { apiFetch, computeWordDiff, countWords, pollJob } from '../lib/api';

// ------------------ Individual Utility Components ------------------

const WordCounterTool: React.FC = () => {
  const [text, setText] = useState('');
  const words = countWords(text);
  const chars = text.length;
  const charsNoSpace = text.replace(/\s/g, '').length;
  const sentences = text.trim() ? text.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
  const paragraphs = text.trim() ? text.split(/\n{2,}/).filter((p) => p.trim()).length : 0;
  const readMins = Math.max(0, Math.ceil(words / 225));

  return (
    <div className="ch-card">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 16 }}>
        {[
          ['Words', words],
          ['Characters', chars],
          ['No Spaces', charsNoSpace],
          ['Sentences', sentences],
          ['Paragraphs', paragraphs],
          ['Read Time', `${readMins} min`],
        ].map(([label, val]) => (
          <div key={String(label)} style={{ background: 'var(--bg)', padding: 12, borderRadius: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--green)' }}>{val}</div>
            <div className="ch-mono-meta">{label}</div>
          </div>
        ))}
      </div>
      <textarea
        className="ch-input"
        style={{ minHeight: 220 }}
        placeholder="Paste or type text to count words, characters, and reading time..."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </div>
  );
};

const TextCleanerTool: React.FC<{ slug: string }> = ({ slug }) => {
  const [text, setText] = useState('');
  const [mode, setMode] = useState(slug);

  const transform = (override?: string) => {
    const m = override || mode;
    if (m === 'em-dash-remover') {
      setText((t) => t.replace(/\s*[—–]\s*/g, ', ').replace(/,\s*,/g, ','));
    } else if (m === 'invisible-character-remover') {
      setText((t) => t.replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '').replace(/\u00A0/g, ' '));
    } else if (m === 'remove-line-breaks') {
      setText((t) => t.replace(/(?<!\n)\n(?!\n)/g, ' ').replace(/\s{2,}/g, ' '));
    } else if (m === 'upper') setText((t) => t.toUpperCase());
    else if (m === 'lower') setText((t) => t.toLowerCase());
    else if (m === 'title') setText((t) => t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()));
    else if (m === 'sentence') setText((t) => t.toLowerCase().replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase()));
    else if (m === 'camel') {
      setText((t) =>
        t
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+(.)/g, (_, chr) => chr.toUpperCase())
      );
    } else if (m === 'snake') {
      setText((t) =>
        t
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
      );
    }
  };

  return (
    <div className="ch-card">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {slug === 'case-converter' ? (
          [
            ['sentence', 'Sentence case'],
            ['lower', 'lowercase'],
            ['upper', 'UPPERCASE'],
            ['title', 'Title Case'],
            ['camel', 'camelCase'],
            ['snake', 'snake_case'],
          ].map(([k, lbl]) => (
            <button key={k} type="button" className="ch-btn ch-btn--sm" onClick={() => { setMode(k); transform(k); }}>
              {lbl}
            </button>
          ))
        ) : (
          <button type="button" className="ch-btn ch-btn--primary" onClick={() => transform()}>
            Run Cleanup
          </button>
        )}
        <button type="button" className="ch-btn ch-btn--sm" onClick={() => navigator.clipboard.writeText(text)}>
          Copy Output
        </button>
      </div>
      <textarea
        className="ch-input"
        style={{ minHeight: 220 }}
        placeholder="Paste text here and choose an action above..."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </div>
  );
};

const TextCompareTool: React.FC = () => {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const diff = useMemo(() => computeWordDiff(a, b), [a, b]);
  return (
    <div className="ch-card">
      <div className="ch-grid-2" style={{ marginBottom: 16 }}>
        <div>
          <label className="ch-mono-meta" style={{ display: 'block', marginBottom: 6 }}>ORIGINAL TEXT</label>
          <textarea className="ch-input" style={{ minHeight: 160 }} value={a} onChange={(e) => setA(e.target.value)} placeholder="Original version..." />
        </div>
        <div>
          <label className="ch-mono-meta" style={{ display: 'block', marginBottom: 6 }}>REVISED TEXT</label>
          <textarea className="ch-input" style={{ minHeight: 160 }} value={b} onChange={(e) => setB(e.target.value)} placeholder="Changed version..." />
        </div>
      </div>
      <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 12, lineHeight: 1.7 }}>
        <div className="ch-mono-meta" style={{ marginBottom: 6 }}>HIGHLIGHTED DIFFERENCES IN REVISED TEXT</div>
        {b ? (
          diff.map((d, i) =>
            d.type === 'ins' ? (
              <span key={i} className="ch-diff-ins">{d.text}</span>
            ) : (
              <React.Fragment key={i}>{d.text}</React.Fragment>
            )
          )
        ) : (
          <span style={{ color: 'var(--muted)' }}>Enter both texts above to highlight edits.</span>
        )}
      </div>
    </div>
  );
};

const MergeSplitPdfTool: React.FC<{ mode: 'merge' | 'split' }> = ({ mode }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [range, setRange] = useState('1-2');
  const [status, setStatus] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const handleRun = async () => {
    setStatus('Processing PDF bytes in browser…');
    setDownloadUrl(null);
    try {
      if (mode === 'merge') {
        if (files.length < 2) throw new Error('Select at least 2 PDF files to merge.');
        const merged = await PDFDocument.create();
        for (const f of files) {
          const doc = await PDFDocument.load(await f.arrayBuffer());
          const pages = await merged.copyPages(doc, doc.getPageIndices());
          pages.forEach((p) => merged.addPage(p));
        }
        const bytes = await merged.save();
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        setDownloadUrl(URL.createObjectURL(blob));
        setStatus(`Merged ${files.length} PDFs (${merged.getPageCount()} pages total).`);
      } else {
        if (!files[0]) throw new Error('Select 1 PDF file to split.');
        const src = await PDFDocument.load(await files[0].arrayBuffer());
        const total = src.getPageCount();
        const parts = range.split('-').map((n) => parseInt(n.trim(), 10));
        const start = Math.max(1, parts[0] || 1);
        const end = Math.min(total, parts[1] || start);
        const out = await PDFDocument.create();
        const indices: number[] = [];
        for (let i = start - 1; i < end; i++) indices.push(i);
        const copied = await out.copyPages(src, indices);
        copied.forEach((p) => out.addPage(p));
        const bytes = await out.save();
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        setDownloadUrl(URL.createObjectURL(blob));
        setStatus(`Extracted pages ${start}–${end} (of ${total}) cleanly.`);
      }
    } catch (err: any) {
      setStatus(err.message || 'PDF operation failed.');
    }
  };

  return (
    <div className="ch-card">
      <input
        type="file"
        accept="application/pdf"
        multiple={mode === 'merge'}
        onChange={(e) => setFiles(Array.from(e.target.files || []))}
        style={{ marginBottom: 14 }}
      />
      {mode === 'split' && (
        <div style={{ marginBottom: 14, maxWidth: 220 }}>
          <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Page range (e.g., 1-2)</label>
          <input className="ch-input" value={range} onChange={(e) => setRange(e.target.value)} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="ch-btn ch-btn--primary" onClick={handleRun}>
          <Upload size={14} />
          <span>{mode === 'merge' ? 'Merge PDFs' : 'Split PDF'}</span>
        </button>
        {downloadUrl && (
          <a href={downloadUrl} download={mode === 'merge' ? 'merged.pdf' : 'split-pages.pdf'} className="ch-btn">
            <Download size={14} />
            <span>Download Output PDF</span>
          </a>
        )}
      </div>
      {status && <p style={{ marginTop: 12, fontSize: 14, color: 'var(--green-deep)' }}>{status}</p>}
    </div>
  );
};

const ImageResizerCompressorTool: React.FC<{ isCompress?: boolean }> = ({ isCompress }) => {
  const [file, setFile] = useState<File | null>(null);
  const [origDims, setOrigDims] = useState<{ w: number; h: number } | null>(null);
  const [way, setWay] = useState<'size' | 'pct' | 'social'>('size');
  const [w, setW] = useState(1080);
  const [h, setH] = useState(1080);
  const [quality, setQuality] = useState(0.82);
  const [fmt, setFmt] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [outUrl, setOutUrl] = useState<string | null>(null);
  const [outSize, setOutSize] = useState<number>(0);

  const onFile = (f: File) => {
    setFile(f);
    setOutUrl(null);
    const img = new Image();
    img.onload = () => {
      setOrigDims({ w: img.naturalWidth, h: img.naturalHeight });
      setW(img.naturalWidth);
      setH(img.naturalHeight);
    };
    img.src = URL.createObjectURL(f);
  };

  const renderCanvas = () => {
    if (!file || !origDims) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, w);
      canvas.height = Math.max(1, h);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          setOutSize(blob.size);
          setOutUrl(URL.createObjectURL(blob));
        },
        fmt,
        quality
      );
    };
    img.src = URL.createObjectURL(file);
  };

  const SOCIAL = [
    ['Instagram Post', 1080, 1080],
    ['Instagram Story', 1080, 1920],
    ['YouTube Thumb', 1280, 720],
    ['X / Twitter', 1600, 900],
    ['Facebook Post', 1200, 630],
    ['LinkedIn Post', 1200, 627],
  ] as const;

  return (
    <div className="ch-card">
      <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} style={{ marginBottom: 14 }} />
      {origDims && <div className="ch-mono-meta" style={{ marginBottom: 12 }}>Original: {origDims.w} × {origDims.h} px · {(file!.size / 1024).toFixed(1)} KiB</div>}

      {!isCompress && (
        <div style={{ marginBottom: 14 }}>
          <div className="ch-tabs" style={{ marginBottom: 10 }}>
            <button type="button" className={`ch-tab ${way === 'size' ? 'active' : ''}`} onClick={() => setWay('size')}>By size</button>
            <button type="button" className={`ch-tab ${way === 'pct' ? 'active' : ''}`} onClick={() => setWay('pct')}>By percentage</button>
            <button type="button" className={`ch-tab ${way === 'social' ? 'active' : ''}`} onClick={() => setWay('social')}>For social media</button>
          </div>
          {way === 'size' && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="number" className="ch-input" style={{ width: 110 }} value={w} onChange={(e) => setW(Number(e.target.value))} />
              <span>×</span>
              <input type="number" className="ch-input" style={{ width: 110 }} value={h} onChange={(e) => setH(Number(e.target.value))} />
              <button type="button" className="ch-btn ch-btn--sm" onClick={() => { setW(600); setH(600); }}>
                Passport photo (600×600)
              </button>
            </div>
          )}
          {way === 'pct' && origDims && (
            <div style={{ display: 'flex', gap: 8 }}>
              {[25, 50, 75].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="ch-btn ch-btn--sm"
                  onClick={() => {
                    setW(Math.round((origDims.w * pct) / 100));
                    setH(Math.round((origDims.h * pct) / 100));
                  }}
                >
                  {pct}% ({Math.round((origDims.w * pct) / 100)}×{Math.round((origDims.h * pct) / 100)})
                </button>
              ))}
            </div>
          )}
          {way === 'social' && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {SOCIAL.map(([lbl, sw, sh]) => (
                <button key={lbl} type="button" className="ch-btn ch-btn--sm" onClick={() => { setW(sw); setH(sh); }}>
                  {lbl} ({sw}×{sh})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <select className="ch-input" style={{ width: 'auto' }} value={fmt} onChange={(e) => setFmt(e.target.value as any)}>
          <option value="image/jpeg">Save as JPEG</option>
          <option value="image/webp">Save as WebP</option>
          <option value="image/png">Save as PNG</option>
        </select>
        <label style={{ fontSize: 13.5 }}>
          Quality ({Math.round(quality * 100)}%):{' '}
          <input type="range" min="0.2" max="1" step="0.05" value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
        </label>
        <button type="button" className="ch-btn ch-btn--primary" disabled={!file} onClick={renderCanvas}>
          {isCompress ? 'Compress Image' : 'Resize & Save'}
        </button>
      </div>

      {outUrl && (
        <div className="ch-alert ch-alert--success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Ready: {w}×{h} px · {(outSize / 1024).toFixed(1)} KiB</span>
          <a href={outUrl} download={`processed.${fmt.split('/')[1]}`} className="ch-btn ch-btn--sm ch-btn--primary">
            <Download size={14} /> Download
          </a>
        </div>
      )}
    </div>
  );
};

const GpaCalculatorTool: React.FC = () => {
  const POINTS: Record<string, number> = { 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7, 'C+': 2.3, 'C': 2.0, 'D': 1.0, 'F': 0 };
  const [rows, setRows] = useState([
    { name: 'Writing Seminar', credits: 3, grade: 'A' },
    { name: 'Computer Science 101', credits: 4, grade: 'A-' },
    { name: 'Statistics', credits: 3, grade: 'B+' },
  ]);

  const totalCredits = rows.reduce((a, r) => a + r.credits, 0);
  const gpa =
    totalCredits > 0
      ? (rows.reduce((a, r) => a + r.credits * (POINTS[r.grade] ?? 0), 0) / totalCredits).toFixed(2)
      : '0.00';

  return (
    <div className="ch-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <span className="ch-mono-meta">WEIGHTED SEMESTER GPA</span>
          <div style={{ fontSize: 36, fontWeight: 800, color: 'var(--green)' }}>{gpa}</div>
        </div>
        <button type="button" className="ch-btn ch-btn--sm" onClick={() => setRows((r) => [...r, { name: `Course ${r.length + 1}`, credits: 3, grade: 'A' }])}>
          + Add Course
        </button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((r, idx) => (
          <div key={idx} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 8 }}>
            <input className="ch-input" value={r.name} onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
            <input type="number" min="1" max="10" className="ch-input" value={r.credits} onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, credits: Number(e.target.value) } : x)))} />
            <select className="ch-input" value={r.grade} onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, grade: e.target.value } : x)))}>
              {Object.keys(POINTS).map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
            <button type="button" className="ch-btn ch-btn--sm" onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}>×</button>
          </div>
        ))}
      </div>
    </div>
  );
};

const CitationTool: React.FC<{ defaultFmt?: string }> = ({ defaultFmt = 'apa' }) => {
  const [fmt, setFmt] = useState(defaultFmt);
  const [author, setAuthor] = useState('Smith, J.');
  const [year, setYear] = useState('2025');
  const [title, setTitle] = useState('Natural Language Processing in Practice');
  const [publisher, setPublisher] = useState('Academic Press');

  const formatted =
    fmt === 'mla'
      ? `${author}. "${title}." ${publisher}, ${year}.`
      : fmt === 'harvard'
      ? `${author} (${year}) ${title}, ${publisher}.`
      : `${author} (${year}). ${title}. ${publisher}.`;

  return (
    <div className="ch-card">
      <div className="ch-tabs" style={{ marginBottom: 14 }}>
        {['apa', 'mla', 'harvard'].map((f) => (
          <button key={f} type="button" className={`ch-tab ${fmt === f ? 'active' : ''}`} onClick={() => setFmt(f)}>
            {f.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="ch-grid-2" style={{ marginBottom: 14 }}>
        <input className="ch-input" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        <input className="ch-input" placeholder="Year" value={year} onChange={(e) => setYear(e.target.value)} />
        <input className="ch-input" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="ch-input" placeholder="Publisher / Site" value={publisher} onChange={(e) => setPublisher(e.target.value)} />
      </div>
      <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 12, fontFamily: 'var(--font-serif)', fontSize: 16 }}>
        {formatted}
      </div>
    </div>
  );
};

const SummarizerOrTranslateTool: React.FC<{ mode: 'summarize' | 'translate'; pair?: string }> = ({ mode, pair }) => {
  const [input, setInput] = useState('');
  const [target, setTarget] = useState(pair?.split('-to-')[1] || 'es');
  const [sumMode, setSumMode] = useState<'bullets' | 'paragraph' | 'tldr'>('bullets');
  const [output, setOutput] = useState('');
  const [loading, setLoading] = useState(false);

  const run = async () => {
    if (!input.trim()) return;
    setLoading(true);
    try {
      if (mode === 'summarize') {
        const res = await apiFetch<{ summary: string; bullets: string[] }>('/api/tools/summarize', {
          method: 'POST',
          body: JSON.stringify({ text: input, mode: sumMode }),
        });
        setOutput(sumMode === 'bullets' ? res.bullets.map((b) => `• ${b}`).join('\n') : res.summary);
      } else {
        const res = await apiFetch<{ translated_text: string }>('/api/tools/translate', {
          method: 'POST',
          body: JSON.stringify({ text: input, source_lang: 'en', target_lang: target }),
        });
        setOutput(res.translated_text);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ch-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        {mode === 'summarize' ? (
          <div className="ch-tabs">
            {(['bullets', 'paragraph', 'tldr'] as const).map((m) => (
              <button key={m} type="button" className={`ch-tab ${sumMode === m ? 'active' : ''}`} onClick={() => setSumMode(m)}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>
        ) : (
          <select className="ch-input" style={{ width: 'auto' }} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="es">Spanish (es)</option>
            <option value="fr">French (fr)</option>
            <option value="de">German (de)</option>
            <option value="pt">Portuguese (pt)</option>
            <option value="hi">Hindi (hi)</option>
          </select>
        )}
        <button type="button" className="ch-btn ch-btn--primary" onClick={run} disabled={loading}>
          {loading ? 'Processing…' : mode === 'summarize' ? 'Summarize' : 'Translate'}
        </button>
      </div>
      <div className="ch-grid-2">
        <textarea className="ch-input" style={{ minHeight: 190 }} placeholder="Enter source text..." value={input} onChange={(e) => setInput(e.target.value)} />
        <textarea className="ch-input" style={{ minHeight: 190, background: 'var(--surface2)' }} readOnly placeholder="Output appears here..." value={output} />
      </div>
    </div>
  );
};

const DraftHelperTool: React.FC<{ titleName: string }> = ({ titleName }) => {
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [out, setOut] = useState('');
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    if (!topic.trim()) return;
    setLoading(true);
    try {
      const q = await apiFetch<{ job_id: string }>('/rewrite', {
        method: 'POST',
        body: JSON.stringify({
          type_generation: 'generation',
          is_generation: true,
          generation_type: titleName,
          generation_title: topic,
          generation_descr: notes,
          generation_words: 250,
          generation_language: 'English',
        }),
      });
      const res = await pollJob<{ data: { text: string } }>(`/humanize-jobs/${q.job_id}`);
      setOut(res.data.text);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ch-card">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
        <input className="ch-input" placeholder={`Topic or title for your ${titleName}...`} value={topic} onChange={(e) => setTopic(e.target.value)} />
        <textarea className="ch-input" style={{ minHeight: 90 }} placeholder="Optional key points or constraints..." value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button type="button" className="ch-btn ch-btn--primary" onClick={generate} disabled={loading}>
          {loading ? 'Generating…' : `Generate ${titleName}`}
        </button>
      </div>
      {out && (
        <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 12, whiteSpace: 'pre-wrap' }}>{out}</div>
      )}
    </div>
  );
};

export const ToolWorkspacePage: React.FC = () => {
  const { slug = 'word-counter', pair } = useParams<{ slug?: string; pair?: string }>();
  const activeSlug = pair ? 'translate' : slug;
  const displayTitle = activeSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <div className="ch-container--narrow" style={{ padding: '28px 20px 56px' }}>
      <Link to="/tools" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--muted)', fontSize: 14, marginBottom: 14 }}>
        <ArrowLeft size={14} /> Back to All Free Tools
      </Link>
      <h1 className="ch-h1" style={{ textAlign: 'left', margin: '0 0 18px', fontSize: 32 }}>
        {displayTitle}
      </h1>

      {activeSlug === 'word-counter' ? (
        <WordCounterTool />
      ) : activeSlug === 'text-compare' ? (
        <TextCompareTool />
      ) : activeSlug === 'merge-pdf' ? (
        <MergeSplitPdfTool mode="merge" />
      ) : activeSlug === 'split-pdf' ? (
        <MergeSplitPdfTool mode="split" />
      ) : activeSlug === 'image-resizer' ? (
        <ImageResizerCompressorTool />
      ) : activeSlug === 'image-compressor' ? (
        <ImageResizerCompressorTool isCompress />
      ) : activeSlug === 'gpa-calculator' ? (
        <GpaCalculatorTool />
      ) : activeSlug.includes('citation') ? (
        <CitationTool defaultFmt={activeSlug.startsWith('mla') ? 'mla' : 'apa'} />
      ) : activeSlug === 'ai-summarizer' ? (
        <SummarizerOrTranslateTool mode="summarize" />
      ) : activeSlug === 'translate' ? (
        <SummarizerOrTranslateTool mode="translate" pair={pair} />
      ) : ['case-converter', 'em-dash-remover', 'invisible-character-remover', 'remove-line-breaks'].includes(activeSlug) ? (
        <TextCleanerTool slug={activeSlug} />
      ) : (
        <DraftHelperTool titleName={displayTitle} />
      )}
    </div>
  );
};

