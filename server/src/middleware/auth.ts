
import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { AuthRequest, UserPayload, UserRole } from '../types';

const COOKIE_NAME = 'civicconnect_session';
export { COOKIE_NAME };

const sessionCookieOptions = {
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: 'none' as const,
  maxAge: 8 * 60 * 60 * 1000,
  path: '/'
};

export function issueSession(res: Response, user: UserPayload): string {
  const token = jwt.sign(user, env.jwtSecret, {
    expiresIn: '8h',
    issuer: 'civicconnect-ai'
  });

  // Keep cookie authentication available for same-origin deployments.
  res.cookie(COOKIE_NAME, token, sessionCookieOptions);

  // Return the token so the frontend can use Authorization: Bearer.
  return token;
}

export function clearSession(res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'none',
    path: '/'
  });
}

export function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  const authorization = req.headers.authorization;
  const bearerToken =
    authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim()
      : undefined;

  // Prefer the Bearer token; fall back to the cookie.
  const token = bearerToken || req.cookies?.[COOKIE_NAME];

  if (!token) {
    res.status(401).json({
      error: 'Please sign in to continue.'
    });
    return;
  }

  try {
    req.user = jwt.verify(token, env.jwtSecret, {
      issuer: 'civicconnect-ai'
    }) as UserPayload;

    next();
  } catch {
    if (!bearerToken) {
      clearSession(res);
    }

    res.status(401).json({
      error: 'Your session has expired. Please sign in again.'
    });
  }
}

export function allowRoles(...roles: UserRole[]) {
  return (
    req: AuthRequest,
    res: Response,
    next: NextFunction
  ): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.'
      });
      return;
    }

    next();
  };
}
