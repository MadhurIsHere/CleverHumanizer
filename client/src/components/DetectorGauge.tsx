import React from 'react';

interface DetectorGaugeProps {
  score: number; // 0 to 100
  label?: string;
}

export function getScoreBand(score: number): 'green' | 'yellow' | 'orange' | 'red' {
  if (score >= 80) return 'red';
  if (score >= 60) return 'orange';
  if (score >= 40) return 'yellow';
  return 'green';
}

export const DetectorGauge: React.FC<DetectorGaugeProps> = ({ score, label = 'AI probability' }) => {
  const pct = Math.max(0, Math.min(100, Math.round(score)));
  const band = getScoreBand(pct);
  const colorMap = {
    green: 'var(--green)',
    yellow: '#d99b00',
    orange: 'var(--warn)',
    red: 'var(--danger)',
  };
  const stroke = colorMap[band];
  const radius = 58;
  const circumference = Math.PI * radius; // semicircle
  const offset = circumference * (1 - pct / 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <svg width="152" height="92" viewBox="0 0 152 92" aria-label={`${label}: ${pct}%`}>
        <path
          d="M 18 76 A 58 58 0 0 1 134 76"
          fill="none"
          stroke="var(--line)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M 18 76 A 58 58 0 0 1 134 76"
          fill="none"
          stroke={stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.55s ease, stroke 0.3s ease' }}
        />
        <text
          x="76"
          y="64"
          textAnchor="middle"
          fontSize="26"
          fontWeight="800"
          fill="var(--ink)"
          fontFamily="var(--font-display)"
        >
          {pct}%
        </text>
        <text
          x="76"
          y="83"
          textAnchor="middle"
          fontSize="11"
          fill="var(--muted)"
          fontFamily="var(--font-mono)"
        >
          {label.toUpperCase()}
        </text>
      </svg>
    </div>
  );
};

