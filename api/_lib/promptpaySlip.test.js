import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claimBySlip, cronAuthorized, listSlips, matchSlip, promptPayReference, reviewSlip, runSlipFollowup, slipImage, submitSlip } from './promptpaySlip.js'
import { disputeEmail, emailStripeDispute } from './stripeDisputeEmail.js'

const NOW = Date.UTC(2026, 11, 28, 5)
const NOW_S = NOW / 1000
const REF = '12345678901'
const ID = '11111111-2222-4333-8444-555555555555'
const tlv = (tag, value) => `${tag}${String(value.length).padStart(2, '0')}${value}`
const qr = (ref) => `000201${tlv('30', tlv('00', 'A000000677010112') + tlv('01', '010555') + tlv('02', ref) + tlv('03', 'X'))}5802TH`
const withQr = (id, ref) => ({ id, next_action: { promptpay_display_qr_code: { data: qr(ref) } } })
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]).toString('base64')

const session = (o = {}) => ({
  id: 'cs_live_1', payment_intent: 'pi_1', payment_status: 'unpaid', created: NOW_S - 3600, expires_at: NOW_S + 3600,
  metadata: { owner: 'A' }, ...o,
})

// stripe: { sessions, intents, events } · db answers per action
function fakeSite({ sessions = [session()], intents = { pi_1: withQr('pi_1', REF) }, events = [], db = {}, uploadError = null, stripeDown = false } = {}) {
  const seen = { db: [], stripe: [], uploads: [], removed: [], alerts: [], granted: [] }
  const answers = { prepare: { limited: false }, submit: { id: ID, status: 'waiting' }, email_claim: { ok: true }, review: { ok: true }, list: [], due: [], ...db }
  return {
    seen, name: 'firstaid', url: 'https://firstaid.morroo.com', adminPath: '/admin/slips',
    async db(action, payload) {
      seen.db.push([action, payload])
      return typeof answers[action] === 'function' ? answers[action](payload) : answers[action]
    },
    files: {
      async upload(path, bytes, opts) { seen.uploads.push([path, bytes.length, opts.contentType]); return { error: uploadError } },
      async remove(paths) { seen.removed.push(...paths); return {} },
      async download() { return { data: new Blob(['slip-bytes']), error: null } },
      async createSignedUrls(paths, ttl) { return { data: paths.map((path) => ({ path, signedUrl: `signed:${path}:${ttl}` })), error: null } },
    },
    async stripe(path) {
      seen.stripe.push(path)
      if (stripeDown) throw new Error('stripe down')
      const [name, query] = path.split('?')
      const q = new URLSearchParams(query)
      if (name === 'checkout/sessions') return { data: sessions.filter((s) => s.created >= Number(q.get('created[gte]'))), has_more: false }
      if (name.startsWith('checkout/sessions/')) return sessions.find((s) => s.id === name.split('/')[2])
      if (name.startsWith('payment_intents/')) return intents[name.split('/')[1]] || {}
      if (name === 'events') return { data: events, has_more: false }
      throw new Error(`unexpected ${path}`)
    },
    itemFor: (s) => (s.metadata.app ? null : { item: { kind: 'pass' }, amountThb: 390, guest: !!s.metadata.guest, ownerId: s.metadata.owner }),
    async grantPaid(s, ownerId) { seen.granted.push([s.id, ownerId]) },
    async alert(text) { seen.alerts.push(text) },
  }
}
const buyerA = { key: 'sub:A', ownerId: 'A', owns: (s, f) => !f.guest && f.ownerId === 'A' }
const guestBuyer = { key: 'phone:0812345678', phone: '0812345678', owns: (s, f) => f.guest && s.metadata.buyer_phone === '0812345678' }
const send = (site, o = {}) => submitSlip(site, { reference: REF, image: jpeg, buyer: buyerA, ip: '1.1.1.1', ...o }, { now: NOW, newId: () => ID })
const submitted = (site) => site.seen.db.find(([a]) => a === 'submit')?.[1]

