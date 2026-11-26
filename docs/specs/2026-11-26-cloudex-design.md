# CLOUDEX — Design Document

> ระบบรวมและจัดการ Google Drive หลายบัญชีผ่าน Web Service เดียว (Multi-Account Cloud File Management System)
> วันที่: 2026-11-26 · สถานะ: รอผู้ใช้อนุมัติ

---

## 1. Intent — ทำไปทำไม

- **บริบท:** โปรเจกต์จบ / งานส่งวิชา **Web Service** อาจารย์เน้นเรื่อง **Security** เป็นพิเศษ
- **ปัญหา:** คนหนึ่งคนมี Google Drive หลายบัญชี ต้องสลับบัญชีไปมาเพื่อหาไฟล์
- **คุณค่า:** เห็นและจัดการไฟล์จากทุกบัญชีในหน้าเดียว
- **งานวิจัยอ้างอิง:** UCS – A Unified Cloud Storage Integration Service (Che-Pin Chang et al., IEEE SC2 2017) — นำแนวคิด "รวมหลายแหล่งไว้ในมุมมองเดียว" มาเป็นหน้า **All Files**

## 2. Goals / Non-goals / Anti-goals

**Goals**
- Customer เชื่อม Google Drive ได้หลายบัญชี และจัดการไฟล์ทุกบัญชีจากที่เดียว
- REST API ที่ออกแบบถูกหลัก มีเอกสาร OpenAPI (Swagger) ให้ทดลองเรียกได้
- Security ระดับที่อธิบายได้ทุกจุดตอนสอบ
- โค้ด production-ready, decoupled ตาม SOLID

**Non-goals**
- ไม่เปิดให้คนทั่วไปใช้ (ไม่ส่งแอปให้ Google verify — ใช้ Testing mode)
- ไม่ทำ Virtual Folder ที่รวมโฟลเดอร์ชื่อซ้ำข้ามบัญชี
- ไม่เขียนตัวแก้ไข Excel / PowerPoint เอง
- ไม่รองรับ cloud เจ้าอื่น (แต่ออกแบบ interface ให้เพิ่มได้ในอนาคต)
- ไม่ทำ backup / migration ฐานข้อมูล (ตามกฎผู้ใช้ — เพิ่ม table ต่อได้เลย)

**Anti-goals (ถ้าเกิดขึ้น = ล้มเหลว แม้ระบบจะทำงานได้)**
- Admin เห็นชื่อไฟล์หรือเนื้อหาไฟล์ของผู้ใช้
- ผู้ใช้คนหนึ่งเข้าถึงไฟล์ / บัญชี Drive ของคนอื่นได้ (IDOR)
- Token ของ Google ถูกเก็บแบบไม่เข้ารหัส หรือหลุดไปถึง frontend
- รหัสผ่านถูกเก็บแบบอ่านออกได้

## 3. Roles

| Role | ทำอะไรได้ |
|---|---|
| **Customer** | สมัคร / login, เชื่อมและถอด Google Drive หลายบัญชี, จัดการไฟล์ทุกอย่าง, ตั้งค่าของตัวเอง |
| **Admin** | ดูสถิติภาพรวม, จัดการผู้ใช้ (ระงับ / เปิด / ลบ / เลื่อนสิทธิ์), ดูสถานะบัญชี Drive ของผู้ใช้ (อีเมล + สถานะ เท่านั้น), ดู Activity Log — **ไม่เห็นไฟล์ของผู้ใช้เด็ดขาด** (Principle of Least Privilege) |

- ไม่มีหน้าสมัคร Admin — Admin คนแรกสร้างจาก seed script ที่อ่านค่าจาก `.env`

## 4. Decisions (ตัดสินใจร่วมกันแล้ว)

