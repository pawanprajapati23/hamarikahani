// MOCKED — in-memory replacement for Cloudflare D1 (ANALYTICS_DB) & R2 (MEDIA_BUCKET), data lost on container sleep
export interface StoredMedia {
  buffer: Uint8Array;
  contentType: string;
  cacheControl: string;
}

const pageViews = new Map<string, number>(); // key: `${slug}|${day}`
const hllBuckets = new Map<string, number>(); // key: `${day}|${bucket}` -> rho
const mediaFiles = new Map<string, StoredMedia>(); // key: `posts/${slug}.webp`

const HLL_M = 512;
const HLL_ALPHA = 0.7213 / (1 + 1.079 / HLL_M);

export function getIstDateOffset(daysAgo = 0): string {
  const target = new Date(Date.now() - daysAgo * 86400 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

export async function computeHllPoint(
  ip: string,
  ua: string,
  monthSalt: string
): Promise<{ bucket: number; rho: number }> {
  const raw = new TextEncoder().encode(`${ip}|${ua}|${monthSalt}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  const view = new DataView(digest);
  const val = view.getBigUint64(0);
  const bucket = Number(val >> 55n);
  const w = val & ((1n << 55n) - 1n);

  let rho = 1;
  for (let bit = 54n; bit >= 0n; bit--) {
    if ((w >> bit) & 1n) break;
    rho++;
  }
  return { bucket, rho };
}

export function estimateHll(buckets: Array<{ bucket: number; rho: number }>): number {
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

export function cleanupOldAnalytics(cutoffDay: string): void {
  for (const key of pageViews.keys()) {
    const sep = key.lastIndexOf('|');
    const day = key.slice(sep + 1);
    if (day < cutoffDay) pageViews.delete(key);
  }
  for (const key of hllBuckets.keys()) {
    const sep = key.indexOf('|');
    const day = key.slice(0, sep);
    if (day < cutoffDay) hllBuckets.delete(key);
  }
}

export function recordHit(
  slug: string,
  day: string,
  hllPoint?: { bucket: number; rho: number }
): void {
  const viewKey = `${slug}|${day}`;
  pageViews.set(viewKey, (pageViews.get(viewKey) || 0) + 1);

  if (hllPoint) {
    const hllKey = `${day}|${hllPoint.bucket}`;
    const prev = hllBuckets.get(hllKey) || 0;
    if (hllPoint.rho > prev) {
      hllBuckets.set(hllKey, hllPoint.rho);
    }
  }
}

export function getAnalyticsSummary() {
  const today = getIstDateOffset(0);
  const weekStart = getIstDateOffset(6);
  const monthStart = getIstDateOffset(27);

  cleanupOldAnalytics(monthStart);

  const stats: Record<string, { today: number; week: number; month: number }> = {};
  const dailyViewsMap = new Map<string, number>();
  let viewsToday = 0;
  let viewsWeek = 0;
  let viewsMonth = 0;

  for (const [key, count] of pageViews.entries()) {
    const sep = key.lastIndexOf('|');
    const slug = key.slice(0, sep);
    const day = key.slice(sep + 1);
    if (day < monthStart) continue;

    if (!stats[slug]) stats[slug] = { today: 0, week: 0, month: 0 };
    if (day === today) {
      stats[slug].today += count;
      viewsToday += count;
    }
    if (day >= weekStart) {
      stats[slug].week += count;
      viewsWeek += count;
    }
    stats[slug].month += count;
    viewsMonth += count;
    dailyViewsMap.set(day, (dailyViewsMap.get(day) || 0) + count);
  }

  const allBuckets: Array<{ bucket: number; rho: number }> = [];
  const todayBuckets: Array<{ bucket: number; rho: number }> = [];
  const weekBuckets: Array<{ bucket: number; rho: number }> = [];
  const byDayBuckets = new Map<string, Array<{ bucket: number; rho: number }>>();

  for (const [key, rho] of hllBuckets.entries()) {
    const sep = key.indexOf('|');
    const day = key.slice(0, sep);
    const bucket = Number(key.slice(sep + 1));
    if (day < monthStart) continue;

    const pt = { bucket, rho };
    allBuckets.push(pt);
    const list = byDayBuckets.get(day) || [];
    list.push(pt);
    byDayBuckets.set(day, list);
    if (day === today) todayBuckets.push(pt);
    if (day >= weekStart) weekBuckets.push(pt);
  }

  const daily: Array<{ day: string; views: number; users: number }> = [];
  for (let i = 27; i >= 0; i--) {
    const d = getIstDateOffset(i);
    const dayHll = byDayBuckets.get(d);
    daily.push({
      day: d,
      views: dailyViewsMap.get(d) || 0,
      users: dayHll ? estimateHll(dayHll) : 0,
    });
  }

  return {
    ok: true,
    d1Bound: true,
    today,
    views: { today: viewsToday, week: viewsWeek, month: viewsMonth },
    users: {
      today: estimateHll(todayBuckets),
      week: estimateHll(weekBuckets),
      month: estimateHll(allBuckets),
    },
    stats,
    daily,
  };
}

export function putMedia(key: string, data: StoredMedia): void {
  mediaFiles.set(key, data);
}

export function getMedia(key: string): StoredMedia | undefined {
  return mediaFiles.get(key);
}

export function deleteMedia(keys: string[]): void {
  for (const key of keys) {
    mediaFiles.delete(key);
  }
}
