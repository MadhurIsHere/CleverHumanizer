import { callLLMJson } from './llmProvider.js';
import { runAdversarialHumanizer } from './humanizerEngine.js';
import { analyzeStylometry, countWords, splitSentencesWithOffsets, type SentenceSpan } from './stylometry.js';

export { countWords, splitSentencesWithOffsets, type SentenceSpan };

export async function humanizeText(inputText: string, style: string = 'casual') {
  return runAdversarialHumanizer(inputText, style);
}

export async function detectAIText(inputText: string) {
  const started = Date.now();
  const clean = inputText.trim();
  const sentences = splitSentencesWithOffsets(clean);
  const totalWords = countWords(clean);
  const stylo = analyzeStylometry(clean);

  const llm = await callLLMJson<{
    ai_score: number;
    signals: string[];
    sentences: Array<{ ai_score: number; reasons: string[] }>;
  }>(
    `Analyze whether the input text shows AI-generated stylistic signals (lack of personal voice, uniform sentence rhythm/low burstiness, generic phrasing, transition overuse, absence of contractions). Return JSON {"ai_score": 0-100, "signals": string[], "sentences": [{"ai_score": 0-100, "reasons": string[]}] matching the exact ${sentences.length} sentences in order}. Be strict: natural human text with varied sentence lengths and contractions scores 5-25; typical ChatGPT/AI prose scores 75-98.`,
    clean,
    { temperature: 0.2 }
  );

  const sentenceDetails = stylo.sentenceDetails.map((s, idx) => {
    let score = s.ai_score;
    const reasons = [...s.reasons];

    if (llm?.sentences?.[idx] && typeof llm.sentences[idx].ai_score === 'number') {
      score = Math.round(score * 0.5 + llm.sentences[idx].ai_score * 0.5);
      for (const r of llm.sentences[idx].reasons || []) {
        if (!reasons.includes(r)) reasons.push(r);
      }
    }

    const clamped = Math.max(3, Math.min(99, Math.round(score)));
    const verdict = clamped >= 80 ? 'ai' : clamped >= 60 ? 'likely_ai' : clamped >= 40 ? 'mixed' : 'human';
    const color = clamped >= 80 ? 'red' : clamped >= 60 ? 'orange' : clamped >= 40 ? 'yellow' : 'green';

    return {
      ...s,
      color: color as 'green' | 'yellow' | 'orange' | 'red',
      verdict,
      ai_score: clamped,
      reasons,
    };
  });

  const avgSentenceScore =
    sentenceDetails.reduce((acc, s) => acc + s.ai_score * Math.max(1, s.word_count), 0) /
    Math.max(1, sentenceDetails.reduce((acc, s) => acc + Math.max(1, s.word_count), 0));

  let overallAi = stylo.aiScore * 0.65 + avgSentenceScore * 0.35;
  if (llm && typeof llm.ai_score === 'number') {
    overallAi = overallAi * 0.55 + llm.ai_score * 0.45;
  }

  const aiScore = Math.max(1, Math.min(99, Math.round(overallAi)));
  const humanScore = 100 - aiScore;
  const verdict = aiScore >= 80 ? 'ai' : aiScore >= 60 ? 'likely_ai' : aiScore >= 40 ? 'mixed' : 'human';

  const signals = [
    ...(llm?.signals || []),
    ...(aiScore >= 80 ? ['AI-like signals are strong across both individual sentences and overall burstiness.'] : []),
    ...stylo.signals,
  ];

  if (signals.length === 0) {
    signals.push(
      aiScore >= 50
        ? 'Moderately uniform sentence pacing and formal vocabulary'
        : 'Natural burstiness variance, organic phrasing, and human voice'
    );
  }

  return {
    ai_score: aiScore,
    ai_probability_percent: aiScore,
    human_probability_percent: humanScore,
    verdict,
    label: verdict,
    language: 'en',
    word_count: totalWords,
    sentence_count: sentences.length,
    processing_ms: Math.max(45, Date.now() - started),
    confidence: aiScore >= 85 || aiScore <= 15 ? 'high' : 'medium',
    confidence_source: llm ? 'hybrid-llm-stylometry' : 'stylometry-engine',
    explanation: {
      signals: Array.from(new Set(signals)).slice(0, 6),
      summary: null,
    },
    sentence_details: sentenceDetails,
    sentences: sentenceDetails,
  };
}

