# CLOUDEX — Multi-Account Google Drive Manager

จัดการ Google Drive **หลายบัญชีในที่เดียว**: ดูไฟล์รวมทุกบัญชี ค้นหา อัปโหลด ดาวน์โหลด พรีวิว
เปลี่ยนชื่อ ย้าย ลบ และดูพื้นที่ที่ใช้ไปของทุกบัญชีบนหน้าเดียว

> Senior project, Web Service course. **Security first** is the main design principle. Every
> decision is recorded in [`docs/specs/2026-11-26-cloudex-design.md`](docs/specs/2026-11-26-cloudex-design.md).

---

## Features

| Customer                                                                                         | Admin                                     |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| สมัคร / เข้าสู่ระบบด้วยอีเมล + รหัสผ่านของ CLOUDEX เอง                                                   | Overview: สถิติผู้ใช้ บัญชี Drive และการ sync    |
| เชื่อม Google Drive ได้หลายบัญชี (OAuth 2.0 + PKCE)                                                   | Users: ระงับ / เปิดใช้ / เปลี่ยน role / ลบผู้ใช้  |
| **Dashboard**: พื้นที่รวม + แยกบัญชี, ไฟล์ล่าสุด                                                          | ดูบัญชี Drive ของผู้ใช้ (อีเมล สถานะ quota)      |
| **All Files**: รวมทุกบัญชี ค้นหา (ภาษาไทยบางส่วนได้) กรองตามบัญชี / ประเภท                               | Activity Logs: กรองตามผู้ใช้ / action        |
| **My Drives**: เปิดโฟลเดอร์ทีละชั้น + breadcrumb                                                      | **ไม่เห็นไฟล์หรือชื่อไฟล์ของผู้ใช้เลย** (by design) |
| อัปโหลดหลายไฟล์พร้อมกัน (stream ตรงไป Google)                                                        |                                           |
| พรีวิว PDF และรูป (PNG / JPEG / GIF / WebP); Office / Google Docs → เปิดใน Google Docs/Sheets/Slides |                                           |
| ดาวน์โหลด (Google Docs/Sheets/Slides export เป็น .docx/.xlsx/.pptx)                                |                                           |
| เปลี่ยนชื่อ · ย้ายโฟลเดอร์ · ถังขยะ · กู้คืน · ลบถาวร                                                      |                                           |
| Sync: กดเอง + อัตโนมัติ (ตั้งรอบได้) + ทันทีหลังแก้ไฟล์, แบบ incremental                                    |                                           |
| แจ้งเตือน: sync ล้มเหลว, ต้องเชื่อมบัญชีใหม่, อัปโหลดสำเร็จ / ล้มเหลว, พื้นที่ > 90%                             |                                           |

---

## Architecture

```
Browser ──► Vite dev server :5173 ──/api proxy──► Express API :4000 ──► PostgreSQL 16
(React 19)   (production: Express serves client/dist itself)  │
                                                               └──► Google OAuth / Drive API v3
```

**Backend** (`server/`, Node 22 + Express 5, ESM)

```
Route → Controller → Service → Repository → PostgreSQL
  │         │            │
  │         │            └─ business rules, ownership checks, calls Google through adapters
  │         └─ HTTP only: reads req.valid, sends the {data} envelope
  └─ middleware: authenticate → authorize(role) → rate limit → validate (zod)
```

- **Composition root** [`server/src/container.js`](server/src/container.js) is the only place that
  creates concrete classes. Everything else receives its dependencies through the constructor
  (Dependency Injection), so tests swap Google for an in-memory fake.
- **Modules** (`server/src/modules/*`) each expose `{ path, router, registerDocs }`. Adding a
  module means adding one line to the container. OpenAPI docs are generated from the same zod
  schemas that validate requests, so the docs cannot drift from the code.
- **Adapters** (`integrations/google/*`) are the only code that knows the `googleapis` library.
- **Domain events** (account connected, sync failed, upload finished, …) are plain callbacks wired
  in the container. A module that raises an event does not know who listens (Observer pattern).
- **Background work**: `BackgroundTasks` runs tracked fire-and-forget work. `PeriodicJob` drives
  the sync scheduler and data-retention cleanup. Shutdown order: stop jobs → drain tasks → close DB.

**Frontend** (`client/`, React 19 + Vite)

- Feature folders (`features/files`, `features/sync`, …) each own their pages, components, API
  calls and hooks. Shared code lives in `shared/` (api client, ui kit, formatting).
