import test from 'node:test'
import assert from 'node:assert/strict'
import { nurtureMessage, pickCampaign, runNurture } from './nurture.js'
import { FREE_LESSON_IDS } from './nurtureBuyNudge.js'

const now = Date.parse('2027-01-02T03:00:00Z')
const ago = (d) => new Date(now - d * 86_400_000).toISOString()
const free = new Set(FREE_LESSON_IDS)
const person = (over) => ({ firstPassedAt: null, lessonsRead: free, lastReadAt: ago(2), purchased: false, enrolled: false, sent: new Set(), now, ...over })

test('เรียนจบ: เฉพาะที่ผ่านครั้งแรกไม่เกิน 3 วัน และครั้งเดียว', () => {
  assert.equal(pickCampaign(person({ firstPassedAt: ago(1) })), 'completed')
  assert.equal(pickCampaign(person({ firstPassedAt: ago(3) })), null)
  assert.equal(pickCampaign(person({ firstPassedAt: ago(1), sent: new Set(['completed']) })), null)
})

test('ชวนซื้อ: 1–7 วันหลังเรียนหมวดฟรีครบ ไม่ส่งให้คนซื้อแล้ว/อยู่ในคลาส/เรียนไปนานแล้ว', () => {
  assert.equal(pickCampaign(person()), 'buy_nudge')
  for (const over of [{ lastReadAt: ago(7) }, { lastReadAt: ago(0.5) }, { purchased: true }, { enrolled: true }, { sent: new Set(['buy_nudge']) }]) {
    assert.equal(pickCampaign(person(over)), null)
  }
})

test('นักเรียนในคลาสไม่ถูกชวนสมัครคลาสอีก และไม่มีข้อความไหนให้พิมพ์ "หยุด"', () => {
  assert.doesNotMatch(nurtureMessage('completed', { enrolled: true }), /สนใจรอบอบรม/)
  assert.match(nurtureMessage('completed'), /สนใจรอบอบรม/)
  for (const m of [nurtureMessage('completed'), nurtureMessage('completed', { enrolled: true }), nurtureMessage('buy_nudge')]) assert.doesNotMatch(m, /หยุด/)
})

function fakeAdmin(tables, { on = true, lines = [] } = {}) {
  const admin = { tables: { line_nurture_log: [], ...tables } }
  admin.rpc = async (_, { learner_ids: ids }) => ({
    data: { on, learners: lines.filter((l) => ids.includes(l.learnerId)).map((l) => ({ to: `U${l.learnerId}`, optedOut: false, ...l })) }, error: null,
  })
  admin.from = (name) => {
    const f = []
    let del = false
    const rows = () => (admin.tables[name] || [])
    const match = (r) => f.every((t) => t(r))
    const api = {
      select: () => api, order: () => api,
      delete() { del = true; return api },
      eq(k, v) { f.push((r) => r[k] === v); return api },
      in(k, v) { f.push((r) => v.includes(r[k])); return api },
      gte(k, v) { f.push((r) => r[k] >= v); return api },
      async range(a, b) { return { data: rows().filter(match).slice(a, b + 1), error: null } },
      async insert(list) { if (tables.failInsert) return { error: new Error('no log') }; admin.tables[name] = [...rows(), ...list]; return { error: null } },
      then(ok, no) {
        if (del) admin.tables[name] = rows().filter((r) => !match(r))
        return Promise.resolve({ error: null }).then(ok, no)
      },
    }
    return api
  }
  return admin
}
const pass = (id, d) => ({ learner_id: id, kind: 'post', passed: true, finished_at: ago(d) })
const exams = [pass('a', 1), pass('b', 1), pass('c', 1), pass('d', 1), pass('x', 1), pass('old', 60), pass('old', 1)]
const lines = [{ learnerId: 'a' }, { learnerId: 'b' }, { learnerId: 'c' }, { learnerId: 'd', optedOut: true }, { learnerId: 'old' }]

test('ส่ง บันทึก และคืน log เฉพาะคนที่ส่งไม่สำเร็จ — คนสอบซ้ำหลังผ่านนานแล้วไม่ได้ข้อความ', async () => {
  const admin = fakeAdmin({ exam_attempts: exams }, { lines })
  const r = await runNurture(admin, { now, send: async (m) => new Map(m.map((x) => [x.learnerId, { a: 'sent', b: 'failed', c: 'unknown' }[x.learnerId]])) })
  assert.deepEqual(r, { candidates: 5, noLine: 2, sent: 1, failed: 1, unknown: 1 })
  assert.deepEqual(admin.tables.line_nurture_log.map((l) => l.learner_id), ['a', 'c'])
})

test('ปิดสวิตช์ หรือบันทึก log ไม่ได้ → ไม่ส่ง', async () => {
  const send = async () => assert.fail('must not send')
  assert.equal((await runNurture(fakeAdmin({ exam_attempts: exams }, { on: false, lines }), { now, send })).off, true)
  await assert.rejects(runNurture(fakeAdmin({ exam_attempts: exams, failInsert: true }, { lines }), { now, send }), /no log/)
})
