import type { Core } from '@strapi/strapi';

export const validPath = (path: unknown): path is string =>
  typeof path === 'string' &&
  /^(?:\/books|\/books\/review(?:\/[a-z0-9]{1,32})?|\/login|\/sign-in|\/history-review|\/manage-reviews|\/manage-books)$/.test(
    path,
  );

const TIME_ZONE = 'Asia/Bangkok';
function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
export function dayBounds(start: string, end: string) {
  const from = new Date(start + 'T00:00:00+07:00');
  const until = new Date(
    new Date(end + 'T00:00:00+07:00').getTime() + 86400000,
  );
  return { from, until };
}

export default ({ strapi }: { strapi: Core.Strapi }) => {
  let cache: { until: number; data: any } | undefined;
  let pending: Promise<any> | undefined;
  let revision = 0;
  const metadata = () =>
    strapi.db.metadata.get('api::analytics-event.analytics-event');
  const column = (name: string) => {
    const attribute = metadata().attributes[name];
    if (
      !attribute ||
      !('columnName' in attribute) ||
      typeof attribute.columnName !== 'string'
    )
      throw new Error('Unknown analytics column');
    return attribute.columnName;
  };
  const query = (range?: { from: Date; until: Date }, path?: string) => {
    const meta = metadata();
    const q = strapi.db.connection(meta.tableName);
    if (range)
      q.where(column('receivedAt'), '>=', range.from).where(
        column('receivedAt'),
        '<',
        range.until,
      );
    if (path) q.where(column('path'), path);
    return q;
  };
  const counts = async (range?: { from: Date; until: Date }, path?: string) => {
    const meta = metadata();
    const rows = await query(range, path)
      .count({ pageviews: '*' })
      .countDistinct({
        visitors: column('visitorId'),
        sessions: column('sessionId'),
      });
    const row = rows[0];
    return {
      totalPageviews: Number(row.pageviews),
      uniqueVisitors: Number(row.visitors),
      totalSessions: Number(row.sessions),
    };
  };
  const baseline = async () => {
    const rows = await strapi
      .documents('api::analytics-baseline.analytics-baseline')
      .findMany();
    return rows.reduce(
      (total, row) => ({
        uniqueVisitors: total.uniqueVisitors + (row.visitors ?? 0),
        totalSessions: total.totalSessions + (row.sessions ?? 0),
        totalPageviews: total.totalPageviews + (row.pageviews ?? 0),
      }),
      { uniqueVisitors: 0, totalSessions: 0, totalPageviews: 0 },
    );
  };
  return {
    invalidate() {
      revision++;
      cache = undefined;
      pending = undefined;
    },
    async collect(data: {
      eventId: string;
      visitorId: string;
      sessionId: string;
      event: 'pageview';
      path: string;
    }) {
      const documents = strapi.documents(
        'api::analytics-event.analytics-event',
      );
      if (await documents.findFirst({ filters: { eventId: data.eventId } }))
        return;
      try {
        await documents.create({
          data: { ...data, receivedAt: new Date().toISOString() },
        });
        this.invalidate();
      } catch (error) {
        // The DB unique key is the final defence against concurrent retries.
        if (await documents.findFirst({ filters: { eventId: data.eventId } }))
          return;
        throw error;
      }
    },
    async publicSummary() {
      if (cache && cache.until > Date.now()) return cache.data;
      if (pending) return pending;
      const version = revision;
      const load = (async () => {
        const day = today();
        const [actual, starting, daily] = await Promise.all([
          counts(),
          baseline(),
          counts(dayBounds(day, day)),
        ]);
        const data = {
          totalPageviews: starting.totalPageviews + actual.totalPageviews,
          uniqueVisitors: starting.uniqueVisitors + actual.uniqueVisitors,
          totalSessions: starting.totalSessions + actual.totalSessions,
          today: daily,
          baseline: starting,
          timeZone: TIME_ZONE,
          updatedAt: new Date().toISOString(),
        };
        if (revision === version) cache = { until: Date.now() + 30000, data };
        return data;
      })();
      pending = load;
      try {
        return await load;
      } finally {
        if (pending === load) pending = undefined;
      }
    },
    async summary(range?: { from: Date; until: Date }, path?: string) {
      const meta = metadata();
      const [actual, starting, paths] = await Promise.all([
        counts(range, path),
        baseline(),
        query(range, path)
          .select(column('path') + ' as path')
          .count({ pageviews: '*' })
          .groupBy(column('path'))
          .orderBy('pageviews', 'desc')
          .orderBy('path', 'asc')
          .limit(20),
      ]);
      // Starting totals have no fabricated dates or paths, so exclude them from filters.
      const included = !range && !path;
      return {
        totalPageviews:
          actual.totalPageviews + (included ? starting.totalPageviews : 0),
        uniqueVisitors:
          actual.uniqueVisitors + (included ? starting.uniqueVisitors : 0),
        totalSessions:
          actual.totalSessions + (included ? starting.totalSessions : 0),
        baseline: starting,
        baselineIncluded: included,
        paths: paths.map((row: any) => ({
          path: row.path,
          pageviews: Number(row.pageviews),
        })),
        timeZone: TIME_ZONE,
      };
    },
  };
};
