import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { prisma } from '../db.js';
import { getRemainingWords, SESSION_COOKIE, signAuthToken } from '../middleware/visitor.js';
import { getLLMStatus } from '../services/llmProvider.js';

const router = Router();

router.get('/api/health', async (_req, res) => {
  const llm = getLLMStatus();
  res.json({ ok: true, llm });
});

router.post('/api/auth/register', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const passwordConfirmation = String(req.body?.password_confirmation ?? password);
  const name = req.body?.name ? String(req.body.name).trim() : email.split('@')[0];
  const termsAccepted = req.body?.terms_accepted !== false;
  const marketingConsent = Boolean(req.body?.marketing_emails_consent);

  if (!email || !email.includes('@')) {
    return res.status(422).json({ message: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(422).json({ message: 'Password must be at least 6 characters.' });
  }
  if (password !== passwordConfirmation) {
    return res.status(422).json({ message: 'Password confirmation does not match.' });
  }
  if (!termsAccepted) {
    return res.status(422).json({ message: 'Please agree to the Terms of Service and Privacy Policy.' });
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(422).json({ message: 'An account with that email already exists.' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email, name, passwordHash, marketingConsent },
  });

  const token = signAuthToken({ userId: user.id, email: user.email });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 14 * 86400 * 1000, path: '/' });
  res.status(201).json({
    user: { id: user.id, email: user.email, name: user.name, dailyWordLimit: user.dailyWordLimit, wordsUsed: user.wordsUsed },
  });
});

router.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  const token = signAuthToken({ userId: user.id, email: user.email });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', maxAge: 14 * 86400 * 1000, path: '/' });
  res.json({
    user: { id: user.id, email: user.email, name: user.name, dailyWordLimit: user.dailyWordLimit, wordsUsed: user.wordsUsed },
  });
});

router.post('/api/auth/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/api/auth/me', async (req, res) => {
  if (!req.visitor?.userId) {
    const quota = await getRemainingWords(req.visitor!);
    return res.json({ authenticated: false, user: null, quota });
  }
  const user = await prisma.user.findUnique({ where: { id: req.visitor.userId } });
  if (!user) {
    return res.json({ authenticated: false, user: null });
  }
  const quota = await getRemainingWords(req.visitor);
  res.json({
    authenticated: true,
    user: { id: user.id, email: user.email, name: user.name, dailyWordLimit: user.dailyWordLimit, wordsUsed: user.wordsUsed },
    quota,
  });
});

