import type { APIRoute } from 'astro';
import { getAnalyticsSummary } from '../../lib/mockStore';

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const GET: APIRoute = async ({ request }) => {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return json({ ok: false, error: 'Service unavailable.' }, 503);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== adminPassword) {
    return json({ ok: false, error: 'Unauthorized.' }, 401);
  }

  try {
    return json(getAnalyticsSummary());
  } catch {
    return json({ ok: false, error: 'Failed to load analytics.' }, 500);
  }
};
