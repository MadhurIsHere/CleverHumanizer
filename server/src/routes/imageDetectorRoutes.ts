import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../db.js';
import { analyzeImageForensics, generateImageReportPdf, inspectImageHeader } from '../services/imageForensics.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 52428800 }, // 50 MiB observed limit
});

router.post('/ai-image-detector/jobs/preflight', async (req, res) => {
  const idempotencyKey = (req.headers['idempotency-key'] as string | undefined)?.trim();
  if (idempotencyKey) {
    const existing = await prisma.imageJob.findUnique({ where: { idempotencyKey } });
    if (existing) {
      return res.json({ ok: true, existing_job_id: existing.id, status: existing.status });
    }
  }
  res.json({ ok: true });
});

router.post('/ai-image-detector/jobs', upload.single('file'), async (req, res) => {
  try {
    const idempotencyKey = (req.headers['idempotency-key'] as string | undefined)?.trim() || null;
    if (idempotencyKey) {
      const existing = await prisma.imageJob.findUnique({ where: { idempotencyKey } });
      if (existing) {
        return res.status(202).json({
          job_id: existing.id,
          status: existing.status,
          filename: existing.filename,
        });
      }
    }

    let buffer: Buffer | null = null;
    let filename = String(req.body?.filename || req.file?.originalname || 'uploaded-image');
    const sourceUrl = req.body?.image_url ? String(req.body.image_url).trim() : null;

    if (req.file?.buffer) {
      buffer = req.file.buffer;
    } else if (sourceUrl) {
      const remoteRes = await fetch(sourceUrl);
      if (!remoteRes.ok) {
        return res.status(422).json({ error: { code: 'url_fetch_failed', message: `Failed to load image URL (${remoteRes.status}).` } });
      }
      const arr = await remoteRes.arrayBuffer();
      buffer = Buffer.from(arr);
      if (!req.body?.filename) {
        try {
          filename = new URL(sourceUrl).pathname.split('/').pop() || 'remote-image.jpg';
        } catch {
          filename = 'remote-image.jpg';
        }
      }
    }

    if (!buffer || buffer.length < 16) {
      return res.status(422).json({ error: { code: 'invalid_image', message: 'Please provide a valid image file or public image URL.' } });
    }

    const fileInfo = inspectImageHeader(buffer, filename);
    const jobId = uuidv4();
    const visitorSnapshot = req.visitor!;

    await prisma.imageJob.create({
      data: {
        id: jobId,
        userId: visitorSnapshot.userId,
        guestKey: visitorSnapshot.guestKey,
        idempotencyKey,
        filename,
        sourceUrl,
        mimeType: fileInfo.mimeType,
        format: fileInfo.format,
        width: fileInfo.width,
        height: fileInfo.height,
        sizeBytes: fileInfo.sizeBytes,
        frames: fileInfo.frames,
        status: 'pending',
      },
    });

    const imageBuffer = buffer;
    setTimeout(async () => {
      try {
        const current = await prisma.imageJob.findUnique({ where: { id: jobId } });
        if (!current || current.status === 'cancelled') return;

        await prisma.imageJob.update({
          where: { id: jobId },
          data: { status: 'processing', startedAt: new Date() },
        });

        const analysis = await analyzeImageForensics(imageBuffer, filename, fileInfo);
        const after = await prisma.imageJob.findUnique({ where: { id: jobId } });
        if (!after || after.status === 'cancelled') return;

        await prisma.imageJob.update({
          where: { id: jobId },
          data: {
            status: 'completed',
            finishedAt: new Date(),
            resultJson: JSON.stringify(analysis),
          },
        });
      } catch (err: any) {
        await prisma.imageJob.update({
          where: { id: jobId },
          data: {
            status: 'failed',
            finishedAt: new Date(),
            error: err?.message || 'Image inspection failed',
          },
        });
      }
    }, 350);

    return res.status(202).json({
      job_id: jobId,
      id: jobId,
      status: 'pending',
      filename,
      file: {
        format: fileInfo.format,
        width: fileInfo.width,
        height: fileInfo.height,
        size_bytes: fileInfo.sizeBytes,
        frames: fileInfo.frames,
      },
    });
  } catch (err: any) {
    return res.status(400).json({ error: { code: 'service', message: err?.message || 'Image upload failed' } });
  }
});

router.get('/ai-image-detector/jobs/:jobId', async (req, res) => {
  const job = await prisma.imageJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) return res.status(404).json({ error: { code: 'not_found', message: 'Image job not found' } });

  return res.json({
    job_id: job.id,
    id: job.id,
    status: job.status,
    filename: job.filename,
    error: job.error ? { code: 'service', message: job.error } : null,
    file: {
      format: job.format,
      width: job.width,
      height: job.height,
      size_bytes: job.sizeBytes,
      frames: job.frames,
    },
    result: job.resultJson ? JSON.parse(job.resultJson) : null,
    created_at: job.createdAt.toISOString(),
    started_at: job.startedAt?.toISOString() || null,
    finished_at: job.finishedAt?.toISOString() || null,
  });
});

router.post('/ai-image-detector/jobs/:jobId/cancel', async (req, res) => {
  const job = await prisma.imageJob.findUnique({ where: { id: req.params.jobId } });
  if (!job) return res.status(404).json({ error: 'Not found' });
  if (job.status === 'completed' || job.status === 'failed') {
    return res.json({ job_id: job.id, status: job.status });
  }
  const updated = await prisma.imageJob.update({
    where: { id: job.id },
    data: { status: 'cancelled', finishedAt: new Date() },
  });
  res.json({ job_id: updated.id, status: updated.status });
});

router.get('/ai-image-detector/jobs/:jobId/export/:format', async (req, res) => {
  const job = await prisma.imageJob.findUnique({ where: { id: req.params.jobId } });
  if (!job || !job.resultJson) {
    return res.status(404).json({ error: 'Completed report not found' });
  }
  const result = JSON.parse(job.resultJson);
  const fileInfo = {
    format: job.format || 'UNKNOWN',
    mimeType: job.mimeType || 'image/jpeg',
    width: job.width,
    height: job.height,
    sizeBytes: job.sizeBytes,
    frames: job.frames,
  };

  if (req.params.format === 'json') {
    return res.json({ job_id: job.id, filename: job.filename, file: fileInfo, result });
  }

  const pdf = await generateImageReportPdf({
    jobId: job.id,
    filename: job.filename,
    fileInfo,
    result,
  });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ai-image-report-${job.id}.pdf"`);
  res.send(pdf);
});

export default router;

