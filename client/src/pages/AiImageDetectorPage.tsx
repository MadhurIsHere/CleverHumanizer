import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Link as LinkIcon,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, pollJob } from '../lib/api';
import { DetectorGauge } from '../components/DetectorGauge';

interface ForensicCheck {
  id: string;
  status: string;
  summary: string;
}

interface ImageResultPayload {
  ai_percent: number;
  verdict: string;
  verdict_reason: string;
  generator: string;
  features: string[];
  checks: ForensicCheck[];
}

interface ImageJobResponse {
  job_id: string;
  status: string;
  filename: string;
  file?: {
    format?: string;
    width?: number;
    height?: number;
    size_bytes?: number;
    frames?: number;
  };
  result?: ImageResultPayload;
}

const CHECK_LABELS: Record<string, string> = {
  c2pa: 'Content credentials (C2PA)',
  metadata: 'Metadata and camera information',
  pixels: 'Pixel-level AI signals',
  invisible_watermark: 'Invisible watermarks',
  visible_mark: 'Visible AI marks',
};

export const AiImageDetectorPage: React.FC = () => {
  const fileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  const [loading, setLoading] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobData, setJobData] = useState<ImageJobResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((it) => it.type.startsWith('image/'));
      const f = item?.getAsFile();
      if (f) {
        selectFile(f);
        setMode('upload');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const selectFile = (f: File) => {
    setError(null);
    if (f.size > 52428800) {
      setError('Image exceeds the 50 MiB size limit.');
      return;
    }
    setFile(f);
    setJobData(null);
    const objUrl = URL.createObjectURL(f);
    setPreviewUrl(objUrl);
    const img = new Image();
    img.onload = () => setDims({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => setDims(null);
    img.src = objUrl;
  };

  const handleSubmit = async () => {
    setError(null);
    if (mode === 'upload' && !file) {
      setError('Please select or drop an image file first.');
      return;
    }
    if (mode === 'url' && !imageUrlInput.trim()) {
      setError('Please enter a public image URL.');
      return;
    }

    setLoading(true);
    const idemp = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    try {
      await apiFetch('/ai-image-detector/jobs/preflight', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemp },
        body: '{}',
      });

      let queued: { job_id: string };
      if (mode === 'upload' && file) {
        const fd = new FormData();
        fd.append('file', file, file.name);
        fd.append('filename', file.name);
        queued = await apiFetch('/ai-image-detector/jobs', {
          method: 'POST',
          headers: { 'Idempotency-Key': idemp },
          body: fd,
        });
      } else {
        setPreviewUrl(imageUrlInput.trim());
        queued = await apiFetch('/ai-image-detector/jobs', {
          method: 'POST',
          headers: { 'Idempotency-Key': idemp },
          body: JSON.stringify({ image_url: imageUrlInput.trim() }),
        });
      }

      setJobId(queued.job_id);
      const done = await pollJob<ImageJobResponse>(`/ai-image-detector/jobs/${queued.job_id}`, { intervalMs: 500 });
      setJobData(done);
    } catch (err: any) {
      setError(err.message || 'Image inspection failed.');
    } finally {
      setLoading(false);
    }
  };

  const copyReportText = async () => {
    if (!jobData?.result) return;
    const r = jobData.result;
    const lines = [
      'Clever AI Image Detector Report',
      `Verdict: ${r.verdict.replace(/_/g, ' ').toUpperCase()} (${r.ai_percent}% AI probability)`,
      r.generator ? `Generator Signal: ${r.generator}` : '',
      `File: ${jobData.filename} (${jobData.file?.format || ''} ${jobData.file?.width || '?'}x${jobData.file?.height || '?'})`,
      '',
      'Checks:',
      ...r.checks.map((c) => `- ${CHECK_LABELS[c.id] || c.id}: [${c.status}] ${c.summary}`),
    ]
      .filter(Boolean)
      .join('\n');
    await navigator.clipboard.writeText(lines);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const result = jobData?.result;

  return (
    <div className="ch-container" style={{ paddingBottom: 48 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <ShieldAlert size={13} />
          <span>See the Evidence Behind the Image</span>
        </span>
        <h1 className="ch-h1">
          AI Image <mark className="ch-mark">Detector</mark>: Check If a Photo Is AI-Generated
        </h1>
        <p className="ch-hero-sub">
          Inspect Content Credentials (C2PA), camera EXIF vs generator signatures, invisible watermarks, and pixel statistics — up to 50 MiB.
        </p>
      </section>

      <section className="ch-workbench ch-container--narrow" style={{ padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div className="ch-tabs">
            <button type="button" className={`ch-tab ${mode === 'upload' ? 'active' : ''}`} onClick={() => setMode('upload')}>
              <Upload size={14} style={{ marginRight: 6 }} />
              Upload Image
            </button>
            <button type="button" className={`ch-tab ${mode === 'url' ? 'active' : ''}`} onClick={() => setMode('url')}>
              <LinkIcon size={14} style={{ marginRight: 6 }} />
              Image URL
            </button>
          </div>
          <span className="ch-mono-meta">JPEG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP · max 50 MiB</span>
        </div>

        {mode === 'upload' ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) selectFile(dropped);
            }}
            onClick={() => fileRef.current?.click()}
            style={{
              border: '2px dashed var(--line)',
              borderRadius: 'var(--radius)',
              padding: '32px 20px',
              textAlign: 'center',
              cursor: 'pointer',
              background: 'var(--surface2)',
              marginBottom: 16,
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && selectFile(e.target.files[0])}
            />
            {previewUrl && file ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                <img
                  src={previewUrl}
                  alt="Preview"
                  style={{ maxHeight: 190, maxWidth: '100%', borderRadius: 12, border: '1px solid var(--line)' }}
                />
                <div className="ch-mono-meta">
                  {file.name} · {(file.size / 1024).toFixed(1)} KiB {dims ? `· ${dims.w} × ${dims.h} px` : ''}
                </div>
              </div>
            ) : (
              <div>
                <ImageIcon size={34} color="var(--green)" style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 700, fontSize: 16 }}>Drop an image here, click to browse, or press Ctrl+V</div>
                <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
                  Recommended minimum 256 × 256 px (up to 64 MP).
                </p>
              </div>
            )}
          </div>
        ) : (
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>Public HTTPS Image URL</label>
            <input
              type="url"
              className="ch-input"
              placeholder="https://example.com/photo.jpg"
              value={imageUrlInput}
              onChange={(e) => setImageUrlInput(e.target.value)}
            />
          </div>
        )}

        {error && (
          <div className="ch-alert ch-alert--error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          {(file || jobData) && (
            <button
              type="button"
              className="ch-btn"
              onClick={() => {
                setFile(null);
                setPreviewUrl(null);
                setJobData(null);
                setJobId(null);
                setError(null);
              }}
            >
              <X size={14} />
              <span>Reset</span>
            </button>
          )}
          <button type="button" className="ch-btn ch-btn--primary" onClick={handleSubmit} disabled={loading}>
            {loading ? 'Analyzing Forensics…' : 'Detect AI Image'}
          </button>
        </div>

        {result && jobData && (
          <div style={{ marginTop: 26, paddingTop: 22, borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', marginBottom: 18 }}>
              <DetectorGauge score={result.ai_percent} label="Synthetic Signal" />
              <div style={{ flex: 1, minWidth: 220 }}>
                <span className="ch-eyebrow" style={{ marginBottom: 6 }}>
                  {result.verdict.replace(/_/g, ' ').toUpperCase()}
                </span>
                <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>
                  {result.verdict === 'ai_generated'
                    ? 'AI-Generated Image Detected'
                    : result.verdict === 'likely_ai_generated'
                    ? 'Likely AI-Generated Image'
                    : result.verdict === 'inconclusive'
                    ? 'Inconclusive Evidence'
                    : 'No Strong AI Indicators Found'}
                </h2>
                <p style={{ margin: '0 0 8px', fontSize: 14.5, color: 'var(--muted)' }}>{result.verdict_reason}</p>
                <div className="ch-mono-meta">
                  {jobData.filename}
                  {jobData.file?.format ? ` · ${jobData.file.format}` : ''}
                  {jobData.file?.width ? ` · ${jobData.file.width} × ${jobData.file.height}` : ''}
                  {result.generator ? ` · Generator: ${result.generator}` : ''}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
              {jobId && (
                <a
                  href={`/ai-image-detector/jobs/${jobId}/export/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="ch-btn ch-btn--sm ch-btn--primary"
                >
                  <Download size={14} />
                  <span>Download PDF Report</span>
                </a>
              )}
              <button type="button" className="ch-btn ch-btn--sm" onClick={copyReportText}>
                {copied ? <Check size={14} color="var(--green)" /> : <Copy size={14} />}
                <span>{copied ? 'Copied!' : 'Copy Result'}</span>
              </button>
            </div>

            <h3 style={{ fontSize: 15, margin: '0 0 10px' }}>What We Checked ({result.checks.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {result.checks.map((c) => (
                <div key={c.id} className="ch-card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{CHECK_LABELS[c.id] || c.id}</strong>
                    <p style={{ margin: '3px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>{c.summary}</p>
                  </div>
                  <span
                    className="ch-chip"
                    style={{
                      fontSize: 11.5,
                      whiteSpace: 'nowrap',
                      color:
                        c.status === 'found'
                          ? 'var(--danger)'
                          : c.status === 'real_camera_data'
                          ? 'var(--green)'
                          : 'var(--muted)',
                    }}
                  >
                    {c.status.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

