import type { APIRoute } from 'astro';
import {
  getPublishedPosts,
  resolvePostImage,
  formatDate,
  calculateReadingTime,
} from '../utils/posts';

export const prerender = true;

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();
  const payload = posts.map((post) => ({
    slug: post.id,
    title: post.data.title,
    description: post.data.description,
    primaryTag: post.data.tags[0] ?? '',
    tags: post.data.tags,
    date: formatDate(post.data.pubDate),
    readingTime: calculateReadingTime(post.body),
    image: resolvePostImage(post),
    featured: Boolean(post.data.featured),
  }));

  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