test('reads the bill reference out of a PromptPay QR', () => {
  assert.equal(promptPayReference(qr(REF)), REF)
  assert.equal(promptPayReference('garbage'), null)
})

test('matches the live QR, and an expired one through the event log of that checkout only', async () => {
  const s = session()
  assert.equal((await matchSlip(fakeSite().stripe, [s], REF)).intentId, 'pi_1')
  const event = (id) => ({ id: 'evt', data: { object: withQr(id, REF) } })
  const expired = fakeSite({ intents: { pi_1: { id: 'pi_1' } }, events: [event('pi_1')] })
  assert.equal((await matchSlip(expired.stripe, [s], REF)).session.id, 'cs_live_1')
  assert.match(expired.seen.stripe.at(-1), new RegExp(`created%5Bgte%5D=${s.created}.*created%5Blte%5D=${s.expires_at}`))
  // the shared Stripe account: another site's PaymentIntent carries the number → no match
  const foreign = fakeSite({ intents: {}, events: [event('pi_other')] })
  assert.equal(await matchSlip(foreign.stripe, [s], REF), null)
})

test('a matching number opens the purchase and tells staff', async () => {
  const site = fakeSite()
  const out = await send(site, { reference: '1234 5678-901' })
  assert.deepEqual([out.status, out.body, out.claimSession], [200, { status: 'opened' }, undefined])
  const p = submitted(site)
  assert.deepEqual([p.buyerKey, p.ownerId, p.sessionId, p.paymentIntent, p.reference, p.amountThb, p.guest],
    ['sub:A', 'A', 'cs_live_1', 'pi_1', REF, 390, false])
  assert.deepEqual(site.seen.uploads, [[`firstaid/${ID}.jpg`, 2004, 'image/jpeg']])
  assert.match(site.seen.alerts[0], /เลขตรงกับ QR/)
})

test('someone else\'s checkout, another site\'s, an old one or a wrong number: same answer, nothing opened, slip kept', async () => {
  for (const o of [
    { sessions: [session({ metadata: { owner: 'B' } })] },
    { sessions: [session({ metadata: { owner: 'A', app: 'other' } })] },
    { sessions: [session({ created: NOW_S - 8 * 86400 })] },
    { intents: { pi_1: withQr('pi_1', '99999999999') } },
    { stripeDown: true },
  ]) {
    const site = fakeSite({ ...o, db: { submit: { id: ID, status: 'unmatched' } } })
    const out = await send(site)
    assert.deepEqual([out.status, out.body, out.claimSession], [200, { status: 'review' }, undefined])
    assert.deepEqual([submitted(site).sessionId, submitted(site).item], [null, null])
    assert.equal(site.seen.uploads.length, 1)
    assert.match(site.seen.alerts[0], /เลขไม่ตรง/)
  }
})

test('guest: opens only for the phone recorded at checkout, through login', async () => {
  const guest = session({ metadata: { guest: '1', buyer_name: 'สมชาย', buyer_phone: '0812345678' } })
  const site = fakeSite({ sessions: [guest] })
  const out = await send(site, { buyer: guestBuyer })
  assert.deepEqual([out.body, out.claimSession], [{ status: 'login' }, 'cs_live_1'])
  assert.deepEqual([submitted(site).guest, submitted(site).ownerId, submitted(site).buyerKey], [true, null, 'phone:0812345678'])
  const other = fakeSite({ sessions: [session({ metadata: { guest: '1', buyer_phone: '0899999999' } })], db: { submit: { id: ID, status: 'unmatched' } } })
  const no = await send(other, { buyer: guestBuyer })
  assert.deepEqual([no.body, no.claimSession], [{ status: 'review' }, undefined])
  assert.doesNotMatch(JSON.stringify([no, other.seen.alerts, submitted(other)]), /0899999999/)
})

