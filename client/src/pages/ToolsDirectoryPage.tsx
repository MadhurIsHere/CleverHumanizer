import React, { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Wrench, ArrowRight } from 'lucide-react';

interface ToolItem {
  slug: string;
  name: string;
  category: string;
  desc: string;
  live: boolean;
}

const TOOL_CATALOG: ToolItem[] = [
  // PDF Tools
  { slug: 'merge-pdf', name: 'Merge PDF', category: 'PDF tools', desc: 'Combine multiple PDF files into one downloadable PDF in-browser.', live: true },
  { slug: 'split-pdf', name: 'Split PDF', category: 'PDF tools', desc: 'Extract custom page ranges from any PDF document.', live: true },
  // Images & Media
  { slug: 'image-resizer', name: 'Image Resizer', category: 'Images and media', desc: 'Resize by pixels, percentage, Passport 600×600, or social presets.', live: true },
  { slug: 'image-compressor', name: 'Image Compressor', category: 'Images and media', desc: 'Compress JPEG, PNG, and WebP sizes cleanly via Canvas.', live: true },
  // AI & Translation
  { slug: 'ai-summarizer', name: 'AI Summarizer', category: 'AI writing helpers', desc: 'Condense long articles into bullets, TL;DR, or paragraph summaries.', live: true },
  { slug: 'translate', name: 'Language Translator', category: 'Translation', desc: 'Translate across Spanish, French, German, Hindi, Portuguese, and more.', live: true },
  // Citations & Study
  { slug: 'citation-generator', name: 'Citation Generator', category: 'Citations and references', desc: 'Generate formatted APA 7, MLA 9, Harvard, and Chicago citations.', live: true },
  { slug: 'apa-citation-generator', name: 'APA Citation Generator', category: 'Citations and references', desc: 'Instant APA 7th edition bibliography & in-text formatting.', live: true },
  { slug: 'mla-citation-generator', name: 'MLA Citation Generator', category: 'Citations and references', desc: 'Instant MLA 9th edition Works Cited generator.', live: true },
  { slug: 'gpa-calculator', name: 'GPA Calculator', category: 'Study calculators', desc: 'Calculate semester & cumulative GPA weighted by course credits.', live: true },
  // Text Utilities & Writing
  { slug: 'word-counter', name: 'Word & Character Counter', category: 'Text utilities', desc: 'Live word, character, sentence, paragraph, and reading time stats.', live: true },
  { slug: 'case-converter', name: 'Case Converter', category: 'Text utilities', desc: 'Convert text to Sentence, UPPER, lower, Title, camelCase, or snake_case.', live: true },
  { slug: 'text-compare', name: 'Text Compare & Diff', category: 'Text utilities', desc: 'Compare two drafts side-by-side with highlighted word changes.', live: true },
  { slug: 'em-dash-remover', name: 'Em Dash Remover', category: 'Writing and editing', desc: 'Replace overused AI em-dashes with commas, colons, or periods.', live: true },
  { slug: 'invisible-character-remover', name: 'Invisible Character Remover', category: 'Writing and editing', desc: 'Strip hidden zero-width watermarks and non-breaking spaces.', live: true },
  { slug: 'remove-line-breaks', name: 'Remove Line Breaks', category: 'Text utilities', desc: 'Clean PDF copy-pastes by unwrapping hard line breaks.', live: true },
  // Draft helpers
  { slug: 'thesis-generator', name: 'Thesis Statement Generator', category: 'Essay writing', desc: 'Draft strong argumentative and analytical thesis statements.', live: true },
  { slug: 'study-guide-generator', name: 'Study Guide Generator', category: 'Study and notes', desc: 'Organize lecture notes into structured review outlines.', live: true },
  { slug: 'cover-letter-generator', name: 'Cover Letter Generator', category: 'Applications and careers', desc: 'Generate tailored application cover letters in seconds.', live: true },
];

export const ToolsDirectoryPage: React.FC = () => {
  const location = useLocation();
  const initialCat =
    location.pathname.includes('pdf-tools')
      ? 'PDF tools'
      : location.pathname.includes('student-tools')
      ? 'Study calculators'
      : 'All';

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCat);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(TOOL_CATALOG.map((t) => t.category)))],
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOOL_CATALOG.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!q) return true;
      return t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
    });
  }, [search, category]);

  return (
    <div className="ch-container" style={{ paddingBottom: 48 }}>
      <section className="ch-hero">
        <span className="ch-eyebrow">
          <Wrench size={13} />
          <span>Free Online Utilities · Zero Sign-Up Required</span>
        </span>
        <h1 className="ch-h1">
          Practical <mark className="ch-mark">Writing, PDF &amp; Student</mark> Tools
        </h1>
        <p className="ch-hero-sub">
          Fast client-side PDF merging/splitting, social image resizing, APA/MLA citations, GPA math, translation, and text cleanup utilities.
        </p>

        <div style={{ maxWidth: 460, margin: '20px auto 0', position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
          <input
            type="search"
            className="ch-input"
            style={{ paddingLeft: 40 }}
            placeholder="Search tools (e.g., PDF, resize, citation, GPA)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </section>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 24 }}>
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            className={`ch-tab ${category === c ? 'active' : ''}`}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="ch-grid-3">
        {filtered.map((t) => (
          <Link
            key={t.slug}
            to={`/tools/${t.slug}`}
            className="ch-card"
            style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10, transition: 'border-color 0.16s' }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="ch-mono-meta">{t.category}</span>
                {t.live && <span className="ch-badge-new">LIVE</span>}
              </div>
              <h3 style={{ margin: '0 0 6px', fontSize: 17 }}>{t.name}</h3>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>{t.desc}</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, color: 'var(--green-deep)' }}>
              <span>Open tool</span>
              <ArrowRight size={14} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
};

