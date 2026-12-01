import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cleverhumanizer-local-dev-secret-change-me';
export const SESSION_COOKIE = 'clever_auth';
export const CSRF_COOKIE = 'clever_csrf';

export interface AuthUserPayload {
  userId: string;
  email: string;
}

export interface VisitorContext {
  userId: string | null;
  userEmail: string | null;
  guestToken: string | null;
  fingerprint: string | null;
  guestKey: string;
}

declare global {
  namespace Express {
    interface Request {
      visitor?: VisitorContext;
    }
  }
}

export function signAuthToken(payload: AuthUserPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '14d' });
}

export function verifyAuthToken(token: string): AuthUserPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthUserPayload;
  } catch {
    return null;
  }
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export async function attachVisitorContext(req: Request, res: Response, next: NextFunction) {
  try {
    let userId: string | null = null;
    let userEmail: string | null = null;

    const authHeader = req.headers.authorization;
    const cookieToken = req.cookies?.[SESSION_COOKIE];
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const rawJwt = bearerToken || cookieToken;

    if (rawJwt) {
      const decoded = verifyAuthToken(rawJwt);
      if (decoded?.userId) {
        const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
        if (user) {
          userId = user.id;
          userEmail = user.email;
        }
      }
    }

    const guestToken = (req.headers['x-guest-access-token'] as string | undefined)?.trim() || null;
    const fingerprint = (req.headers['x-client-fingerprint'] as string | undefined)?.trim() || null;
    const ipFallback = req.ip || '127.0.0.1';
    const guestKey = guestToken
      ? `gt:${guestToken.slice(0, 48)}`
      : fingerprint
      ? `fp:${fingerprint.slice(0, 48)}`
      : `ip:${ipFallback}`;

    if (!req.cookies?.[CSRF_COOKIE]) {
      const csrf = generateCsrfToken();
      res.cookie(CSRF_COOKIE, csrf, { httpOnly: false, sameSite: 'lax', path: '/' });
    }

    req.visitor = { userId, userEmail, guestToken, fingerprint, guestKey };
    next();
  } catch (err) {
    next(err);
  }
}

export async function getRemainingWords(visitor: VisitorContext): Promise<{ remaining: number; total: number }> {
  if (visitor.userId) {
    const user = await prisma.user.findUnique({ where: { id: visitor.userId } });
    if (user) {
      const rem = Math.max(0, user.dailyWordLimit - user.wordsUsed);
      return { remaining: rem, total: user.dailyWordLimit };
    }
  }

  let guest = await prisma.guestQuota.findUnique({ where: { guestKey: visitor.guestKey } });
  if (!guest) {
    guest = await prisma.guestQuota.create({
      data: {
        guestKey: visitor.guestKey,
        guestToken: visitor.guestToken,
        fingerprint: visitor.fingerprint,
        wordsLimit: 50000,
        wordsUsed: 0,
      },
    });
  }
  return {
    remaining: Math.max(0, guest.wordsLimit - guest.wordsUsed),
    total: guest.wordsLimit,
  };
}

export async function consumeWords(visitor: VisitorContext, words: number): Promise<number> {
  if (visitor.userId) {
    const updated = await prisma.user.update({
      where: { id: visitor.userId },
      data: { wordsUsed: { increment: words } },
    });
    return Math.max(0, updated.dailyWordLimit - updated.wordsUsed);
  }

  const existing = await prisma.guestQuota.findUnique({ where: { guestKey: visitor.guestKey } });
  if (!existing) {
    const created = await prisma.guestQuota.create({
      data: {
        guestKey: visitor.guestKey,
        guestToken: visitor.guestToken,
        fingerprint: visitor.fingerprint,
        wordsUsed: words,
      },
    });
    return Math.max(0, created.wordsLimit - created.wordsUsed);
  }

  const updated = await prisma.guestQuota.update({
    where: { guestKey: visitor.guestKey },
    data: { wordsUsed: { increment: words }, lastActiveAt: new Date() },
  });
  return Math.max(0, updated.wordsLimit - updated.wordsUsed);
}

