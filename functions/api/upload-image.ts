interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<unknown>;
  delete(keys: string | string[]): Promise<void>;
}

interface Env {
  ADMIN_PASSWORD?: string;
  MEDIA_BUCKET?: R2BucketLike;
  R2_PUBLIC_URL?: string;
  PUBLIC_R2_URL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,120}$/;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'Service unavailable.' }, 503);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'Unauthorized.' }, 401);
  }

  if (!env.MEDIA_BUCKET) {
    return json({ ok: false, error: 'Storage unavailable.' }, 503);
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
  const buffer = await fileEntry.arrayBuffer();

  // Overwrites/replaces existing object at posts/${slug}.webp atomically; also remove any legacy ext variants
  await env.MEDIA_BUCKET.put(key, buffer, {
    httpMetadata: {
      contentType: fileEntry.type === 'image/webp' ? 'image/webp' : fileEntry.type,
      cacheControl: 'public, max-age=60, must-revalidate',
    },
  });

  await env.MEDIA_BUCKET.delete([
    `posts/${slug}.jpg`,
    `posts/${slug}.jpeg`,
    `posts/${slug}.png`,
  ]).catch(() => {});

  const baseUrl = (env.R2_PUBLIC_URL || env.PUBLIC_R2_URL || '').replace(/\/$/, '');
  const publicUrl = baseUrl ? `${baseUrl}/${key}` : `/${key}`;

  return json({
    ok: true,
    key,
    url: publicUrl,
  });
}
