import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { emailStripeDispute } from './stripeDisputeEmail.js'

// "I paid by PromptPay but the site says unpaid": the buyer sends the bank slip, and when its number is the one in a
// QR Stripe issued for that buyer's own unpaid checkout, everything they bought opens at once. Stripe is chased by the
// follow-up cron. The same file is in acls-emr (api/_lib), bls-hcp-app (src/lib) and firstaid (api/_lib) — keep them
// alike; what differs per site is the `site` object built in promptpaySlipHandlers.js. The database function behind
// `site.db` decides who may open what; nothing here grants on its own.
//
// site = {
//   name, url, adminPath,
//   db(action, payload)   → the site's slip function in Postgres
//   files                 → its private slip bucket (supabase.storage.from(…))
//   stripe(path)          → GET from the Stripe API, throws when it fails
//   itemFor(session)      → { item, amountThb, guest } this site sells at the server's price, or null (the Stripe
//                           account is shared with other JIA sites)
//   grantPaid(session, ownerId) → the grant the site's webhook makes, idempotent per Checkout Session. ownerId: the
//                           account a guest's slip already opened for (the webhook alone cannot know it)
//   alert(text)           → the site's staff LINE alert
// }

const WINDOW_S = 7 * 86_400
const MAX_SESSION_PAGES = 20 // of 100, for every JIA site together
const MAX_EVENT_PAGES = 10
const MAX_EMAILS_PER_RUN = 3
const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // base64 in JSON has to fit Vercel's 4.5 MB request limit
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const normalizeReference = (v) => String(v ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase()
export const normalizePhone = (v) => String(v ?? '').replace(/[^\d+]/g, '').replace(/^\+66/, '0')
export const hashIp = (ip) => createHash('sha256').update(String(ip)).digest('hex').slice(0, 24)

// ---- Matching (the same rules as jiacpr-arch/morroo lib/billing/promptpay-slip.ts) ----

// EMVCo QR payload: "ID" + 2-digit length + value, repeated.
function readTlv(payload) {
  const out = new Map()
  for (let i = 0; i + 4 <= payload.length;) {
    const length = Number(payload.slice(i + 2, i + 4))
    if (!Number.isInteger(length) || i + 4 + length > payload.length) break
    out.set(payload.slice(i, i + 2), payload.slice(i + 4, i + 4 + length))
    i += 4 + length
  }
  return out
}

/** The bill reference in a PromptPay QR: what the bank prints on the slip. */
export function promptPayReference(payload) {
  const bill = readTlv(payload).get('30')
  return bill ? readTlv(bill).get('02') ?? null : null
}

function qrReference(intent) {
  const qr = intent?.next_action?.promptpay_display_qr_code?.data
  const reference = qr ? promptPayReference(qr) : null
  return reference && normalizeReference(reference)
}

async function listRecentSessions(stripe, nowMs) {
  const out = []
  let after = ''
  for (let page = 0; page < MAX_SESSION_PAGES; page += 1) {
    const q = new URLSearchParams({ limit: '100', 'created[gte]': String(Math.floor(nowMs / 1000) - WINDOW_S) })
    if (after) q.set('starting_after', after)
    const list = await stripe(`checkout/sessions?${q}`)
    const rows = list?.data || []
    out.push(...rows)
    if (!list?.has_more || !rows.length) return out
    after = rows.at(-1).id
  }
  console.error('promptpay slip: more checkout sessions than one lookup reads')
  return out
}

// Stripe drops the QR from the PaymentIntent about an hour after it expires, so older ones are read from the event
// log (kept 30 days). That also covers a buyer who opened several QRs in one checkout.
async function issuedReference(stripe, session, intentId, reference) {
  let after = ''
  for (let page = 0; page < MAX_EVENT_PAGES; page += 1) {
    const q = new URLSearchParams({
      type: 'payment_intent.requires_action', limit: '100',
      'created[gte]': String(session.created), 'created[lte]': String(session.expires_at),
    })
    if (after) q.set('starting_after', after)
    const list = await stripe(`events?${q}`)
    const rows = list?.data || []
    if (rows.some((e) => e.data?.object?.id === intentId && qrReference(e.data.object) === reference)) return true
    if (!list?.has_more || !rows.length) return false
    after = rows.at(-1).id
  }
  return false
}

/** The session whose QR carried `reference` → { session, intentId } | null. Pass only the buyer's own sessions. */
export async function matchSlip(stripe, sessions, reference) {
  const others = []
  for (const session of sessions) {
    const intentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
    if (!intentId) continue
    const intent = await stripe(`payment_intents/${encodeURIComponent(intentId)}`)
    if (qrReference(intent) === reference) return { session, intentId }
    others.push({ session, intentId })
  }
  for (const o of others) if (await issuedReference(stripe, o.session, o.intentId, reference)) return o
  return null
}

// ---- The slip picture ----

// The type comes from the file's own first bytes, never from what the browser says.
export function slipImage(raw) {
  const base64 = String(raw || '').replace(/^data:[^,]{0,100},/, '')
  if (!base64 || base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length < 1024 || bytes.length > MAX_IMAGE_BYTES) return null
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { ext: 'jpg', mime: 'image/jpeg', bytes }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png', bytes }
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp', bytes }
  return null
}

// ---- Buyer sends a slip ----

const clip = (v, n) => String(v ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

export function staffSlipText(slip, site) {
  const head = slip.status === 'waiting' ? '🧾 ลูกค้าส่งสลิปพร้อมเพย์ เลขตรงกับ QR'
    : slip.reason ? '🧾 ลูกค้าส่งสลิปพร้อมเพย์ เลขตรง แต่ระบบไม่เปิดสิทธิ์ให้เอง' : '🧾 ลูกค้าส่งสลิปพร้อมเพย์ เลขไม่ตรงกับ QR ของลูกค้า'
  return [head, `เว็บ: ${site.url.replace(/^https:\/\//, '')}`,
    `ชื่อ: ${clip(slip.name, 80) || '-'} · โทร: ${clip(slip.phone, 20) || '-'}`,
    ...(slip.amountThb ? [`ยอด: ${slip.amountThb} บาท`] : []), `เลขในสลิป: ${slip.reference}`,
    slip.status === 'waiting' ? 'เปิดสิทธิ์ให้แล้ว ช่วยเปิดดูรูปสลิปด้วย' : 'ยังไม่เปิดสิทธิ์ ตรวจเงินเข้าจริงก่อน',
    `ตรวจสลิป: ${site.url}${site.adminPath}`].join('\n')
}

/**
 * buyer = { key, ownerId?, name?, phone?, owns(session, found) } — `owns` compares with what the checkout recorded
 * (account, phone, class); a phone typed in the form is only ever compared, never used to grant.
 * → { status, body, claimSession? }. body.status: 'opened' | 'login' (guest: the purchase opens for the JIA account
 *   they log in with; claimSession goes in the site's claim cookie) | 'review'. A wrong number, a wrong phone and
 *   "no such purchase" all answer 'review', so the form tells nobody what exists.
 */
export async function submitSlip(site, { reference: rawReference, image: rawImage, buyer, ip }, { now = Date.now(), newId = randomUUID } = {}) {
  const reference = normalizeReference(rawReference)
  if (!/^[0-9A-Z]{6,40}$/.test(reference)) return { status: 400, body: { error: 'bad_reference' } }
  const image = slipImage(rawImage)
  if (!image) return { status: 400, body: { error: 'bad_image' } }
  const ipHash = hashIp(ip)
  if ((await site.db('prepare', { buyerKey: buyer.key, ipHash })).limited) return { status: 429, body: { error: 'rate_limited' } }

  // Stripe not answering must not lose the slip: it then goes to staff as unmatched.
  let match = null
  try {
    const own = (await listRecentSessions(site.stripe, now))
      .map((session) => ({ session, found: site.itemFor(session) }))
      .filter(({ session, found }) => found && buyer.owns(session, found))
    match = await matchSlip(site.stripe, own.map((o) => o.session), reference)
    if (match) match.found = own.find((o) => o.session === match.session).found
  } catch (err) {
    console.error('promptpay slip lookup failed:', err?.message || err)
  }
  const opened = match && (match.found.guest
    ? { status: 200, body: { status: 'login' }, claimSession: match.session.id } : { status: 200, body: { status: 'opened' } })
  if (match?.session.payment_status === 'paid') {
    if (!match.found.guest) await site.grantPaid(match.session)
    return opened
  }

  const path = `${site.name}/${newId()}.${image.ext}`
  const { error } = await site.files.upload(path, image.bytes, { contentType: image.mime })
  if (error) {
    console.error('promptpay slip upload failed:', error.message)
    return { status: 502, body: { error: 'upload_failed' } }
  }
  const m = match?.session.metadata || {}
  const slip = {
    name: m.buyer_name || buyer.name || null, phone: m.buyer_phone || buyer.phone || null,
    reference, amountThb: match?.found.amountThb ?? null,
  }
  const saved = await site.db('submit', {
    ...slip, buyerKey: match?.found.guest ? `phone:${normalizePhone(m.buyer_phone)}` : buyer.key,
    ownerId: match?.found.guest ? null : match?.found.ownerId ?? buyer.ownerId ?? null,
    sessionId: match?.session.id ?? null, paymentIntent: match?.intentId ?? null,
    item: match?.found.item ?? null, guest: !!match?.found.guest, slipPath: path, ipHash,
  })
  if (saved.existing) await site.files.remove([path]) // the same slip again: it is already open
  else await site.alert(staffSlipText({ ...slip, ...saved }, site))
  return opened && saved.status !== 'unmatched' ? opened : { status: 200, body: { status: 'review' } }
}

// ---- Guest: open the purchase for the account that logs in ----

/** For the claim endpoint, when Stripe still says unpaid. → 'ok' | 'none' | 'claimed' | 'busy' ; never throws on a missing table. */
export async function claimBySlip(db, sessionId, ownerId = null) {
  try {
    return (await db(ownerId ? 'claim' : 'claimable', { sessionId, ownerId })) || { status: 'none' }
  } catch (err) {
    console.error('promptpay slip claim failed:', err?.message || err)
    return { status: 'none' } // same as before slips existed: still waiting for the payment
  }
}

// ---- Staff ----

export async function listSlips(site) {
  const rows = await site.db('list', {})
  if (!rows.length) return { status: 200, body: { slips: [] } }
  const { data, error } = await site.files.createSignedUrls(rows.map((r) => r.slip_path), 900)
  if (error) throw new Error(error.message)
  const urls = new Map((data || []).map((d) => [d.path, d.signedUrl]))
  return {
    status: 200,
    body: {
      slips: rows.map((r) => ({
        id: r.id, status: r.status, reason: r.reason, opened: r.opened, name: r.buyer_name, phone: r.buyer_phone,
        item: r.item, amountThb: r.amount_thb, reference: r.reference, paymentIntent: r.payment_intent, sessionId: r.stripe_session_id,
        createdAt: r.created_at, emailedAt: r.emailed_at, emailFailed: !!r.email_failed_at, imageUrl: urls.get(r.slip_path) || null,
      })),
    },
  }
}

/** decision 'close' = settled, access stays · 'reject' = not a real slip, take back what it opened. */
export async function reviewSlip(site, { id, decision, note, by }) {
  if (!UUID_RE.test(String(id || '')) || !['close', 'reject'].includes(decision)) return { status: 400, body: { error: 'ข้อมูลไม่ถูกต้อง' } }
  const why = clip(note, 500)
  if (why.length < 5) return { status: 400, body: { error: 'ระบุเหตุผลอย่างน้อย 5 ตัวอักษร' } }
  const slip = await site.db('get', { id })
  if (!slip) return { status: 404, body: { error: 'ไม่พบสลิปนี้' } }
  // Never take access back from someone whose money has arrived since the last check.
  if (decision === 'reject' && slip.stripe_session_id) {
    let session
    try {
      session = await site.stripe(`checkout/sessions/${encodeURIComponent(slip.stripe_session_id)}`)
    } catch {
      return { status: 502, body: { error: 'ตรวจยอดกับ Stripe ไม่ได้ ลองใหม่อีกครั้ง' } }
    }
    if (session.payment_status === 'paid') {
      await site.grantPaid(session, slip.owner_id)
      await site.db('settled', { id })
      return { status: 200, body: { ok: true, paid: true } }
    }
  }
  const out = await site.db('review', { id, decision, note: why, by })
  return out.ok ? { status: 200, body: { ok: true } } : { status: 409, body: { error: 'สลิปนี้ปิดเรื่องไปแล้ว โหลดหน้าใหม่' } }
}

// ---- Cron, every 15 minutes ----

export function cronAuthorized(header, secret) {
  if (!secret) return false
  const digest = (v) => createHash('sha256').update(String(v || '')).digest()
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`))
}

/** Close the slips whose money arrived; from 30 minutes on, email Stripe once per slip with the slip attached. */
export async function runSlipFollowup(site, { sendEmail = emailStripeDispute } = {}) {
  const out = { waiting: 0, settled: 0, emailed: 0, emailFailed: 0, failed: 0 }
  for (const s of await site.db('due', {})) {
    try {
      const session = await site.stripe(`checkout/sessions/${encodeURIComponent(s.stripe_session_id)}`)
      if (session.payment_status === 'paid') {
        await site.grantPaid(session, s.owner_id)
        await site.db('settled', { id: s.id })
        out.settled += 1
        continue
      }
      if (s.status === 'waiting') out.waiting += 1
      if (!s.email || out.emailed + out.emailFailed >= MAX_EMAILS_PER_RUN) continue
      if (!(await site.db('email_claim', { id: s.id })).ok) continue // another deployment has it
      const { data: file, error } = await site.files.download(s.slip_path)
      const ok = !error && await sendEmail({
        claimId: s.id, paymentIntentId: s.payment_intent, amount: s.amount_thb, slipReference: s.reference,
        reportedAt: s.created_at, accessGranted: s.opened,
      }, { extension: s.slip_path.split('.').pop(), base64: Buffer.from(await file.arrayBuffer()).toString('base64') })
      await site.db('emailed', { id: s.id, ok })
      if (ok) { out.emailed += 1; continue }
      out.emailFailed += 1
      await site.alert(['⚠️ ส่งอีเมลตามเงินจาก Stripe อัตโนมัติไม่สำเร็จ', `เว็บ: ${site.url.replace(/^https:\/\//, '')}`,
        `PaymentIntent: ${s.payment_intent}`, `เลขในสลิป: ${s.reference}`, `ยอด: ${s.amount_thb} บาท`,
        'ช่วยส่งรูปสลิปกับข้อมูลนี้ถึง support-reply@stripe.com และสำเนา fcc@bot.or.th',
        `รูปสลิป: ${site.url}${site.adminPath}`].join('\n'))
    } catch (err) {
      out.failed += 1
      console.error('promptpay slip follow-up failed:', s.id, err?.message || err)
    }
  }
  return out
}
