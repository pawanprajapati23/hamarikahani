interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface Env {
  ADMIN_PASSWORD?: string;
  ANALYTICS_DB?: D1DatabaseLike;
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

function getIstDateOffset(daysAgo = 0): string {
  const target = new Date(Date.now() - daysAgo * 86400 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

const HLL_M = 512;
const HLL_ALPHA = 0.7213 / (1 + 1.079 / HLL_M);

function estimateHll(buckets: Array<{ bucket: number; rho: number }>): number {
  const regs = new Uint8Array(HLL_M);
  for (const row of buckets) {
    const b = Number(row.bucket);
    const r = Number(row.rho || 0);
    if (b >= 0 && b < HLL_M && r > regs[b]) {
      regs[b] = r;
    }
  }

  let sum = 0;
  let zeros = 0;
  for (let i = 0; i < HLL_M; i++) {
    const v = regs[i];
    if (v === 0) zeros++;
    sum += Math.pow(2, -v);
  }

  let est = (HLL_ALPHA * HLL_M * HLL_M) / sum;
  if (est <= 2.5 * HLL_M && zeros > 0) {
    est = HLL_M * Math.log(HLL_M / zeros);
  }
  return Math.round(est);
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;

  if (!env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'Service unavailable.' }, 503);
  }

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || token !== env.ADMIN_PASSWORD) {
    return json({ ok: false, error: 'Unauthorized.' }, 401);
  }

  if (!env.ANALYTICS_DB) {
    return json({ ok: true, d1Bound: false, stats: {}, daily: [], users: { today: 0, week: 0, month: 0 }, views: { today: 0, week: 0, month: 0 } });
  }

  try {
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

    const today = getIstDateOffset(0);
    const weekStart = getIstDateOffset(6);
    const monthStart = getIstDateOffset(27);

    // Keep strictly rolling 28 days of bounded tables
    await env.ANALYTICS_DB.prepare(`DELETE FROM page_views WHERE day < ?`).bind(monthStart).run();
    await env.ANALYTICS_DB.prepare(`DELETE FROM hll_buckets WHERE day < ?`).bind(monthStart).run();

    // Per-page views for 24h (today), 7 days, and 28 days
    const { results: pageRows = [] } = await env.ANALYTICS_DB.prepare(
      `SELECT
         slug,
         SUM(CASE WHEN day = ? THEN views ELSE 0 END) AS today,
         SUM(CASE WHEN day >= ? THEN views ELSE 0 END) AS week,
         SUM(views) AS month
       FROM page_views
       WHERE day >= ?
       GROUP BY slug`
    )
      .bind(today, weekStart, monthStart)
      .all<{ slug: string; today: number; week: number; month: number }>();

    const stats: Record<string, { today: number; week: number; month: number }> = {};
    let viewsToday = 0;
    let viewsWeek = 0;
    let viewsMonth = 0;

    for (const row of pageRows) {
      const t = Number(row.today || 0);
      const w = Number(row.week || 0);
      const m = Number(row.month || 0);
      viewsToday += t;
      viewsWeek += w;
      viewsMonth += m;
      stats[row.slug] = { today: t, week: w, month: m };
    }

    // Read compact HLL buckets for the 28-day window (max 14,336 tiny integer rows total)
    const { results: hllRows = [] } = await env.ANALYTICS_DB.prepare(
      `SELECT day, bucket, rho FROM hll_buckets WHERE day >= ?`
    )
      .bind(monthStart)
      .all<{ day: string; bucket: number; rho: number }>();

    const todayBuckets: Array<{ bucket: number; rho: number }> = [];
    const weekBuckets: Array<{ bucket: number; rho: number }> = [];
    const byDayBuckets = new Map<string, Array<{ bucket: number; rho: number }>>();

    for (const r of hllRows) {
      const list = byDayBuckets.get(r.day) || [];
      list.push(r);
      byDayBuckets.set(r.day, list);
      if (r.day === today) todayBuckets.push(r);
      if (r.day >= weekStart) weekBuckets.push(r);
    }

    const { results: dailyViewRows = [] } = await env.ANALYTICS_DB.prepare(
      `SELECT day, SUM(views) AS views FROM page_views WHERE day >= ? GROUP BY day ORDER BY day ASC`
    )
      .bind(monthStart)
      .all<{ day: string; views: number }>();

    const dailyMap = new Map<string, { day: string; views: number; users: number }>();
    for (let i = 27; i >= 0; i--) {
      const d = getIstDateOffset(i);
      const dayHll = byDayBuckets.get(d);
      dailyMap.set(d, {
        day: d,
        views: 0,
        users: dayHll ? estimateHll(dayHll) : 0,
      });
    }
    for (const r of dailyViewRows) {
      const item = dailyMap.get(r.day);
      if (item) item.views = Number(r.views || 0);
    }

    return json({
      ok: true,
      d1Bound: true,
      today,
      views: { today: viewsToday, week: viewsWeek, month: viewsMonth },
      users: {
        today: estimateHll(todayBuckets),
        week: estimateHll(weekBuckets),
        month: estimateHll(hllRows),
      },
      stats,
      daily: Array.from(dailyMap.values()),
    });
  } catch {
    return json({ ok: false, error: 'Failed to load analytics.' }, 500);
  }
}
