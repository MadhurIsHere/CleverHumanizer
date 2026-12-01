import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../db.js';
import { consumeWords, CSRF_COOKIE, generateCsrfToken, getRemainingWords } from '../middleware/visitor.js';
import { parseUploadedDocument } from '../services/documentParser.js';
import {
  checkGrammar,
  countWords,
  generateDraft,
  getSentenceVariants,
  getWordAlternatives,
  humanizeText,
  paraphraseText,
  rewriteSentenceMode,
} from '../services/textEngine.js';
import { summarizeText, translateText } from '../services/toolsEngine.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/csrf-token', (req, res) => {
  const token = req.cookies?.[CSRF_COOKIE] || generateCsrfToken();
  res.cookie(CSRF_COOKIE, token, { httpOnly: false, sameSite: 'lax', path: '/' });
  res.json({
    token,
    authenticated: Boolean(req.visitor?.userId),
  });
});

router.get('/reset-cache', (_req, res) => {
  res.json({ ok: true });
});

router.post('/fingerprint-init', (_req, res) => {
  res.json({ success: true });
});

router.post('/get-guest-limit', async (req, res) => {
  const quota = await getRemainingWords(req.visitor!);
  res.json({ limit: quota.remaining, total: quota.total });
});

router.get('/refresh-user-limit', async (req, res) => {
  const quota = await getRemainingWords(req.visitor!);
  res.json({ limit: quota.remaining, total: quota.total });
});

async function handleRewrite(req: any, res: any) {
  try {
    let text = String(req.body?.text || '');
    const html = req.body?.html ? String(req.body.html) : null;
    const style = String(req.body?.style || 'casual');
    const typeGeneration = String(req.body?.type_generation || 'humanize');

    if (req.file && !text.trim()) {
      text = await parseUploadedDocument(req.file.buffer, req.file.originalname);
    }

    if (typeGeneration === 'generation' || req.body?.is_generation) {
      const title = String(req.body?.generation_title || 'Untitled Draft');
      const descr = String(req.body?.generation_descr || '');
      const genType = String(req.body?.generation_type || 'article');
      const genWords = Number(req.body?.generation_words || 300);
      const genLang = String(req.body?.generation_language || 'English');
      const jobId = uuidv4();
      const numericId = Math.floor(60_000_000 + Math.random() * 9_000_000);

      await prisma.writingJob.create({
        data: {
          id: jobId,
          numericId,
          userId: req.visitor?.userId,
          guestKey: req.visitor?.guestKey,
          typeGeneration: 'generation',
          style,
          inputText: `${title}\n${descr}`,
          optionsJson: JSON.stringify({ genType, title, descr, genWords, genLang }),
          status: 'processing',
          wordCount: genWords,
          startedAt: new Date(),
        },
      });

      setTimeout(async () => {
        try {
          const draft = await generateDraft({ type: genType, title, descr, words: genWords, language: genLang });
          await prisma.writingJob.update({
            where: { id: jobId },
            data: {
              status: 'completed',
              finishedAt: new Date(),
              resultJson: JSON.stringify({
                text: draft.text,
                id: req.visitor?.userId ? jobId : null,
                guest_text_id: numericId,
                tags: [],
                language: draft.language,
              }),
            },
          });
        } catch (err: any) {
          await prisma.writingJob.update({
            where: { id: jobId },
            data: { status: 'failed', finishedAt: new Date(), error: err?.message || 'Generation failed' },
          });
        }
      }, 250);

      return res.status(202).json({ queued: true, job_id: jobId, status: 'pending' });
    }

    const words = countWords(text);
    const minWords = typeGeneration === 'humanize' ? 30 : 10;
    if (words < minWords) {
      return res.status(422).json({
        message: `Please enter at least ${minWords} words.`,
        min_words: minWords,
      });
    }
    if (words > 10000) {
      return res.status(422).json({
        message: 'Text exceeds the 10,000 word per-request limit.',
        max_words: 10000,
      });
    }

    const quota = await getRemainingWords(req.visitor!);
    if (quota.remaining < words) {
      return res.status(429).json({ message: 'Word limit reached for this session.' });
    }

    const jobId = uuidv4();
    const numericId = Math.floor(60_000_000 + Math.random() * 9_000_000);
    const options = {
      is_paraphraser: Boolean(req.body?.is_paraphraser),
      paraphrase_strength: req.body?.paraphrase_strength || 'medium',
      paraphrase_length: req.body?.paraphrase_length || 'same',
      paraphrase_freeze: Array.isArray(req.body?.paraphrase_freeze) ? req.body.paraphrase_freeze : [],
      paraphrase_instructions: String(req.body?.paraphrase_instructions || ''),
      is_grammar: Boolean(req.body?.is_grammar),
      grammar_goal: String(req.body?.grammar_goal || 'general'),
    };

    await prisma.writingJob.create({
      data: {
        id: jobId,
        numericId,
        userId: req.visitor?.userId,
        guestKey: req.visitor?.guestKey,
        typeGeneration,
        style,
        inputText: text,
        inputHtml: html || `<p>${text}</p>`,
        optionsJson: JSON.stringify(options),
        status: 'processing',
        wordCount: words,
        startedAt: new Date(),
      },
    });

    // Background async processing to mirror live queued /rewrite -> poll /humanize-jobs/{id} lifecycle
    const visitorSnapshot = req.visitor!;
    setTimeout(async () => {
      try {
        let dataPayload: Record<string, unknown>;
        if (typeGeneration === 'paraphraser' || options.is_paraphraser) {
          const result = await paraphraseText({
            text,
            style,
            strength: String(options.paraphrase_strength),
            length: String(options.paraphrase_length),
            freeze: options.paraphrase_freeze,
            instructions: options.paraphrase_instructions,
          });
          dataPayload = {
            ...result,
            id: visitorSnapshot.userId ? jobId : null,
            guest_text_id: numericId,
            tags: [],
          };
        } else if (typeGeneration === 'grammar' || options.is_grammar) {
          const result = await checkGrammar(text, options.grammar_goal, style);
          dataPayload = {
            ...result,
            id: visitorSnapshot.userId ? jobId : null,
            guest_text_id: numericId,
            tags: [],
          };
        } else {
          const result = await humanizeText(text, style);
          dataPayload = {
            text: result.text,
            text2: result.text2,
            id: visitorSnapshot.userId ? jobId : null,
            guest_text_id: numericId,
            tags: [],
            language: result.language,
            ai_score_before: result.ai_score_before,
            ai_score_after: result.ai_score_after,
            burstiness_stddev: result.burstiness_stddev,
          };
        }

        await consumeWords(visitorSnapshot, words);
        await prisma.writingJob.update({
          where: { id: jobId },
          data: {
            status: 'completed',
            finishedAt: new Date(),
            resultJson: JSON.stringify(dataPayload),
          },
        });
      } catch (err: any) {
        await prisma.writingJob.update({
          where: { id: jobId },
          data: {
            status: 'failed',
            finishedAt: new Date(),
            error: err?.message || 'Processing failed',
          },
        });
      }
    }, 350);

    return res.status(202).json({
      queued: true,
      job_id: jobId,
      status: 'pending',
    });
  } catch (err: any) {
    return res.status(400).json({ message: err?.message || 'Unable to enqueue rewrite job.' });
  }
}

