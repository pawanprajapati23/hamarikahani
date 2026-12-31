import type { APIRoute } from 'astro';

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) {
    return json({ ok: false, error: 'Service unavailable.' }, 503);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== adminPassword) {
    return json({ ok: false, error: 'Invalid password.' }, 401);
  }

  return json({
    ok: true,
    r2Bound: true,
  });
};
