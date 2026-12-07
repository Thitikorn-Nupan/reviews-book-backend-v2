import {factories} from '@strapi/strapi';
import {errors} from '@strapi/utils';

export default factories.createCoreController('api::review.review', ({strapi}) => {
    const includeAdminAuthors = async (ctx: any, entries: any[]) => {
        if (ctx.state.user?.role?.type !== 'admin' || !entries.length) return;
        const rows = await strapi.db.query('api::review.review').findMany({
            where: {documentId: {$in: entries.map((entry) => entry.documentId)}},
            select: ['documentId'], populate: {author: {select: ['id', 'documentId', 'username']}},
        });
        const authors = new Map(rows.map((row) => [row.documentId, row.author]));
        for (const entry of entries) entry.author = authors.get(entry.documentId) ?? null;
    };
    const input = (ctx: any, allowed: string[]) => {
        const data = ctx.request.body?.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new errors.ValidationError('Request body must contain a data object');
        const unknown = Object.keys(data).filter((key) => !allowed.includes(key));
        if (unknown.length) throw new errors.ValidationError(`Unsupported fields: ${unknown.join(', ')}`);
        return data;
    };
    const owned = async (ctx: any) => {
        if (!ctx.state.user) {
            ctx.unauthorized();
            return false;
        }
        const review = await strapi.db.query('api::review.review').findOne({
            where: {documentId: ctx.params.id}, populate: {author: true},
        });
        if (!review) {
            ctx.notFound('Review not found');
            return false;
        }
        if (ctx.state.user.role?.type !== 'admin' && review.author?.id !== ctx.state.user.id) {
            ctx.forbidden('You can only change your own reviews');
            return false;
        }
        return true;
    };
    return {
        async find(ctx) {
            const response = await super.find(ctx);
            await includeAdminAuthors(ctx, response.data);
            return response;
        },
        async findOne(ctx) {
            const response = await super.findOne(ctx);
            if (response.data) await includeAdminAuthors(ctx, [response.data]);
            return response;
        },
        async mine(this: any, ctx: any) {
            if (!ctx.state.user) return ctx.unauthorized();
            await this.validateQuery(ctx);
            const query = await this.sanitizeQuery(ctx);
            const result = await strapi.service('api::review.review').find({
                ...query, filters: {$and: [query.filters || {}, {author: {id: ctx.state.user.id}}]},
            });
            return this.transformResponse(await this.sanitizeOutput(result.results, ctx), {pagination: result.pagination});
        },
        async create(this: any, ctx: any) {
            if (!ctx.state.user) return ctx.unauthorized();
            await this.validateQuery(ctx);
            const query = await this.sanitizeQuery(ctx);
            const data = input(ctx, ['comment', 'rating', 'book']);
            if (typeof data.book !== 'string') return ctx.badRequest('book must be a book documentId');
            const book = await strapi.documents('api::book.book').findOne({documentId: data.book});
            if (!book) return ctx.badRequest('Book not found');
            await this.validateInput(data, ctx);
            const clean = await this.sanitizeInput(data, ctx);
            const result = await strapi.service('api::review.review').create({
                ...query,
                data: {...clean, author: ctx.state.user.documentId, reviewedAt: new Date().toISOString()},
            });
            ctx.status = 201;
            return this.transformResponse(await this.sanitizeOutput(result, ctx));
        },
        async update(ctx) {
            if (!await owned(ctx)) return;
            input(ctx, ['comment', 'rating']);
            return super.update(ctx);
        },
        async delete(ctx) {
            if (!await owned(ctx)) return;
            return super.delete(ctx);
        },
    };
});
