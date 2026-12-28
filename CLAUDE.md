# CLAUDE.md

คู่มือสำหรับ Claude Code เมื่อทำงานใน repo นี้

## โปรเจกต์คืออะไร

**FirstAid Morroo** (https://firstaid.morroo.com) — แพลตฟอร์มเรียนปฐมพยาบาลออนไลน์ (PWA)
สำหรับบุคคลทั่วไป โดย Jia Training Center: 24 บทเรียนสั้น ๆ (หมวด 1–4), 17 ผังช่วยชีวิตฉุกเฉิน,
40 สถานการณ์จำลอง, สอบ pre/post-test และออกใบเซอร์ — React + Vite, deploy บน Vercel,
ข้อมูล sync ผ่าน Supabase

**หมวด 5: CPR & AED ออนไลน์** (`/cpr`, ย้ายมาจาก cpr.morroo.com พ.ย. 2026 เพื่อให้คลาสรวม CPR + ปฐมพยาบาล
เรียนเว็บเดียว): เนื้อหาอยู่ `src/courses/cpr/modules.js` (สำเนาจาก jia-online `COURSE.modules` — แก้คำถามที่
jia-online แล้วต้องคัดลอกมาใหม่ ให้ตรงกับ `ANSWER_KEY` ใน edge function `grade-quiz`), ตรวจผ่าน `api/cpr/grade.js`
→ `grade-quiz`, สิทธิ์ที่ `api/_lib/cprAccess.js` (ฟรีเฉพาะคลาส `includes_cpr` / ซื้อ chapter 5 หรือ 0 เอง — คลาส `unlock_lessons`
ไม่ได้ CPR: `/api/entitlements` ส่ง `cpr` แยกจาก `chapters`), ความคืบหน้าเก็บใน
`online_students` (แท็ก `firstaid-class:<promo>` หรือ `firstaid-learner:<id>`), ใบประกาศ = Hub courseId `cpr`,
คนที่ซื้อเอง (โค้ดราคา > 0) ผ่านปลายภาค → คูปอง ฿100 (`promo_codes`) + คิวขาย `sales_tracking` (`api/cpr/progress.js` action `reward`)
คู่มือ: ครู/แอดมิน `/admin/guide` (#cpr-class, #cpr-chapter), นักเรียน `/cpr/guide`

**ซื้อคอร์สออนไลน์ (Stripe)**: หน้า `/buy` (บัตร + PromptPay, ปลดล็อกทันที) — `api/checkout/create.js` → Stripe Checkout,
ให้สิทธิ์ที่ `api/checkout/webhook.js` + `api/checkout/confirm.js` (upsert `lesson_entitlements` source `stripe`),
ราคามาจาก `src/config/pricing.js` เท่านั้น · env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (ไม่ตั้ง = ปุ่มกลับไปใช้ LINE + โค้ด)
· SQL: `supabase/stripe-checkout.sql`
**จ่ายก่อน ล็อกอินทีหลัง (guest)**: ไม่ได้ล็อกอิน → `/buy` ขอแค่ชื่อ + เบอร์ (`parseBuyer`, ไม่มีช่องอีเมล — Stripe เก็บเอง) → session
metadata `guest=1`, `buyer_name`, `buyer_phone` (ไม่มี `learner_id`) → Stripe กลับมาที่ `api/checkout/return.js` ซึ่งเก็บ session id ใน cookie
HttpOnly `fa_checkout_claim` (30 วัน, Path `/api/checkout/claim` เท่านั้น ไม่อยู่ใน URL แอป) แล้วพาไป `/buy?guest_paid=N` → การ์ด
"ชำระเงินสำเร็จ — เข้าสู่ระบบเพื่อเริ่มเรียน" (localStorage `firstaid_guest_paid_v1`) → ล็อกอินแล้ว `/buy` เรียก `api/checkout/claim.js`
(`api/_lib/guestClaim.js`): อ่าน session จาก Stripe ใหม่ ต้อง paid + guest ของ firstaid + ยอดตรงราคา → upsert `lesson_entitlements` ให้ learner
ของบัญชีนั้น ครั้งเดียวต่อการชำระ (`order_ref` เป็นของบัญชีอื่น = 409) · webhook รับทราบ guest เฉย ๆ ไม่ให้สิทธิ์ ·
วัดผลการซื้อ guest: return ตั้ง cookie ที่สอง `fa_checkout_receipt` (15 นาที, Path `/api/checkout/guest-receipt`) → `/buy` ขอใบวัดผลจาก
`api/checkout/guest-receipt.js` (ไม่ต้องล็อกอิน, `createPurchaseReceipt` รับ session guest ที่ paid/live/ราคาตรง) → ส่งต่อหน้า receipt-page
ที่ถามความยินยอมเหมือนเดิม → ลิงก์ /learn พากลับ /buy ครั้งเดียว (App.jsx) · ตอน claim ไม่พาไปหน้า receipt ซ้ำ ·
ผู้ซื้อที่ล็อกอินอีกเครื่อง/cookie หาย: หา session ใน Stripe ด้วย `buyer_phone` แล้วให้สิทธิ์เอง (insert `lesson_entitlements` source `stripe`,
`order_ref` `stripe:<cs_…>`)
**สลิปพร้อมเพย์ (โอนแล้ว แต่ Stripe ยังไม่ยืนยันยอด)**: ฟอร์มท้ายหน้า `/buy` (`PromptPaySlipForm`) ส่งรูปสลิป + เลขที่อินวอยซ์ ภายใน 7 วันหลังเปิดหน้าจ่าย →
`api/checkout/slip.js` เทียบเลขกับ QR ของ **checkout ของคนนั้นเองเท่านั้น** (บัญชีที่ล็อกอิน = `learner_id`/`user_id` ใน metadata · guest = เบอร์ที่บันทึกตอนซื้อ)
เลขตรง → เปิดถาวรทันทีด้วย `order_ref` `stripe:<cs_…>` เดิม (webhook ทีหลังไม่ให้ซ้ำ) · guest ได้ cookie `fa_checkout_claim` แล้วเปิดตอนล็อกอินผ่าน claim ·
ไม่ตรง / เบอร์ผิด / ไม่มีรายการ ตอบเหมือนกันและเก็บให้ทีมงาน · ค้างได้ครั้งละใบต่อผู้ซื้อ · cron `api/checkout/slip-followup.js` ทุก 15 นาที: ยอดเข้าแล้วปิดเอง
เกิน 30 นาทีส่งอีเมลถึง Stripe ใบละครั้ง (`RESEND_API_KEY`) ส่งไม่ได้แจ้ง LINE แอดมิน · ทีมงานดูที่ `/admin/slips` ปิดเรื่อง หรือเอาสิทธิ์คืน (เฉพาะที่สลิปเปิด)
**ระบบตรวจแค่เลขอ้างอิง ต้องเปิดดูรูปทุกใบ** · เลขไม่ตรงแต่โอนจริง: ออกโค้ดที่ `/admin/vouchers` ให้ลูกค้า แล้วกดปิดเรื่อง · ห้ามพูดเรื่อง Stripe กับลูกค้า
SQL: `supabase/firstaid-promptpay-slips.sql` (ทดสอบในเครื่องด้วย `.test.sql`) · รูปอยู่ bucket `slips` โฟลเดอร์ `firstaid/` ·
`api/_lib/promptpaySlip.js` ตรรกะเดียวกับใน `acls-emr` และ `bls-hcp-app` แก้แล้วแก้ให้ครบ

**ขายให้ผู้สอน/องค์กร**: หน้า `/instructors` (สาธารณะ) — แพ็กเกจรายคลาส 129 ฿/ที่นั่ง (ราคาผู้ใช้รุ่นแรก 99 ฿ ถึง 31 ธ.ค. 2026,
ขั้นต่ำ 10, คลาสแรกทดลองฟรี 10 ที่นั่ง) + สถาบันรายปีเริ่ม 9,900 ฿ — ไม่มีปุ่มซื้อ: ทุกปุ่มไป LINE @jiacpr แล้วแอดมินสร้างคลาสให้เอง
ราคาอยู่ที่ `INSTRUCTOR_OFFER` ใน `src/config/pricing.js` (เลขชุดเดียวกับ `CLASS_SEAT_PLAN` ของ acls-emr — แก้ต้องแก้ทุกเว็บ)
ผู้สอนภายนอก (ไม่มีบัญชีแอดมิน) ดูผลคลาสที่ **`/class`** ด้วยรหัสผู้สอน 8 ตัวของคลาส (ลิงก์ `/class?code=…` อยู่บนการ์ดรหัสในแท็บคลาส/QR
ของ `/admin/teach`) — `api/cohorts/summary.js` รับ header `X-Instructor-Code` แบบอ่านอย่างเดียว เห็นเฉพาะคลาสนั้น เบอร์เหลือ 4 ตัวท้าย
(`classByInstructorCode` / `maskPhone` ใน `api/_lib/instructorAuth.js`) รหัสเดียวกันนี้ใช้สแกนวันอบรมที่ `/scan/:id` ด้วย

คำสั่งหลัก: `npm run dev` (รัน local), `npm run build` (build + ตรวจว่าโค้ดพัง), `npx eslint src/`

มี Meta Pixel ติดอยู่ที่ `src/components/MetaPixel.jsx` (pixel ID ตั้งผ่าน `VITE_META_PIXEL_ID`,
default `1524889459310260`) — track PageView ทุกครั้งที่เปลี่ยนหน้า

## ตัวละคร (จักรวาลไตรภพ)

ตัวละครทุกตัว (ทีมหลัก ผู้ป่วย ญาติ) อ้างอิงทะเบียนกลางจักรวาลไตรภพ repo `jiacpr-arch/traiphop-universe` — ดูรหัสและชื่อใน `docs/traiphop-characters.md` ห้ามสร้างตัวละคร/บุคลากรใหม่เอง บุคลากรในเคสใช้ทีมหลักเท่านั้น รูปการ์ตูนเดิมใช้ต่อ เปลี่ยนแค่ชื่อและข้อมูลตัวละคร (ตัวละครแบบคนจริงใช้ทำคลิปเท่านั้น ไม่ใช้ในเว็บนี้) และห้ามแก้ข้อมูลทางคลินิกของเคส

## การเช็คผลแอด Facebook ("เช็คผลแอด")

เมื่อผู้ใช้พิมพ์ **"เช็คผลแอด"** หรือถามถึงผลโฆษณา ให้ดึงข้อมูลผ่าน **Facebook Ads MCP**
(`ads_get_ad_entities`) แล้วรายงานตามรูปแบบด้านล่าง

### ข้อมูลแคมเปญ (สร้าง 11 มิ.ย. 2026 — **PAUSED** ตั้งแต่ ~25 มิ.ย. 2026)

| รายการ | ค่า |
|---|---|
| Ad account | `10153192786713173` (Jiacpr, THB) |
| Campaign | `52556567918797` — FirstAid - Traffic - Jun 2026, OUTCOME_TRAFFIC, CBO ฿180/วัน (ตอนรัน) |
| Ad set | `52556568123397` — FirstAid - TH Broad 20+, ไทยทั้งประเทศ อายุ 20+ — optimization เปลี่ยนจาก LINK_CLICKS เป็น **LANDING_PAGE_VIEWS** แล้ว (25 ก.ย. 2026), ad set PAUSED |
| Ad A | `52556568346197` — รูป "4 นาที คือเส้นแบ่งชีวิต" (แนวเหตุฉุกเฉิน) — **ตัวชนะ** |
| Ad B | `52556568357197` — รูป "เรียนฟรี 1 ชม. + ใบเซอร์" (แนวเรียนง่าย/ฟรี) — แพ้ (CTR 0.96%) |
| Ad C | `52566474664197` — "FirstAid CPR ออนไลน์ฟรี (Jia CPR + IG)" เพิ่มทีหลัง |
| เพจ | Jia Training Center - อบรม CPR & AED (`1032110679988495`) |
| Landing page | https://firstaid.morroo.com |

### ผลรอบแรก (11–24 มิ.ย. 2026, เช็คเมื่อ 25 ก.ย.)

- ทั้งแคมเปญ: ~฿3,333, ~9,060 คลิก, CPC ~฿0.37, CTR 5%+ — ตัวเลขฝั่งแอดดีมาก (เขียวหมด)
- Ad A ฿2,286 / 6,402 คลิก / CPC ฿0.36 / CTR 5.60%; Ad C ฿1,038 / 2,633 คลิก / CPC ฿0.39;
  Ad B ได้งบแค่ ฿10 (Meta ไม่ป้อนงบให้)
- **แต่ conversion ต่ำ:** PostHog (host `firstaid.morroo.com`) ช่วงแอดมีคนเริ่มบทเรียน (`lesson_start`)
  68 คน / สอบเสร็จ (`exam_complete`) 13 คน เทียบ 14 วันถัดมาที่ไม่มีแอด 44 / 7 คน —
  คลิก → เริ่มเรียน < 1% (ช่วงนั้นยังไม่ได้ยิง `$pageview` เข้า PostHog เลยไม่รู้ยอดคนเข้าเว็บจริง)
- บทเรียน: LINK_CLICKS ได้คลิกถูกแต่คุณภาพต่ำ → ถ้าเปิดรอบใหม่ให้ใช้ LANDING_PAGE_VIEWS
  และวัดผลที่ต้นทุนต่อ `lesson_start` ไม่ใช่ CPC

### วิธีดึงข้อมูล

เรียก `ads_get_ad_entities` ด้วย `level: "ad"`, filter `campaign.id = 52556567918797`
(ให้ได้ทุก ad ในแคมเปญ ไม่ใช่แค่ A/B),
fields: `spend, impressions, clicks, cpc, ctr, cpm, frequency` — ดึง 2 ชุด: `date_preset: "yesterday"`
และสะสมรวมตั้งแต่เริ่ม (`time_range` จาก 2026-06-11 ถึงวันนี้)
ถ้าแคมเปญยัง PAUSED ให้บอกผู้ใช้ตรง ๆ ว่าไม่มีการใช้จ่าย แล้วสรุปผลสะสมแทน

### เกณฑ์ประเมิน (อิงผลเก่าของบัญชีนี้)

| ตัวชี้วัด | 🟢 ดี | 🟡 เฉยๆ | 🔴 ต้องแก้ |
|---|---|---|---|
| CPC | < ฿0.75 | ฿0.75–1.5 | > ฿1.5 |
| CTR | > 3% | 1.5–3% | < 1.5% |
| CPM | < ฿30 | ฿30–45 | > ฿45 |
| Frequency | < 2 | 2–3 | > 3 |

### รูปแบบรายงาน

สรุปสั้นเป็นภาษาไทย: ยอดใช้จ่าย + คลิกเมื่อวานและสะสม, CPC/CTR/CPM พร้อม emoji เกณฑ์,
Ad ไหนชนะ (CPC ถูกกว่า), และ action ที่แนะนำถ้ามีตัวแดง
หมายเหตุ: 3 วันแรกหลังเปิด/แก้แคมเปญเป็นช่วง Learning Phase ตัวเลขแกว่ง อย่าเพิ่งตัดสิน

### ถ้าจะเปิดแคมเปญรอบใหม่ (ทำทีละ action ผู้ใช้ยืนยันทีละข้อ)

1. ปิด Ad B ไว้ (แพ้แล้ว) — เปิดเฉพาะ Ad A (+ Ad C ถ้าต้องการ)
2. ~~เปลี่ยน optimization_goal ของ ad set เป็น LANDING_PAGE_VIEWS~~ ✅ ทำแล้ว 25 ก.ย. 2026
3. เปิด ad set + campaign (งบเดิม ฿180/วัน) — ต้องเปิดทั้งสองชั้น เพราะ ad set ถูกตั้ง PAUSED ตอนแก้
4. วันที่ 7: เทียบต้นทุนต่อ `lesson_start` ใน PostHog กับรอบแรก (~฿49/คน) ก่อนคิดเพิ่มงบ
5. ถ้าคุ้มและอยาก scale → เพิ่มงบทีละ ~20%
   (`ads_update_entity` แก้ `campaign_daily_budget` ที่ campaign, หน่วยเป็นสตางค์ เช่น 21600 = ฿216)

### กฎที่ต้องจำ

- การเปิด/ปิดแอดหรือแก้งบ ต้องให้ผู้ใช้ยืนยันก่อนเสมอ (มีผลกับเงินจริง) — ถามยืนยันทีละ
  action ห้าม batch-confirm หลาย action ในคำถามเดียว
- `api/ad-report.js` (cron `0 1 * * *`) อ่าน insights อย่างเดียว ไม่เคย auto-pause/แก้งบเอง
  (ดึงทุก ad ใน campaign และไม่ส่ง LINE ในวันที่ไม่มีการใช้จ่าย) —
  ถ้าตัวเลขบ่งชี้ว่าควรปิด/ปรับงบพร้อมกันหลายรายการ ให้เตือนก่อนว่าอาจเป็น tracking พัง
  มากกว่าแอดแย่จริงพร้อมกัน แล้วให้ผู้ใช้ตัดสินใจ ไม่เสนอปิดทีเดียวหลายตัว
- targeting ในไทยต้องอายุ ≥ 20 และปิด Advantage+ Audience
  (`targeting_automation.advantage_audience = 0`) ไม่งั้น API ปฏิเสธ
- รูปโฆษณาอัพโหลดผ่าน Ads Manager Media Library แล้วดึง hash ด้วย `ads_get_ad_images`
  (MCP ยังอัพโหลดรูปเองไม่ได้)
