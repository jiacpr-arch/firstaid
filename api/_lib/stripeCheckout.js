import crypto from 'node:crypto'
import { CHAPTER_PRICES, COURSE_BUNDLE_PRICE, COURSE_BUNDLE_CHAPTER, CPR_CHAPTER_TITLE, CPR_CHAPTER } from '../../src/config/pricing.js'
import { sanitizeAttribution, sanitizeAttributionValue } from '../../src/lib/checkoutAttribution.js'

// ชำระเงินออนไลน์ผ่าน Stripe Checkout (บัตร + PromptPay) — ปลดล็อกหมวดทันทีหลังจ่าย
// ไม่ต้องรอแอดมินส่งโค้ดทาง LINE แบบเดิม (LINE + โค้ดยังใช้ได้เป็นทางสำรอง)
//
// ราคาอ่านจาก src/config/pricing.js ที่เดียวกับหน้าเว็บ — ห้ามรับราคาจาก client
// สิทธิ์ให้ 2 ทาง (ทางไหนถึงก่อนก็ได้ ทำซ้ำได้ไม่พัง เพราะ upsert ด้วย learner_id+chapter):
//   • webhook  api/checkout/webhook.js (checkout.session.completed / async_payment_succeeded)
//   • confirm  api/checkout/confirm.js (หน้า /buy?session_id=… ถาม Stripe เองตอนลูกค้ากลับมา)
//
// env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SITE_URL (ไม่ตั้ง = https://firstaid.morroo.com)

const CHAPTER_TITLES = {
  2: 'เจ็บป่วยฉุกเฉิน',
  3: 'บาดเจ็บฉุกเฉิน',
  4: 'อุบัติเหตุรอบตัวและสารเคมี',
  [CPR_CHAPTER]: CPR_CHAPTER_TITLE,
}

// สินค้าที่ขายได้: chapter 0 = ทั้งคอร์ส, 2–5 = รายหมวด (หมวด 1 ฟรี)
export function checkoutItem(chapter) {
  const ch = Number(chapter)
  if (!Number.isInteger(ch)) return null
  if (ch === COURSE_BUNDLE_CHAPTER) {
    return { chapter: ch, price: COURSE_BUNDLE_PRICE, name: 'FirstAid ออนไลน์ — ปลดล็อกทั้งคอร์ส (หมวด 2–5 รวม CPR & AED)' }
  }
  const price = CHAPTER_PRICES[ch]
  if (!price) return null
  return { chapter: ch, price, name: `FirstAid ออนไลน์ — หมวด ${ch}: ${CHAPTER_TITLES[ch] || ''}`.trim() }
}

export function siteUrl() {
  return (process.env.SITE_URL || 'https://firstaid.morroo.com').replace(/\/$/, '')
}

export function isStripeConfigured() {
  return !!process.env.STRIPE_SECRET_KEY
}

// ผู้ซื้อแบบยังไม่ล็อกอิน (จ่ายก่อน ล็อกอินทีหลัง): ชื่อ 2–80 ตัว + เบอร์มือถือไทย 9–10 หลัก (0xx…, +66 แปลงเป็น 0)
// → { name, phone } | null — อีเมลไม่ต้องกรอก Stripe เก็บเองเพื่อส่งใบเสร็จ
export function parseBuyer(body) {
  const name = String(body?.name ?? '').replace(/\s+/g, ' ').trim()
  const phone = String(body?.phone ?? '').replace(/[\s-]/g, '').replace(/^\+66/, '0')
  if (name.length < 2 || name.length > 80) return null
  if (!/^0\d{8,9}$/.test(phone)) return null
  return { name, phone }
}

