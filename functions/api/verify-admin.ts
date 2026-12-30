interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }
  ): Promise<unknown>;
}

interface Env {
  ADMIN_PASSWORD?: string;
  MEDIA_BUCKET?: R2BucketLike;
  R2_PUBLIC_URL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.ADMIN_PASSWORD) {
    return json(
      { ok: false, error: 'ADMIN_PASSWORD is not configured in Cloudflare Pages.' },
      503
    );
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'Invalid admin password.' }, 401);
  }

  const safeEnvKeys = Object.keys(env).filter(
    (k) => !/pass|secret|token|key/i.test(k)
  );

  return json({
    ok: true,
    r2Bound: Boolean(env.MEDIA_BUCKET),
    r2PublicUrl: (env.R2_PUBLIC_URL || '').replace(/\/$/, ''),
    envKeys: safeEnvKeys,
  });
}
