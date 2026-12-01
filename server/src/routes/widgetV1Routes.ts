import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../db.js';
import { countWords, detectAIText, humanizeText } from '../services/textEngine.js';

const router = Router();
const WIDGET_JWT_SECRET = process.env.JWT_SECRET || 'cleverhumanizer-local-dev-secret-change-me';

interface WidgetTokenPayload {
  sessionId: string;
  widgetId: string;
  tool: 'humanize' | 'detect';
}

function getWidgetToken(req: any): WidgetTokenPayload | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(header.slice(7).trim(), WIDGET_JWT_SECRET) as WidgetTokenPayload;
  } catch {
    return null;
  }
}

router.post('/v1/widget/sessions', async (req, res) => {
  const widgetPublicId = String(req.body?.widget_id || '').trim();
  const widget = await prisma.embedWidget.findUnique({ where: { publicId: widgetPublicId } });
  if (!widget) {
    return res.status(404).json({ error: { code: 'widget_disabled', message: 'Widget not found.' } });
  }
  if (!widget.enabled) {
    return res.status(403).json({ error: { code: 'widget_disabled', message: 'This widget has been disabled.' } });
  }

  const origin = String(req.headers.origin || req.body?.origin || 'http://localhost:5173');
  const sessionId = uuidv4();
  const ttl = 1800;
  const expiresAt = new Date(Date.now() + ttl * 1000);

  await prisma.widgetSession.create({
    data: { id: sessionId, widgetId: widget.id, origin, expiresAt },
  });

  const token = jwt.sign(
    { sessionId, widgetId: widget.id, tool: widget.tool === 'detect' ? 'detect' : 'humanize' },
    WIDGET_JWT_SECRET,
    { expiresIn: ttl }
  );

  res.json({
    session_id: sessionId,
    token,
    expires_in: ttl,
    tool: widget.tool,
    show_credit: widget.showCredit,
    config: {
      humanize: { min_words: 30, max_words: 5000, styles: ['normal'] },
      detect: { min_words: 30, max_words: 5000 },
    },
  });
});

async function handleWidgetJob(tool: 'humanize' | 'detect', req: any, res: any) {
  const session = getWidgetToken(req);
  if (!session) {
    return res.status(401).json({ error: { code: 'session_expired', message: 'Widget session expired.' } });
  }
  const text = String(req.body?.text || '').trim();
  const words = countWords(text);
  const minW = 30;
  if (words < minW || words > 5000) {
    return res.status(422).json({ error: { code: 'word_limit', message: `Please enter at least ${minW} words.` } });
  }

  await prisma.embedWidget.update({
    where: { id: session.widgetId },
    data: { usageCount: { increment: 1 } },
  });

  const jobId = uuidv4();
  if (tool === 'detect') {
    await prisma.detectorJob.create({
      data: { id: jobId, inputText: text, wordCount: words, status: 'pending', guestKey: `widget:${session.widgetId}` },
    });
    setTimeout(async () => {
      try {
        const result = await detectAIText(text);
        await prisma.detectorJob.update({
          where: { id: jobId },
          data: { status: 'completed', finishedAt: new Date(), resultJson: JSON.stringify(result) },
        });
      } catch (err: any) {
        await prisma.detectorJob.update({
          where: { id: jobId },
          data: { status: 'failed', finishedAt: new Date(), error: err?.message },
        });
      }
    }, 300);
  } else {
    await prisma.writingJob.create({
      data: { id: jobId, typeGeneration: 'humanize', style: 'casual', inputText: text, wordCount: words, status: 'pending', guestKey: `widget:${session.widgetId}` },
    });
    setTimeout(async () => {
      try {
        const out = await humanizeText(text, 'casual');
        await prisma.writingJob.update({
          where: { id: jobId },
          data: { status: 'completed', finishedAt: new Date(), resultJson: JSON.stringify(out) },
        });
      } catch (err: any) {
        await prisma.writingJob.update({
          where: { id: jobId },
          data: { status: 'failed', finishedAt: new Date(), error: err?.message },
        });
      }
    }, 300);
  }

  return res.status(202).json({ id: jobId, status: 'queued' });
}

router.post('/v1/humanize', (req, res) => handleWidgetJob('humanize', req, res));
router.post('/v1/detect', (req, res) => handleWidgetJob('detect', req, res));

router.get('/v1/jobs/:jobId', async (req, res) => {
  const session = getWidgetToken(req);
  if (!session) return res.status(401).json({ error: { code: 'session_expired' } });

  const wJob = await prisma.writingJob.findUnique({ where: { id: req.params.jobId } });
  if (wJob) {
    if (wJob.status === 'completed') {
      const data = wJob.resultJson ? JSON.parse(wJob.resultJson) : {};
      return res.json({ id: wJob.id, status: 'succeeded', result: { text: data.text } });
    }
    return res.json({ id: wJob.id, status: wJob.status === 'pending' ? 'queued' : wJob.status });
  }

  const dJob = await prisma.detectorJob.findUnique({ where: { id: req.params.jobId } });
  if (dJob) {
    if (dJob.status === 'completed') {
      const result = dJob.resultJson ? JSON.parse(dJob.resultJson) : {};
      return res.json({ id: dJob.id, status: 'succeeded', result });
    }
    return res.json({ id: dJob.id, status: dJob.status === 'pending' ? 'queued' : dJob.status });
  }

  return res.status(404).json({ error: { code: 'job_expired' } });
});

router.post('/v1/jobs/:jobId/cancel', async (req, res) => {
  const session = getWidgetToken(req);
  if (!session) return res.status(401).json({ error: { code: 'session_expired' } });
  await Promise.allSettled([
    prisma.writingJob.updateMany({ where: { id: req.params.jobId }, data: { status: 'cancelled' } }),
    prisma.detectorJob.updateMany({ where: { id: req.params.jobId }, data: { status: 'cancelled' } }),
  ]);
  res.json({ id: req.params.jobId, status: 'cancelled' });
});

export default router;