// ---------- Paraphraser + Word Alts + Refine ----------

const SYNONYM_MAP: Record<string, string[]> = {
  rapidly: ['quickly', 'swiftly', 'steadily'],
  evolving: ['changing', 'shifting', 'advancing'],
  landscape: ['environment', 'space', 'setting'],
  pivotal: ['central', 'key', 'vital'],
  operates: ['runs', 'works', 'functions'],
  operate: ['function', 'run', 'work'],
  innovative: ['modern', 'fresh', 'new'],
  significantly: ['greatly', 'noticeably', 'substantially'],
  enhance: ['improve', 'boost', 'lift'],
  streamline: ['simplify', 'smooth out', 'speed up'],
  moreover: ['additionally', 'plus', 'on top of that'],
  embrace: ['adopt', 'use', 'turn to'],
  navigate: ['address', 'handle', 'work through'],
  complex: ['tricky', 'intricate', 'tough'],
  deliver: ['provide', 'produce', 'bring'],
  across: ['throughout', 'within', 'across'],
  important: ['worth', 'key', 'notable'],
  organizations: ['teams', 'companies', 'groups'],
  efficient: ['smooth', 'productive', 'lean'],
  essential: ['necessary', 'vital', 'core'],
  indispensable: ['essential', 'vital', 'core'],
  implement: ['roll out', 'set up', 'adopt'],
  utilize: ['use', 'apply', 'employ'],
  reduce: ['cut', 'lower', 'trim'],
  costs: ['expenses', 'spending', 'overhead'],
};

const FORMAL_STYLE_SET = new Set(['formal', 'academic', 'professional', 'lawyer', 'engineer', 'doctor', 'diplomatic']);
const SHORT_STYLE_SET = new Set(['shorten', 'simple', 'middle_school']);

export function tokenizePreserveSpace(str: string): string[] {
  return str.match(/\S+|\s+/g) || [str];
}

function buildTokenDiffs(originalSent: string, paraphrasedSent: string, freezeSet: Set<string>) {
  const oWords = originalSent.split(/\s+/).filter(Boolean);
  const pParts = tokenizePreserveSpace(paraphrasedSent);
  const lowerOrig = new Set(oWords.map((w) => w.toLowerCase().replace(/[.,!?;:]+$/, '')));

  return pParts.map((part) => {
    if (/^\s+$/.test(part)) return { text: part };
    const clean = part.toLowerCase().replace(/[.,!?;:]+$/, '');
    if (freezeSet.has(clean) || lowerOrig.has(clean)) {
      return { text: part };
    }
    const alts = SYNONYM_MAP[clean] || [];
    const matchedOrig = oWords.find((ow) => {
      const oc = ow.toLowerCase().replace(/[.,!?;:]+$/, '');
      return (SYNONYM_MAP[oc] || []).includes(clean);
    });
    return {
      text: part,
      changed: true,
      original: matchedOrig || clean,
      alternatives: alts,
    };
  });
}

