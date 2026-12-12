import type { Core } from '@strapi/strapi';

export async function ensureAnalyticsBaseline(strapi: Core.Strapi) {
  const documents = strapi.documents(
    'api::analytics-baseline.analytics-baseline',
  );
  const existing = await documents.findFirst({
    filters: { seedKey: 'launch-v1' },
  });
  if (existing) return existing;
  try {
    return await documents.create({
      data: {
        seedKey: 'launch-v1',
        visitors: 1000,
        sessions: 1000,
        pageviews: 1000,
      },
    });
  } catch (error) {
    // A unique seedKey also protects simultaneous first boots on two servers.
    const concurrent = await documents.findFirst({
      filters: { seedKey: 'launch-v1' },
    });
    if (concurrent) return concurrent;
    throw error;
  }
}