test('the database has the last word: a refused match opens nothing', async () => {
  const site = fakeSite({ db: { submit: { id: ID, status: 'unmatched', reason: 'another_waiting' } } })
  const out = await send(site)
  assert.deepEqual([out.body, out.claimSession], [{ status: 'review' }, undefined])
  assert.match(site.seen.alerts[0], /ไม่เปิดสิทธิ์ให้เอง/)
})

test('the same slip twice keeps one file and one alert; money already in grants the normal way', async () => {
  const again = fakeSite({ db: { submit: { id: ID, status: 'waiting', existing: true } } })
  assert.equal((await send(again)).body.status, 'opened')
  assert.deepEqual([again.seen.removed, again.seen.alerts], [[`firstaid/${ID}.jpg`], []])
  const paid = fakeSite({ sessions: [session({ payment_status: 'paid' })] })
  assert.equal((await send(paid)).body.status, 'opened')
  assert.deepEqual([paid.seen.granted.length, paid.seen.uploads.length, submitted(paid)], [1, 0, undefined])
})

test('bad input, too many tries and a failed upload stop before anything is stored', async () => {
  assert.equal((await send(fakeSite(), { reference: '12' })).body.error, 'bad_reference')
  assert.equal((await send(fakeSite(), { image: Buffer.alloc(3000, 65).toString('base64') })).body.error, 'bad_image')
  const limited = fakeSite({ db: { prepare: { limited: true } } })
  assert.equal((await send(limited)).status, 429)
  assert.equal(limited.seen.stripe.length, 0)
  const broken = fakeSite({ uploadError: { message: 'x' } })
  assert.equal((await send(broken)).status, 502)
  assert.equal(submitted(broken), undefined)
})

test('slipImage goes by the file\'s own bytes and its size', () => {
  assert.equal(slipImage(`data:image/png;base64,${jpeg}`).ext, 'jpg')
  assert.equal(slipImage(Buffer.from([0xff, 0xd8, 0xff]).toString('base64')), null)
  assert.equal(slipImage(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(3 * 1024 * 1024)]).toString('base64')), null)
  assert.equal(slipImage('<svg/>'), null)
})

test('claimBySlip: a missing table means "still waiting for the payment"', async () => {
  assert.deepEqual(await claimBySlip(async () => { throw new Error('no function') }, 'cs'), { status: 'none' })
  const calls = []
  await claimBySlip(async (a) => { calls.push(a); return { status: 'ok' } }, 'cs')
  await claimBySlip(async (a) => { calls.push(a); return { status: 'ok' } }, 'cs', 'A')
  assert.deepEqual(calls, ['claimable', 'claim'])
})

const row = (o = {}) => ({
  id: ID, status: 'waiting', stripe_session_id: 'cs_live_1', payment_intent: 'pi_1', reference: REF, amount_thb: 390,
  slip_path: `firstaid/${ID}.jpg`, opened: true, owner_id: 'A', created_at: new Date(NOW - 3600_000).toISOString(), email: true, ...o,
})

test('staff list: a short-lived link to each picture', async () => {
  const site = fakeSite({ db: { list: [row()] } })
  const { body } = await listSlips(site)
  assert.equal(body.slips[0].imageUrl, `signed:firstaid/${ID}.jpg:900`)
})

test('staff: reject re-reads Stripe first — paid keeps the access, unreachable refuses', async () => {
  const review = (site, o = {}) => reviewSlip(site, { id: ID, decision: 'reject', note: 'สลิปปลอม', by: 'staff@x', ...o })
  const site = fakeSite({ db: { get: row() } })
  assert.deepEqual((await review(site)).body, { ok: true })
  assert.deepEqual(site.seen.db.at(-1), ['review', { id: ID, decision: 'reject', note: 'สลิปปลอม', by: 'staff@x' }])
  const paid = fakeSite({ sessions: [session({ payment_status: 'paid' })], db: { get: row() } })
  assert.equal((await review(paid)).body.paid, true)
  assert.deepEqual([paid.seen.granted, paid.seen.db.map(([a]) => a)], [[['cs_live_1', 'A']], ['get', 'settled']])
  const down = fakeSite({ stripeDown: true, db: { get: row() } })
  assert.equal((await review(down)).status, 502)
  assert.equal(down.seen.db.some(([a]) => a === 'review'), false)
  assert.equal((await review(fakeSite({ db: { get: null } }))).status, 404)
  assert.equal((await review(fakeSite(), { note: 'x' })).status, 400)
  assert.equal((await review(fakeSite(), { id: '1; drop' })).status, 400)
})

