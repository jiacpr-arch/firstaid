import { getSupabaseAdmin } from './supabaseAdmin.js'
import { applyCors } from './cors.js'
import { authFromToken } from './authLearner.js'
import { clientIp, rateLimited } from './rateLimit.js'
import { requireAdmin } from './requireAdmin.js'
import { notifyAdminLine } from './lineNotify.js'
import { accountItem, claimCookie, grantPaidSession, guestClaimItem, isStripeConfigured, siteUrl, stripeApi } from './stripeCheckout.js'
import { slipDb } from './guestClaim.js'
import { cronAuthorized, listSlips, normalizePhone, reviewSlip, runSlipFollowup, submitSlip } from './promptpaySlip.js'

// "โอนพร้อมเพย์แล้ว แต่ยังไม่ปลดล็อก" — กติกาอยู่ใน promptpaySlip.js และ supabase/firstaid-promptpay-slips.sql
// ไฟล์นี้บอกแค่ว่า firstaid ขายอะไร ผู้ซื้อคือใคร และทีมงานเข้าอย่างไร (ดู CLAUDE.md หัวข้อ "สลิปพร้อมเพย์")
//
//   POST /api/checkout/slip          { reference, image, phone? } → { status: 'opened' | 'login' | 'review' }
//        ('login': ซื้อแบบ guest — ตั้ง cookie claim ให้แล้ว ล็อกอินแล้วเปิด)
//   GET  /api/checkout/slips         (แอดมิน) → { slips } พร้อมลิงก์รูปอายุ 15 นาที
//   POST /api/checkout/slips         (แอดมิน) { id, decision: 'close' | 'reject', note }
//   GET  /api/checkout/slip-followup (Vercel Cron ทุก 15 นาที, Bearer CRON_SECRET)

// session นี้ซื้ออะไรของ firstaid หรือ null (ของเว็บ JIA อื่นใน Stripe บัญชีเดียวกัน / ยอดไม่ตรงราคา)
export function itemFor(session) {
  const guest = guestClaimItem(session)
  const account = guest ? null : accountItem(session)
  const chapter = (guest || account)?.chapter
  return chapter == null ? null
    : { item: { chapter }, amountThb: Math.round(session.amount_total / 100), guest: !!guest, ownerId: account?.learnerId }
}

export function slipSite({ admin, stripe = stripeApi, alert = notifyAdminLine }) {
  const testKeys = String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_')
  return {
    name: 'firstaid', url: siteUrl(), adminPath: '/admin/slips',
    db: slipDb(admin),
    files: admin.storage.from('slips'), // bucket private เดิม ใช้ร่วมกับ jia-learning-hub (โฟลเดอร์ hub/)
    stripe,
    itemFor: (session) => (testKeys || session.livemode !== false ? itemFor(session) : null),
    async grantPaid(session, ownerId) {
      if (await grantPaidSession(admin, session)) return
      const guest = ownerId && guestClaimItem(session)
      if (!guest) return // guest ที่ยังไม่ล็อกอิน: /api/checkout/claim เปิดให้เอง
      const { error } = await admin.from('lesson_entitlements').upsert(
        { learner_id: ownerId, chapter: guest.chapter, source: 'stripe', order_ref: `stripe:${session.id}`, expires_at: null },
        { onConflict: 'learner_id,chapter' },
      )
      if (error) throw new Error(error.message)
    },
    alert,
  }
}

const unavailable = (res, err) => {
  console.error('promptpay slip:', err?.message || err)
  res.status(503).json({ error: 'unavailable' })
}

export function createSlipHandler({ getAdmin = getSupabaseAdmin, auth = authFromToken, stripe, alert, now = () => Date.now() } = {}) {
  return async function handler(req, res) {
    if (applyCors(req, res)) return
    if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return }
    res.setHeader('Cache-Control', 'no-store')
    if (rateLimited(req, res, { key: 'checkout-slip', limit: 10, windowMs: 10 * 60_000 })) return
    const admin = getAdmin()
    if (!admin || !isStripeConfigured()) { res.status(503).json({ error: 'unavailable' }); return }
    const body = req.body || {}
    try {
      // บัญชีที่ล็อกอินอยู่ และ/หรือเบอร์ที่บันทึกไว้ตอนซื้อแบบ guest (เบอร์ที่กรอกใช้เทียบเท่านั้น ไม่ใช้ให้สิทธิ์)
      const who = await auth(admin, req)
      const phone = normalizePhone(body.phone)
      if (!who && !/^0\d{8,9}$/.test(phone)) { res.status(400).json({ error: 'buyer_required' }); return }
      const buyer = {
        key: who ? (who.learnerId ? `learner:${who.learnerId}` : `user:${who.userId}`) : `phone:${phone}`,
        ownerId: who?.learnerId, phone: phone || null,
        owns: (session, f) => (f.guest ? !!phone && normalizePhone(session.metadata.buyer_phone) === phone
          : !!who && (f.ownerId === who.learnerId || session.metadata.user_id === who.userId)),
      }
      const out = await submitSlip(slipSite({ admin, stripe, alert }), { reference: body.reference, image: body.image, buyer, ip: clientIp(req) }, { now: now() })
      if (out.claimSession) res.setHeader('Set-Cookie', claimCookie(out.claimSession))
      res.status(out.status).json(out.body)
    } catch (err) {
      unavailable(res, err)
    }
  }
}

export function createAdminSlipsHandler({ getAdmin = getSupabaseAdmin, auth = requireAdmin, stripe } = {}) {
  return async function handler(req, res) {
    if (applyCors(req, res)) return
    if (req.method !== 'GET' && req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return }
    res.setHeader('Cache-Control', 'no-store')
    const staff = await auth(req, res)
    if (!staff) return
    try {
      const site = slipSite({ admin: getAdmin(), stripe })
      const { id, decision, note } = req.body || {}
      const out = req.method === 'GET' ? await listSlips(site) : await reviewSlip(site, { id, decision, note, by: staff.email || staff.id })
      res.status(out.status).json(out.body)
    } catch (err) {
      unavailable(res, err)
    }
  }
}

export function createSlipFollowupHandler({ getAdmin = getSupabaseAdmin, secret = () => process.env.CRON_SECRET, stripe, alert, sendEmail } = {}) {
  return async function handler(req, res) {
    if (!secret()) { res.status(500).json({ error: 'CRON_SECRET not configured' }); return }
    if (!cronAuthorized(req.headers.authorization, secret())) { res.status(401).json({ error: 'unauthorized' }); return }
    const admin = getAdmin()
    if (!admin || !isStripeConfigured()) { res.status(200).json({ skipped: true }); return }
    try {
      res.status(200).json(await runSlipFollowup(slipSite({ admin, stripe, alert }), { sendEmail }))
    } catch (err) {
      unavailable(res, err)
    }
  }
}
