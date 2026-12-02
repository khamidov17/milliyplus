import type { NextFunction, Request, Response } from 'express';

/**
 * Security response headers, set by hand (no extra dependency).
 *
 * What the app really loads, which is what the CSP allows:
 *   - its own bundle: module scripts and CSS from the same origin;
 *   - Google Fonts: a stylesheet from fonts.googleapis.com and font files
 *     from fonts.gstatic.com (index.html);
 *   - inline style attributes written by React and KaTeX (style-src
 *     'unsafe-inline'; scripts get no such allowance);
 *   - images: its own, data:/blob: previews, and https: because question
 *     media and avatars come from storage and MathText allows https images;
 *   - Supabase Storage (https://*.supabase.co) for the signed direct uploads
 *     of question images/audio and for audio playback. Every other call,
 *     including all database and AI traffic, goes to this origin's /api;
 *   - blob: workers (canvas-confetti).
 * Not allowed: inline or remote scripts, eval, plugins, framing, other origins
 * for connections, form posts elsewhere. The Telegram login widget is not
 * used (sign-in goes through a t.me deep link), so telegram.org is not listed.
 *
 * `public/` static files on Vercel get the same headers from vercel.json;
 * tests/server-offline.test.ts fails if the two drift apart.
 */
export const CSP_DIRECTIVES: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
  'img-src': ["'self'", 'data:', 'blob:', 'https:'],
  'media-src': ["'self'", 'blob:', 'https://*.supabase.co'],
  'connect-src': ["'self'", 'https://*.supabase.co'],
  'worker-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

export const CONTENT_SECURITY_POLICY = Object.entries(CSP_DIRECTIVES)
  .map(([name, sources]) => `${name} ${sources.join(' ')}`)
  .join('; ');

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
};

/**
 * In development the Vite dev server injects an inline React-refresh script
 * and a websocket, which this CSP would block, and the page is plain HTTP, so
 * the CSP and HSTS are production-only. The cheap headers are always on.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  const production = process.env.NODE_ENV === 'production';
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!production && (name === 'Content-Security-Policy' || name === 'Strict-Transport-Security')) continue;
    res.setHeader(name, value);
  }
  next();
}
