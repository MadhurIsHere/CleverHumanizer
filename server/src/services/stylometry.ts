export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export interface SentenceSpan {
  index: number;
  start: number;
  end: number;
  text: string;
  wordCount: number;
}

export function splitSentencesWithOffsets(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const regex = /[^.!?]+(?:[.!?]+["”’)]*|$)/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadingWs = raw.search(/\S/);
    const start = match.index + (leadingWs >= 0 ? leadingWs : 0);
    const end = start + trimmed.length;
    spans.push({
      index: idx++,
      start,
      end,
      text: trimmed,
      wordCount: countWords(trimmed),
    });
  }

  if (spans.length === 0 && text.trim()) {
    const t = text.trim();
    const s = text.indexOf(t);
    spans.push({ index: 0, start: s, end: s + t.length, text: t, wordCount: countWords(t) });
  }
  return spans;
}

export const AI_SIGNAL_PATTERNS: Array<{ re: RegExp; reason: string; weight: number }> = [
  { re: /\bin today['’]s (?:rapidly evolving |fast-paced |modern )?digital (?:landscape|world|era)\b/i, reason: 'Formulaic AI opening cliché', weight: 30 },
  { re: /\bit is (?:important|crucial|essential|worth|vital) (?:to )?(?:note|remember|mention|highlight|recognize) that\b/i, reason: 'Instructional hedge phrasing', weight: 24 },
  { re: /^(?:moreover|furthermore|additionally|ultimately|consequently|nevertheless|nonetheless|however)\b/i, reason: 'Predictable AI transition opener', weight: 20 },
  { re: /\b(?:moreover|furthermore|additionally|consequently|nevertheless|nonetheless)\b/i, reason: 'Excessive formal transition markers', weight: 16 },
  { re: /\b(?:indispensable tool|transformative potential|operational efficiency|streamline (?:their )?workflows|culture of innovation|pivotal role|testament to|rich tapestry|delve into|game[- ]changer|double-edged sword|paramount importance|in conclusion)\b/i, reason: 'Overused LLM buzzwords', weight: 26 },
  { re: /\b(?:leverage|leveraging|utilize|utilizing|utilise|utilising|facilitate|foster a|underscore|underscores|myriad|seamless(?:ly)?|robust|comprehensive|holistic|synergy|realm|paradigm|tapestry|intricate)\b/i, reason: 'High-perplexity AI vocabulary cluster', weight: 18 },
  { re: /\b(?:of all sizes|ensure that|allows organizations to|enables organizations to|navigate complex challenges|deliver consistent value|by doing so)\b/i, reason: 'Generic corporate boilerplate phrasing', weight: 18 },
  { re: /\b(?:isn['’]t|is not|are not|aren['’]t)\s+just\b[^.!?]{1,65}[,;—–-]\s*(?:it['’]s|it is|they['’]re|they are)\b/i, reason: 'Classic "not just X — it is Y" LLM contrast cliché', weight: 30 },
  { re: /,\s+(?:ensuring|allowing|enabling|helping|leading|making|creating|fostering|driving)\s+(?:that\s+)?[a-z]+\b/i, reason: 'Symmetric participial tail clause', weight: 14 },
  { re: /\bnot only\b[\s\S]{3,60}\bbut also\b/i, reason: 'Parallel "not only... but also" AI symmetry', weight: 18 },
];

export interface StylometryReport {
  aiScore: number;
  burstinessStdDev: number;
  contractionsCount: number;
  ttr: number;
  signals: string[];
  sentenceDetails: Array<{
    index: number;
    start: number;
    end: number;
    text: string;
    color: 'green' | 'yellow' | 'orange' | 'red';
    verdict: string;
    ai_score: number;
    word_count: number;
    reasons: string[];
  }>;
}

export function analyzeStylometry(inputText: string): StylometryReport {
  const clean = inputText.trim();
  const sentences = splitSentencesWithOffsets(clean);
  const totalWords = countWords(clean);

  const lengths = sentences.map((s) => Math.max(1, s.wordCount));
  const meanLen = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length);
  const variance = lengths.reduce((a, b) => a + Math.pow(b - meanLen, 2), 0) / Math.max(1, lengths.length);
  const stdDev = Math.sqrt(variance);

  // Burstiness check: AI keeps sentence lengths clustered (stdDev < 4.5); humans have spiky variance (stdDev >= 6)
  const burstinessPenalty = sentences.length >= 3 ? (stdDev < 3.5 ? 24 : stdDev < 5.2 ? 14 : stdDev < 6.5 ? 5 : -10) : 0;

  const contractions = (clean.match(/\b[a-z]+['’](?:t|s|re|ve|ll|d|m)\b/gi) || []).length;
  const firstPerson = (clean.match(/\b(?:I|me|my|we|our|us|yesterday|personally|honestly|truthfully)\b/g) || []).length;
  const punctuationVariety = (clean.match(/[!?—–();:]/g) || []).length;
  const wordsArr = clean.toLowerCase().match(/[a-z]+/g) || [];
  const ttr = wordsArr.length > 0 ? new Set(wordsArr).size / wordsArr.length : 0.7;

  // Repetition of sentence openers (e.g. "Companies...", "Businesses...", "Teams...")
  const openers = sentences.map((s) => s.text.split(/\s+/)[0]?.toLowerCase() || '');
  const openerDiversity = sentences.length > 1 ? new Set(openers).size / sentences.length : 1;

  const globalReasons = new Set<string>();
  const sentenceDetails = sentences.map((s) => {
    let score = 22 + burstinessPenalty;
    const reasons: string[] = [];
    let matchedClichés = 0;

    for (const p of AI_SIGNAL_PATTERNS) {
      if (p.re.test(s.text)) {
        score += p.weight;
        matchedClichés++;
        reasons.push(p.reason);
        globalReasons.add(p.reason);
      }
    }

    const hasContraction = /\b[a-z]+['’](?:t|s|re|ve|ll|d|m)\b/i.test(s.text);
    if (!hasContraction && contractions === 0 && s.wordCount > 10) {
      score += 10;
      reasons.push('Zero natural contractions');
      globalReasons.add('Lack of natural contractions');
    }

    if (s.wordCount >= 14 && s.wordCount <= 24 && !/[!?—–;():]/.test(s.text) && !hasContraction) {
      score += 9;
      reasons.push('Uniform medium sentence rhythm');
      globalReasons.add('Uniform sentence rhythm');
    }

    // Human-leaning signals reduce false positives honestly
    if (s.wordCount <= 8 && matchedClichés === 0) {
      score -= 12;
    }
    if ((hasContraction || /[!?—–()]/.test(s.text)) && matchedClichés === 0) {
      score -= 10;
    }
    if (firstPerson > 0 && matchedClichés === 0) {
      score -= 8;
    }

    const clamped = Math.max(3, Math.min(99, Math.round(score)));
    const verdict = clamped >= 80 ? 'ai' : clamped >= 60 ? 'likely_ai' : clamped >= 40 ? 'mixed' : 'human';
    const color: 'green' | 'yellow' | 'orange' | 'red' =
      clamped >= 80 ? 'red' : clamped >= 60 ? 'orange' : clamped >= 40 ? 'yellow' : 'green';

    if (reasons.length === 0) {
      reasons.push(clamped >= 50 ? 'Moderately uniform syntactic structure' : 'Varied rhythm and natural lexical choice');
    }

    return {
      index: s.index,
      start: s.start,
      end: s.end,
      text: s.text,
      color,
      verdict,
      ai_score: clamped,
      word_count: s.wordCount,
      reasons,
    };
  });

  let weighted =
    sentenceDetails.reduce((acc, s) => acc + s.ai_score * Math.max(1, s.word_count), 0) /
    Math.max(1, sentenceDetails.reduce((acc, s) => acc + Math.max(1, s.word_count), 0));

  if (contractions >= 2) weighted -= 8;
  else if (contractions === 0 && totalWords > 45) weighted += 8;

  if (punctuationVariety >= 2) weighted -= 6;
  if (openerDiversity < 0.7 && sentences.length >= 4) weighted += 8;
  if (ttr < 0.62 && totalWords > 45) weighted += 5;

  const aiScore = Math.max(2, Math.min(99, Math.round(weighted)));
  return {
    aiScore,
    burstinessStdDev: Number(stdDev.toFixed(2)),
    contractionsCount: contractions,
    ttr: Number(ttr.toFixed(3)),
    signals: Array.from(globalReasons),
    sentenceDetails,
  };
}
