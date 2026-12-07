const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createStrapi, compileStrapi } = require('@strapi/strapi');
const { parseLegacySql } = require('./lib/legacy-sql.cjs');

async function main() {
  const source = process.argv[process.argv.indexOf('--source') + 1];
  if (!process.argv.includes('--source') || !source) throw new Error('Usage: npm run seed:legacy -- --source path/to/db.sql');
  const data = parseLegacySql(fs.readFileSync(path.resolve(source), 'utf8'));
  const app = createStrapi(await compileStrapi());
  try {
    await app.load();
    const counts = { users: 0, bookTypes: 0, books: 0, reviews: 0, skipped: 0 };
    await app.db.transaction(async ({ trx }) => {
      const users = new Map(), types = new Map(), books = new Map();
      const userUid = 'plugin::users-permissions.user';
      for (const row of data.users) {
        let user = await app.db.query(userUid).findOne({ where: { legacyId: row.uid } });
        if (!user) {
          if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(row.password)) throw new Error(`Unsupported password hash for legacy user ${row.uid}`);
          if (!['USER', 'ADMIN'].includes(row.authorities)) throw new Error(`Unknown role for legacy user ${row.uid}`);
          const collision = await app.db.query(userUid).findOne({ where: { $or: [{ email: row.username }, { username: row.username }] } });
          if (collision) throw new Error(`Existing account conflicts with legacy user ${row.uid}; no password or role was overwritten`);
          const role = await app.db.query('plugin::users-permissions.role').findOne({ where: { type: row.authorities === 'ADMIN' ? 'admin' : 'authenticated' } });
          user = await app.plugin('users-permissions').service('user').add({
            username: row.username, email: row.username.toLowerCase(), legacyId: row.uid,
            provider: 'local', confirmed: true, blocked: false, role: role.id,
            password: crypto.randomBytes(32).toString('hex'),
          });
          // Document Service hashes password attributes. Copy the existing bcrypt hash
          // directly after account creation to avoid hashing a hash. Never log passwords.
          const meta = app.db.metadata.get(userUid);
          await app.db.connection(meta.tableName).transacting(trx).where('id', user.id).update({ [meta.attributes.password.columnName]: row.password });
          counts.users++;
        } else counts.skipped++;
        users.set(row.uid, user);
      }
      const upsert = async (uid, legacyId, values, counter) => {
        const existing = await app.db.query(uid).findOne({ where: { legacyId } });
        if (existing) { counts.skipped++; return existing; }
        const entry = await app.documents(uid).create({ data: { ...values, legacyId } });
        counts[counter]++;
        return entry;
      };
      for (const row of data.book_types) types.set(row.btid, await upsert('api::book-type.book-type', row.btid, { type: row.type }, 'bookTypes'));
      for (const row of data.books) {
        if (!types.has(row.btid)) throw new Error(`Missing category for book ${row.bid}`);
        books.set(row.bid, await upsert('api::book.book', row.bid, {
          title: row.title, description: row.description, price: row.price, image: row.image,
          bookType: types.get(row.btid).documentId,
        }, 'books'));
      }
      for (const row of data.reviews) {
        if (!books.has(row.bid) || !users.has(row.uid)) throw new Error(`Missing relation for review ${row.rid}`);
        await upsert('api::review.review', row.rid, {
          comment: row.comment, rating: row.rating, reviewedAt: new Date(row.datetime * 1000).toISOString(),
          book: books.get(row.bid).documentId, author: users.get(row.uid).documentId,
        }, 'reviews');
      }
    });
    console.log('Legacy import committed:', counts);
  } finally { await app.destroy(); }
}
main().catch((error) => { console.error('Legacy import failed:', error.code || error.message); process.exitCode = 1; });