test('follow-up: closes paid slips, emails Stripe once, tells staff when the email fails', async () => {
  const paid = fakeSite({ sessions: [session({ payment_status: 'paid' })], db: { due: [row()] } })
  const sent = []
  const ok = async (p, f) => { sent.push([p, f]); return true }
  assert.equal((await runSlipFollowup(paid, { sendEmail: ok })).settled, 1)
  assert.deepEqual([paid.seen.granted, sent.length], [[['cs_live_1', 'A']], 0])

  const unpaid = fakeSite({ db: { due: [row()] } })
  assert.equal((await runSlipFollowup(unpaid, { sendEmail: ok })).emailed, 1)
  assert.deepEqual(sent[0][1], { extension: 'jpg', base64: Buffer.from('slip-bytes').toString('base64') })
  assert.deepEqual(unpaid.seen.db.at(-1), ['emailed', { id: ID, ok: true }])
  assert.equal(unpaid.seen.alerts.length, 0)

  await runSlipFollowup(fakeSite({ db: { due: [row({ email: false })] } }), { sendEmail: ok })
  await runSlipFollowup(fakeSite({ db: { due: [row()], email_claim: { ok: false } } }), { sendEmail: ok }) // another deployment has it
  assert.equal(sent.length, 1)

  const failing = fakeSite({ db: { due: [row()] } })
  assert.equal((await runSlipFollowup(failing, { sendEmail: async () => false })).emailFailed, 1)
  assert.deepEqual(failing.seen.db.at(-1), ['emailed', { id: ID, ok: false }])
  assert.match(failing.seen.alerts[0], /pi_1[\s\S]*support-reply@stripe\.com/)
})

test('cron needs its secret', () => {
  assert.equal(cronAuthorized('Bearer s', 's'), true)
  assert.equal(cronAuthorized('Bearer x', 's'), false)
  assert.equal(cronAuthorized('Bearer undefined', undefined), false)
})

test('the Stripe email: fixed recipients, idempotency key, attachment, no buyer details', async () => {
  const p = { claimId: ID, paymentIntentId: 'pi_1', amount: 390, slipReference: REF, reportedAt: new Date(NOW).toISOString(), accessGranted: true }
  let call
  const fetcher = async (url, init) => { call = { url, init, body: JSON.parse(init.body) }; return { ok: true } }
  assert.equal(await emailStripeDispute(p, { extension: 'jpg', base64: 'AA==' }, { fetcher, env: { RESEND_API_KEY: 'k' } }), true)
  assert.equal(call.init.headers['Idempotency-Key'], `stripe-dispute-${ID}`)
  assert.deepEqual(call.body.to, ['support-reply@stripe.com', 'complaints@stripe.com'])
  assert.deepEqual(call.body.cc, ['fcc@bot.or.th', 'jiacpr@gmail.com'])
  assert.deepEqual(call.body.attachments, [{ filename: `bank-slip-${REF}.jpg`, content: 'AA==' }])
  assert.match(call.body.text, /THB 390\.00/)
  assert.match(disputeEmail(p).text, /already has what they bought/)
  assert.equal(await emailStripeDispute(p, { extension: 'jpg', base64: '' }, { fetcher, env: {} }), false)
  assert.equal(await emailStripeDispute(p, { extension: 'jpg', base64: '' }, { fetcher: async () => { throw new Error('x') }, env: { RESEND_API_KEY: 'k' } }), false)
})
