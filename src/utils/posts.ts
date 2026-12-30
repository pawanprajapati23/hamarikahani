import { getCollection, type CollectionEntry } from 'astro:content';
import { RESERVED_SLUGS } from '../content.config';
import { SITE } from '../config/site';

export type PostEntry = CollectionEntry<'posts'>;

/**
 * Returns all published (non-draft) posts sorted newest first,
 * skipping any slug that collides with a reserved top-level page.
 */
export async function getPublishedPosts(): Promise<PostEntry[]> {
  const entries = await getCollection(
    'posts',
    ({ id, data }) => !data.draft && !RESERVED_SLUGS.has(id)
  );
  return entries.sort(
    (a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime()
  );
}

/**
 * Returns all posts (including drafts) for the /admin dashboard.
 */
export async function getAllPostsForAdmin(): Promise<PostEntry[]> {
  const entries = await getCollection(
    'posts',
    ({ id }) => !RESERVED_SLUGS.has(id)
  );
  return entries.sort(
    (a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime()
  );
}

/**
 * Resolves the post's image URL:
 * 1. Explicit frontmatter `image` if set
 * 2. Cloudflare R2 URL (`<PUBLIC_R2_URL>/posts/<slug>.webp`) if configured
 * 3. Default local placeholder image
 */
export function resolvePostImage(post: PostEntry): string {
  if (post.data.image && post.data.image.trim().length > 0) {
    return post.data.image.trim();
  }
  if (SITE.r2PublicUrl) {
    return `${SITE.r2PublicUrl}/posts/${post.id}.webp`;
  }
  return SITE.defaultPostImage;
}

/**
 * Picks the primary featured post (latest marked `featured: true`, falling back to latest post).
 */
export function getFeaturedPost(posts: PostEntry[]): PostEntry | undefined {
  return posts.find((post) => post.data.featured) ?? posts[0];
}

/**
 * Returns top trending posts for the sidebar and footer.
 */
export function getTrendingPosts(posts: PostEntry[], limit = 5): PostEntry[] {
  return posts.slice(0, limit);
}

/**
 * Finds related posts sharing overlapping tags, falling back to latest posts.
 */
export function getRelatedPosts(
  currentPost: PostEntry,
  allPosts: PostEntry[],
  limit = 3
): PostEntry[] {
  const currentTags = new Set(currentPost.data.tags.map((t) => t.toLowerCase()));

  return allPosts
    .filter((post) => post.id !== currentPost.id)
    .map((post) => {
      let score = 0;
      for (const tag of post.data.tags) {
        if (currentTags.has(tag.toLowerCase())) score += 1;
      }
      return { post, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.post.data.pubDate.getTime() - a.post.data.pubDate.getTime();
    })
    .slice(0, limit)
    .map((item) => item.post);
}

/**
 * Aggregates popular tags with counts sorted by frequency.
 */
export function getPopularTags(posts: PostEntry[], limit = 12) {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const clean = tag.trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, count]) => ({ name, count }));
}

/**
 * Estimates article reading time at ~200 words per minute.
 */
export function calculateReadingTime(body = ''): string {
  const plainText = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>\-\[\]()!]/g, ' ');
  const words = plainText.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return `${minutes} min read`;
}

/**
 * Formats dates in a clean Indian editorial style (e.g., "29 Dec 2026").
 */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
