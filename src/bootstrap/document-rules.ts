import type { Core } from '@strapi/strapi';
import { errors } from '@strapi/utils';

export function registerDocumentRules(strapi: Core.Strapi) {
  strapi.documents.use(async (context, next) => {
    const { uid, action, params } = context;
    if (uid === 'api::review.review' && ['create', 'update'].includes(action)) {
      const data = (params as { data?: Record<string, unknown> }).data;
      if (data && data.comment !== undefined) {
        if (typeof data.comment !== 'string' || !data.comment.trim())
          throw new errors.ValidationError('comment must not be blank');
        data.comment = data.comment.trim();
      }
      if (data && data.rating !== undefined) {
        const value = Number(data.rating);
        if (
          data.rating === null ||
          data.rating === '' ||
          !Number.isFinite(value) ||
          value < 0 ||
          value > 5 ||
          Math.abs(value * 10 - Math.round(value * 10)) > 1e-8
        ) {
          throw new errors.ValidationError(
            'rating must be between 0 and 5 with at most one decimal place',
          );
        }
      }
      if (data && action === 'create' && !data.reviewedAt)
        data.reviewedAt = new Date().toISOString();
    }
    if (uid === 'api::book-type.book-type' && action === 'delete') {
      const count = await strapi.db
        .query('api::book.book')
        .count({ where: { bookType: { documentId: params.documentId } } });
      if (count)
        throw new errors.ValidationError(
          'Move or delete books in this category before deleting it',
        );
    }
    if (uid === 'api::book.book' && action === 'delete') {
      return strapi.db.transaction(async () => {
        const reviews = await strapi
          .documents('api::review.review')
          .findMany({ filters: { book: { documentId: params.documentId } } });
        for (const review of reviews)
          await strapi
            .documents('api::review.review')
            .delete({ documentId: review.documentId });
        return next();
      });
    }
    return next();
  });
}
