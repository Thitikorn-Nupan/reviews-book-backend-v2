# Reviews Book Backend

ระบบรีวิวหนังสือบน Node.js + TypeScript + Strapi 5.61.1 แทน Spring Boot เดิม

## เริ่มใช้งาน

ฐานข้อมูลเครื่องนี้ใช้ MySQL ตาม DATABASE_* ใน .env (ขณะย้ายข้อมูลคือ reviews_book) บนเครื่องใหม่ให้สร้างฐานข้อมูลว่าง ตั้งค่าจาก .env.example และสร้าง secrets ของเครื่องนั้น

```powershell
npm ci
npm run dev
```

API: http://localhost:1337/api — Admin UI: http://localhost:1337/admin

### รันซ้ำเมื่อพอร์ตถูกใช้งาน (Windows)

`npm run dev` และ `npm run develop` จะเรียก `scripts/free-dev-port.cjs` ผ่าน predev/predevelop ก่อนเริ่ม Strapi โดยอ่าน PORT จาก environment ของ terminal ก่อน แล้วจึงอ่าน .env (หรือ ENV_PATH) หากไม่ได้กำหนดจะใช้ 1337

ถ้าพอร์ตนั้นมี Strapi **develop ของ checkout นี้** รันอยู่ คำสั่งจะหยุด process เดิมพร้อม watcher/child processes ก่อนเริ่มตัวใหม่ จึงรันซ้ำจาก terminal ใหม่ได้ ถ้าเป็นโปรแกรมอื่น, Strapi คนละโปรเจกต์ หรือ `strapi start` คำสั่งจะหยุดพร้อมแจ้ง PID โดยไม่ปิด process นั้น ระบบ cleanup นี้ใช้ Windows PowerShell ที่ติดตั้งมากับ Windows และไม่ต้องติดตั้ง npm package เพิ่ม

หากตัวเดิมกำลังเริ่มหรือ reload จนพอร์ตว่างชั่วคราว คำสั่งจะรอได้สูงสุด 30 วินาทีเพื่อให้ตรวจเจ้าของพอร์ตได้ก่อนเริ่มตัวใหม่ หาก watcher ไม่เปิดพอร์ตตามกำหนด จะหยุดพร้อมคำแนะนำแทนการเปิด Strapi ซ้อนกัน

```powershell
npm run dev       # หยุด dev ตัวเดิมที่ใช้พอร์ต แล้วเริ่มใหม่
npm run dev:stop  # หยุด dev ที่ใช้พอร์ตอย่างเดียว ไม่เริ่มใหม่
```

เมื่อจบงานควรใช้ Ctrl+C ใน terminal ที่รันอยู่ หรือ `npm run dev:stop` ใน terminal ใหม่ ใน Task Manager process ของ Strapi จะแสดงเป็น node.exe ดู PID เพิ่มเติมได้ที่แท็บ Details การตั้งค่านี้ไม่เปลี่ยนพฤติกรรม `npm start` สำหรับ production และบนระบบอื่นจะข้าม cleanup แล้วเริ่ม Strapi ตามปกติ หากแก้ PORT ไปแล้วให้ใช้ PORT เดิมกับ `dev:stop` เพื่อหยุด instance เก่าที่พอร์ตนั้น