| # | เรื่อง | ตัดสินใจ | ทางเลือกที่ไม่เลือก + เหตุผล |
|---|---|---|---|
| D1 | การเข้าสู่ระบบ | อีเมล + รหัสผ่านของ CLOUDEX เอง แล้วเชื่อม Drive ทีหลัง | Sign in with Google — ตัวตนปนกับบัญชี Drive, โชว์งาน auth ได้น้อย |
| D2 | Admin เห็นไฟล์ผู้ใช้ | ไม่เห็น | — (ขัดหลัก security ที่อาจารย์เน้น) |
| D3 | แก้ไข Excel / PowerPoint | พรีวิวในเว็บ + ปุ่มเปิดแก้ไขใน Google Sheets / Slides (แท็บใหม่) | ฝัง editor (Google บล็อก iframe) / เขียน editor เอง (หนักมาก format เพี้ยน) |
| D4 | "แก้ไขไฟล์" | เปลี่ยนชื่อ + ย้ายโฟลเดอร์ | — |
| D5 | การแสดงโฟลเดอร์ | All Files = รวมทุกบัญชีแบบ flat + filter; My Drives = เข้าไปดูโฟลเดอร์ทีละบัญชี + breadcrumb | List เดียว (หาของยาก) / Virtual Folder (ซับซ้อน ชื่อชน) |
| D6 | Sync | Incremental ผ่าน Drive Changes API: ปุ่ม Sync + Auto-sync ตามรอบ + อัปเดต DB ทันทีหลัง action ในเว็บ | Full re-list (ช้า เปลือง quota) / Webhook (ต้องมี HTTPS สาธารณะ demo ในเครื่องไม่ได้) |
| D7 | UI Style | **แบบ 5 · Warm Minimal** (`design/mockups.html`) | แบบ 1–4 |
| D8 | ภาษา UI | ตาม mockup แบบ 5: ชื่อเมนูหลักเป็นอังกฤษ (ตามเอกสาร), เนื้อหา / ข้อความ / ปุ่มเป็นไทย | — |

## 5. Tech Stack

ตามเอกสารต้นฉบับ + เครื่องมือเสริมเพื่อคุณภาพ production (เป็น call ของ Claude — แก้ได้)

**Frontend:** React (Vite) · JavaScript · React Router · Axios · TanStack Query (จัดการ server state / cache) · CSS Modules + design tokens

**Backend:** Node.js 22 · Express 5 · JavaScript (ESM) · `pg` · `googleapis` · Multer (custom storage engine แบบ stream) · zod (validation + config) · `@asteasolutions/zod-to-openapi` + swagger-ui-express (เอกสาร API จาก schema เดียวกับที่ใช้ validate) · bcrypt · jsonwebtoken · helmet · express-rate-limit · pino (logger) · node-cron

**Database:** PostgreSQL 16 ผ่าน Docker Compose

**Quality:** ESLint + Prettier · Jest + Supertest

**Environment ที่ตรวจแล้ว:** Node v22.20.0, npm 10.9.3, Docker 29.2.1, Git 2.53 — ไม่มี psql ในเครื่อง (ใช้ผ่าน Docker)

## 6. Architecture

### 6.1 โครงสร้าง Repository (npm workspaces)

```
CLOUDEX/
├── docker-compose.yml        # PostgreSQL
├── .env.example
├── package.json              # workspaces: server, client
├── server/
│   └── src/
│       ├── app.js            # สร้าง Express app (ไม่ listen — ทดสอบได้)
│       ├── server.js         # entry: listen + start scheduler + graceful shutdown
│       ├── container.js      # Composition Root: ประกอบ dependency ทั้งหมด (DI)
│       ├── config/           # อ่าน + validate env ด้วย zod (fail fast)
│       ├── core/             # AppError hierarchy, logger, http helpers
│       ├── db/               # pool, transaction helper, schema.sql, seed
│       ├── security/         # TokenCipher (AES-256-GCM), PasswordHasher, JwtService
│       ├── middlewares/      # authenticate, authorize, validate, rateLimit, errorHandler, requestId
│       ├── integrations/
│       │   └── google/       # GoogleOAuthClient, GoogleDriveProvider (implements CloudStorageProvider)
│       ├── modules/          # feature modules — แต่ละตัวมี routes/controller/service/repository/schemas
│       │   ├── auth/
│       │   ├── users/
│       │   ├── google-accounts/
│       │   ├── files/
│       │   ├── sync/
│       │   ├── notifications/
│       │   ├── activity-logs/
│       │   ├── settings/
│       │   └── admin/
│       ├── jobs/             # SyncScheduler
│       └── docs/             # OpenAPI registry
│   └── tests/
└── client/
    └── src/
        ├── app/              # router, providers, layouts
        ├── shared/           # api client, ui components, hooks, design tokens
        └── features/         # auth, dashboard, files, drives, upload, recent, trash, sync, settings, notifications, admin
```

