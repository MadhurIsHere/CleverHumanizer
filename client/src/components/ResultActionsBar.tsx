import React, { useState } from 'react';
import { Check, Copy, Share2, ThumbsDown, ThumbsUp, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, encodeToolHandoff } from '../lib/api';

interface ResultActionsBarProps {
  tool: 'humanize' | 'paraphraser' | 'grammar';
  inputText: string;
  outputText: string;
  guestTextId?: number | null;
  handoffTarget?: { path: string; label: string };
}

export const ResultActionsBar: React.FC<ResultActionsBarProps> = ({
  tool,
  inputText,
  outputText,
  guestTextId,
  handoffTarget,
}) => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [voted, setVoted] = useState<'up' | 'down' | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFeedback = async (rating: 'up' | 'down') => {
    setVoted(rating);
    try {
      await apiFetch('/guest-texts/feedback', {
        method: 'POST',
        body: JSON.stringify({ tool, rating, guest_text_id: guestTextId || null }),
      });
    } catch {
      // non-fatal
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const res = await apiFetch<{ id: string; url: string }>('/share', {
        method: 'POST',
        body: JSON.stringify({ tool, input_text: inputText, output_text: outputText }),
      });
      setShareUrl(`${window.location.origin}${res.url}`);
    } finally {
      setSharing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="ch-btn ch-btn--sm" onClick={handleCopy} disabled={!outputText}>
            {copied ? <Check size={14} color="var(--green)" /> : <Copy size={14} />}
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>

          <button
            type="button"
            className="ch-btn ch-btn--sm"
            onClick={handleShare}
            disabled={!outputText || sharing}
          >
            <Share2 size={14} />
            <span>{sharing ? 'Creating link…' : 'Share (24h)'}</span>
          </button>

          <button
            type="button"
            className="ch-icon-btn"
            style={{
              width: 32,
              height: 32,
              borderColor: voted === 'up' ? 'var(--green)' : undefined,
              background: voted === 'up' ? 'var(--green-tint)' : undefined,
            }}
            onClick={() => handleFeedback('up')}
            title="Helpful result"
          >
            <ThumbsUp size={14} />
          </button>
          <button
            type="button"
            className="ch-icon-btn"
            style={{
              width: 32,
              height: 32,
              borderColor: voted === 'down' ? 'var(--danger)' : undefined,
              background: voted === 'down' ? 'var(--danger-bg)' : undefined,
            }}
            onClick={() => handleFeedback('down')}
            title="Needs improvement"
          >
            <ThumbsDown size={14} />
          </button>
        </div>

        {handoffTarget && outputText && (
          <button
            type="button"
            className="ch-btn ch-btn--sm ch-btn--primary"
            onClick={() => navigate(`${handoffTarget.path}${encodeToolHandoff(outputText)}`)}
          >
            <span>{handoffTarget.label}</span>
            <ArrowRight size={14} />
          </button>
        )}
      </div>

      {shareUrl && (
        <div className="ch-alert ch-alert--success" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 }}>
            24h link: <a href={shareUrl} style={{ textDecoration: 'underline' }}>{shareUrl}</a>
          </span>
          <button
            type="button"
            className="ch-btn ch-btn--sm"
            onClick={() => navigator.clipboard.writeText(shareUrl)}
          >
            Copy link
          </button>
        </div>
      )}
    </div>
  );
};

