const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createStrapi, compileStrapi } = require('@strapi/strapi');

process.env.PORT = process.env.TEST_ANALYTICS_PORT || '15337';
process.env.HOST = '127.0.0.1';
const base = `http://127.0.0.1:${process.env.PORT}/api`;
const ids = [],
  users = [];
const browser = 'Mozilla/5.0 Chrome/130.0 Safari/537.36';
let checks = 0;
async function request(
  method,
  path,
  body,
  status = 200,
  token,
  agent = browser,
) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'User-Agent': agent,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  assert.equal(response.status, status, `${method} ${path}: ${text}`);
  if (status === 204) assert.equal(text, '');
  checks++;
  return text ? (text.startsWith('{') ? JSON.parse(text) : text) : null;
}
const event = (visitorId, sessionId, path = '/books') => {
  const data = {
    eventId: crypto.randomUUID(),
    event: 'pageview',
    visitorId,
    sessionId,
    path,
  };
  ids.push(data.eventId);
  return data;
};
(async () => {
  const app = createStrapi(await compileStrapi());
  try {
    await app.load();
    await new Promise((resolve) =>
      app.server.listen(Number(process.env.PORT), '127.0.0.1', resolve),
    );
    app.config.set('analytics.enabled', true);
    const {
      ensureAnalyticsBaseline,
    } = require('../dist/src/bootstrap/analytics');
    const seed = await ensureAnalyticsBaseline(app);
    assert.equal(
      (await ensureAnalyticsBaseline(app)).documentId,
      seed.documentId,
    );
    assert.equal(
      await app.db
        .query('api::analytics-baseline.analytics-baseline')
        .count({ where: { seedKey: 'launch-v1' } }),
      1,
    );
    assert.deepEqual(
      [seed.visitors, seed.sessions, seed.pageviews],
      [1000, 1000, 1000],
    );
    const seedSql = require('node:fs').readFileSync(
      require('node:path').join(
        __dirname,
        '../database/seeds/analytics-baseline.mysql.sql',
      ),
      'utf8',
    );
    await app.db.connection.raw(seedSql);
    await app.db.connection.raw(seedSql);
    assert.equal(
      await app.db
        .query('api::analytics-baseline.analytics-baseline')
        .count({ where: { seedKey: 'launch-v1' } }),
      1,
    );
    const before = (await request('GET', '/analytics/public')).data;
    assert.equal(before.baseline.uniqueVisitors, 1000);
    assert.equal(before.timeZone, 'Asia/Bangkok');
    const visitor = crypto.randomUUID(),
      session = crypto.randomUUID();
    const path = '/books/review/' + crypto.randomBytes(12).toString('hex');
    const first = event(visitor, session, path);
    await Promise.all([
      request('POST', '/analytics/collect', first, 204),
      request('POST', '/analytics/collect', first, 204),
    ]);
    let actual = (await request('GET', '/analytics/public')).data;
    assert.equal(actual.uniqueVisitors, before.uniqueVisitors + 1);
    assert.equal(actual.totalPageviews, before.totalPageviews + 1);
    assert.equal(actual.totalSessions, before.totalSessions + 1);
    assert.equal(actual.today.uniqueVisitors, before.today.uniqueVisitors + 1);
    await request(
      'POST',
      '/analytics/collect',
      event(visitor, session, '/login'),
      204,
    );
    await request(
      'POST',
      '/analytics/collect',
      event(visitor, crypto.randomUUID(), path),
      204,
    );
    await request(
      'POST',
      '/analytics/collect',
      event(crypto.randomUUID(), crypto.randomUUID(), path),
      204,
    );
    actual = (await request('GET', '/analytics/public')).data;
    assert.equal(actual.uniqueVisitors, before.uniqueVisitors + 2);
    assert.equal(actual.totalPageviews, before.totalPageviews + 4);
    assert.equal(actual.totalSessions, before.totalSessions + 3);
    assert.equal(JSON.stringify(actual).includes(visitor), false);
    for (const invalid of [
      { ...event(visitor, session), path: 'https://example.test/books' },
      { ...event(visitor, session), path: '/books?token=private' },
      { ...event(visitor, session), path: '//books' },
      { ...event(visitor, session), event: 'signup' },
      { ...event(visitor, session), visitorId: 123 },
      { ...event(visitor, session), sessionId: 'bad' },
      { ...event(visitor, session), userAgent: 'not stored' },
      { ...event(visitor, session), receivedAt: '2020-01-01' },
    ])
      await request('POST', '/analytics/collect', invalid, 400);
    await request('POST', '/analytics/collect', [], 400);
    await request(
      'POST',
      '/analytics/collect',
      event(visitor, session),
      204,
      undefined,
      'Googlebot',
    );
    app.config.set('analytics.enabled', false);
    await request('POST', '/analytics/collect', event(visitor, session), 204);
    app.config.set('analytics.enabled', true);
    assert.equal(
      (await request('GET', '/analytics/public')).data.totalPageviews,
      actual.totalPageviews,
    );
    await request('GET', '/analytics/public?path=/login', undefined, 400);
    await request('GET', '/analytics/summary', undefined, 403);
    await request('GET', '/analytics-events', undefined, 404);
    await request('GET', '/analytics-baselines', undefined, 404);
    await request('POST', '/analytics-events', {}, 405);
    const tokens = {};
    for (const type of ['authenticated', 'admin']) {
      const role = await app.db
        .query('plugin::users-permissions.role')
        .findOne({ where: { type } });
      const username = 'qa-analytics-' + crypto.randomBytes(5).toString('hex');
      const password = crypto.randomBytes(16).toString('hex');
      const user = await app
        .plugin('users-permissions')
        .service('user')
        .add({
          username,
          email: username + '@example.test',
          password,
          provider: 'local',
          confirmed: true,
          role: role.id,
        });
      users.push(user.id);
      tokens[type] = (
        await request('POST', '/auth/local', { identifier: username, password })
      ).jwt;
    }
    await request(
      'GET',
      '/analytics/summary',
      undefined,
      403,
      tokens.authenticated,
    );
    const filtered = (
      await request(
        'GET',
        '/analytics/summary?path=' + encodeURIComponent(path),
        undefined,
        200,
        tokens.admin,
      )
    ).data;
    assert.equal(filtered.uniqueVisitors, 2);
    assert.equal(filtered.totalPageviews, 3);
    assert.equal(filtered.totalSessions, 3);
    assert.equal(filtered.baselineIncluded, false);
    assert.deepEqual(filtered.paths, [{ path, pageviews: 3 }]);
    const older = event(crypto.randomUUID(), crypto.randomUUID(), path);
    await request('POST', '/analytics/collect', older, 204);
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const yesterday = new Date(
      new Date(date + 'T00:00:00+07:00').getTime() - 1000,
    );
    await app.db
      .query('api::analytics-event.analytics-event')
      .update({
        where: { eventId: older.eventId },
        data: { receivedAt: yesterday },
      });
    app.service('api::analytics-event.analytics').invalidate();
    const today = (
      await request(
        'GET',
        `/analytics/summary?path=${path}&start=${date}&end=${date}`,
        undefined,
        200,
        tokens.admin,
      )
    ).data;
    assert.equal(today.totalPageviews, 3);
    assert.equal(today.uniqueVisitors, 2);
    assert.equal(today.baselineIncluded, false);
    for (const query of [
      'start=2026-02-30&end=2026-03-01',
      'start=2026-03-01',
      'start=2026-03-02&end=2026-03-01',
      'start=2024-01-01&end=2026-01-01',
      'path=%27%20OR%201%3D1',
      'unknown=1',
    ])
      await request(
        'GET',
        '/analytics/summary?' + query,
        undefined,
        400,
        tokens.admin,
      );
    const all = (
      await request('GET', '/analytics/summary', undefined, 200, tokens.admin)
    ).data;
    assert.equal(all.baselineIncluded, true);
    assert.equal(all.uniqueVisitors, before.uniqueVisitors + 3);
    app.config.set('analytics.collectPerMinute', 1);
    await request('POST', '/analytics/collect', event(visitor, session), 429);
    app.config.set('analytics.collectPerMinute', 120);
    const indexes = await app.db.connection.raw('SHOW INDEX FROM ??', [
      'analytics_events',
    ]);
    assert(
      indexes[0].some(
        (row) => row.Column_name === 'event_id' && row.Non_unique === 0,
      ),
    );
    assert(
      indexes[0].some(
        (row) => row.Key_name === 'analytics_events_received_idx',
      ),
    );
    console.log(
      `Analytics integration passed: ${checks} HTTP checks + seed, counts, concurrency, date boundaries and index assertions.`,
    );
  } finally {
    for (const eventId of ids) {
      const entries = await app
        .documents('api::analytics-event.analytics-event')
        .findMany({ filters: { eventId } });
      for (const entry of entries)
        await app
          .documents('api::analytics-event.analytics-event')
          .delete({ documentId: entry.documentId });
    }
    for (const id of users)
      await app.plugin('users-permissions').service('user').remove({ id });
    await app.destroy();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
