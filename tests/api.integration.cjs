const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createStrapi, compileStrapi } = require('@strapi/strapi');

// Dedicated port, temporary accounts/content; existing migrated records are never modified.
process.env.PORT = process.env.TEST_PORT || '14337';
process.env.HOST = '127.0.0.1';
const base = `http://127.0.0.1:${process.env.PORT}/api`;
const marker = `integration-${crypto.randomUUID()}`;
let app, category, book, upload;
const users = [];
let checks = 0;
async function request(method, route, token, body, expected = 200) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(base + route, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  const result = text ? JSON.parse(text) : null;
  // Refresh mode uses an HttpOnly cookie; forward its value in JSON for Node's fetch.
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith('strapi_up_refresh='));
  if (cookie && result) result.refreshToken = decodeURIComponent(cookie.split(';')[0].split('=').slice(1).join('='));
  assert.equal(response.status, expected, `${method} ${route}: ${result?.error?.message || 'unexpected HTTP status'}`);
  checks++;
  return result;
}
async function main() {
  app = createStrapi(await compileStrapi());
  try {
    await app.load();
    await new Promise((resolve) => app.server.listen(Number(process.env.PORT), '127.0.0.1', resolve));
    const service = app.plugin('users-permissions').service('user');
    const password = crypto.randomBytes(24).toString('hex');
    const accounts = [];
    for (const type of ['authenticated', 'authenticated', 'admin']) {
      const role = await app.db.query('plugin::users-permissions.role').findOne({ where: { type } });
      const username = `${marker}-${users.length}`;
      const user = await service.add({ username, email: `${username}@example.test`, password, provider: 'local', role: role.id, confirmed: true });
      users.push(user.id);
      const login = await request('POST', '/auth/local', null, { identifier: user.email, password });
      assert.ok(login.jwt && login.refreshToken);
      assert.equal(login.user.password, undefined);
      accounts.push({ user, ...login });
    }
    const [owner, other, admin] = accounts;
    const registered = await request('POST', '/auth/local/register', null, {
      username: `${marker}-register`, email: `${marker}-register@example.test`, password,
    });
    users.push(registered.user.id);
    const registeredDb = await app.db.query('plugin::users-permissions.user').findOne({ where: { id: registered.user.id }, populate: ['role'] });
    assert.equal(registeredDb.role.type, 'authenticated');
    await request('POST', '/auth/local/register', null, { username: marker, email: `${marker}@example.test`, password, role: 'admin' }, 400);
    await request('GET', '/users/me?populate=role', owner.jwt);
    await request('GET', '/users', owner.jwt, null, 403);
    await request('GET', '/books?populate=bookType');
    await request('GET', '/books/missing-book', null, null, 404);
    await request('GET', '/book-types');
    await request('GET', '/reviews?populate=*');
    await request('GET', '/reviews/mine', null, null, 403);
    await request('POST', '/books', owner.jwt, { data: {} }, 403);
    await request('POST', '/book-types', owner.jwt, { data: { type: marker } }, 403);
    category = (await request('POST', '/book-types', admin.jwt, { data: { type: marker } }, 201)).data;
    book = (await request('POST', '/books', admin.jwt, { data: { title: marker, price: 250.50, bookType: category.documentId } }, 201)).data;
    const emptyStats = await request('GET', `/books/${book.documentId}/statistics`);
    assert.equal(emptyStats.data.totalReviews, 0);
    assert.equal(emptyStats.data.averageRating, null);
    await request('DELETE', `/book-types/${category.documentId}`, admin.jwt, null, 400);
    await request('POST', '/reviews', null, { data: { book: book.documentId, comment: 'anonymous', rating: 3 } }, 403);
    for (const rating of [5.1, -0.1, 3.14, null]) {
      await request('POST', '/reviews', owner.jwt, { data: { book: book.documentId, comment: 'invalid', rating } }, 400);
    }
    await request('POST', '/reviews', owner.jwt, { data: { book: 'missing', comment: 'invalid', rating: 3 } }, 400);
    await request('POST', '/reviews', owner.jwt, { data: { book: book.documentId, author: other.user.documentId, comment: 'spoof', rating: 3 } }, 400);
    const review = (await request('POST', '/reviews', owner.jwt, { data: { book: book.documentId, comment: marker, rating: 4.2 } }, 201)).data;
    assert.equal(review.author, undefined);
    const stored = await app.db.query('api::review.review').findOne({ where: { documentId: review.documentId }, populate: ['author'] });
    assert.equal(stored.author.id, owner.user.id);
    const mine = await request('GET', '/reviews/mine?populate=book', owner.jwt);
    assert.ok(mine.data.some((r) => r.documentId === review.documentId));
    const theirs = await request('GET', '/reviews/mine', other.jwt);
    assert.equal(theirs.data.length, 0);
    const publicReview = await request('GET', `/reviews/${review.documentId}?populate=*`);
    assert.equal(publicReview.data.author, undefined);
    assert.ok(!JSON.stringify(publicReview).includes(owner.user.email));
    const adminReview = await request('GET', `/reviews/${review.documentId}?populate=book`, admin.jwt);
    assert.equal(adminReview.data.author.id, owner.user.id);
    assert.equal(adminReview.data.author.password, undefined);
    assert.equal(adminReview.data.author.email, undefined);
    await request('PUT', `/reviews/${review.documentId}`, other.jwt, { data: { comment: 'hijacked' } }, 403);
    await request('DELETE', `/reviews/${review.documentId}`, other.jwt, null, 403);
    await request('PUT', `/reviews/${review.documentId}`, owner.jwt, { data: { author: other.user.documentId } }, 400);
    await request('PUT', `/reviews/${review.documentId}`, owner.jwt, { data: { comment: 'updated', rating: 3.5 } });
    await request('PUT', `/reviews/${review.documentId}`, admin.jwt, { data: { comment: 'moderated' } });
    const stats = await request('GET', `/books/${book.documentId}/statistics`);
    assert.equal(stats.data.totalReviews, 1);
    assert.equal(stats.data.averageRating, 3.5);
    const detail = await request('GET', `/books/${book.documentId}?populate[reviews][populate]=*`);
    assert.equal(detail.data.totalReviews, 1);
    assert.equal(detail.data.reviews[0].author, undefined);
    await request('PUT', `/books/${book.documentId}`, owner.jwt, { data: { title: 'hijacked' } }, 403);
    await request('DELETE', `/books/${book.documentId}`, owner.jwt, null, 403);
    await request('PUT', `/books/${book.documentId}`, admin.jwt, { data: { price: 350.01 } });
    const png = await require('sharp')({ create: { width: 2, height: 2, channels: 4, background: '#336699' } }).png().toBuffer();
    const form = () => { const f = new FormData(); f.append('files', new Blob([png], { type: 'image/png' }), `${marker}.png`); return f; };
    await request('POST', '/upload', owner.jwt, form(), 403);
    upload = (await request('POST', '/upload', admin.jwt, form(), 201))[0];
    await request('PUT', `/books/${book.documentId}`, admin.jwt, { data: { cover: upload.id } });
    await request('DELETE', `/upload/files/${upload.id}`, owner.jwt, null, 403);
    await request('DELETE', `/upload/files/${upload.id}`, admin.jwt);
    upload = null;
    await request('DELETE', `/reviews/${review.documentId}`, admin.jwt, null, 204);
    const ownDelete = (await request('POST', '/reviews', owner.jwt, { data: { book: book.documentId, comment: 'own delete', rating: 1 } }, 201)).data;
    await request('DELETE', `/reviews/${ownDelete.documentId}`, owner.jwt, null, 204);
    const cascade = (await request('POST', '/reviews', owner.jwt, { data: { book: book.documentId, comment: 'cascade', rating: 2 } }, 201)).data;
    await request('DELETE', `/books/${book.documentId}`, admin.jwt, null, 204);
    book = null;
    assert.equal(await app.db.query('api::review.review').findOne({ where: { documentId: cascade.documentId } }), null);
    await request('DELETE', `/book-types/${category.documentId}`, admin.jwt, null, 204);
    category = null;
    const refreshed = await request('POST', '/auth/refresh', null, { refreshToken: owner.refreshToken });
    await request('GET', '/users/me', refreshed.jwt);
    await request('POST', '/auth/logout', refreshed.jwt, { refreshToken: refreshed.refreshToken });
    await request('POST', '/auth/refresh', null, { refreshToken: refreshed.refreshToken }, 401);
    console.log(`PASS: ${checks} HTTP checks plus ownership, privacy, aggregate and cascade assertions`);
  } finally {
    if (app) {
      const fixtures = await app.db.query('plugin::upload.file').findMany({ where: { name: { $startsWith: marker } } });
      for (const file of fixtures) await app.plugin('upload').service('upload').remove(file);
      if (book) await app.documents('api::book.book').delete({ documentId: book.documentId });
      if (category) await app.documents('api::book-type.book-type').delete({ documentId: category.documentId });
      for (const id of users) await app.plugin('users-permissions').service('user').remove({ id });
      await app.destroy();
    }
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
