import { factories } from '@strapi/strapi';
import { errors } from '@strapi/utils';

export default factories.createCoreController(
  'api::book.book',
  ({ strapi }) => {
    const validateBookInput = async (ctx: any, creating: boolean) => {
      const data = ctx.request.body?.data;
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new errors.ValidationError(
          'Request body must contain a data object',
        );
      const allowed = [
        'title',
        'description',
        'price',
        'bookType',
        'cover',
        'image',
      ];
      if (Object.keys(data).some((key) => !allowed.includes(key)))
        throw new errors.ValidationError('Unsupported book fields');
      if (creating || data.title !== undefined) {
        if (
          typeof data.title !== 'string' ||
          !data.title.trim() ||
          data.title.trim().length > 255
        )
          throw new errors.ValidationError(
            'title must contain 1-255 characters',
          );
        data.title = data.title.trim();
      }
      if (creating || data.price !== undefined) {
        if (
          typeof data.price !== 'number' ||
          !Number.isFinite(data.price) ||
          data.price < 0 ||
          data.price > 9999.99 ||
          Math.abs(data.price * 100 - Math.round(data.price * 100)) > 1e-7
        )
          throw new errors.ValidationError(
            'price must be 0-9999.99 with at most two decimal places',
          );
      }
      if (creating || data.bookType !== undefined) {
        if (
          typeof data.bookType !== 'string' ||
          !(await strapi
            .documents('api::book-type.book-type')
            .findOne({ documentId: data.bookType }))
        )
          throw new errors.ValidationError(
            'bookType must reference an existing category',
          );
      }
      if (data.cover !== undefined && data.cover !== null) {
        if (!Number.isSafeInteger(data.cover) || data.cover <= 0)
          throw new errors.ValidationError('cover must be an image file id');
        const file = await strapi.db
          .query('plugin::upload.file')
          .findOne({ where: { id: data.cover } });
        if (!file?.mime?.startsWith('image/') || file.mime === 'image/svg+xml')
          throw new errors.ValidationError(
            'cover must reference an uploaded image',
          );
      }
      if (typeof data.description === 'string')
        data.description = data.description.trim();
      if (
        data.image !== undefined &&
        data.image !== null &&
        data.image !== ''
      ) {
        if (typeof data.image !== 'string')
          throw new errors.ValidationError('image must be a URL');
        try {
          const url = new URL(data.image);
          if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        } catch {
          throw new errors.ValidationError(
            'image must be an HTTP or HTTPS URL',
          );
        }
      }
    };
    return {
      async create(ctx) {
        await validateBookInput(ctx, true);
        return super.create(ctx);
      },
      async update(ctx) {
        await validateBookInput(ctx, false);
        return super.update(ctx);
      },
      async find(ctx) {
        const response = await super.find(ctx);
        const stats = await strapi
          .service('api::book.book')
          .statistics(
            response.data.map(
              (book: { documentId: string }) => book.documentId,
            ),
          );
        response.data = response.data.map((book: { documentId: string }) => ({
          ...book,
          ...stats.get(book.documentId),
        }));
        return response;
      },
      async findOne(ctx) {
        const response = await super.findOne(ctx);
        if (!response?.data) return ctx.notFound('Book not found');
        if (response.data) {
          const stats = await strapi
            .service('api::book.book')
            .statistics([response.data.documentId]);
          Object.assign(response.data, stats.get(response.data.documentId));
        }
        return response;
      },
      async statistics(ctx) {
        const book = await strapi
          .documents('api::book.book')
          .findOne({ documentId: ctx.params.documentId });
        if (!book) return ctx.notFound('Book not found');
        const stats = await strapi
          .service('api::book.book')
          .statistics([book.documentId]);
        ctx.body = {
          data: { documentId: book.documentId, ...stats.get(book.documentId) },
        };
      },
    };
  },
);
