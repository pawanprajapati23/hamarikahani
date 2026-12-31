// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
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

/**
 * Dev-only middleware mocking Cloudflare Pages Functions (/api/*) in memory
 * so `astro dev` works seamlessly without affecting Cloudflare Pages static builds.
 */
function devApiMockIntegration() {
  const pageViews = new Map();
  const getIstDay = (daysAgo = 0) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(Date.now() - daysAgo * 86400 * 1000));

  return {
    name: 'hk-dev-api-mock',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.stack.unshift({
          route: '',
          handle: (req, res, next) => {
            const fullUrl = (req.url || '').split('?')[0];
            if (!fullUrl.startsWith('/api/')) return next();
            const url = fullUrl.slice('/api'.length);
            const sendJson = (status, data) => {
              res.statusCode = status;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify(data));
            };

            if (url === '/hit' && req.method === 'POST') {
              let body = '';
              req.on('data', (c) => {
                body += c;
              });
              req.on('end', () => {
                try {
                  const parsed = JSON.parse(body || '{}');
                  const slug = String(parsed?.slug || '').trim();
                  if (/^(__home__|[a-z0-9][a-z0-9-]{0,120})$/.test(slug)) {
                    const key = `${slug}|${getIstDay(0)}`;
                    pageViews.set(key, (pageViews.get(key) || 0) + 1);
                  }
                } catch {}
                res.statusCode = 204;
                res.end();
              });
              return;
            }

            const adminPw = process.env.ADMIN_PASSWORD;
            const auth = String(req.headers.authorization || '');
            const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';

            if (url === '/verify-admin' && req.method === 'POST') {
              if (!adminPw) return sendJson(503, { ok: false, error: 'Service unavailable.' });
              if (!token || token !== adminPw) return sendJson(401, { ok: false, error: 'Invalid password.' });
              return sendJson(200, { ok: true, r2Bound: true });
            }

            if (url === '/analytics' && req.method === 'GET') {
              if (!adminPw) return sendJson(503, { ok: false, error: 'Service unavailable.' });
              if (!token || token !== adminPw) return sendJson(401, { ok: false, error: 'Unauthorized.' });
              const today = getIstDay(0);
              const stats = {};
              let viewsToday = 0;
              for (const [k, count] of pageViews.entries()) {
                const [slug, day] = k.split('|');
                if (day === today) {
                  stats[slug] = { today: count, week: count, month: count };
                  viewsToday += count;
                }
              }
              return sendJson(200, {
                ok: true,
                d1Bound: true,
                today,
                views: { today: viewsToday, week: viewsToday, month: viewsToday },
                users: { today: viewsToday > 0 ? 1 : 0, week: viewsToday > 0 ? 1 : 0, month: viewsToday > 0 ? 1 : 0 },
                stats,
                daily: [{ day: today, views: viewsToday, users: viewsToday > 0 ? 1 : 0 }],
              });
            }

            if (url === '/upload-image' && req.method === 'POST') {
              if (!adminPw) return sendJson(503, { ok: false, error: 'Service unavailable.' });
              if (!token || token !== adminPw) return sendJson(401, { ok: false, error: 'Unauthorized.' });
              return sendJson(503, { ok: false, error: 'Storage unavailable in local dev.' });
            }

            next();
          },
        });
      },
    },
  };
}

const { dateMap, latestDate } = loadPostDates();

// https://astro.build/config
export default defineConfig({
  site: 'https://hamarikahani.in',
  output: 'static',
  trailingSlash: 'always',
  integrations: [
    mdx(),
    devApiMockIntegration(),
    sitemap({
      filter: (page) =>
        !page.endsWith('/admin/') &&
        !page.endsWith('/admin') &&
        !page.endsWith('/404/') &&
        !page.endsWith('/404'),
      serialize(item) {
        if (item.url === 'https://hamarikahani.in/') {
          return {
            ...item,
            lastmod: latestDate ?? new Date().toISOString(),
            changefreq: ChangeFreqEnum.DAILY,
            priority: 1.0,
          };
        }
        const postLastMod = dateMap.get(item.url);
        if (postLastMod) {
          return {
            ...item,
            lastmod: postLastMod,
            changefreq: ChangeFreqEnum.WEEKLY,
            priority: 0.8,
          };
        }
        return {
          ...item,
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
