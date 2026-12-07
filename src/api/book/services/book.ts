import { factories } from '@strapi/strapi';
export default factories.createCoreService('api::book.book', ({ strapi }) => ({
  async statistics(documentIds: string[]) {
    if (!documentIds.length) return new Map();
    const review = strapi.db.metadata.get('api::review.review');
    const book = strapi.db.metadata.get('api::book.book');
    const documentIdAttribute = book.attributes.documentId;
    if (documentIdAttribute.type !== 'string') throw new Error('Missing documentId column');
    const documentIdColumn = documentIdAttribute.columnName;
    const attribute = review.attributes.book;
    if (attribute.type !== 'relation' || attribute.relation !== 'manyToOne' || !attribute.joinTable) throw new Error('Missing review/book relation metadata');
    const link = attribute.joinTable;
    const rows = await strapi.db.connection(`${book.tableName} as b`)
      .leftJoin(`${link.name} as l`, 'b.id', `l.${link.inverseJoinColumn.name}`)
      .leftJoin(`${review.tableName} as r`, `l.${link.joinColumn.name}`, 'r.id')
      .whereIn(`b.${documentIdColumn}`, documentIds)
      .select(`b.${documentIdColumn} as documentId`)
      .count('r.id as count').avg('r.rating as average')
      .groupBy(`b.${documentIdColumn}`);
    return new Map(rows.map((row) => [row.documentId, {
      totalReviews: Number(row.count),
      averageRating: row.average == null ? null : Number(Number(row.average).toFixed(2)),
    }]));
  },
}));