router.get('/api/history', async (req, res) => {
  const whereUser = req.visitor?.userId ? { userId: req.visitor.userId } : { guestKey: req.visitor!.guestKey };

  const [writing, detector, images] = await Promise.all([
    prisma.writingJob.findMany({ where: whereUser, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.detectorJob.findMany({ where: whereUser, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.imageJob.findMany({ where: whereUser, orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);

  const items = [
    ...writing.map((j) => {
      const data = j.resultJson ? JSON.parse(j.resultJson) : null;
      return {
        id: j.id,
        kind: j.typeGeneration,
        style: j.style,
        status: j.status,
        wordCount: j.wordCount,
        previewInput: j.inputText.slice(0, 180),
        previewOutput: (data?.text || '').slice(0, 180),
        createdAt: j.createdAt.toISOString(),
        data,
      };
    }),
    ...detector.map((j) => {
      const result = j.resultJson ? JSON.parse(j.resultJson) : null;
      return {
        id: j.id,
        kind: 'ai-detector',
        style: result ? `${result.ai_score}% AI` : j.status,
        status: j.status,
        wordCount: j.wordCount,
        previewInput: j.inputText.slice(0, 180),
        previewOutput: result ? `Verdict: ${result.verdict} (${result.ai_score}% AI / ${result.human_probability_percent}% Human)` : '',
        createdAt: j.createdAt.toISOString(),
        data: result,
      };
    }),
    ...images.map((j) => {
      const result = j.resultJson ? JSON.parse(j.resultJson) : null;
      return {
        id: j.id,
        kind: 'ai-image-detector',
        style: j.format || 'IMAGE',
        status: j.status,
        wordCount: 0,
        previewInput: `${j.filename} (${j.width || '?'}x${j.height || '?'})`,
        previewOutput: result ? `${result.verdict} (${result.ai_percent}% synthetic score)` : '',
        createdAt: j.createdAt.toISOString(),
        data: result,
      };
    }),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({ items });
});

router.delete('/api/history/:id', async (req, res) => {
  const { id } = req.params;
  await Promise.allSettled([
    prisma.writingJob.deleteMany({ where: { id } }),
    prisma.detectorJob.deleteMany({ where: { id } }),
    prisma.imageJob.deleteMany({ where: { id } }),
  ]);
  res.json({ deleted: true });
});

// Embed Widgets management
router.get('/api/widgets', async (req, res) => {
  const where = req.visitor?.userId
    ? { OR: [{ userId: req.visitor.userId }, { publicId: { in: ['26906f8d9c0446e492aa39626cceff26', 'ee6c9758164d412aaa4c58c9c67b68c6'] } }] }
    : { publicId: { in: ['26906f8d9c0446e492aa39626cceff26', 'ee6c9758164d412aaa4c58c9c67b68c6'] } };

  const widgets = await prisma.embedWidget.findMany({ where, orderBy: { createdAt: 'desc' } });
  res.json({
    widgets: widgets.map((w) => ({
      ...w,
      allowedOrigins: JSON.parse(w.allowedOriginsJson),
    })),
  });
});

router.post('/api/widgets', async (req, res) => {
  if (!req.visitor?.userId) {
    return res.status(401).json({ message: 'Please sign in to create custom embed widgets.' });
  }
  const name = String(req.body?.name || 'Custom Embed Widget').trim();
  const tool = req.body?.tool === 'detect' ? 'detect' : 'humanize';
  const themeDefault = ['light', 'dark', 'auto'].includes(req.body?.themeDefault) ? req.body.themeDefault : 'light';
  const origins = Array.isArray(req.body?.allowedOrigins) && req.body.allowedOrigins.length
    ? req.body.allowedOrigins
    : ['*', 'http://localhost:5173'];

  const publicId = crypto.randomBytes(16).toString('hex');
  const widget = await prisma.embedWidget.create({
    data: {
      publicId,
      userId: req.visitor.userId,
      name,
      tool,
      allowedOriginsJson: JSON.stringify(origins),
      themeDefault,
      showCredit: true,
      enabled: true,
    },
  });
  res.status(201).json({ widget: { ...widget, allowedOrigins: origins } });
});

router.delete('/api/widgets/:id', async (req, res) => {
  if (!req.visitor?.userId) return res.status(401).json({ message: 'Unauthorized' });
  await prisma.embedWidget.deleteMany({ where: { id: req.params.id, userId: req.visitor.userId } });
  res.json({ deleted: true });
});

router.post('/api/waitlist', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return res.status(422).json({ message: 'Valid email required.' });
  await prisma.apiWaitlist.upsert({
    where: { email },
    update: { useCase: req.body?.use_case || null, website: req.body?.website || null },
    create: { email, useCase: req.body?.use_case || null, website: req.body?.website || null },
  });
  res.json({ joined: true, message: 'You have been added to the Clever API early-access waitlist.' });
});

router.post('/subscribe', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(422).json({ message: 'Please enter a valid email address.' });
  }
  const requestedLanguage = req.body?.requested_language ? String(req.body.requested_language) : null;
  const tool = req.body?.tool ? String(req.body.tool) : null;
  const token = crypto.randomBytes(16).toString('hex');

  const sub = await prisma.newsletterSubscription.upsert({
    where: { email },
    update: { status: 'subscribed', requestedLanguage: requestedLanguage || undefined, tool: tool || undefined },
    create: { email, status: 'subscribed', requestedLanguage, tool, token },
  });

  res.json({
    ok: true,
    status: sub.status,
    token: sub.token,
    message: requestedLanguage
      ? `Subscribed! We'll notify ${email} as soon as ${requestedLanguage} launches.`
      : 'Subscribed! Thanks for joining updates.',
  });
});

router.post('/newsletter/status', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const sub = email ? await prisma.newsletterSubscription.findUnique({ where: { email } }) : null;
  res.json({ status: sub?.status || 'none' });
});

export default router;