// พารามิเตอร์ form-encoded สำหรับ POST /v1/checkout/sessions
// learnerId = ซื้อให้บัญชีที่ล็อกอินอยู่ (แบบเดิม) · ไม่มี learnerId + buyer = ซื้อแบบ guest:
// metadata guest=1 + ชื่อ/เบอร์ (ไม่มี learner_id) และกลับมาที่ /api/checkout/return ซึ่งเก็บ session id ไว้ใน cookie
// HttpOnly ให้ /api/checkout/claim ผูกกับบัญชีที่ล็อกอินทีหลัง — session id ไม่โผล่ใน URL ของแอป
// attribution = ผลจาก checkoutAttribution() — เติมเข้า metadata โดยไม่ทับ key ที่ตั้งไว้แล้ว
export function sessionParams({ item, learnerId, userId, buyer, attribution, base = siteUrl() }) {
  if (!learnerId && !buyer) throw new Error('buyer_required')
  const p = new URLSearchParams()
  p.set('mode', 'payment')
  p.append('payment_method_types[]', 'card')
  p.append('payment_method_types[]', 'promptpay')
  p.set('line_items[0][quantity]', '1')
  p.set('line_items[0][price_data][currency]', 'thb')
  p.set('line_items[0][price_data][unit_amount]', String(item.price * 100)) // สตางค์
  p.set('line_items[0][price_data][product_data][name]', item.name)
  if (learnerId) {
    p.set('client_reference_id', learnerId)
    p.set('metadata[learner_id]', learnerId)
  } else {
    p.set('metadata[guest]', '1')
    p.set('metadata[buyer_name]', buyer.name)
    p.set('metadata[buyer_phone]', buyer.phone)
  }
  p.set('metadata[chapter]', String(item.chapter))
  p.set('metadata[app]', 'firstaid')
  if (userId) p.set('metadata[user_id]', userId)
  for (const [key, value] of Object.entries(sanitizeAttribution(attribution))) {
    if (!p.has(`metadata[${key}]`)) p.set(`metadata[${key}]`, value)
  }
  p.set('locale', 'th')
  p.set('success_url', learnerId
    ? `${base}/buy?session_id={CHECKOUT_SESSION_ID}`
    : `${base}/api/checkout/return?chapter=${item.chapter}&session_id={CHECKOUT_SESSION_ID}`)
  p.set('cancel_url', `${base}/buy?cancelled=${item.chapter}`)
  return p
}

// ที่มาของผู้ซื้อสำหรับ metadata (รายงานแอดแยกยอดขายตามแหล่ง) — body.attribution จากหน้าเว็บ (last touch ใน localStorage)
// + cookie _fbc ถ้ามี (มีเฉพาะหลังยินยอม Meta pixel — ไม่สร้างขึ้นเองจาก fbclid) · ตรวจซ้ำทุกค่า key อื่นทิ้ง
// ส่งไป Stripe ของเราเท่านั้น ไม่ส่งต่อ Meta/Google/analytics
export function checkoutAttribution(body, cookieHeader) {
  const out = sanitizeAttribution(body?.attribution)
  delete out.fbc
  const fbc = sanitizeAttributionValue('fbc', readCookie(cookieHeader, '_fbc') || '')
  if (fbc) out.fbc = fbc
  return out
}

export async function stripeApi(path, body) {
  const secret = process.env.STRIPE_SECRET_KEY
  if (!secret) throw new Error('stripe_not_configured')
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body,
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    console.error('stripe api error', path, r.status, data?.error?.message)
    throw new Error('stripe_error')
  }
  return data
}

// ตรวจลายเซ็น webhook ตามสเปก Stripe: header "t=<ts>,v1=<sig>[,v1=…]", HMAC-SHA256 ของ "<ts>.<raw body>"
export function verifyStripeSignature(rawBody, header, secret, { toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  if (!header || !secret) return false
  const parts = header.split(',').map((s) => s.trim().split('='))
  const ts = parts.find(([k]) => k === 't')?.[1]
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v)
  if (!ts || !sigs.length) return false
  if (Math.abs(nowSec - Number(ts)) > toleranceSec) return false
  const expected = crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex')
  const exp = Buffer.from(expected, 'hex')
  return sigs.some((s) => {
    const got = Buffer.from(s, 'hex')
    return got.length === exp.length && crypto.timingSafeEqual(got, exp)
  })
}

// session จาก Stripe ที่จ่ายเสร็จแล้ว → { learnerId, chapter } หรือ null (ยังไม่จ่าย/ไม่ใช่ของแอปนี้/ยอดไม่ตรง)
export function paidGrant(session) {
  return session?.payment_status === 'paid' ? accountItem(session) : null
}

