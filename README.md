# Reviews Book Backend

ระบบรีวิวหนังสือบน Node.js + TypeScript + Strapi 5.61.1 แทน Spring Boot เดิม

## เริ่มใช้งาน

ฐานข้อมูลเครื่องนี้ใช้ MySQL ตาม DATABASE_* ใน .env (ขณะย้ายข้อมูลคือ reviews_book) บนเครื่องใหม่ให้สร้างฐานข้อมูลว่าง ตั้งค่าจาก .env.example และสร้าง secrets ของเครื่องนั้น

```powershell
npm ci
npm run develop
```

API: http://localhost:1337/api — Admin UI: http://localhost:1337/admin

ผู้ดูแล Admin UI เป็นบัญชี Strapi administrator แยกจากบัญชี admin ของแอป ให้สร้างบัญชี Admin UI ครั้งแรกในหน้า /admin บัญชี admin เดิมที่นำเข้าใช้ล็อกอิน Content API ได้ด้วยรหัสผ่านเดิม แต่ใช้ล็อกอิน Admin UI ไม่ได้

## โครงสร้างและข้อมูลที่ย้ายแล้ว

- Book Type: type และความสัมพันธ์กับหนังสือ
- Book: title, description, price, image (URL เดิม), cover (Media Library), bookType, reviews
- Review: comment, rating 0–5 ทศนิยมไม่เกินหนึ่งตำแหน่ง, reviewedAt, book, author
- User: ใช้ up_users ของ Users & Permissions และ role ของ Strapi

นำเข้าจาก db.sql ของโปรเจ็คเดิม: ผู้ใช้ 6 บัญชี หมวดหมู่ 4 รายการ หนังสือ 24 เล่ม รีวิว 40 รายการ รหัสผ่าน bcrypt ถูกเก็บตามเดิม ไม่มีการกำหนดรหัสผ่านใหม่ แปลง datetime จาก Unix seconds เป็น ISO UTC ใน reviewedAt ส่วน createdAt/updatedAt เป็นเวลาที่นำเข้า เก็บรหัสเดิมใน legacyId ที่ไม่เผยแพร่ผ่าน Content API

การนำเข้าใช้ Document Service และ transaction อ่านเฉพาะ INSERT ของสี่ตารางจาก SQL โดยไม่รัน CREATE DATABASE, USE หรือ SQL ต้นฉบับ ใช้ legacyId ตรวจข้อมูลที่เคยนำเข้าแล้ว รันซ้ำจะข้ามข้อมูลเดิม ไม่เขียนทับข้อมูลที่แก้ใน Strapi และจะยกเลิก transaction หากพบบัญชีเดิมชนกับบัญชีที่ไม่ได้มาจากการย้าย

```powershell
# หยุด develop/start ก่อนนำเข้า เพื่อไม่ให้ schema sync พร้อมกัน
npm run seed:legacy -- --source "C:/Apps/senior-app/review-books/reviews-book-backend/db.sql"
```

ไฟล์รูปเดิมยังเป็น URL ไม่ได้ดาวน์โหลดหรือย้ายไฟล์ภาพเข้า Media Library การอัปโหลดภาพใหม่ใช้ /api/upload และบันทึก file id ลง cover

## บทบาทและสิทธิ์

| งาน | ผู้เยี่ยมชม | user | admin ของแอป |
| --- | --- | --- | --- |
| อ่านหนังสือ หมวดหมู่ รีวิว และสถิติ | ได้ | ได้ | ได้ |
| เขียนรีวิว | — | ได้ | ได้ |
| แก้ไข/ลบรีวิว | — | เฉพาะของตน | ทุกรีวิว |
| ดูรีวิวของฉัน | — | ได้ | ได้ |
| เพิ่ม/แก้ไข/ลบหนังสือ หมวดหมู่ และรูป | — | — | ได้ |