- Server state comes from **TanStack Query**. A single Axios client refreshes the session once
  ("single-flight") when many requests get 401 at the same moment.
- Routing uses React Router 7 (data router). Pages are lazy-loaded; admin routes are guarded by role.

---

## Security

| Threat                                 | Countermeasure                                                                                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Password leak                          | bcrypt cost 12, password policy (12+ chars, 72-byte bcrypt limit enforced)                                                                                                                               |
| Session theft / XSS reading tokens     | 15-minute JWT + opaque refresh token in `httpOnly; Secure; SameSite=Strict` cookies. Refresh tokens are rotated on every use. Reusing an old one revokes the whole family. Only a SHA-256 hash is stored |
| CSRF                                   | SameSite=Strict, same origin (proxy / single server), CORS allow-list                                                                                                                                    |
| Google tokens leaking from the DB      | AES-256-GCM, key only in `.env`, AAD binds each ciphertext to its user + account + kind                                                                                                                  |
| OAuth CSRF / linking to the wrong user | random `state` (hash in DB, one-time, 10 min) + PKCE + a `SameSite=Lax` binding cookie                                                                                                                   |
| IDOR                                   | every file/account query is filtered by the session's `user_id`                                                                                                                                          |
| SQL injection                          | parameterised queries only, `LIKE` wildcards escaped                                                                                                                                                     |
| Malicious input                        | zod validation on every body / query / params                                                                                                                                                            |
| Brute force                            | rate limits per IP (login, register, refresh, writes) **and per account** on login                                                                                                                       |
| Huge uploads / DoS                     | size limit, streamed straight to Google (no disk/RAM buffering), 100 kb JSON limit                                                                                                                       |
| XSS through previews                   | preview only for an allow-list of MIME types (no HTML/SVG), served with `default-src 'none'` CSP + `nosniff`                                                                                             |
| Unsafe headers                         | helmet (CSP, HSTS, nosniff, frame-ancestors …)                                                                                                                                                           |
| Information leaks in errors/logs       | central error handler: generic message + `requestId`; pino redacts cookies, tokens and query strings                                                                                                     |
| Admin overreach                        | `authorize('admin')` on the whole admin router; no admin endpoint returns file data; activity metadata allow-list (never file names)                                                                     |
| Admin locks everyone out               | admins cannot change themselves; the last active admin cannot be demoted / suspended / deleted (transaction lock)                                                                                        |
| Suspended users                        | status checked on every request + refresh tokens revoked immediately                                                                                                                                     |
| Misconfigured production               | the server refuses to start with `NODE_ENV=production` unless cookies are Secure, rate limits are on and `APP_ORIGIN` is https                                                                           |
| Keeping data longer than needed        | retention job: expired sessions / OAuth states, read notifications > 90 days, sync history > 90 days, activity logs > 365 days                                                                           |
| Vulnerable dependencies                | `npm audit` → 0 vulnerabilities                                                                                                                                                                          |

---

## Getting started

### Prerequisites

- **Node.js ≥ 22.9**
- **Docker Desktop** (runs PostgreSQL 16)
- A Google account for Google Cloud Console

### 1. Google Cloud (one-time)

1. <https://console.cloud.google.com> → create a project → **APIs & Services → Library** → enable **Google Drive API**.
2. **OAuth consent screen** → External → fill in the app name and support email → add scopes
   `openid`, `email`, `profile`, `.../auth/drive` → add every Google account you will test with
   under **Test users**.
3. **Credentials → Create credentials → OAuth client ID** → _Web application_:
   - Authorized JavaScript origins: `http://localhost:5173`
   - Authorized redirect URIs: `http://localhost:5173/api/v1/google-accounts/oauth/callback`
4. Copy the Client ID and Client Secret into `server/.env` (next step). **Never commit them.**

> **Testing vs In production.** While the app is in _Testing_, only listed test users can connect
> and Google **expires refresh tokens after 7 days** (CLOUDEX then shows "ต้องเชื่อมต่อใหม่").
> To lift both, fill in **Branding** (home page, privacy policy and terms URLs, authorized domain
> verified in Google Search Console, no logo) and press **Audience → Publish app**. Without Google
> verification of the restricted `drive` scope, users see an "unverified app" screen
> (Advanced → Go to CLOUDEX) and the app is capped at 100 users.

### 2. Configure

