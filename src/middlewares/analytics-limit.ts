import { createHmac, randomBytes } from 'node:crypto';

export default (_config: unknown, { strapi }: { strapi: any }) => {
  const salt = randomBytes(32);
  const buckets = new Map<string, { count: number; until: number }>();
  return async (ctx: any, next: () => Promise<void>) => {
    // Only a process-local, salted key is held briefly; raw IPs are never saved.
    const key = createHmac('sha256', salt)
      .update(ctx.ip || 'unknown')
      .digest('hex');
    const now = Date.now();
    if (buckets.size >= 10000) {
      for (const [id, bucket] of buckets)
        if (bucket.until <= now) buckets.delete(id);
      if (buckets.size >= 10000 && !buckets.has(key)) {
        ctx.status = 429;
        return;
      }
    }
    let bucket = buckets.get(key);
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + 60000 };
      buckets.set(key, bucket);
    }
    if (
      ++bucket.count >
      Math.max(1, Number(strapi.config.get('analytics.collectPerMinute', 120)))
    ) {
      ctx.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
      ctx.status = 429;
      return;
    }
    if (Number(ctx.get('Content-Length')) > 2048) {
      ctx.status = 413;
      return;
    }
    await next();
  };
};
