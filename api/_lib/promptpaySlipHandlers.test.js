import test from 'node:test'
import assert from 'node:assert/strict'
import { createAdminSlipsHandler, createSlipFollowupHandler, createSlipHandler, itemFor, slipSite } from './promptpaySlipHandlers.js'
import { claimGuestPurchase } from './guestClaim.js'
import { CHAPTER_PRICES } from '../../src/config/pricing.js'

process.env.STRIPE_SECRET_KEY ||= 'sk_live_placeholder'
const NOW = Date.UTC(2026, 11, 28, 5)
const REF = '12345678901'
const PRICE = CHAPTER_PRICES[2]
const LEARNER = 'aaaaaaaa-1111-4222-8333-444444444444'
const tlv = (t, v) => `${t}${String(v.length).padStart(2, '0')}${v}`
const qr = tlv('00', '01') + tlv('30', tlv('00', 'A000000677010112') + tlv('02', REF))
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]).toString('base64')
const base = { id: 'cs_live_1234567890', livemode: true, mode: 'payment', currency: 'thb', amount_total: PRICE * 100, payment_status: 'unpaid', payment_intent: 'pi_1', created: NOW / 1000 - 60, expires_at: NOW / 1000 + 60 }
const account = { ...base, metadata: { app: 'firstaid', learner_id: LEARNER, user_id: 'U1', chapter: '2' } }
const guest = { ...base, metadata: { app: 'firstaid', guest: '1', buyer_name: 'สมชาย', buyer_phone: '0812345678', chapter: '2' } }

const res = () => {
  const r = { statusCode: 200, headers: {}, status(c) { r.statusCode = c; return r }, json(b) { r.body = b; return r }, setHeader(k, v) { r.headers[k.toLowerCase()] = v } }
  return r
}
let ip = 0
const req = (body, o = {}) => ({ method: 'POST', body, query: {}, ...o, headers: { 'x-forwarded-for': `10.0.0.${ip += 1}`, ...(o.headers || {}) } })

function setup({ session = account, slip = {} } = {}) {
  const seen = { rpc: [], alerts: [], upserts: [] }
  const answers = { prepare: { limited: false }, submit: (p) => ({ id: 'x', status: p.sessionId ? 'waiting' : 'unmatched' }), due: [], list: [], ...slip }
  const admin = {
    async rpc(name, args) {
      assert.equal(name, 'firstaid_promptpay_slip')
      seen.rpc.push([args.p_action, args.p])
      const a = answers[args.p_action]
      return { data: typeof a === 'function' ? a(args.p) : a ?? null, error: null }
    },
    from: (t) => ({ upsert: async (row) => { seen.upserts.push([t, row]); return { error: null } } }),
    storage: { from: (b) => { assert.equal(b, 'slips'); return { upload: async () => ({}), remove: async () => ({}) } } },
  }
  const stripe = async (path) => (path.startsWith('payment_intents/') ? { id: 'pi_1', next_action: { promptpay_display_qr_code: { data: qr } } }
    : path.startsWith('checkout/sessions/') ? session : { data: [session], has_more: false })
  const deps = { getAdmin: () => admin, stripe, now: () => NOW, alert: async (t) => { seen.alerts.push(t) } }
  return { deps, admin, seen, submitted: () => seen.rpc.find(([a]) => a === 'submit')?.[1] }
}
const send = async (deps, who, body) => {
  const r = res()
  await createSlipHandler({ ...deps, auth: async () => who })(req({ reference: REF, image: jpeg, ...body }), r)
  return r
}

test('account buyer: only a checkout recorded for that learner or account', async () => {
  for (const [who, sessionId] of [[{ userId: 'U1', learnerId: LEARNER }, base.id], [{ userId: 'U1', learnerId: null }, base.id],
    [{ userId: 'U2', learnerId: 'other' }, null], [{ userId: 'U2', learnerId: null }, null]]) {
    const { deps, submitted } = setup()
    const r = await send(deps, who)
    assert.deepEqual([r.statusCode, r.body.status, submitted().sessionId], [200, sessionId ? 'opened' : 'review', sessionId])
    if (sessionId) assert.deepEqual([submitted().ownerId, submitted().item, submitted().amountThb], [LEARNER, { chapter: 2 }, PRICE])
  }
})