```powershell
Copy-Item server/.env.example server/.env
```

Fill in `JWT_ACCESS_SECRET`, `TOKEN_ENCRYPTION_KEY`, `ADMIN_PASSWORD` (each comment shows a
command that generates a value) and the two `GOOGLE_*` values.

### 3. Install, start the database, create tables + first admin

```powershell
npm install
```

```powershell
npm run db:up
```

```powershell
npm run db:setup
```

`db:setup` applies `server/src/db/schema.sql` to the `cloudex` database (idempotent, safe to
re-run) and creates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The test suite creates its
own `cloudex_test` database on first run.

### 4. Run

```powershell
npm run dev
```

- App: <http://localhost:5173>
- API docs (Swagger UI): <http://localhost:4000/api/docs>

### Production-style run (one process, one origin)

```powershell
npm run build
```

Then in `server/.env` set `NODE_ENV=production`, `SERVE_CLIENT=true`,
`APP_ORIGIN=http://localhost:4000` (or your https domain) and
`GOOGLE_REDIRECT_URI=<same origin>/api/v1/google-accounts/oauth/callback` (also register it in
Google Cloud), then:

```powershell
npm start
```

### Deploy to Render (free)

[`render.yaml`](render.yaml) is a Render **Blueprint**: it describes the web service and the
PostgreSQL database as code, so the deployment can be recreated exactly. Free plan, Singapore
region, no credit card.

1. Push this repository to GitHub.
2. Generate the two secrets that cannot come from Render. Run each command in your own terminal
   and keep the output to yourself (never commit it or paste it into chat). Use **new** values,
   not the ones in your local `.env`:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   ```powershell
   node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"
   ```

   The first is `TOKEN_ENCRYPTION_KEY`, the second is `ADMIN_PASSWORD`.

3. <https://dashboard.render.com> → **+ New → Blueprint** → connect the GitHub repository →
   Render lists `cloudex-nattapong` (web) and `cloudex-db` (PostgreSQL). Fill in the `sync: false`
   values: `TOKEN_ENCRYPTION_KEY`, `ADMIN_PASSWORD`, `ADMIN_EMAIL`, `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET` → **Deploy Blueprint**. `JWT_ACCESS_SECRET` is generated by Render.
4. Google Cloud → **Google Auth Platform → Clients** → your Web client → add
   - Authorized JavaScript origin: `https://cloudex-nattapong.onrender.com`
   - Authorized redirect URI: `https://cloudex-nattapong.onrender.com/api/v1/google-accounts/oauth/callback`

   Keep the `localhost` entries so local development keeps working.

5. Open <https://cloudex-nattapong.onrender.com/api/v1/health/ready>: `"status":"ok"` means the
   app reaches the database.

If Render says the name `cloudex-nattapong` is taken, the URL gets a random suffix. Put the real URL
into `APP_ORIGIN` and `GOOGLE_REDIRECT_URI` (Render → service → **Environment**) and into Google
Cloud.

**Check the client IP** (`TRUST_PROXY`). Rate limits are per IP, so the server must see each
visitor's real address. Log in on the deployed app, open **Admin → Activity Logs** and compare the
IP of your login with your public IP (search "what is my ip"). If they differ, change
`TRUST_PROXY` (Render → **Environment**) and test again. Never set it to `true`: that lets clients
fake their IP, and the server refuses to start with it in production.

**What the free plan means for a demo**

| Limit                                                 | What to do                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| The service sleeps after 15 minutes without traffic   | Open the site 2–3 minutes before the demo. The first request takes ~1 min |
| Auto-sync does not run while the service sleeps       | Use the **Sync** button, or keep a tab open                               |
| The free database expires 30 days after it is created | Enough for a demo. Render emails before it is deleted                     |
| One upload is capped by `UPLOAD_MAX_MB` (1024)        | Raise or lower it after testing real uploads through Render's proxy       |
| `db:setup` runs on every start                        | Intended: the free plan has no shell. It is idempotent and transactional  |

---

## Scripts (run from the repository root)

| Script                                  | What it does                                       |
| --------------------------------------- | -------------------------------------------------- |
| `npm run dev`                           | API (watch mode) + Vite together                   |
| `npm run db:up` / `db:down` / `db:logs` | start / stop / follow PostgreSQL in Docker         |
| `npm run db:setup`                      | create databases, apply the schema, seed the admin |
| `npm test`                              | all server tests, then all client tests            |
| `npm run test:server` / `test:client`   | one side only                                      |
| `npm run lint` / `lint:fix`             | ESLint (flat config, React hooks rules)            |
| `npm run format` / `format:check`       | Prettier                                           |
| `npm run build`                         | production build of the client → `client/dist`     |
| `npm start`                             | start the API without watch mode                   |

