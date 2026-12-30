import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Reserved top-level route names that cannot be used as post slugs.
 */
export const RESERVED_SLUGS = new Set([
  'about',
  'contact',
  'privacy',
  'admin',
  '404',
  'search',
]);

const posts = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/posts' }),
  schema: z.object({
    title: z.string().min(5),
    description: z.string().min(10),
    pubDate: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    /**
     * Optional image path or URL:
     * - Omit to auto-resolve from R2 (`<PUBLIC_R2_URL>/posts/<slug>.webp`) or fallback image
     * - Or provide `/images/posts/...` or `https://...`
     */
    image: z.string().optional(),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