### 6.2 Layered Architecture (Backend)

```
HTTP Request
  → Route        (path + middleware: authenticate, authorize, validate)
  → Controller   (แปลง HTTP ↔ เรียก service — ไม่มี business logic)
  → Service      (business logic + ตรวจสิทธิ์ความเป็นเจ้าของ — ไม่รู้จัก Express)
  → Repository   (SQL เท่านั้น — parameterized query)
  → PostgreSQL
Service → CloudStorageProvider (interface) → GoogleDriveProvider → Google Drive API
```

**SOLID ที่ใช้**
- **S** — แต่ละ layer / class มีหน้าที่เดียว
- **O** — เพิ่ม cloud ใหม่ (เช่น Dropbox) ได้โดยเขียน provider ใหม่ ไม่แก้ service
- **L** — provider ทุกตัวแทนกันได้ผ่าน interface เดียวกัน
- **I** — แยก interface เล็ก ๆ ตามการใช้งาน (เช่น TokenCipher, PasswordHasher)
- **D** — service รับ dependency ผ่าน constructor ประกอบที่ `container.js` → mock ได้ในเทสต์

### 6.3 Frontend Architecture

- Feature-based folders; แต่ละ feature มี `api/` (เรียก backend), `hooks/` (TanStack Query), `components/`, `pages/`
- `shared/api/httpClient.js` — Axios instance เดียว + interceptor: เจอ 401 → เรียก `/auth/refresh` อัตโนมัติ 1 ครั้ง แล้วลองใหม่
- Route guards: `RequireAuth`, `RequireRole('admin')`
- Vite dev proxy `/api` → backend เพื่อให้เป็น same-origin (cookie ทำงานง่ายและปลอดภัย)

## 7. Data Model (PostgreSQL)

| Table | คอลัมน์สำคัญ | หมายเหตุ |
|---|---|---|
| `users` | id (uuid), email (unique, citext), password_hash, display_name, role (`customer`/`admin`), status (`active`/`suspended`), created_at | |
| `refresh_tokens` | id, user_id, token_hash, family_id, expires_at, revoked_at, replaced_by | เก็บ hash เท่านั้น, ตรวจจับการใช้ซ้ำ (reuse detection) |
| `oauth_states` | state_hash, user_id, expires_at | ผูก OAuth callback กับผู้ใช้ ไม่ต้องพึ่ง cookie ข้ามเว็บ |
| `google_accounts` | id, user_id, google_sub, email, display_name, avatar_url, access_token_enc, refresh_token_enc, token_expires_at, scopes, status (`active`/`reauth_required`/`error`), quota_used, quota_limit, changes_page_token, last_synced_at | unique(user_id, google_sub); token เข้ารหัส AES-256-GCM |
| `files` | id, google_account_id, google_file_id, name, mime_type, size_bytes, parent_google_id, is_folder, trashed, modified_time, web_view_link, icon_link, thumbnail_link | unique(google_account_id, google_file_id); index สำหรับค้นชื่อ (pg_trgm) |
| `sync_runs` | id, google_account_id, trigger (`manual`/`scheduled`/`initial`), status, started_at, finished_at, items_changed, error_message | |
| `notifications` | id, user_id, type, title, body, data (jsonb), read_at, created_at | |
| `activity_logs` | id, user_id, action, target_type, target_id, ip, user_agent, metadata (jsonb), created_at | Admin เห็น — metadata ห้ามมีชื่อไฟล์ |
| `user_settings` | user_id, auto_sync_interval_minutes, notification_prefs (jsonb) | |

## 8. API (v1) — ภาพรวม

Base: `/api/v1` · เอกสาร: `/api/docs`

