import { callLLMJson } from './llmProvider.js';
import { analyzeStylometry, countWords, splitSentencesWithOffsets } from './stylometry.js';

const BANNED_WORD_SCRUB_CASUAL: Array<[RegExp, string[]]> = [
  [/\bIn today['’]s (?:rapidly evolving |fast-paced |modern |ever-changing )?digital (?:landscape|world|era|age),?\s*/gi, ['Right now, ', 'These days, ', 'With how fast tech moves today, ']],
  [/\bIt is (?:important|crucial|worth(?: noting)?|essential|vital) to (?:note|remember|understand|keep in mind) that\s+/gi, ['Still, ', 'Truth is, ', 'One thing people forget is that ']],
  [/\bMoreover,\s*/gi, ['On top of that, ', 'Also, ', 'Even better, ']],
  [/\bFurthermore,\s*/gi, ['Plus, ', 'Alongside that, ', 'Beyond that, ']],
  [/\bAdditionally,\s*/gi, ['Also, ', 'Plus, ', 'On top of this, ']],
  [/\bUltimately,\s*/gi, ['In the end, ', 'When all is said and done, ', 'At the end of the day, ']],
  [/\bHowever,\s*/gi, ['Even so, ', 'Still, ', 'That said, ']],
  [/\bNevertheless,\s*/gi, ['Even then, ', 'Still, ']],
  [/\bConsequently,\s*/gi, ['Because of that, ', 'So, ', 'As a result, ']],
  [/\bIn conclusion,?\s*/gi, ['All in all, ', 'To sum it up, ']],
  [/\b(?:a|an)\s+indispensable tool\b/gi, ['an everyday workhorse', 'a must-have', 'a daily staple']],
  [/\b([A-Za-z][A-Za-z ]{1,25}?)\s+(?:isn['’]t|is not|aren['’]t|are not)\s+just\s+[^.,;—–]+[,;—–-]+\s*(?:it['’]s|it is|they['’]re|they are)\s+/gi, ['$1 has turned into ', '$1 works as ']],
  [/\boften experience significant improvements in\b/gi, ['usually get a lot better at', 'see clear gains in']],
  [/\bsignificant improvements\b/gi, ['real gains', 'big improvements']],
  [/\boperational efficiency\b/gi, ['getting work done faster', 'day-to-day speed']],
  [/\bthe implementation of automated solutions allows organizations to\b/gi, ['automating busywork lets teams', 'automated tools help crews']],
  [/\bimplementation of\b/gi, ['rolling out', 'setting up']],
  [/\bautomated solutions\b/gi, ['automation', 'automated workflows']],
  [/\bstreamline(?:s|d|ing)? (?:their )?workflows\b/gi, ['cut out busywork', 'keep tasks moving smoothly']],
  [/\bstreamline\b/gi, ['simplify', 'speed up']],
  [/\breduce unnecessary costs\b/gi, ['stop wasting money', 'trim extra overhead', 'save cash']],
  [/\bunnecessary costs\b/gi, ['wasted spending', 'extra costs']],
  [/\bcannot guarantee success\b/gi, ["won't win on its own", "isn't enough by itself"]],
  [/\bfoster(?:s|ing)? a culture of innovation\b/gi, ['keep people open to new ideas', 'build a workplace where fresh ideas stick']],
  [/\bensuring that employees are properly trained and motivated\b/gi, ["making sure staff actually know how to use the tools and want to", 'training the team well so they care enough']],
  [/\bensuring that\b/gi, ['making sure', 'so that']],
  [/\bto truly embrace the transformative potential of these powerful digital tools\b/gi, ['to put this software to real use', 'to get genuine value from modern tech']],
  [/\btransformative potential\b/gi, ['real upside', 'everyday value']],
  [/\bplays a pivotal role in\b/gi, ['matters a lot for', 'sits at the center of']],
  [/\bpivotal\b/gi, ['central', 'major', 'key']],
  [/\bcrucial\b/gi, ['key', 'big', 'main']],
  [/\bleverag(?:e|es|ed|ing)\b/gi, ['use', 'using', 'put to work']],
  [/\butiliz(?:e|es|ed|ing)|utilis(?:e|es|ed|ing)\b/gi, ['use', 'using']],
  [/\bfacilitat(?:e|es|ed|ing)\b/gi, ['help', 'back up']],
  [/\bmitigat(?:e|es|ed|ing)\b/gi, ['cut down', 'ease']],
  [/\bcomprehensive\b/gi, ['full', 'thorough']],
  [/\bdelve(?:s|d|ing)? into\b/gi, ['dig into', 'look closely at']],
  [/\brobust\b/gi, ['solid', 'dependable']],
  [/\bseamless(?:ly)?\b/gi, ['smooth', 'without hiccups']],
  [/\bmyriad(?: of)?\b/gi, ['plenty of', 'a bunch of']],
  [/\bparamount\b/gi, ['top priority', 'huge']],
  [/\bunderscor(?:e|es|ed|ing)\b/gi, ['highlights', 'shows']],
  [/\bfor businesses of all sizes\b/gi, ['no matter how big or small the company is', 'for big firms and tiny shops alike']],
  [/\borganizations\b/gi, ['companies', 'teams']],
  [/\ballows ([a-z]+) to\b/gi, ['lets $1']],
  [/\benables ([a-z]+) to\b/gi, ['helps $1']],
  [/\bdeliver consistent value\b/gi, ['keep doing good work', 'stay reliable']],
  [/\bnavigate complex challenges\b/gi, ['handle tough problems', 'sort out tricky issues']],
];

const BANNED_WORD_SCRUB_ACADEMIC: Array<[RegExp, string[]]> = [
  [/\bIn today['’]s (?:rapidly evolving |fast-paced |modern )?digital (?:landscape|world|era),?\s*/gi, ['In current practice, ', 'Across modern teams, ']],
  [/\bIt is (?:important|crucial|worth|essential) to (?:note|remember|understand) that\s+/gi, ['Practice shows that ', 'Notably, ']],
  [/\bMoreover,\s*/gi, ['Alongside that, ', 'On top of that, ']],
  [/\bFurthermore,\s*/gi, ['In addition, ', 'Just as important, ']],
  [/\bHowever,\s*/gi, ['Even so, ', 'At the same time, ']],
  [/\bUltimately,\s*/gi, ['Over time, ', 'Taken together, ']],
  [/\bindispensable tool\b/gi, ['core everyday resource']],
  [/\bleverag(?:e|ing)\b/gi, ['apply', 'applying']],
  [/\butiliz(?:e|ing)|utilis(?:e|ing)\b/gi, ['apply', 'using']],
  [/\bstreamline\b/gi, ['simplify']],
];

function cleanJoinPunctuation(s: string): string {
  return s
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/\.\s*\./g, '.')
    .replace(/\b(Still|Truth is|Also|Plus|Even so|That said|On top of that|Beyond that),\s+(One|The|This|It|Most|Companies|Teams|Businesses)\b/g, (_, p1, p2) => `${p1}, ${p2.toLowerCase()}`)
    .replace(/\ban\s+(?=[bcdfghjklmnpqrstvwxyz][a-z]+\b)/gi, (m) => (m[0] === 'A' ? 'A ' : 'a '))
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, pre, ch) => pre + ch.toUpperCase())
    .trim();
}

function scrubAiTells(text: string, academic: boolean, seed = 0): string {
  let out = text;
  const map = academic ? BANNED_WORD_SCRUB_ACADEMIC : BANNED_WORD_SCRUB_CASUAL;
  for (const [re, choices] of map) {
    let hit = 0;
    out = out.replace(re, (...args) => {
      const choice = choices[(hit++ + seed) % choices.length];
      // Support $1 capture replacement if present
      if (choice.includes('$1') && typeof args[1] === 'string') {
        return choice.replace('$1', args[1]);
      }
      return choice;
    });
  }

  // Break classic symmetric ", ensuring that X..." or ", allowing Y..." participial tail if present
  if (!academic) {
    out = out.replace(
      /,\s*(?:ensuring|making sure|allowing|helping)\s+(?:that\s+)?([a-z][^.!?;]{12,})\./gi,
      (_, clause) => `. That way, ${clause}.`
    );
  }

  return cleanJoinPunctuation(out);
}

function injectNaturalContractions(text: string, academic: boolean): string {
  if (academic) return text;
  const pairs: Array<[RegExp, string]> = [
    [/\bdo not\b/g, "don't"],
    [/\bDo not\b/g, "Don't"],
    [/\bcannot\b/g, "can't"],
    [/\bCannot\b/g, "Can't"],
    [/\bwill not\b/g, "won't"],
    [/\bWill not\b/g, "Won't"],
    [/\bdoes not\b/g, "doesn't"],
    [/\bis not\b/g, "isn't"],
    [/\bare not\b/g, "aren't"],
    [/\bshould not\b/g, "shouldn't"],
    [/\bwould not\b/g, "wouldn't"],
    [/\bcould not\b/g, "couldn't"],
    [/\bhave not\b/g, "haven't"],
    [/\bhas not\b/g, "hasn't"],
    [/\bIt is\b/g, "It's"],
    [/\bit is\b/g, "it's"],
    [/\bThat is\b/g, "That's"],
    [/\bthat is\b/g, "that's"],
    [/\bThere is\b/g, "There's"],
    [/\bthere is\b/g, "there's"],
    [/\bThey are\b/g, "They're"],
    [/\bthey are\b/g, "they're"],
    [/\bWe are\b/g, "We're"],
    [/\bwe are\b/g, "we're"],
    [/\bWhat is\b/g, "What's"],
    [/\bwhat is\b/g, "what's"],
    [/\bYou will\b/g, "You'll"],
    [/\byou will\b/g, "you'll"],
    [/\bWe have\b/g, "We've"],
    [/\bwe have\b/g, "we've"],
    [/\bThey have\b/g, "They've"],
    [/\bthey have\b/g, "they've"],
  ];
  let out = text;
  for (const [re, rep] of pairs) out = out.replace(re, rep);
  return out;
}

function reshapeSentenceBurstiness(text: string, aggressive: boolean): string {
  const sents = splitSentencesWithOffsets(text).map((s) => s.text);
  if (sents.length < 2) return text;

  const lengths = sents.map((s) => s.split(/\s+/).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const std = Math.sqrt(lengths.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / lengths.length);

  if (std >= 5.2 || (!aggressive && std >= 4.5)) return text;

  const result: string[] = [];
  let splits = 0;
  let merges = 0;

  for (let i = 0; i < sents.length; i++) {
    let cur = sents[i];
    const wc = cur.split(/\s+/).length;

    // 1. Split overly smooth medium/long sentences cleanly on independent clauses or causal clauses
    if (splits < 2 && wc >= 16) {
      const splitMatch = cur.match(
        /^(.{26,}?),?\s+(because|while|but|so)\s+(.{18,})$/i
      ) || cur.match(
        /^(.{26,}?),\s*(and)\s+((?:they|it|companies|teams|staff|people|leaders|employees|you|we|automation|software|that)\s+.{18,})$/i
      );
      if (splitMatch) {
        const firstPart = splitMatch[1].trim().replace(/,+$/, '') + '.';
        const conj = splitMatch[2].toLowerCase();
        const restRaw = splitMatch[3].trim();
        const lead =
          conj === 'but'
            ? 'But '
            : conj === 'so'
            ? 'So '
            : conj === 'because'
            ? "That's mainly because "
            : conj === 'while'
            ? 'Meanwhile, '
            : '';
        const rest = lead ? lead + restRaw[0].toLowerCase() + restRaw.slice(1) : restRaw[0].toUpperCase() + restRaw.slice(1);
        result.push(firstPart, rest);
        splits++;
        continue;
      }
    }

    // 2. Join consecutive flat medium sentences only when next sentence starts cleanly with a noun/pronoun subject
    if (merges < 1 && i + 1 < sents.length && wc >= 10 && wc <= 17 && sents[i + 1].split(/\s+/).length <= 15) {
      const next = sents[i + 1];
      const startsWithConj = /^(?:And|But|So|Yet|Or|Still|However|Though|Even|Also|Plus|Then|Wait)\b/i.test(next);
      const endsWithThough = /\bthough[.!]?$/i.test(next);
      if (!/[?!]$/.test(cur) && !cur.includes('—') && !startsWithConj && !endsWithThough && /^[A-Z][a-z]/.test(next)) {
        const joined = `${cur.replace(/\.$/, '')}, and ${next[0].toLowerCase()}${next.slice(1)}`;
        result.push(joined);
        i++;
        merges++;
        continue;
      }
    }

    result.push(cur);
  }

  return cleanJoinPunctuation(result.join(' '));
}

function buildAlgorithmicCandidates(inputText: string, academic: boolean): string[] {
  const s1 = reshapeSentenceBurstiness(injectNaturalContractions(scrubAiTells(inputText, academic, 0), academic), true);
  // Second variation alters connector phrasing seed + reorders clause emphasis slightly
  const s2Base = injectNaturalContractions(scrubAiTells(inputText, academic, 1), academic);
  const sents2 = splitSentencesWithOffsets(s2Base).map((s) => s.text);
  const s2Modified =
    sents2.length >= 2
      ? sents2
          .map((s, idx) => {
            if (idx === sents2.length - 1 && !academic && !/^In reality|^Bottom line/i.test(s)) {
              return `Bottom line: ${s[0].toLowerCase()}${s.slice(1)}`;
            }
            return s;
          })
          .join(' ')
      : s2Base;
  const s2 = reshapeSentenceBurstiness(s2Modified, true);
  return [s1, s2];
}

function polishCandidate(raw: string, style: string): string {
  const academic = style === 'academic';
  const aggressive = style === 'deep' || style === 'casual';
  const scrubbed = scrubAiTells(raw, academic, 0);
  const contracted = injectNaturalContractions(scrubbed, academic);
  return reshapeSentenceBurstiness(contracted, aggressive);
}

function splitIntoParagraphChunks(text: string, maxChunkWords = 750): string[] {
  const paras = text.split(/\n{2,}/).filter((p) => p.trim());
  if (paras.length <= 1) {
    // Split by sentences if single giant block > maxChunkWords
    const sents = splitSentencesWithOffsets(text).map((s) => s.text);
    const chunks: string[] = [];
    let buf: string[] = [];
    let wc = 0;
    for (const s of sents) {
      const sw = countWords(s);
      if (wc + sw > maxChunkWords && buf.length > 0) {
        chunks.push(buf.join(' '));
        buf = [];
        wc = 0;
      }
      buf.push(s);
      wc += sw;
    }
    if (buf.length > 0) chunks.push(buf.join(' '));
    return chunks;
  }

  const chunks: string[] = [];
  let buf: string[] = [];
  let wc = 0;
  for (const p of paras) {
    const pw = countWords(p);
    if (wc + pw > maxChunkWords && buf.length > 0) {
      chunks.push(buf.join('\n\n'));
      buf = [];
      wc = 0;
    }
    buf.push(p);
    wc += pw;
  }
  if (buf.length > 0) chunks.push(buf.join('\n\n'));
  return chunks;
}

async function humanizeSingleChunk(clean: string, style: string): Promise<{ primary: string; secondary: string; language: string }> {
  const isAcademic = style === 'academic';
  const isDeep = style === 'deep';
  const inputWc = countWords(clean);
  const minTargetWc = Math.max(
    30,
    inputWc >= 80 ? Math.max(85, Math.round(inputWc * 0.96)) : Math.round(inputWc * 0.94)
  );
  const maxTargetWc = Math.round(inputWc * 1.18);

  const systemPrompt = `You are an experienced human writer and editor completely rewriting AI-generated prose so it bypasses strict AI detectors (GPTZero, ZeroGPT, Originality, Turnitin) cleanly while preserving 100% of the factual meaning.

STRICT HUMAN WRITING RULES:
1. BURSTINESS (MIX SENTENCE LENGTHS WILDLY): Mix short direct statements (4–8 words) with longer conversational sentences (20–32 words). Never put 3 medium-length sentences back-to-back.
2. REBUILD SENTENCE STRUCTURE FROM SCRATCH: Merge short adjacent ideas, split dense points asymmetrically, put real-world consequences before setup clauses, and turn abstract noun phrases into concrete verbs.
3. AVOID AI TRANSITIONS & CLICHÉS: Do NOT open sentences with formal transitions (moreover, furthermore, additionally, ultimately, however, consequently, nevertheless), avoid academic buzzwords (leverage, utilize, streamline, foster, pivotal, indispensable, landscape, transformative, operational efficiency, comprehensive, paramount, underscore), and never use balanced contrast clichés or repetitive em-dashes.
4. NATURAL HUMAN VOICE: ${
    isAcademic
      ? 'Write with crisp, clear scholarly flow, varied sentence rhythm, plain active verbs, and zero boilerplate fillers.'
      : isDeep
      ? 'Write candidly as an experienced practitioner talking plainly to a peer. Include at least 3 natural contractions (don\'t, won\'t, isn\'t, it\'s, they\'re), everyday concrete details, and organic flow.'
      : 'Write naturally like an experienced human author. Include 2-3 everyday contractions (don\'t, won\'t, isn\'t, it\'s, they\'re), concrete verbs, and varied sentence openings.'
  }
5. STRICT WORD COUNT RANGE: Keep your rewrite between ${minTargetWc} and ${maxTargetWc} words (original is ${inputWc} words). Add concrete wording rather than shrinking below ${minTargetWc} words!

Return strict JSON: {"text": "Primary rewritten draft", "text2": "Second structurally distinct rewritten draft", "language": "English"}.`;

  const llmOpts = {
    preferredModels: ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-lite-latest'],
    temperature: isDeep ? 1.04 : 0.96,
    topP: 0.96,
  };

  const pass1 = await callLLMJson<{ text: string; text2: string; language?: string }>(
    systemPrompt,
    clean,
    llmOpts
  );

  const algoCandidates = buildAlgorithmicCandidates(clean, isAcademic);
  const llmPool: string[] = [];
  if (pass1?.text?.trim()) llmPool.push(polishCandidate(pass1.text, style));
  if (pass1?.text2?.trim()) llmPool.push(polishCandidate(pass1.text2, style));

  const rankScore = (cand: string, aiScore: number) => {
    const wc = countWords(cand);
    const shrinkPenalty = wc < minTargetWc ? (minTargetWc - wc) * 3.0 : 0;
    const dashPenalty = (cand.match(/—/g) || []).length > 1 ? 15 : 0;
    return aiScore + shrinkPenalty + dashPenalty;
  };

  // Prioritize genuine multi-sentence LLM rewrites ahead of local regex fallbacks
  if (llmPool.length > 0) {
    const scoredLlm = llmPool
      .map((candidate) => {
        const report = analyzeStylometry(candidate);
        return { text: candidate, report, rank: rankScore(candidate, report.aiScore) };
      })
      .sort((a, b) => a.rank - b.rank);

    let best = scoredLlm[0];
    const hasEmDashHeavy = (best.text.match(/—/g) || []).length > 1;
    const needsDeepCritique = isDeep || best.report.aiScore > 22 || best.report.burstinessStdDev < 5.5 || countWords(best.text) < minTargetWc || hasEmDashHeavy;

    if (best && needsDeepCritique) {
      const critiquePrompt = `Rewrite this draft so it reads unmistakably like relaxed, unscripted human writing and passes strict AI detection.
Target metrics: keep between ${minTargetWc} and ${maxTargetWc} words (currently ${countWords(best.text)} words), fix ${best.report.signals.slice(0, 3).join(', ') || 'sentence pacing or missing contractions'}.

Requirements:
- Keep every core idea, expanding briefly with natural plain phrasing so length stays within ${minTargetWc}-${maxTargetWc} words.
- Alternate 5-7 word direct sentences with 20-28 word natural sentences.
- Include 2-3 natural contractions (don't, won't, it's, isn't, they're).
- Avoid contrastive clichés, stiff transitions, and em-dashes (use commas and periods cleanly).
Return JSON {"text": "..."}.`;

      const pass2 = await callLLMJson<{ text: string }>(critiquePrompt, best.text, {
        ...llmOpts,
        temperature: 1.06,
      });
      if (pass2?.text?.trim()) {
        const polished2 = polishCandidate(pass2.text, style);
        const report2 = analyzeStylometry(polished2);
        const rank2 = rankScore(polished2, report2.aiScore);
        if (rank2 <= best.rank + (isDeep ? 6 : 0)) {
          scoredLlm.unshift({ text: polished2, report: report2, rank: rank2 });
          best = scoredLlm[0];
        }
      }
    }

    const primary = scoredLlm[0].text;
    const secondary =
      scoredLlm.find((c) => c.text !== primary && c.text.slice(0, 50) !== primary.slice(0, 50))?.text ||
      algoCandidates[0];

    return { primary, secondary, language: pass1?.language || 'English' };
  }

  // Fallback when LLM is unavailable / offline
  return { primary: algoCandidates[0], secondary: algoCandidates[1], language: 'English' };
}

export async function runAdversarialHumanizer(inputText: string, style: string = 'casual') {
  const clean = inputText.trim();
  const baselineReport = analyzeStylometry(clean);
  const inputWc = countWords(clean);

  if (inputWc <= 900) {
    const res = await humanizeSingleChunk(clean, style);
    const afterReport = analyzeStylometry(res.primary);
    return {
      text: res.primary,
      text2: res.secondary,
      language: res.language,
      ai_score_before: baselineReport.aiScore,
      ai_score_after: afterReport.aiScore,
      burstiness_stddev: afterReport.burstinessStdDev,
    };
  }

  // Long document mode (up to 10,000+ words): process paragraph chunks in parallel batches of 3
  const chunks = splitIntoParagraphChunks(clean, 750);
  const primaryParts: string[] = [];
  const secondaryParts: string[] = [];
  let language = 'English';

  for (let i = 0; i < chunks.length; i += 3) {
    const batch = chunks.slice(i, i + 3);
    const outputs = await Promise.all(batch.map((c) => humanizeSingleChunk(c, style)));
    for (const o of outputs) {
      primaryParts.push(o.primary);
      secondaryParts.push(o.secondary);
      language = o.language;
    }
  }

  const primary = primaryParts.join('\n\n');
  const secondary = secondaryParts.join('\n\n');
  const afterReport = analyzeStylometry(primary);

  return {
    text: primary,
    text2: secondary,
    language,
    ai_score_before: baselineReport.aiScore,
    ai_score_after: afterReport.aiScore,
    burstiness_stddev: afterReport.burstinessStdDev,
  };
}

