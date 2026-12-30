import test from 'node:test'
import assert from 'node:assert/strict'
import { reportStalledLearners, stalledLearners } from './learningReminder.js'
import { FREE_LESSON_IDS } from './nurtureBuyNudge.js'

const now = Date.parse('2026-12-30T03:00:00Z')
const ago = (d) => new Date(now - d * 86_400_000).toISOString()

function fakeAdmin(tables, reply = { queued: 1, skipped: 0 }) {
  const calls = []
  return {
    calls,
    async rpc(name, args) { calls.push([name, args]); return { data: reply, error: null } },
    from(name) {
      const f = []
      const api = {
        select: () => api, order: () => api,
        eq(k, v) { f.push((r) => r[k] === v); return api },
        in(k, v) { f.push((r) => v.includes(r[k])); return api },
        gte(k, v) { f.push((r) => r[k] >= v); return api },
        async range(a, b) {
          if (tables[name] instanceof Error) return { data: null, error: tables[name] }
          return { data: (tables[name] || []).filter((r) => f.every((t) => t(r))).slice(a, b + 1), error: null }
        },
      }
      return api
    },
  }
}
const base = { passed: new Set(), unlocked: new Set(), lessonsRead: new Map(), now }

test('นับจากครั้งล่าสุด 2–10 วัน และยังสอบไม่ผ่านเท่านั้น', () => {
  const recent = [['a', 9], ['a', 3], ['b', 3], ['b', 1], ['c', 11], ['d', 4]].map(([learnerId, d]) => ({ learnerId, at: ago(d) }))
  assert.deepEqual(stalledLearners({ ...base, recent, passed: new Set(['d']) }), [{ learnerId: 'a', lastActivityAt: ago(3) }])
})

test('เรียนหมวดฟรีครบแต่ยังไม่ปลดล็อก → ไม่เตือน, ปลดล็อกแล้ว → เตือน', () => {
  const args = { ...base, recent: [{ learnerId: 'a', at: ago(3) }], lessonsRead: new Map([['a', new Set(FREE_LESSON_IDS)]]) }
  assert.equal(stalledLearners(args).length, 0)
  assert.equal(stalledLearners({ ...args, unlocked: new Set(['a']) }).length, 1)
})

test('ส่งให้ Hub เฉพาะรหัสผู้เรียนกับเวลา', async () => {
  const db = fakeAdmin({
    lesson_progress: [{ learner_id: 'a', lesson_id: 'x', read_at: ago(5) }, { learner_id: 'p', lesson_id: 'x', read_at: ago(5) }],
    quiz_attempts: [{ learner_id: 'a', finished_at: ago(4) }],
    exam_attempts: [{ learner_id: 'p', kind: 'post', passed: true }],
  })
  assert.deepEqual(await reportStalledLearners(db, { now }), { learners: 1, queued: 1, skipped: 0 })
  assert.deepEqual(db.calls, [['jia_learning_reminders', { action: 'enqueue', payload: {
    sourceClient: 'firstaid', courseId: 'firstaid', learners: [{ learnerId: 'a', lastActivityAt: ago(4) }] } }]])
})

test('ไม่มีใครค้าง = ไม่เรียก Hub, อ่านฐานข้อมูลไม่ได้ = โยน error ไม่ส่งรายชื่อผิด', async () => {
  const quiet = fakeAdmin({})
  await reportStalledLearners(quiet, { now })
  assert.equal(quiet.calls.length, 0)
  const broken = fakeAdmin({ lesson_progress: [{ learner_id: 'a', lesson_id: 'x', read_at: ago(3) }], exam_attempts: new Error('down') })
  await assert.rejects(reportStalledLearners(broken, { now }))
  assert.equal(broken.calls.length, 0)
})
