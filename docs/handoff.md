# CLOUDEX — Handoff (สถานะงาน ณ 26 พ.ย. 2026)

> เอกสารนี้ไว้ส่งต่อให้ session / คนถัดไปทำงานต่อได้ทันที — ไม่มีความลับใด ๆ อยู่ในไฟล์นี้
> (ค่าลับทั้งหมดอยู่ใน `server/.env` ซึ่งไม่อยู่ใน git และห้ามส่งในแชท)

## 1. กฎการทำงานของผู้ใช้ (อยู่ใน `~/.claude/CLAUDE.md` — สำคัญอันดับ 1)

สรุป: production-ready / SOLID / ไม่ทำแบบ "ใช้ได้ก่อนค่อยแก้" · **สอนอธิบายละเอียด (ตอบเป็นภาษาไทย)** ·
สัมภาษณ์ requirement จนครบ → สรุปแผน → บอก "พร้อมแล้ว" → **รอคำสั่ง "gen code now"** ·
ทำทีละ step ทีละ prompt · จบแต่ละ step สรุป เพิ่มอะไร / แก้อะไร / ทดสอบอะไรได้ ·
ไม่ต้อง backup/migration DB · commit/push เฉพาะเมื่อผู้ใช้สั่ง

## 2. สถานะโปรเจกต์หลัก — ✅ เสร็จครบ Step 0–11

- แอป: multi-account Google Drive manager (Express 5 + PostgreSQL 16 + React 19) — ดู [README](../README.md) และ [design doc](specs/2026-11-26-cloudex-design.md)
- ทดสอบ: server 237 + client 85 = 322 ผ่าน · lint/build ผ่าน · `npm audit` = 0
- git: branch `main`, ยังไม่มี remote
  - `1cecedb` feat: ตัวแอปทั้งหมด
  - `cd54cdf` docs: หน้าเว็บสาธารณะ (`public-site/`)
- ผู้เขียน commit = `Nattapong7557` (จาก global git config — ผู้ใช้ยืนยันให้คงไว้)
- บทนำเสนอ: [demo-script.md](demo-script.md)

### วิธีรัน (เครื่องนี้)
เปิด Docker Desktop → `npm run db:up` → `npm run dev` → <http://localhost:5173>

## 3. งานที่กำลังทำ — Publish Google OAuth app ออกจาก Testing mode

**เป้าหมาย:** ให้ใครก็เชื่อม Google Drive ได้โดยไม่ต้องเพิ่มเป็น Test user และให้ refresh token
ของ Google ไม่หมดอายุทุก 7 วัน (ยอมรับหน้าเตือน "unverified app" + เพดาน 100 users — ไม่ขอ verify เพราะ
scope `drive` เป็น restricted ต้องมี security assessment)

**ปัญหาเดิม:** ปุ่ม Publish app กดไม่ได้ — Google บังคับให้กรอก Branding ให้ครบ (home page, privacy policy)

| Step | งาน | สถานะ |
|---|---|---|
| A | เขียนหน้า Home / Privacy / Terms (ไทย+อังกฤษ) ใน `public-site/` | ✅ commit `cd54cdf` |
| B | ผู้ใช้สร้าง repo `nattapong7557.github.io` (Public) + อัปโหลดไฟล์ | ✅ ทุกหน้าได้ 200 |
| C | ยืนยันเว็บใน Google Search Console (URL prefix `https://nattapong7557.github.io/`, วิธี **HTML file**) | ✅ ไฟล์ `googlecdca4e95afe959e6.html` อยู่ใน repo เว็บ (commit `9d1d469`) → Verify ผ่าน |
| D | หน้า Branding: ใส่ 3 ลิงก์ด้านล่าง + Authorized domain `nattapong7557.github.io` → Save → Audience → **Publish app** → Confirm | ✅ Publish แล้ว (26 พ.ย. 2026) |
| E | ทดสอบเชื่อม Drive ด้วยบัญชีที่ไม่อยู่ใน Test users → ต้องเจอหน้า unverified → Advanced → Go to CLOUDEX → เชื่อมสำเร็จ · และ **เชื่อมบัญชีเดิมทุกบัญชีใหม่** (token ที่ออกตอน Testing ยังหมดอายุใน 7 วัน) | ⏳ รอผู้ใช้ทดสอบ |

ลิงก์สำหรับ Step D:
- Home page: `https://nattapong7557.github.io/`
- Privacy policy: `https://nattapong7557.github.io/privacy.html`
- Terms of service: `https://nattapong7557.github.io/terms.html`

ข้อควรระวัง:
- **ห้ามอัปโหลดโลโก้** ในหน้า Branding — จะบังคับให้ส่ง verification
- Search Console ต้อง login ด้วยบัญชี Google เดียวกับเจ้าของโปรเจกต์ใน Google Cloud
- ห้ามลบไฟล์ `google….html` ออกจาก repo (Google ตรวจซ้ำเป็นระยะ)
- อีเมลติดต่อบนหน้าเว็บ = อีเมล Developer contact (ผู้ใช้อนุญาตให้เปิดเผย)
- หากแก้ `public-site/` ในอนาคต ต้องอัปโหลดไฟล์ที่แก้ขึ้น repo GitHub ซ้ำ (repo นั้นแยกจาก repo CLOUDEX)

## 4. หลังจบงานนี้ (ทางเลือก — ยังไม่ได้ตัดสินใจ)

- push repo CLOUDEX ขึ้น GitHub (ผู้ใช้ต้องสร้าง repo เปล่าก่อน; เครื่องนี้ไม่มี `gh` CLI)
- deploy ขึ้น server จริงให้คนอื่นใช้จากเครื่องตัวเอง — ต้องสัมภาษณ์ requirement ก่อน (งบ / โดเมน / ระยะเวลา)
- ก่อนวัน demo: ซ้อมตาม demo script (Publish แล้ว — token ที่ออกหลัง Publish ไม่หมดอายุทุก 7 วันอีก)
