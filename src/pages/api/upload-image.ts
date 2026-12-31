import type { APIRoute } from 'astro';
import { deleteMedia, putMedia } from '../../lib/mockStore';

export const prerender = false;

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,120}$/;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);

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
    return json({ ok: false, error: 'Unauthorized.' }, 401);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ ok: false, error: 'Invalid multipart form data.' }, 400);
  }

  const slug = String(formData.get('slug') || '').trim();
  const fileEntry = formData.get('file');

  if (!SLUG_REGEX.test(slug)) {
    return json({ ok: false, error: 'Invalid post slug.' }, 400);
  }

  if (!(fileEntry instanceof File)) {
    return json({ ok: false, error: 'Image file is required.' }, 400);
  }

  if (!ALLOWED_TYPES.has(fileEntry.type)) {
    return json(
      { ok: false, error: 'Unsupported image type. Use WebP, JPEG, or PNG.' },
      400
    );
  }

  if (fileEntry.size === 0 || fileEntry.size > MAX_FILE_BYTES) {
    return json(
      { ok: false, error: 'Image must be between 1 byte and 5 MB.' },
      400
    );
  }

  const key = `posts/${slug}.webp`;
  const buffer = new Uint8Array(await fileEntry.arrayBuffer());

  putMedia(key, {
    buffer,
    contentType: fileEntry.type === 'image/webp' ? 'image/webp' : fileEntry.type,
    cacheControl: 'public, max-age=60, must-revalidate',
  });

  deleteMedia([
    `posts/${slug}.jpg`,
    `posts/${slug}.jpeg`,
    `posts/${slug}.png`,
  ]);

  const baseUrl = (process.env.R2_PUBLIC_URL || process.env.PUBLIC_R2_URL || '').replace(/\/$/, '');
  const publicUrl = baseUrl ? `${baseUrl}/${key}` : `/api/media/${slug}.webp`;

  return json({
    ok: true,
    key,
    url: publicUrl,
  });
};