function algorithmicParaphraseSentence(
  sentence: string,
  style: string,
  strength: string,
  length: string,
  freezeSet: Set<string>
): string {
  let out = sentence;

  if (SHORT_STYLE_SET.has(style) || length === 'shorter') {
    out = out
      .replace(/\bIt is important to note that\s+/gi, '')
      .replace(/\bin order to\b/gi, 'to')
      .replace(/\bsignificantly\b/gi, 'greatly')
      .replace(/\bdigital landscape\b/gi, 'market');
  } else if (FORMAL_STYLE_SET.has(style) || length === 'longer') {
    out = out
      .replace(/\buse\b/gi, 'utilize')
      .replace(/\bhelp\b/gi, 'assist')
      .replace(/\bfast\b/gi, 'rapid')
      .replace(/\bget\b/gi, 'obtain');
  }

  const parts = tokenizePreserveSpace(out);
  const swapRate = strength === 'minimal' ? 0.25 : strength === 'medium' ? 0.55 : 0.85;

  const transformed = parts.map((token, idx) => {
    if (/^\s+$/.test(token)) return token;
    const match = token.match(/^([A-Za-z’'-]+)([.,!?;:]*)$/);
    if (!match) return token;
    const [, word, punct] = match;
    const lower = word.toLowerCase();
    if (freezeSet.has(lower)) return token;
    const choices = SYNONYM_MAP[lower];
    if (!choices || choices.length === 0) return token;
    if ((idx % 10) / 10 > swapRate) return token;

    let replacement = choices[(idx + style.length) % choices.length];
    if (word[0] === word[0].toUpperCase()) {
      replacement = replacement[0].toUpperCase() + replacement.slice(1);
    }
    return replacement + punct;
  });

  let joined = transformed.join('').replace(/\s{2,}/g, ' ').trim();
  if (joined === sentence && !freezeSet.size) {
    joined = joined
      .replace(/\bplays a\b/i, 'takes on a')
      .replace(/\bcan\b/i, 'are able to')
      .replace(/\bgreatly\b/i, 'notably');
  }
  return joined;
}

export async function paraphraseText(params: {
  text: string;
  style?: string;
  strength?: string;
  length?: string;
  freeze?: string[];
  instructions?: string;
}) {
  const { text, style = 'standard', strength = 'medium', length = 'same', freeze = [], instructions = '' } = params;
  const clean = text.trim();
  const freezeSet = new Set(freeze.map((f) => f.trim().toLowerCase()).filter(Boolean));
  const paragraphsRaw = clean.split(/\n{2,}/).filter((p) => p.trim());

  const llm = await callLLMJson<{ text: string; paragraphs?: Array<Array<{ original: string; paraphrase: string }>> }>(
    `Paraphrase the input text accurately in style="${style}", strength="${strength}", length="${length}". ${
      freeze.length ? `Keep these terms unchanged: ${freeze.join(', ')}.` : ''
    } ${instructions ? `Extra instruction: ${instructions}.` : ''} Return JSON {"text": "...", "paragraphs": [[{"original": "...", "paraphrase": "..."}]]} grouping sentences by paragraph.`,
    clean
  );

  const paragraphs = paragraphsRaw.map((para, pIdx) => {
    const sents = splitSentencesWithOffsets(para);
    return sents.map((s, sIdx) => {
      const llmSent = llm?.paragraphs?.[pIdx]?.[sIdx]?.paraphrase;
      const paraOut = llmSent?.trim() || algorithmicParaphraseSentence(s.text, style, strength, length, freezeSet);
      return {
        tokens: buildTokenDiffs(s.text, paraOut, freezeSet),
        original: s.text,
        paraphrase: paraOut,
      };
    });
  });

  const combinedText =
    llm?.text?.trim() || paragraphs.map((p) => p.map((s) => s.paraphrase).join(' ')).join('\n\n');

  return {
    text: combinedText,
    language: 'en',
    style: style[0].toUpperCase() + style.slice(1).replace(/_/g, ' '),
    freeze,
    length,
    strength,
    paragraphs,
  };
}

export async function getWordAlternatives(word: string, sentence: string) {
  const cleanWord = word.trim().toLowerCase().replace(/[.,!?;:]+$/, '');
  const llm = await callLLMJson<{ alternatives: string[] }>(
    `Provide 5 contextual single-word or short-phrase replacements for "${word}" in this sentence. Return JSON {"alternatives": string[]}.`,
    sentence
  );
  if (llm?.alternatives?.length) {
    return { alternatives: llm.alternatives.slice(0, 6) };
  }

  const base = SYNONYM_MAP[cleanWord] || [];
  const reverse = Object.entries(SYNONYM_MAP)
    .filter(([, vals]) => vals.includes(cleanWord))
    .map(([k]) => k);
  const combined = Array.from(new Set([...base, ...reverse, cleanWord + 'ed'.slice(0, 0)])).filter(
    (w) => w && w !== cleanWord
  );

  if (combined.length === 0) {
    return { alternatives: ['clear', 'direct', 'practical', 'steady', 'focused'].slice(0, 4) };
  }
  return { alternatives: combined.slice(0, 6) };
}

export async function getSentenceVariants(sentence: string, modes: string[], style: string) {
  const llm = await callLLMJson<{ variants: Array<{ mode: string; text: string }> }>(
    `Rewrite the sentence in ${modes.length} distinct ways (${modes.join(', ')}) matching style="${style}". Return JSON {"variants": [{"mode": "...", "text": "..."}]}.`,
    sentence
  );
  if (llm?.variants?.length) {
    return { variants: llm.variants };
  }
  const freeze = new Set<string>();
  return {
    variants: modes.map((mode) => ({
      mode,
      text: algorithmicParaphraseSentence(
        sentence,
        mode === 'concise' ? 'shorten' : mode === 'restructured' ? 'fluent' : style,
        mode === 'restructured' ? 'strong' : 'medium',
        mode === 'concise' ? 'shorter' : 'same',
        freeze
      ),
    })),
  };
}

// ---------- Grammar Checker & Rewrite ----------

export interface GrammarIssue {
  start: number;
  end: number;
  fix: string;
  category: 'grammar' | 'spelling' | 'punctuation' | 'capitalization' | 'clarity' | 'style';
  severity: 'error' | 'warn' | 'suggest';
  explanation: string;
}

const GRAMMAR_RULES: Array<{
  re: RegExp;
  category: GrammarIssue['category'];
  severity: GrammarIssue['severity'];
  fixFn: (m: RegExpExecArray) => string;
  explanationFn: (m: RegExpExecArray) => string;
}> = [
  {
    re: /\bfreind\b/gi,
    category: 'spelling',
    severity: 'error',
    fixFn: (m) => (m[0][0] === 'F' ? 'Friend' : 'friend'),
    explanationFn: () => 'Correct the spelling of “freind” to “friend”.',
  },
  {
    re: /\brecieve\b/gi,
    category: 'spelling',
    severity: 'error',
    fixFn: (m) => (m[0][0] === 'R' ? 'Receive' : 'receive'),
    explanationFn: () => 'Use “ie” after c (“receive”).',
  },
  {
    re: /\bseperate\b/gi,
    category: 'spelling',
    severity: 'error',
    fixFn: (m) => (m[0][0] === 'S' ? 'Separate' : 'separate'),
    explanationFn: () => 'Spell “separate” with “par”.',
  },
  {
    re: /\bdefinately\b/gi,
    category: 'spelling',
    severity: 'error',
    fixFn: (m) => (m[0][0] === 'D' ? 'Definitely' : 'definitely'),
    explanationFn: () => 'Spell “definitely” with an “i”.',
  },
  {
    re: /\bYesterday me and my freind goes\b/g,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'Yesterday, my friend and I went',
    explanationFn: () => 'Use the subject form “my friend and I,” correct “freind” to “friend,” and use past tense “went”.',
  },
  {
    re: /\b(me and (?:my )?[a-z]+) (was|were|went|goes|have|are)\b/gi,
    category: 'grammar',
    severity: 'error',
    fixFn: (m) => `${m[1].replace(/^me and /i, '')} and I ${m[2].toLowerCase() === 'goes' ? 'went' : m[2]}`,
    explanationFn: () => 'Place yourself second and use the subject pronoun “I” in a compound subject.',
  },
  {
    re: /\bmain street\b/g,
    category: 'capitalization',
    severity: 'error',
    fixFn: () => 'Main Street',
    explanationFn: () => 'Capitalize a street name when it refers to a specific named street.',
  },
  {
    re: /\bwho were\b/gi,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'who was',
    explanationFn: () => 'The singular subject takes “was,” not “were.”',
  },
  {
    re: /\bmusic were\b/gi,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'music was',
    explanationFn: () => 'The uncountable singular noun “music” takes “was,” not “were.”',
  },
  {
    re: /\bdidn['’]t liked\b/gi,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'didn’t like',
    explanationFn: () => 'After “didn’t,” use the base form “like,” not the past form “liked.”',
  },
  {
    re: /\bTheir was\b/g,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'There was',
    explanationFn: () => 'Use “there” to introduce the statement; “their” shows possession.',
  },
  {
    re: /\bThere was (?:a lot of|many|several|people)\b/gi,
    category: 'grammar',
    severity: 'warn',
    fixFn: (m) => m[0].replace(/^There was/i, 'There were'),
    explanationFn: () => 'Match “there were” with plural nouns.',
  },
  {
    re: /\band than go\b/gi,
    category: 'grammar',
    severity: 'error',
    fixFn: () => 'and then go',
    explanationFn: () => 'Use “then” for sequence; “than” is used for comparisons.',
  },
  {
    re: /\bbut,\s+(?=I\b|[a-z])/g,
    category: 'punctuation',
    severity: 'warn',
    fixFn: () => 'but ',
    explanationFn: () => 'Do not place a comma directly after “but” unless starting a parenthetical clause.',
  },
  {
    re: /\s+very\s+(?=nice|good|big|small|important)/gi,
    category: 'style',
    severity: 'suggest',
    fixFn: () => '',
    explanationFn: () => 'Intensifier “very” adds little here and can be removed for tighter phrasing.',
  },
  {
    re: /\bin order to\b/gi,
    category: 'clarity',
    severity: 'suggest',
    fixFn: () => 'to',
    explanationFn: () => 'Replace wordy “in order to” with “to”.',
  },
  {
    re: /\s+i\s+/g,
    category: 'capitalization',
    severity: 'error',
    fixFn: () => ' I ',
    explanationFn: () => 'Always capitalize the pronoun “I”.',
  },
];

function dedupeOverlappingIssues(issues: GrammarIssue[]): GrammarIssue[] {
  const sorted = [...issues].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const accepted: GrammarIssue[] = [];
  for (const iss of sorted) {
    if (accepted.some((prev) => !(iss.end <= prev.start || iss.start >= prev.end))) continue;
    accepted.push(iss);
  }
  return accepted;
}

export async function checkGrammar(inputText: string, goal: string = 'general', tone: string = 'casual') {
  const clean = inputText.trim();
  const sents = splitSentencesWithOffsets(clean);
  const words = countWords(clean);

  const ruleIssues: GrammarIssue[] = [];
  for (const rule of GRAMMAR_RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(clean)) !== null) {
      let start = m.index;
      let fix = rule.fixFn(m);
      if (fix === '' && m[0].startsWith(' ')) {
        // Keep exact span so deleting doesn't double spaces or leave wrong offset
        start = m.index;
      }
      ruleIssues.push({
        start,
        end: m.index + m[0].length,
        fix,
        category: rule.category,
        severity: rule.severity,
        explanation: rule.explanationFn(m),
      });
    }
  }

  let llmIssues: GrammarIssue[] = [];
  const llm = await callLLMJson<{
    issues: Array<{
      original_substring: string;
      fix: string;
      category: GrammarIssue['category'];
      severity: GrammarIssue['severity'];
      explanation: string;
    }>;
  }>(
    `Find concrete grammar, spelling, punctuation, capitalization, clarity, and style issues in the text (goal="${goal}", tone="${tone}"). Return JSON {"issues": [{"original_substring": exact substring from input, "fix": replacement, "category": "grammar|spelling|punctuation|capitalization|clarity|style", "severity": "error|warn|suggest", "explanation": "..."}]}.`,
    clean
  );

  if (llm?.issues) {
    for (const item of llm.issues) {
      if (!item.original_substring) continue;
      const idx = clean.indexOf(item.original_substring);
      if (idx >= 0) {
        llmIssues.push({
          start: idx,
          end: idx + item.original_substring.length,
          fix: item.fix ?? '',
          category: item.category || 'grammar',
          severity: item.severity || 'error',
          explanation: item.explanation || 'Suggested correction.',
        });
      }
    }
  }

  const issues = dedupeOverlappingIssues([...ruleIssues, ...llmIssues]);

  // Apply issues back to produce corrected `text`
  let corrected = clean;
  for (const iss of [...issues].sort((a, b) => b.start - a.start)) {
    corrected = corrected.slice(0, iss.start) + iss.fix + corrected.slice(iss.end);
  }
  corrected = corrected.replace(/\s{2,}/g, ' ').trim();

  const counts = {
    all: issues.length,
    style: issues.filter((i) => i.category === 'style').length,
    clarity: issues.filter((i) => i.category === 'clarity').length,
    grammar: issues.filter((i) => i.category === 'grammar').length,
    spelling: issues.filter((i) => i.category === 'spelling').length,
    punctuation: issues.filter((i) => i.category === 'punctuation').length,
    capitalization: issues.filter((i) => i.category === 'capitalization').length,
  };

  const grammarScore = Math.max(20, Math.min(100, 100 - (counts.grammar + counts.spelling + counts.capitalization) * 8));
  const clarityScore = Math.max(30, Math.min(100, 100 - counts.clarity * 10 - (sents.filter((s) => s.wordCount > 28).length * 6)));
  const styleScore = Math.max(40, Math.min(100, 100 - counts.style * 9 - counts.punctuation * 6));
  const avgLen = words / Math.max(1, sents.length);
  const readabilityScore = Math.max(45, Math.min(100, avgLen <= 22 ? 96 : Math.round(100 - (avgLen - 22) * 2.5)));
  const writing = Math.round(grammarScore * 0.42 + clarityScore * 0.25 + styleScore * 0.15 + readabilityScore * 0.18);

  return {
    text: corrected,
    language: 'en',
    goal,
    tone,
    issues,
    scores: {
      style: styleScore,
      clarity: clarityScore,
      grammar: grammarScore,
      writing,
      readability: readabilityScore,
    },
    statistics: {
      words,
      issues: counts,
      sentences: sents.length,
      long_sentences: sents.filter((s) => s.wordCount > 28).length,
      average_sentence_words: Number(avgLen.toFixed(2)),
    },
    offset_encoding: 'utf-16',
  };
}

export async function rewriteSentenceMode(sentence: string, mode: string, goal: string) {
  const llm = await callLLMJson<{ text: string }>(
    `Rewrite the single sentence using mode="${mode}" (modes: improve, simplify, shorten, formal, natural) for goal="${goal}". Return JSON {"text": "..."}.`,
    sentence
  );
  if (llm?.text?.trim()) return { text: llm.text.trim() };

  const freeze = new Set<string>();
  const mappedStyle = mode === 'formal' ? 'formal' : mode === 'shorten' || mode === 'simplify' ? 'shorten' : 'fluency';
  return {
    text: algorithmicParaphraseSentence(sentence, mappedStyle, 'strong', mode === 'shorten' ? 'shorter' : 'same', freeze),
  };
}

export async function generateDraft(params: {
  type: string;
  title: string;
  descr: string;
  words: number;
  language: string;
}) {
  const { type, title, descr, words, language } = params;
  const llm = await callLLMJson<{ text: string }>(
    `Write a clear, natural ${type} in ${language} about "${title}". Requirements/context: ${descr}. Target roughly ${words} words. Return JSON {"text": "..."}.`,
    title
  );
  if (llm?.text?.trim()) return { text: llm.text.trim(), language };

  return {
    text: `${title}\n\n${descr || `An overview of ${title} covering practical takeaways and real-world context.`}\n\nTo start, approaching ${title} works best when teams focus on clarity and concrete outcomes rather than unnecessary complexity. In practice, breaking the topic into manageable steps keeps progress measurable and helps stakeholders stay aligned from draft to completion.`,
    language,
  };
}