## Testing

- **Server**: Jest 30 (native ESM). _Unit_ tests use fakes. _Integration_ tests run the real app
  against the real `cloudex_test` database with Google replaced by `tests/support/fakeGoogle.js`,
  so no test touches the internet. The database must be running (`npm run db:up`).
- **Client**: Vitest + Testing Library (jsdom). Tests drive pages the way a user would.

```powershell
npm test
```

## API

Base path `/api/v1`. Responses use one envelope: success is `{ "data": … }` and failure is
`{ "error": { "code", "message", "details?", "requestId" } }`. The full, always-current
reference is Swagger UI at `/api/docs`. The endpoint list is in the design doc, section 8.

---

## Project structure

```
CLOUDEX/
├─ docker-compose.yml        PostgreSQL 16 (bound to 127.0.0.1 only)
├─ render.yaml               Render Blueprint: web service + PostgreSQL (free plan)
├─ docs/                     design doc + demo script
├─ design/mockups.html       the 5 UI styles (style 5 "Warm Minimal" was chosen)
├─ server/
│  ├─ src/
│  │  ├─ app.js              middleware pipeline (order matters)
│  │  ├─ container.js        composition root (DI)
│  │  ├─ server.js           process entry, graceful shutdown
│  │  ├─ config/             env validation (zod) + production guards
│  │  ├─ core/               errors, logger, background tasks
│  │  ├─ db/                 pool, transactions, schema.sql, setup, retention
│  │  ├─ integrations/google OAuth + Drive adapters
│  │  ├─ jobs/               PeriodicJob
│  │  ├─ middlewares/        authenticate, authorize, validate, rate limit, errors, client serving
│  │  ├─ modules/            auth, users, google-accounts, sync, files, notifications,
│  │  │                      activity, settings, me, admin, health
│  │  └─ security/           password hasher/policy, JWT, token cipher
│  └─ tests/                 unit/ + integration/ + support/
└─ client/
   └─ src/
      ├─ app/                router, layouts, navigation, guards
      ├─ features/           auth, dashboard, drives, files, sync, notifications, settings, admin
      └─ shared/             api client, ui kit, hooks, formatting
```

## Troubleshooting

| Problem                                                                              | Fix                                                                                                                                       |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run db:up` fails / Docker Desktop crashes with a `dockerInference` socket error | Quit Docker Desktop, turn off **Settings → AI → Docker Model Runner**, start it again                                                     |
| API log: "PostgreSQL is not reachable yet"                                           | `npm run db:up`, then wait for "healthy"                                                                                                  |
| Google: `redirect_uri_mismatch`                                                      | `GOOGLE_REDIRECT_URI` must match the console entry exactly (scheme, port, path)                                                           |
| Google: "Error 403: access_denied … only developer-approved testers"                 | the project behind `GOOGLE_CLIENT_ID` is still in Testing: publish **that** project, or add the account under **Test users**              |
| Google: "Google hasn't verified this app"                                            | expected for a published, unverified app: **Advanced → Go to CLOUDEX**                                                                    |
| An account shows "ต้องเชื่อมต่อใหม่"                                                      | the Google grant expired or was revoked (7-day limit in Testing mode). Click reconnect                                                    |
| `npm run dev`: "Port 5173 is already in use"                                         | an old dev server is still running: `Get-NetTCPConnection -State Listen -LocalPort 4000,5173` shows its PID → `taskkill /PID <pid> /T /F` |
| Server refuses to start: "Invalid environment configuration"                         | the message names each variable to fix                                                                                                    |

## Known limitations

- Rate-limit counters live in process memory. Several server instances would need a shared store (e.g. Redis).
- Files shared _with_ a user ("Shared with me") are out of scope. CLOUDEX manages files in each account's own Drive.
- In-app preview covers PDF and raster images only, on purpose: HTML/SVG served from our own origin could run scripts. Everything else opens in Google or downloads.
- Google OAuth is published but not verified: users see the "unverified app" screen and the app is capped at 100 users (verifying the restricted `drive` scope needs a paid security assessment).
