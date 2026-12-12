import type { Core } from '@strapi/strapi';
import { configureAccess } from './bootstrap/access';
import { registerDocumentRules } from './bootstrap/document-rules';
import { ensureAnalyticsBaseline } from './bootstrap/analytics';
export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    registerDocumentRules(strapi);
  },
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await configureAccess(strapi);
    await ensureAnalyticsBaseline(strapi);
  },
};
