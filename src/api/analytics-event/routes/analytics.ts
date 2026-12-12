export default {
  routes: [
    {
      method: 'POST',
      path: '/analytics/collect',
      handler: 'analytics.collect',
      config: { middlewares: ['global::analytics-limit'] },
    },
    { method: 'GET', path: '/analytics/public', handler: 'analytics.public' },
    {
      method: 'GET',
      path: '/analytics/summary',
      handler: 'analytics.summary',
      config: { policies: ['global::is-admin'] },
    },
  ],
};
