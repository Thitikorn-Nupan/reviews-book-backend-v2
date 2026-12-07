import type { Core } from '@strapi/strapi';
import { configureAccess } from './bootstrap/access';
import { registerDocumentRules } from './bootstrap/document-rules';
export default {
  register({ strapi }: { strapi: Core.Strapi }) { registerDocumentRules(strapi); },
  async bootstrap({ strapi }: { strapi: Core.Strapi }) { await configureAccess(strapi); },
};