test('guest buyer: the phone recorded at checkout, then the claim cookie; a wrong phone gets the plain answer', async () => {
  const good = setup({ session: guest })
  const r = await send(good.deps, null, { phone: '+66 81-234-5678' })
  assert.deepEqual(r.body, { status: 'login' })
  assert.match(r.headers['set-cookie'], /^fa_checkout_claim=cs_live_1234567890; Path=\/api\/checkout\/claim;.*HttpOnly; Secure/)
  const bad = setup({ session: guest })
  const wrong = await send(bad.deps, null, { phone: '0800000000' })
  assert.deepEqual([wrong.body, wrong.headers['set-cookie'], bad.submitted().sessionId], [{ status: 'review' }, undefined, null])
  const none = await send(bad.deps, null)
  assert.deepEqual([none.statusCode, none.body.error], [400, 'buyer_required'])
  const other = setup({ session: guest })
  assert.equal((await send(other.deps, { userId: 'U2', learnerId: LEARNER })).body.status, 'review') // logged in, but no phone given
})

test('itemFor: other JIA sites\' sessions, wrong amounts and test mode are not ours', () => {
  assert.deepEqual([itemFor(account).ownerId, itemFor(guest).guest], [LEARNER, true])
  assert.equal(itemFor({ ...account, amount_total: 100 }), null)
  assert.equal(itemFor({ ...account, metadata: { ...account.metadata, app: 'pharmroo' } }), null)
  assert.equal(itemFor({ ...guest, metadata: { guest: '1', buyer_phone: '0812345678', plan: 'c365', course: 'bls' } }), null)
  const { admin, deps } = setup()
  if (!process.env.STRIPE_SECRET_KEY.startsWith('sk_test_')) assert.equal(slipSite({ admin, ...deps }).itemFor({ ...account, livemode: false }), null)
})

test('money arrived: a guest slip is granted to the account that claimed it, and to nobody before that', async () => {
  const { admin, deps, seen } = setup()
  const site = slipSite({ admin, ...deps })
  await site.grantPaid({ ...guest, payment_status: 'paid' }, null)
  assert.equal(seen.upserts.length, 0)
  await site.grantPaid({ ...guest, payment_status: 'paid' }, 'L9')
  await site.grantPaid({ ...account, payment_status: 'paid' }, null)
  assert.deepEqual(seen.upserts.map(([, r]) => [r.learner_id, r.chapter, r.order_ref]), [['L9', 2, `stripe:${base.id}`], [LEARNER, 2, `stripe:${base.id}`]])
})

test('claim of an unpaid guest checkout follows its slip', async () => {
  const run = async (slip) => {
    const { admin, seen } = setup({ slip })
    const out = await claimGuestPurchase({ admin, auth: { userId: 'U1', learnerId: LEARNER }, sessionId: base.id, fetchSession: async () => guest })
    return [out.status, out.body, !!out.clear, seen.upserts.length]
  }
  const claimable = { status: 'ok' }
  assert.deepEqual(await run({ claimable: { status: 'none' } }), [200, { status: 'pending', chapter: 2 }, false, 0])
  assert.deepEqual(await run({ claimable, claim: (p) => ({ status: p.ownerId === LEARNER ? 'ok' : 'none' }) }), [200, { status: 'paid', chapter: 2, slip: true }, true, 0])
  assert.deepEqual(await run({ claimable, claim: { status: 'claimed' } }), [409, { error: 'claimed' }, true, 0])
  assert.deepEqual(await run({ claimable, claim: { status: 'busy' } }), [409, { error: 'busy' }, false, 0])
})

test('staff only, and cron only with its secret', async () => {
  const { deps, seen } = setup()
  const denied = res()
  await createAdminSlipsHandler({ ...deps, auth: async (_, r) => { r.status(403).json({ error: 'no' }); return null } })(req(undefined, { method: 'GET' }), denied)
  assert.equal(denied.statusCode, 403)
  const cron = async (secret, authorization) => {
    const r = res()
    await createSlipFollowupHandler({ ...deps, secret: () => secret })(req(undefined, { method: 'GET', headers: { authorization } }), r)
    return [r.statusCode, r.body]
  }
  assert.equal((await cron(undefined, 'Bearer undefined'))[0], 500)
  assert.equal((await cron('s', 'Bearer x'))[0], 401)
  assert.equal(seen.rpc.length, 0)
  assert.equal((await cron('s', 'Bearer s'))[1].waiting, 0)
})
