import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../db.js';
import { consumeWords } from '../middleware/visitor.js';
import { countWords, detectAIText } from '../services/textEngine.js';

const router = Router();

router.post('/ai-detector/jobs', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const words = countWords(text);
  const minWords = 30;
  const maxWords = 10000;

  if (words < minWords) {
    return res.status(422).json({
      error: { code: 'short_text', message: `Please enter at least ${minWords} words for accurate AI detection.` },
    });
  }
  if (words > maxWords) {
    return res.status(422).json({
      error: { code: 'word_limit', message: `Maximum ${maxWords.toLocaleString()} words allowed per scan.` },
    });
  }

  const jobId = uuidv4();
  const visitorSnapshot = req.visitor!;

  await prisma.detectorJob.create({
    data: {
      id: jobId,
      userId: visitorSnapshot.userId,
      guestKey: visitorSnapshot.guestKey,
      inputText: text,
      language: 'en',
      wordCount: words,
      status: 'pending',
    },
  });

  setTimeout(async () => {
    try {
      const current = await prisma.detectorJob.findUnique({ where: { id: jobId } });
      if (!current || current.status === 'cancelled') return;

      await prisma.detectorJob.update({
        where: { id: jobId },
        data: { status: 'processing', startedAt: new Date() },
      });

      const result = await detectAIText(text);
      const afterCheck = await prisma.detectorJob.findUnique({ where: { id: jobId } });
      if (!afterCheck || afterCheck.status === 'cancelled') return;

      await consumeWords(visitorSnapshot, words);
      await prisma.detectorJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          finishedAt: new Date(),
          resultJson: JSON.stringify(result),
        },
      });
    } catch (err: any) {
      await prisma.detectorJob.update({
        where: { id: jobId },
        data: {
          status: 'failed',
          finishedAt: new Date(),
          error: err?.message || 'Detection failed',
        },
      });
    }
  }, 300);

  return res.status(202).json({
    job_id: jobId,
    status: 'pending',
    language: 'en',
    created_at: new Date().toISOString(),
    started_at: null,
    finished_at: null,
  });
});

router.get('/ai-detector/jobs/:jobId', async (req, res) => {
  const job = await prisma.detectorJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) return res.status(404).json({ error: { code: 'not_found', message: 'Job not found' } });

  const base = {
    job_id: job.id,
    status: job.status,
    language: job.language,
    created_at: job.createdAt.toISOString(),
    started_at: job.startedAt?.toISOString() || null,
    finished_at: job.finishedAt?.toISOString() || null,
  };

  if (job.status !== 'completed') {
    return res.json({ ...base, error: job.error });
  }

  return res.json({
    ...base,
    result: job.resultJson ? JSON.parse(job.resultJson) : null,
  });
});

router.post('/ai-detector/jobs/:jobId/cancel', async (req, res) => {
  const job = await prisma.detectorJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) return res.status(404).json({ error: 'Not found' });
  if (job.status === 'completed' || job.status === 'failed') {
    return res.json({ job_id: job.id, status: job.status });
  }
  const updated = await prisma.detectorJob.update({
    where: { id: job.id },
    data: { status: 'cancelled', finishedAt: new Date() },
  });
  return res.json({ job_id: updated.id, status: updated.status });
});

router.post('/ai-detector/short-texts', (_req, res) => {
  res.json({ recorded: true });
});

export default router;