- **Auth:** `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me`
- **Google accounts:** `GET /google-accounts` · `POST /google-accounts/connect` (คืน URL ไป Google) · `GET /google-accounts/oauth/callback` · `DELETE /google-accounts/:id`
- **Files:** `GET /files` (รวมทุกบัญชี: `q`, `accountId`, `type`, `trashed`, `includeFolders`, `sort`, `cursor` — Recent = `includeFolders=false`, Trash = `trashed=true`) · `GET /files/browse?accountId&folderId` · `GET /files/:id` · `GET /files/:id/download` · `GET /files/:id/preview` · `POST /files` (upload) · `PATCH /files/:id` (rename / move) · `POST /files/:id/trash` · `POST /files/:id/restore` · `DELETE /files/:id` (ลบถาวร)
- **Sync:** `POST /sync` (ทุกบัญชี, 202) · `POST /sync/accounts/:id` (202) · `GET /sync/status`
- **Notifications:** `GET /notifications` · `PATCH /notifications/:id/read` · `POST /notifications/read-all`
- **Dashboard:** `GET /dashboard/summary`
- **Settings / Profile:** `GET|PATCH /me/settings` · `PATCH /me/profile` · `POST /me/password`
- **Admin:** `GET /admin/stats` · `GET /admin/users` · `PATCH /admin/users/:id` (status / role) · `DELETE /admin/users/:id` · `GET /admin/users/:id/google-accounts` · `GET /admin/activity-logs`

`:id` ของไฟล์ = id ภายใน CLOUDEX (uuid) ไม่ใช่ id ของ Google — service ตรวจความเป็นเจ้าของผ่าน `files → google_accounts → user_id` ทุกครั้ง

## 9. Security Design

| ภัย | มาตรการ |
|---|---|
| รหัสผ่านรั่ว | bcrypt (cost 12) + นโยบายรหัสผ่านขั้นต่ำ |
| ขโมย session / XSS อ่าน token | Access JWT อายุ 15 นาที + Refresh token แบบสุ่ม อายุ 7 วัน ทั้งคู่อยู่ใน cookie `httpOnly; Secure; SameSite=Strict`; refresh หมุนทุกครั้ง + reuse detection (ใช้ token เก่าซ้ำ = เพิกถอนทั้ง family) |
| CSRF | SameSite=Strict + same-origin ผ่าน proxy + CORS whitelist |
| Token Google รั่วจาก DB | AES-256-GCM (มี auth tag กันแก้ไข) key 32 bytes อยู่ใน `.env` เท่านั้น ไม่เคยส่งไป frontend |
| OAuth CSRF / ผูกบัญชีผิดคน | `state` สุ่ม เก็บ hash ใน DB อายุ 10 นาที ใช้ได้ครั้งเดียว |
| IDOR | ทุก query ของไฟล์ / บัญชี กรองด้วย `user_id` จาก session เสมอ |
| SQL Injection | parameterized query ทุกจุด |
| Input อันตราย | zod validate body / query / params ทุก route |
| Brute force | rate limit login / register / refresh ต่อ IP + login ต่อบัญชี (8 ครั้ง / 15 นาที กัน distributed guessing) |
| ตั้งค่า production ผิด | server ไม่ยอมเริ่มถ้า `NODE_ENV=production` แต่ `COOKIE_SECURE`/`RATE_LIMIT_ENABLED` ปิด หรือ `APP_ORIGIN` ไม่ใช่ https |
| เก็บข้อมูลนานเกินจำเป็น | retention job ลบข้อมูลหมดอายุอัตโนมัติ |
| Dependency มีช่องโหว่ | `npm audit` = 0 (override `glob`/`minimatch` ที่ jest ใช้) |
| อัปไฟล์ใหญ่ / DoS | จำกัดขนาด + stream ตรงไป Google ไม่พักลงดิสก์ |
| Header ไม่ปลอดภัย | helmet (CSP, HSTS ฯลฯ) |
| ข้อมูลรั่วผ่าน error | error handler กลาง: ส่งข้อความกลาง ๆ + requestId, รายละเอียดไปอยู่ใน log |
| Admin ล้ำสิทธิ์ | RBAC middleware + Admin API ไม่มี endpoint ใดคืนข้อมูลไฟล์ |
| ผู้ใช้ถูกระงับ | ตรวจ status ทุก request ที่ authenticate + เพิกถอน refresh token ทันที |
| ถอดบัญชี Drive | revoke token ที่ Google + ลบ token และ metadata ออกจาก DB |

## 10. Key Flows

