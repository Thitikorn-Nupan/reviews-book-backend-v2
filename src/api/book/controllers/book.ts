import {factories} from '@strapi/strapi';

export default factories.createCoreController('api::book.book', ({strapi}) => ({
    async find(ctx) {
        const response = await super.find(ctx);
        const stats = await strapi.service('api::book.book').statistics(response.data.map((book: {
            documentId: string
        }) => book.documentId));
        response.data = response.data.map((book: { documentId: string }) => ({...book, ...stats.get(book.documentId)}));
        return response;
    },
    async findOne(ctx) {
        const response = await super.findOne(ctx);
        if (!response?.data) return ctx.notFound('Book not found');
        if (response.data) {
            const stats = await strapi.service('api::book.book').statistics([response.data.documentId]);
            Object.assign(response.data, stats.get(response.data.documentId));
        }
        return response;
    },
    async statistics(ctx) {
        const book = await strapi.documents('api::book.book').findOne({documentId: ctx.params.documentId});
        if (!book) return ctx.notFound('Book not found');
        const stats = await strapi.service('api::book.book').statistics([book.documentId]);
        ctx.body = {data: {documentId: book.documentId, ...stats.get(book.documentId)}};
    },
}));
