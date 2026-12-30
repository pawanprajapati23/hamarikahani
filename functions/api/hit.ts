interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface Env {
  ANALYTICS_DB?: D1DatabaseLike;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const SLUG_REGEX = /^(__home__|[a-z0-9][a-z0-9-]{0,120})$/;
const BOT_REGEX = /bot|crawl|spider|slurp|lighthouse|headless|curl|wget|python|node|facebookexternalhit|whatsapp|telegrambot|preview/i;
const MAX_NEW_SLUGS_PER_DAY = 500;

let schemaReady = false;
let lastCleanupDay = '';

function getIstDateOffset(daysAgo = 0): string {
  const target = new Date(Date.now() - daysAgo * 86400 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

// HyperLogLog with m=512 buckets -> hard max 512 rows/day (<1 MB total across 28 days, even at millions of users)
async function computeHllPoint(
  ip: string,
  ua: string,
  monthSalt: string
): Promise<{ bucket: number; rho: number }> {
  const raw = new TextEncoder().encode(`${ip}|${ua}|${monthSalt}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  const view = new DataView(digest);
  const val = view.getBigUint64(0);
  const bucket = Number(val >> 55n); // Top 9 bits -> 0..511
  const w = val & ((1n << 55n) - 1n); // Remaining 55 bits

  let rho = 1;
  for (let bit = 54n; bit >= 0n; bit--) {
    if ((w >> bit) & 1n) break;
    rho++;
  }
  return { bucket, rho };
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.ANALYTICS_DB) {
    return new Response(null, { status: 204 });
  }

  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_REGEX.test(ua)) {
    return new Response(null, { status: 204 });
  }

  let slug = '';
  let trackUnique = true;
  try {
    const raw = await request.text();
    const parsed = JSON.parse(raw);
    slug = String(parsed?.slug || '').trim();
    if (parsed?.u === 0) trackUnique = false;
  } catch {
    return new Response(null, { status: 400 });
  }

  if (!SLUG_REGEX.test(slug)) {
    return new Response(null, { status: 400 });
  }

  try {
    if (!schemaReady) {
      await env.ANALYTICS_DB.prepare(
        `CREATE TABLE IF NOT EXISTS page_views (
          slug TEXT NOT NULL,
          day TEXT NOT NULL,
          views INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (slug, day)
        )`
      ).run();
      await env.ANALYTICS_DB.prepare(
        `CREATE TABLE IF NOT EXISTS hll_buckets (
          day TEXT NOT NULL,
          bucket INTEGER NOT NULL,
          rho INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (day, bucket)
        )`
      ).run();
      await env.ANALYTICS_DB.prepare(`DROP TABLE IF EXISTS daily_visitors`).run();
      schemaReady = true;
    }

    const day = getIstDateOffset(0);

    // Protect page_views from fake-slug flood: cap distinct slugs per day
    const existingCountRow = await env.ANALYTICS_DB.prepare(
      `SELECT COUNT(*) AS cnt FROM page_views WHERE day = ?`
    )
      .bind(day)
      .first<{ cnt: number }>();

    if (Number(existingCountRow?.cnt || 0) < MAX_NEW_SLUGS_PER_DAY) {
      await env.ANALYTICS_DB.prepare(
        `INSERT INTO page_views (slug, day, views) VALUES (?, ?, 1)
         ON CONFLICT(slug, day) DO UPDATE SET views = views + 1`
      )
        .bind(slug, day)
        .run();
    } else {
      await env.ANALYTICS_DB.prepare(
        `UPDATE page_views SET views = views + 1 WHERE slug = ? AND day = ?`
      )
        .bind(slug, day)
        .run();
    }

    if (trackUnique) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      const { bucket, rho } = await computeHllPoint(ip, ua, day.slice(0, 7));
      await env.ANALYTICS_DB.prepare(
        `INSERT INTO hll_buckets (day, bucket, rho) VALUES (?, ?, ?)
         ON CONFLICT(day, bucket) DO UPDATE SET rho = MAX(rho, excluded.rho)`
      )
        .bind(day, bucket, rho)
        .run();
    }

    // Strictly delete rows older than 28 days once per day per isolate
    if (lastCleanupDay !== day) {
      const cutoffDay = getIstDateOffset(27);
      await env.ANALYTICS_DB.prepare(`DELETE FROM page_views WHERE day < ?`).bind(cutoffDay).run();
      await env.ANALYTICS_DB.prepare(`DELETE FROM hll_buckets WHERE day < ?`).bind(cutoffDay).run();
      lastCleanupDay = day;
    }
  } catch {
    // Fail silently so visitor browsing is never affected
  }

  return new Response(null, { status: 204 });
}