**เชื่อม Google Drive**
1. Frontend `POST /google-accounts/connect` → backend สร้าง `state` → คืน URL ของ Google (scope: `openid email profile https://www.googleapis.com/auth/drive`, `access_type=offline`, `prompt=consent`)
2. ผู้ใช้อนุญาตที่ Google → Google redirect มา `/oauth/callback?code&state`
3. Backend ตรวจ state → แลก code เป็น token → ดึงข้อมูลบัญชี + quota → เข้ารหัส token → upsert `google_accounts` → เริ่ม initial sync แบบ background → redirect กลับหน้า My Drives

**Sync (incremental)**
1. ล็อกต่อบัญชีด้วย `pg_try_advisory_lock` (กันซิงค์ซ้อน)
2. ถ้ายังไม่มี `changes_page_token` → full list ทั้งหมด → เก็บ `startPageToken`
3. ถ้ามี → `changes.list(pageToken)` → upsert / ลบ เฉพาะที่เปลี่ยน → เก็บ token ใหม่
4. บันทึก `sync_runs`; ถ้า Google ตอบ `invalid_grant` → ตั้งสถานะ `reauth_required` + แจ้งเตือน
5. Scheduler (`PeriodicJob` — timer ธรรมดา ไม่ทำงานซ้อนกัน) รันทุกนาที เลือกเฉพาะบัญชีที่ถึงรอบตาม `auto_sync_interval_minutes` ของเจ้าของ

**Data retention** — `PeriodicJob` อีกตัวรันทุก 6 ชั่วโมง (และตอนเริ่ม server): ลบ refresh token ที่หมดอายุ, OAuth state ที่หมดอายุ, การแจ้งเตือนที่อ่านแล้ว > 90 วัน, ประวัติ sync > 90 วัน, activity log > 365 วัน

**จัดการไฟล์** — Frontend → API → ตรวจสิทธิ์ → provider เรียก Google → อัปเดต DB ทันที → log activity → ส่งผลกลับ → TanStack Query invalidate cache

## 11. UI (แบบ 5 · Warm Minimal)

- Navbar: Logo + "Multi-Drive", Search (ทุกบัญชี), Sync, Notification (badge), Profile, Logout
- Sidebar: Dashboard, All Files, My Drives, Upload Files, Recent Files, Trash, Sync Status (badge เมื่อมีปัญหา), Settings
- Admin มี sidebar ของตัวเอง: Overview, Users, Activity Logs, Settings
- Design tokens จาก `design/mockups.html` (`.t5`) — สี, radius 6px, ไม่มีเงา, หัวข้อ Noto Serif Thai, เนื้อหา IBM Plex Sans Thai

## 12. Notifications

ซิงค์ล้มเหลว · บัญชีต้องเชื่อมต่อใหม่ · อัปโหลดสำเร็จ / ล้มเหลว · พื้นที่ Drive เกิน 90% — เปิด / ปิดแต่ละประเภทได้ใน Settings

## 13. Constraints

- Google OAuth **Testing mode**: ต้องเพิ่มอีเมลผู้ทดสอบเป็น test user (≤ 100), refresh token หมดอายุใน 7 วัน → ระบบรองรับด้วยสถานะ `reauth_required`
- Google Drive API quota — incremental sync ช่วยลดการเรียก
- รันในเครื่องเพื่อ demo แต่ config ทั้งหมดอยู่ใน `.env` พร้อม deploy

## 14. Calls ที่ Claude ตัดสินใจเอง (ตรวจได้)

- Vite, TanStack Query, zod, zod-to-openapi, pino, Express 5 (งานเบื้องหลังใช้ `PeriodicJob` ของเราเองแทน node-cron — ต้องการแค่ "ทุก N วินาที")
- Multer ใช้ custom storage engine แบบ stream ไป Google แทน memory/disk storage
- Refresh token แบบ opaque + rotation แทน JWT refresh
- OAuth state เก็บใน DB แทน cookie (เพราะ cookie SameSite=Strict ไม่ถูกส่งตอน Google redirect กลับ)
- ค้นหาด้วย `pg_trgm` (ค้นชื่อไฟล์ภาษาไทยบางส่วนได้)
- ไฟล์ Google Docs / Sheets / Slides ดาวน์โหลดเป็น .docx / .xlsx / .pptx ผ่าน export
