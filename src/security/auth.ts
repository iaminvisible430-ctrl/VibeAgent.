import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';

/**
 * Authentication and authorization middleware for administrative dashboard APIs.
 */
export function createAuthMiddleware(getSecret: () => string | undefined, isEnabled: () => boolean) {
  return function dashboardAuth(req: Request, res: Response, next: NextFunction): void {
    // If dashboard authentication is not enabled or no secret configured, allow access
    if (!isEnabled()) {
      return next();
    }

    const expectedSecret = getSecret();
    if (!expectedSecret || expectedSecret.trim() === '') {
      return next();
    }

    // Check Authorization: Bearer <secret>
    const authHeader = req.headers.authorization;
    let providedToken: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      providedToken = authHeader.substring(7).trim();
    } else if (req.headers['x-dashboard-secret']) {
      providedToken = String(req.headers['x-dashboard-secret']).trim();
    } else if (req.query.secret) {
      providedToken = String(req.query.secret).trim();
    }

    if (!providedToken) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Dashboard administrative authentication required. Provide Bearer token or x-dashboard-secret header.',
      });
      return;
    }

    // Safe constant-time string comparison to prevent timing attacks
    const providedBuffer = Buffer.from(providedToken);
    const expectedBuffer = Buffer.from(expectedSecret);

    if (
      providedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Invalid dashboard authentication credentials.',
      });
      return;
    }

    next();
  };
}
