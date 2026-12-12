import { errors } from '@strapi/utils';
import { validPath, dayBounds } from '../services/analytics';

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const bot =
  /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|preview|curl|wget|postman|undici/i;
const date = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
  new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;

export default {
  async collect(ctx: any) {
    if (
      !strapi.config.get('analytics.enabled', true) ||
      bot.test(ctx.get('User-Agent'))
    ) {
      ctx.status = 204;
      return;
    }
    const body = ctx.request.body;
    if (
      !ctx.is('application/json') ||
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some(
        (key) =>
          !['eventId', 'event', 'path', 'visitorId', 'sessionId'].includes(key),
      ) ||
      body.event !== 'pageview' ||
      !validPath(body.path) ||
      !['eventId', 'visitorId', 'sessionId'].every(
        (key) => typeof body[key] === 'string' && uuid.test(body[key]),
      )
    ) {
      throw new errors.ValidationError('Invalid analytics event');
    }
    await strapi.service('api::analytics-event.analytics').collect(body);
    ctx.status = 204;
  },
  async public(ctx: any) {
    if (Object.keys(ctx.query).length)
      throw new errors.ValidationError('This endpoint does not accept filters');
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      data: await strapi
        .service('api::analytics-event.analytics')
        .publicSummary(),
    };
  },
  async summary(ctx: any) {
    const { start, end, path } = ctx.query;
    if (
      Object.keys(ctx.query).some(
        (key) => !['start', 'end', 'path'].includes(key),
      ) ||
      ((start !== undefined || end !== undefined) &&
        (!date(start) || !date(end))) ||
      (path !== undefined && !validPath(path))
    )
      throw new errors.ValidationError('Invalid summary filters');
    const range = start && end ? dayBounds(start, end) : undefined;
    if (
      range &&
      (range.until <= range.from ||
        range.until.getTime() - range.from.getTime() > 366 * 86400000)
    )
      throw new errors.ValidationError(
        'Date range must be ordered and no more than 366 days',
      );
    ctx.set('Cache-Control', 'no-store');
    ctx.body = {
      data: await strapi
        .service('api::analytics-event.analytics')
        .summary(range, path),
    };
  },
};
