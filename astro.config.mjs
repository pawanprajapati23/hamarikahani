// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import node from '@astrojs/node';
import sitemap, { ChangeFreqEnum } from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

/**
 * Reads pubDate frontmatter from posts so every article URL in sitemap-0.xml
 * carries an accurate <lastmod> timestamp for Google Search Console.
 */
function loadPostDates() {
  const postsDir = path.resolve('./src/content/posts');
  const dateMap = new Map();
  let latestDate = null;

  if (!fs.existsSync(postsDir)) return { dateMap, latestDate };

  for (const file of fs.readdirSync(postsDir)) {
    if (!/\.(md|mdx)$/i.test(file)) continue;
    const slug = file.replace(/\.(md|mdx)$/i, '');
    const content = fs.readFileSync(path.join(postsDir, file), 'utf8');
    const match = content.match(/^pubDate:\s*['"]?(\d{4}-\d{2}-\d{2})['"]?/m);
    if (!match) continue;
    const iso = new Date(`${match[1]}T00:00:00.000Z`).toISOString();
    dateMap.set(`https://hamarikahani.in/${slug}/`, iso);
    if (!latestDate || iso > latestDate) latestDate = iso;
  }

  return { dateMap, latestDate };
}

const { dateMap, latestDate } = loadPostDates();

// https://astro.build/config
export default defineConfig({
  site: 'https://hamarikahani.in',
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  trailingSlash: 'ignore',
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.endsWith('/admin/') && !page.endsWith('/admin'),
      serialize(item) {
        const canonicalUrl = item.url.endsWith('/') ? item.url : `${item.url}/`;
        if (canonicalUrl === 'https://hamarikahani.in/') {
          return {
            ...item,
            url: canonicalUrl,
            lastmod: latestDate ?? new Date().toISOString(),
            changefreq: ChangeFreqEnum.DAILY,
            priority: 1.0,
          };
        }
        const postLastMod = dateMap.get(canonicalUrl);
        if (postLastMod) {
          return {
            ...item,
            url: canonicalUrl,
            lastmod: postLastMod,
            changefreq: ChangeFreqEnum.WEEKLY,
            priority: 0.8,
          };
        }
        return {
          ...item,
          url: canonicalUrl,
          changefreq: ChangeFreqEnum.MONTHLY,
          priority: 0.5,
        };
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