router.post('/rewrite', upload.single('file'), handleRewrite);
router.post('/:locale/rewrite', upload.single('file'), handleRewrite);

router.get('/humanize-jobs/:jobId', async (req, res) => {
  const job = await prisma.writingJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  const base = {
    job_id: job.id,
    status: job.status,
    error: job.error,
    created_at: job.createdAt.toISOString(),
    started_at: job.startedAt?.toISOString() || null,
    finished_at: job.finishedAt?.toISOString() || null,
  };

  if (job.status !== 'completed') {
    return res.json(base);
  }

  const quota = await getRemainingWords(req.visitor!);
  return res.json({
    ...base,
    data: job.resultJson ? JSON.parse(job.resultJson) : {},
    type_generation: job.typeGeneration,
    remaining_words: quota.remaining,
  });
});

router.post('/save-rewritten-html', async (req, res) => {
  const textId = req.body?.text_id;
  const rewrittenHtml = String(req.body?.rewritten_html || '');
  if (!textId) return res.status(422).json({ success: false });

  const job = await prisma.writingJob.findFirst({
    where: Number.isFinite(Number(textId)) ? { numericId: Number(textId) } : { id: String(textId) },
  });
  if (job) {
    await prisma.writingJob.update({ where: { id: job.id }, data: { rewrittenHtml } });
  }
  res.json({ success: true });
});