// เหมือน paidGrant แต่ไม่ดูว่าจ่ายหรือยัง (สลิปพร้อมเพย์ใช้หารายการที่ยังไม่ยืนยันยอด)
export function accountItem(session) {
  const md = session?.metadata || {}
  if (md.app !== 'firstaid' || !md.learner_id) return null
  const item = checkoutItem(md.chapter)
  if (!item) return null
  // กันแก้ราคา: ยอดที่จ่ายต้องไม่น้อยกว่าราคาในระบบ (สกุล THB)
  if (session.currency && session.currency !== 'thb') return null
  if (typeof session.amount_total === 'number' && session.amount_total < item.price * 100) return null
  return { learnerId: md.learner_id, chapter: item.chapter }
}

// ให้สิทธิ์ถาวร (expires_at = null) — upsert จึงเรียกซ้ำได้ (webhook + confirm)
export async function grantPaidSession(admin, session) {
  const grant = paidGrant(session)
  if (!grant) return null
  const { error } = await admin
    .from('lesson_entitlements')
    .upsert(
      { learner_id: grant.learnerId, chapter: grant.chapter, source: 'stripe', order_ref: `stripe:${session.id}`, expires_at: null },
      { onConflict: 'learner_id,chapter' },
    )
  if (error) throw error
  return grant
}

// ---- จ่ายก่อน ล็อกอินทีหลัง (guest checkout) ----

export const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{10,200}$/
export const CLAIM_COOKIE = 'fa_checkout_claim'
export const CLAIM_PATH = '/api/checkout/claim'
const CLAIM_MAX_AGE_S = 30 * 86400

// session ซื้อแบบ guest ของแอปนี้ (ยังไม่มีเจ้าของ) — webhook รับทราบเฉย ๆ ไม่ให้สิทธิ์ใคร
export function isGuestSession(session) {
  const md = session?.metadata || {}
  return md.app === 'firstaid' && md.guest === '1' && !md.learner_id
}

// session guest ที่ claim ได้ → { chapter } | null — ตรวจทุกอย่างจากข้อมูลของ Stripe เอง เทียบกับราคาในระบบ
// (ไม่เช็ค payment_status ที่นี่ — ผู้เรียกแยกกรณี PromptPay ที่ยังไม่ตัดเงินเป็น pending)
export function guestClaimItem(session) {
  if (!session || !isGuestSession(session) || session.mode !== 'payment') return null
  const item = checkoutItem(session.metadata.chapter)
  if (!item) return null
  if (session.currency !== 'thb' || typeof session.amount_total !== 'number' || session.amount_total < item.price * 100) return null
  return { chapter: item.chapter }
}

// GET /api/checkout/return?chapter=N&session_id=cs_… (Stripe success_url ของ guest) → redirect + cookie
// cookie ส่งไปเฉพาะ /api/checkout/claim (Path) · HttpOnly · 30 วัน — ไม่มีใน URL ของแอป/analytics/referrer
export function guestReturn(query = {}) {
  const ch = Number(query.chapter)
  const chapter = checkoutItem(ch) ? ch : 0
  const id = String(query.session_id || '')
  const valid = SESSION_ID_RE.test(id)
  return {
    location: `/buy?guest_paid=${chapter}`,
    cookie: valid ? claimCookie(id) : null,
    receiptCookie: valid ? `${RECEIPT_COOKIE}=${id}; Path=${RECEIPT_COOKIE_PATH}; Max-Age=${RECEIPT_COOKIE_MAX_AGE_S}; HttpOnly; Secure; SameSite=Lax` : null,
  }
}

// คู่กับ cookie claim: cookie อายุสั้น (เท่าอายุใบวัดผล 15 นาที) ที่ส่งไปเฉพาะ /api/checkout/guest-receipt
// ให้ผู้ซื้อ guest ได้ใบวัดผลการซื้อ (Purchase) ทันทีที่กลับจาก Stripe แม้ยังไม่ล็อกอิน — ใช้ได้ครั้งเดียว
export const RECEIPT_COOKIE = 'fa_checkout_receipt'
export const RECEIPT_COOKIE_PATH = '/api/checkout/guest-receipt'
const RECEIPT_COOKIE_MAX_AGE_S = 15 * 60
export const clearReceiptCookie = () => `${RECEIPT_COOKIE}=; Path=${RECEIPT_COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`

export const claimCookie = (id) => `${CLAIM_COOKIE}=${id}; Path=${CLAIM_PATH}; Max-Age=${CLAIM_MAX_AGE_S}; HttpOnly; Secure; SameSite=Lax`
export const clearClaimCookie = () => `${CLAIM_COOKIE}=; Path=${CLAIM_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`

export function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return null
}
