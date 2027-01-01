import test from 'node:test'
import assert from 'node:assert/strict'
import { sendViaHub } from './hubLine.js'
import { sendClassReminders } from './classReminder.js'
import { fakeDb } from './fakeDb.js'

const msgs = (n) => Array.from({ length: n }, (_, i) => ({ learnerId: `l${i}`, text: 't', lineUserId: 'U' }))
const reply = (body, status = 200) => async () => ({ status, json: async () => body })
const states = async (n, fetchImpl) => [...(await sendViaHub(msgs(n), { fetchImpl })).values()]

test('แยกส่งสำเร็จ / ไม่สำเร็จ / ไม่ทราบผล', async (t) => {
  t.mock.method(console, 'error', () => {})
  assert.deepEqual(await states(2, reply({ results: [{ learnerId: 'l0', ok: true }, { learnerId: 'l1', ok: false, error: 'x' }] })), ['sent', 'failed'])
  assert.deepEqual(await states(1, reply({ off: true })), ['failed'])
  assert.deepEqual(await states(1, reply({ error: 'unauthorized' }, 401)), ['failed'])
  assert.deepEqual(await states(1, reply(null, 504)), ['unknown'])
  assert.deepEqual(await states(1, async () => { throw new Error('timeout') }), ['unknown'])
})

test('ส่งทีละ 40 คน และหยุดเมื่อล่มทั้งชุด', async (t) => {
  t.mock.method(console, 'error', () => {})
  let calls = 0
  const ok = async (_, o) => { calls += 1; return { status: 200, json: async () => ({ results: JSON.parse(o.body).messages.map((m) => ({ learnerId: m.learnerId, ok: true })) }) } }
  assert.equal((await states(41, ok)).filter((s) => s === 'sent').length, 41)
  assert.equal(calls, 2)
  const s = await states(41, reply(null, 504))
  assert.deepEqual([s[0], s[40]], ['unknown', 'failed'])
})

const NOW = new Date('2026-11-05T03:00:00Z')
function classDb({ on = true } = {}) {
  const db = fakeDb({
    cohorts: [{ id: 'c1', name: 'คลาส', code: 'ABC123', starts_on: '2026-11-08', includes_cpr: false }],
    enrollments: ['a', 'b', 'c', 'd'].map((id) => ({ cohort_id: 'c1', learner_id: id, name: id, phone: `08${id}` })),
  })
  db.rpc = async (name, { learner_ids: ids }) => {
    assert.equal(name, 'jia_class_reminder_lines')
    return { data: { on, learners: ids.filter((id) => id !== 'd').map((id) => ({ learnerId: id, to: `U${id}`, optedOut: false })) }, error: null }
  }
  return db
}
const run = (db, send, opts = {}) => sendClassReminders(db, 'c1', { kind: 'd3', now: NOW, send, ...opts })

test('คืน log เฉพาะคนที่ส่งไม่สำเร็จแน่ ๆ — รอบหน้าไม่ส่งซ้ำคนที่ไม่ทราบผล', async () => {
  const db = classDb()
  const r = await run(db, async () => new Map([['a', 'sent'], ['b', 'failed'], ['c', 'unknown']]))
  assert.deepEqual([r.sent, r.failed, r.unknown, r.noLine.map((p) => p.learnerId)], [1, 1, 1, ['d']])
  assert.deepEqual(r.failedPeople, [{ learnerId: 'b', name: 'b', phone: '08b' }])
  assert.deepEqual(db.tables.class_reminder_log.map((l) => l.learner_id), ['a', 'c'])
  const again = []
  await run(db, async (m) => { again.push(...m.map((x) => x.learnerId)); return new Map(again.map((id) => [id, 'sent'])) })
  assert.deepEqual(again, ['b'])
})

test('ปิดสวิตช์ / ดูตัวอย่าง → ไม่ส่งและไม่จอง log', async () => {
  const never = async () => assert.fail('must not send')
  const off = classDb({ on: false })
  assert.equal((await run(off, never)).off, true)
  const preview = classDb()
  assert.equal((await run(preview, never, { dryRun: true })).candidates, 3)
  assert.equal([off, preview].some((d) => d.tables.class_reminder_log?.length), false)
})
