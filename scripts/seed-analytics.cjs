const { createStrapi, compileStrapi } = require('@strapi/strapi');
(async () => {
  const app = createStrapi(await compileStrapi());
  try {
    await app.load(); // Bootstrap creates launch-v1 exactly once, including after DB restore.
    const baseline = await app
      .documents('api::analytics-baseline.analytics-baseline')
      .findFirst({ filters: { seedKey: 'launch-v1' } });
    console.log(
      JSON.stringify({
        seedKey: baseline.seedKey,
        visitors: baseline.visitors,
        sessions: baseline.sessions,
        pageviews: baseline.pageviews,
      }),
    );
  } finally {
    await app.destroy();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