async function handleParseDocument(req: any, res: any) {
  if (!req.file) {
    return res.status(422).json({ message: 'No document file uploaded.' });
  }
  try {
    const text = await parseUploadedDocument(req.file.buffer, req.file.originalname);
    const words = countWords(text);
    return res.json({ text, words, filename: req.file.originalname });
  } catch (err: any) {
    return res.status(422).json({ message: err?.message || 'Failed to read document.' });
  }
}

router.post('/parse-document', upload.single('file'), handleParseDocument);
router.post('/:locale/parse-document', upload.single('file'), handleParseDocument);

// Interactive Paraphraser & Grammar endpoints
router.post('/api/grammar/rewrite', async (req, res) => {
  const sentence = String(req.body?.sentence || '').trim();
  const mode = String(req.body?.mode || 'improve');
  const goal = String(req.body?.goal || 'general');
  if (!sentence) return res.status(422).json({ error: 'Sentence required' });
  const result = await rewriteSentenceMode(sentence, mode, goal);
  res.json(result);
});

router.post('/api/paraphrase/word-alts', async (req, res) => {
  const word = String(req.body?.word || '').trim();
  const sentence = String(req.body?.sentence || '').trim();
  if (!word) return res.status(422).json({ alternatives: [] });
  const result = await getWordAlternatives(word, sentence);
  res.json(result);
});

router.post('/api/paraphrase/variants', async (req, res) => {
  const sentence = String(req.body?.sentence || '').trim();
  const modes = Array.isArray(req.body?.modes) ? req.body.modes : ['natural', 'restructured', 'concise'];
  const style = String(req.body?.style || 'standard');
  if (!sentence) return res.status(422).json({ variants: [] });
  const result = await getSentenceVariants(sentence, modes, style);
  res.json(result);
});

router.post('/api/paraphrase/refine', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const style = String(req.body?.style || 'standard');
  const strength = String(req.body?.strength || 'medium');
  const length = String(req.body?.length || 'same');
  const freeze = Array.isArray(req.body?.freeze) ? req.body.freeze : [];
  const instructions = String(req.body?.instructions || '');
  if (!text) return res.status(422).json({ error: 'Text required' });
  const result = await paraphraseText({ text, style, strength, length, freeze, instructions });
  res.json(result);
});

router.post('/guest-texts/feedback', async (req, res) => {
  const rating = req.body?.rating === 'down' ? 'down' : 'up';
  const tool = String(req.body?.tool || 'humanize');
  const guestTextId = req.body?.guest_text_id ? Number(req.body.guest_text_id) : null;
  const comment = req.body?.comment ? String(req.body.comment) : null;

  await prisma.feedback.create({
    data: {
      userId: req.visitor?.userId,
      guestKey: req.visitor?.guestKey,
      guestTextId,
      tool,
      rating,
      comment,
    },
  });
  res.json({ success: true });
});

router.post('/share', async (req, res) => {
  const tool = String(req.body?.tool || 'humanize');
  const inputText = String(req.body?.input_text || '');
  const outputText = String(req.body?.output_text || '');
  const metadata = req.body?.metadata ? JSON.stringify(req.body.metadata) : null;
  if (!outputText.trim()) return res.status(422).json({ error: 'Nothing to share' });

  const id = crypto.randomBytes(5).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await prisma.shareLink.create({
    data: { id, tool, inputText, outputText, metadataJson: metadata, expiresAt },
  });
  res.json({ id, url: `/s/${id}`, expires_at: expiresAt.toISOString() });
});

router.get('/share/:id', async (req, res) => {
  const item = await prisma.shareLink.findUnique({ where: { id: req.params.id } });
  if (!item || item.expiresAt < new Date()) {
    return res.status(404).json({ error: 'Shared result expired or not found.' });
  }
  res.json({
    id: item.id,
    tool: item.tool,
    input_text: item.inputText,
    output_text: item.outputText,
    metadata: item.metadataJson ? JSON.parse(item.metadataJson) : null,
    expires_at: item.expiresAt.toISOString(),
  });
});

// Utility APIs for /tools sub-pages
router.post('/api/tools/summarize', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const mode = (req.body?.mode || 'bullets') as 'bullets' | 'paragraph' | 'tldr';
  if (!text) return res.status(422).json({ error: 'Text required' });
  const result = await summarizeText(text, mode);
  res.json(result);
});

router.post('/api/tools/translate', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const sourceLang = String(req.body?.source_lang || 'en');
  const targetLang = String(req.body?.target_lang || 'es');
  if (!text) return res.status(422).json({ error: 'Text required' });
  const result = await translateText(text, sourceLang, targetLang);
  res.json(result);
});

export default router;