user ใช้ role type authenticated ตามมาตรฐาน Strapi ส่วน admin ใช้ type admin สมัครสมาชิกได้ role user เสมอ ไม่รับ role จาก request กำหนดสิทธิ์แอปจาก src/bootstrap/access.ts ทุกครั้งที่เริ่มระบบ การเปลี่ยนสิทธิ์ของเส้นที่ไฟล์นี้ดูแลควรแก้ที่โค้ดนี้ สิทธิ์อื่นที่ไม่อยู่ในรายการจะคงตามการตั้งค่าของ Strapi

author เป็น private relation เพื่อไม่เปิดเผยอีเมลหรือบัญชีผู้เขียนต่อผู้เยี่ยมชมและ user ผ่าน populate รีวิวหรือหนังสือ สำหรับ admin เมื่อเรียก GET /api/reviews หรือ /api/reviews/:documentId จะเพิ่ม author เฉพาะ id, documentId และ username ให้ใช้บริหารรีวิว เจ้าของรีวิวกำหนดจาก JWT เสมอ โดย API ไม่รับ author, legacyId หรือ reviewedAt จาก client ส่วน Admin UI ใช้จัดการ relation ผู้เขียนได้

## วิเคราะห์ API เดิมและ API ใหม่

ใช้ Core CRUD สำหรับข้อมูลทั่วไป ตามรูปแบบ Strapi 5: URL รายการใช้ชื่อพหูพจน์ การระบุรายการใช้ documentId และ body ใช้ { data: ... } ไม่ได้สร้าง alias ของ URL Spring Boot เดิม Frontend ต้องปรับ URL, id, request body และ response

| Spring Boot เดิม | Strapi ใหม่ | วิธีที่ใช้ |
| --- | --- | --- |
| POST /api/register/login | POST /api/auth/local | Users & Permissions |
| POST /api/register/signIn | POST /api/auth/local/register | Users & Permissions |
| GET /api/register/principal | GET /api/users/me?populate=role | Users & Permissions |
| GET /api/bookType/selectAll | GET /api/book-types | Core CRUD |
| GET /api/book/selectAll | GET /api/books | Core CRUD พร้อมเพิ่มสถิติ |
| GET /api/book/selectAllByType?btid=... | GET /api/books?filters[bookType][documentId][$eq]=... | Core filters |
| GET /api/book/selectAllCountReviews | GET /api/books | เพิ่ม totalReviews และ averageRating ในผล Core find |
| GET /api/book/selectAllByTypeCountReviews | GET /api/books?filters[bookType][documentId][$eq]=... | Core filters พร้อมสถิติ |
| GET /api/book/selectOneIncludeReviews?bid=... | GET /api/books/:documentId?populate[reviews]=true&populate[bookType]=true | Core findOne พร้อมสถิติ |
| POST /api/book/insertOne | POST /api/books | Core create + admin policy |
| PUT /api/book/updateOne?bid=... | PUT /api/books/:documentId | Core update + admin policy |
| DELETE /api/book/deleteOne?bid=... | DELETE /api/books/:documentId | Core delete + admin policy + transaction ลบรีวิว |
| GET /api/review/selectAll | GET /api/reviews | Core find |
| GET /api/review/selectAllIncludeRelation | GET /api/reviews?populate=book | Core populate + ส่ง author แบบจำกัดฟิลด์ให้ admin |
| GET /api/review/selectAllIncludeRelationByUserId?uid=... | GET /api/reviews/mine?populate=book | Custom: บังคับใช้ผู้ใช้จาก JWT |
| POST /api/review/insertOne | POST /api/reviews | Extend Core: validation + ผูกเจ้าของจาก JWT |
| PUT /api/review/updateOne | PUT /api/reviews/:documentId | Core update + ตรวจเจ้าของ/admin |
| DELETE /api/review/deleteOne?rid=... | DELETE /api/reviews/:documentId | Core delete + ตรวจเจ้าของ/admin |
| POST /api/file/upload | POST /api/upload | Upload plugin: multipart field files |

เพิ่ม Core CRUD สำหรับหมวดหมู่ให้ admin จัดการได้ และ GET /api/books/:documentId/statistics สำหรับหน้าเว็บที่ต้องการเฉพาะสถิติ จำนวนรีวิวและคะแนนเฉลี่ยคำนวณจากข้อมูลจริงแบบ grouped query สำหรับหนังสือในหน้าที่เรียก ไม่เก็บค่าที่อาจคลาดเคลื่อนเมื่อแก้รีวิว หนังสือไม่มีรีวิวได้ totalReviews=0, averageRating=null

