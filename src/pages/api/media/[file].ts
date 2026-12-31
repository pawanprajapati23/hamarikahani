import type { APIRoute } from 'astro';
import { getMedia } from '../../../lib/mockStore';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const file = params.file || '';
  if (!/^[a-z0-9][a-z0-9-]{0,120}\.webp$/.test(file)) {
    return new Response('Not found', { status: 404 });
  }

  const stored = getMedia(`posts/${file}`);
  if (!stored) {
    return new Response('Not found', { status: 404 });
  }

  return new Response(Buffer.from(stored.buffer), {
    status: 200,
    headers: {
      'Content-Type': stored.contentType,
      'Cache-Control': stored.cacheControl,
    },
  });
};
