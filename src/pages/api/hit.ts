import type { APIRoute } from 'astro';
import {
  cleanupOldAnalytics,
  computeHllPoint,
  getIstDateOffset,
  recordHit,
} from '../../lib/mockStore';

export const prerender = false;

const SLUG_REGEX = /^(__home__|[a-z0-9][a-z0-9-]{0,120})$/;
const BOT_REGEX =
  /bot|crawl|spider|slurp|lighthouse|headless|curl|wget|python|node|facebookexternalhit|whatsapp|telegrambot|preview/i;

let lastCleanupDay = '';

export const POST: APIRoute = async ({ request }) => {
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_REGEX.test(ua)) {
    return new Response(null, { status: 204 });
  }

  let slug = '';
  let trackUnique = true;
  try {
    const raw = await request.text();
    const parsed = JSON.parse(raw);
    slug = String(parsed?.slug || '').trim();
    if (parsed?.u === 0) trackUnique = false;
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!SLUG_REGEX.test(slug)) {
    return new Response(null, { status: 400 });
  }

  try {
    const day = getIstDateOffset(0);
    let hllPoint: { bucket: number; rho: number } | undefined;

    if (trackUnique) {
      const ip =
        request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        request.headers.get('CF-Connecting-IP') ||
        'unknown';
      hllPoint = await computeHllPoint(ip, ua, day.slice(0, 7));
    }

    recordHit(slug, day, hllPoint);

    if (lastCleanupDay !== day) {
      cleanupOldAnalytics(getIstDateOffset(27));
      lastCleanupDay = day;
    }
  } catch {
    // Fail silently so visitor browsing is never affected
  }

  return new Response(null, { status: 204 });
};