การลบหนังสือจะลบรีวิวที่เกี่ยวข้องใน transaction เดียวกัน กฎนี้ครอบคลุม Document Service และ Admin UI ด้วย หมวดหมู่ที่ยังมีหนังสือจะลบไม่ได้จนกว่าจะย้ายหรือลบหนังสือในหมวดนั้น

## ตัวอย่าง Frontend

```javascript
const base = 'http://localhost:1337/api';
const login = await fetch(base + '/auth/local', {
  method: 'POST', credentials: 'include',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier: 'alex@outlook.co.th', password: 'รหัสผ่านเดิม' }),
}).then(r => r.json());
// identifier ใช้ username หรือ email; login.jwt คือ access token

const books = await fetch(base + '/books?populate=bookType&pagination[pageSize]=12').then(r => r.json());
const bookDocumentId = books.data[0].documentId;
await fetch(base + '/reviews', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.jwt },
  body: JSON.stringify({ data: { book: bookDocumentId, comment: 'อ่านสนุกครับ', rating: 4.5 } }),
});
```

สมัครสมาชิก: POST /api/auth/local/register body { username, email, password }

เพิ่มหนังสือ (admin): POST /api/books body { data: { title, description, price, bookType: categoryDocumentId, image, cover: uploadedFileId } } โดย image และ cover เป็นตัวเลือก

Refresh mode ใช้ HttpOnly cookie ที่ Strapi ตั้งให้: POST /api/auth/refresh พร้อม credentials: include เพื่อขอ access token ใหม่ และ POST /api/auth/logout พร้อม Bearer access token และ credentials: include เพื่อออกจากระบบ Cookie และ CORS ของ frontend ข้าม origin ต้องตั้งให้ตรงกับโดเมนที่ใช้งานจริง

ผลลัพธ์ Content API เป็น { data, meta }; การอ่านรายการมี pagination ค่าเริ่มต้น 25 สูงสุด 100 ใช้ filters, sort, fields และ populate ตาม Strapi 5 Response DELETE สำเร็จเป็น 204 บัญชีผู้ใช้ผ่าน /api/users/me ยังคงใช้รูปแบบของ plugin

## ตรวจสอบและ build

```powershell
npm run typecheck
npm run test:integration
npm run build
npm start
```

Integration test เปิดพอร์ต 14337 และสร้างบัญชี/ข้อมูลชั่วคราวเพื่อตรวจสิทธิ์จริง การสมัครสมาชิก การปลอมเจ้าของรีวิว การแก้ไขข้ามบัญชี validation คะแนน สถิติ การอัปโหลดภาพ การลบหนังสือพร้อมรีวิว และ refresh/logout แล้วเก็บกวาดข้อมูลทดสอบ โดยไม่แก้ข้อมูลที่นำเข้า

กำหนด @strapi/utils ให้เป็น 5.61.1 ร่วมกันทั้งแอปเพื่อให้ exception classes ตรงกันและตอบ validation errors เป็น 400 อย่างถูกต้อง

Terminal ใช้ Node 22.23.5 ตาม .nvmrc และ npm 10.9.9 ซึ่งติดตั้งอยู่ใน nvm ของเครื่องนี้แล้ว ทดสอบ npm run dev ผ่าน nvm สำเร็จ ส่วน build และ integration tests ก่อนหน้านี้ตรวจด้วย runtime ของ WebStorm ที่เป็น Node 24.13.0 และ npm 11.6.2; Strapi/official plugins ถูก pin ที่ 5.61.1 ใช้ SWC WebAssembly override ของโปรเจ็คเดิมสำหรับ build Admin

อ้างอิง: [Core controllers](https://docs.strapi.io/cms/backend-customization/controllers), [Routes](https://docs.strapi.io/cms/backend-customization/routes), [Document Service](https://docs.strapi.io/cms/api/document-service)