ตรวจสอบ guard และการปล่อยโปรแกรมอื่นที่ใช้พอร์ตไว้ด้วย `npm run test:dev-port` ดูหลักการ pre/post scripts ได้ใน [npm scripts](https://docs.npmjs.com/cli/v10/using-npm/scripts/)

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

## ระบบเข้าสู่ระบบ (Angular)

Frontend v2 เชื่อมล็อกอิน/สมัครสมาชิกกับ Strapi แล้ว ใช้ชื่อผู้ใช้หรืออีเมลเข้าสู่ระบบได้ บัญชีเก่าที่นำเข้าใช้รหัสผ่านเดิมได้ตามปกติ บัญชีใหม่ต้องมี username 3–40 ตัวอักษร (ตัวอักษร/ตัวเลข/จุด/ขีดกลาง/ขีดล่าง), email และ password อย่างน้อย 8 ตัวอักษร ไม่เกิน 72 ไบต์

ตั้ง Access Token, Refresh Token และอายุเซสชันสูงสุดเป็น 24 ชั่วโมงใน config/plugins.ts Cookie มีอายุ 1 วัน ใช้ HttpOnly, SameSite=Lax, path=/api/auth และ Secure เมื่อ NODE_ENV=production ต้องเข้าใช้งาน production ผ่าน HTTPS และ proxy ต้องส่ง Set-Cookie กลับถึง browser

ส่วนขยาย users-permissions แก้การตอบ register/changePassword/resetPassword ของ Strapi 5.61 ให้ส่ง Refresh Token ผ่าน HttpOnly Cookie เช่นเดียวกับ login โดยไม่ส่งใน JSON ส่วน JWT ใช้เป็น Bearer access token และข้อมูลบัญชีอ่านจาก GET /api/users/me?populate=role

Integration tests เพิ่มการตรวจอายุ exp-iat=86400, HttpOnly Cookie ในการสมัคร/refresh/logout, username/email login, รหัสผ่านผิด, บัญชีซ้ำ, validation และการห้ามสมัครเป็น admin อ้างอิงรูปแบบ API ตาม [Users & Permissions REST API](https://docs.strapi.io/cms/features/users-permissions/rest-api)

JWT verification ยังตรวจเซสชันที่อยู่เบื้องหลังทุกครั้ง และตาม refresh rotation ไปยังเซสชันปัจจุบัน เพื่อให้ Token ที่ออกไว้ก่อนหน้านี้ใช้ต่อไม่ได้หลัง logout หรือเกินอายุเซสชันสูงสุด โดยการ logout ของหนึ่งเซสชันไม่กระทบการเข้าสู่ระบบแยกจากอุปกรณ์อื่น Integration tests ตรวจทั้ง access/refresh token หลัง logout และจำลองเซสชันเกินอายุโดยไม่ต้องรอ 24 ชั่วโมง

## ประวัติรีวิวและการจัดการหนังสือบน Angular

Frontend v2 ใช้ Strapi สำหรับประวัติรีวิวของทุก Role และจัดการหนังสือของ admin แล้ว เมนูหลักแสดงตาม Role โดย GET /api/users/me ส่ง role เฉพาะ name/type ของบัญชีตัวเองเพิ่มเติม เพราะ sanitizer ของ Strapi จะตัด role relation เมื่อไม่มีสิทธิ์อ่านรายการ Role โดยไม่เปิดสิทธิ์ role listing หรือส่ง permissions ทั้งชุดให้ client

Book create/update รับเฉพาะ title, description, price, bookType, cover และ image ตรวจชื่อที่ไม่เว้นว่าง ราคา 0–9999.99 ทศนิยมไม่เกิน 2 ตำแหน่ง หมวดที่มีอยู่จริง และภาพปกที่อ้างถึงไฟล์ภาพจริง การลบหนังสือยังลบรีวิวที่เกี่ยวข้องใน transaction เดิม ส่วน comment ของรีวิวจะตัดช่องว่างหัวท้ายและไม่รับข้อความว่าง

Integration tests เพิ่ม filtered/paginated history พร้อมข้อมูลหนังสือ, ประวัติของ admin ที่ยังจำกัดเฉพาะตัวเอง, admin review moderation, account role labels, validation หนังสือ/ภาพปก และการแก้ไขรายละเอียดพร้อมใช้ภาพปกเริ่มต้น

## สถิติผู้เข้าชมและยอดเริ่มต้น 1,000

ระบบเก็บ Pageviews, Unique Visitors (รหัสสุ่มต่อเบราว์เซอร์) และ Sessions (หมดช่วงใช้งานหลังไม่มีการใช้งาน 30 นาที) ใน `analytics_events` ปิด Draft & Publish และไม่เปิด Core CRUD Routes ข้อมูลไม่ผูกบัญชีสมาชิก ไม่เก็บ IP, User-Agent, referrer หรือ URL ที่มี query/fragment ลงตาราง Path รับเฉพาะหน้าของแอปและรหัสหนังสือที่ผ่าน validation เวลาเหตุการณ์ใช้เวลารับจาก server เท่านั้น

- `POST /api/analytics/collect`: Public, JSON `{eventId,event:'pageview',path,visitorId,sessionId}`, UUID v4 ทุก id, สำเร็จ `204`; กรอง Bot/User-Agent เบื้องต้น จำกัด payload/ความถี่ และมี **unique index ที่ฐานข้อมูล** สำหรับ eventId ป้องกันการส่งซ้ำพร้อมกัน การกรองนี้ไม่สามารถยืนยันได้ว่าทุก request มาจากบุคคลจริง
- `GET /api/analytics/public`: Public, ส่งเฉพาะยอดสะสม ยอดวันนี้ ยอดเริ่มต้น และเวลาอัปเดต ไม่มีรหัสผู้เข้าชมหรือรายการเหตุการณ์ Cache ภายใน 30 วินาทีและล้างเมื่อมีเหตุการณ์ใหม่
- `GET /api/analytics/summary`: เฉพาะบัญชี application role `admin` ผ่าน JWT; optional `start=YYYY-MM-DD&end=YYYY-MM-DD` ไม่เกิน 366 วัน และ `path` ที่ผ่าน validation ส่งยอดรวมและ 20 อันดับ path รายละเอียดไม่เปิดให้สมาชิกทั่วไปหรือ Public

ยอดรายวันอ้างอิง `Asia/Bangkok` (UTC+07:00) และนับ distinct visitor/session ภายในช่วงที่เลือก ไม่บวกจำนวน unique รายวันเข้าด้วยกัน เริ่ม session ใหม่เมื่อกลับมาใช้งานหลังพักเกิน 30 นาที รวมทั้งกลับมาที่หน้าเดิม

ยอดตั้งต้นอยู่ใน `analytics_baselines` โดย seedKey `launch-v1`: visitors=1000, sessions=1000, pageviews=1000 เพื่อให้ยอดทั้งสามสอดคล้องกัน เป็นยอดเริ่มต้นแยกจากเหตุการณ์จริง ไม่มีการสร้างบัญชี/เหตุการณ์ปลอม 1,000 รายการ UI แสดงที่มาของยอดในรายละเอียด ยอดเริ่มต้นรวมเฉพาะสถิติสะสม ไม่รวมยอดวันนี้หรือผลลัพธ์ที่กรองวันที่/path

Bootstrap เพิ่ม seed ครั้งเดียว หากพบ seedKey เดิมจะคงยอดไว้ Unique index ป้องกันการเริ่มแอปพร้อมกันหลาย instance หาก export/restore ฐานข้อมูลขึ้น Server **ต้องรวมทั้ง `analytics_baselines` และ `analytics_events`** พร้อม schema/indexes แล้วใช้โค้ดเวอร์ชันนี้ ยอดจะนับต่อจากข้อมูลที่ restore และไม่บวก 1,000 ซ้ำ ไม่จำเป็นต้อง seed อีก

สำหรับฐานข้อมูลใหม่ เริ่ม Strapi เวอร์ชันนี้เพื่อสร้าง schema/ยอดเริ่มต้นอัตโนมัติ หรือใช้ `npm run seed:analytics` (หยุด dev server ก่อน) มีไฟล์ `database/seeds/analytics-baseline.mysql.sql` สำหรับ MySQL ที่สร้าง schema แล้ว ใช้ซ้ำได้โดยไม่รีเซ็ตหรือเพิ่มยอดเดิม ไฟล์นี้เป็น seed เท่านั้น ไม่ใช่ dump ฐานข้อมูลเต็ม

ตั้ง `ANALYTICS_ENABLED=false` เพื่อหยุดรับเหตุการณ์ใหม่ โดยยอดเก่ายังแสดงได้ ปรับ `ANALYTICS_COLLECT_PER_MINUTE` ได้ (ค่าเริ่มต้น 120 ต่อ IP ต่อ process) Rate limiter ใช้ HMAC ด้วย salt ชั่วคราวใน memory และไม่เก็บ IP ดิบ ไม่เชื่อ `X-Forwarded-For` จาก client เอง หากใช้ reverse proxy ให้ตั้ง trusted proxy และ ingress rate limit ตามโครงสร้าง deployment โดยเฉพาะหลาย instance

`npm run test:analytics` เปิดพอร์ต 15337 สร้างข้อมูลชั่วคราว ตรวจ seed/SQL ซ้ำ, duplicate/concurrent events, distinct counts, Bot, validation, 204, สิทธิ์ Admin, ช่วงวันไทย และ indexes แล้วลบเฉพาะข้อมูลทดสอบ ใช้ฐานข้อมูลแยกจาก production สำหรับ tests และ local development ไม่ลบเหตุการณ์จริงโดยไม่รักษายอดสะสม เพราะสถิติคำนวณจากข้อมูลที่เก็บอยู่
