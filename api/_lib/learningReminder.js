import { FREE_LESSON_IDS } from './nurtureBuyNudge.js'

// เตือนเรียนค้าง: ส่งรายชื่อคนที่หยุดเรียนกลางทางให้ Hub แล้ว Hub ส่ง LINE @jiatrainer เอง
// (jia-learning-hub: 20270718100000_learning_reminders.sql + Edge Function learning-reminder)
// เว็บนี้ส่ง LINE ถึงผู้เรียนเองไม่ได้ เพราะ LINE_CHANNEL_ACCESS_TOKEN เป็นของ OA คนละ provider กับ LINE ที่ผู้เรียนล็อกอิน
// ที่นี่บอกแค่ "ใครเรียนล่าสุดเมื่อไร" — Hub ตัดคนที่สอบผ่าน/ส่งไม่ถึง/พิมพ์ "หยุด" ไว้ กันส่งซ้ำ และมีสวิตช์เปิด-ปิด
const DAY_MS = 86_400_000
export const MIN_IDLE_DAYS = 2
export const MAX_IDLE_DAYS = 10
const PAGE = 1000 // เพดานแถวต่อครั้งของ PostgREST
const MAX_REPORT = 500 // เพดานต่อครั้งของ Hub

export async function readAll(build) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

// pure — recent: [{ learnerId, at }], lessonsRead: Map(learnerId -> Set(lesson_id))
// คนที่เรียนหมวดฟรีครบแต่ยังไม่ซื้อ/ไม่อยู่คลาส ไม่ได้ "ค้าง" แต่ติดหน้าซื้อ → ไม่เตือนให้กลับมาเรียน (เป็นงานของ buy_nudge)
export function stalledLearners({ recent, passed, unlocked, lessonsRead, now }) {
  const last = new Map()
  for (const { learnerId, at } of recent) {
    const t = Date.parse(at)
    if (!learnerId || !Number.isFinite(t) || t > now) continue
    if (t > (last.get(learnerId) ?? 0)) last.set(learnerId, t)
  }
  return [...last]
    .filter(([id, t]) => {
      if (passed.has(id) || now - t < MIN_IDLE_DAYS * DAY_MS || now - t >= MAX_IDLE_DAYS * DAY_MS) return false
      const read = lessonsRead.get(id)
      return unlocked.has(id) || !FREE_LESSON_IDS.every((l) => read?.has(l))
    })
    .map(([learnerId, t]) => ({ learnerId, lastActivityAt: new Date(t).toISOString() }))
}

export async function reportStalledLearners(admin, { now = Date.now() } = {}) {
  const since = new Date(now - MAX_IDLE_DAYS * DAY_MS).toISOString()
  const [reads, quizzes] = await Promise.all([
    readAll(() => admin.from('lesson_progress').select('learner_id, read_at').gte('read_at', since).order('id')),
    readAll(() => admin.from('quiz_attempts').select('learner_id, finished_at').gte('finished_at', since).order('id')),
  ])
  const recent = [
    ...reads.map((r) => ({ learnerId: r.learner_id, at: r.read_at })),
    ...quizzes.map((r) => ({ learnerId: r.learner_id, at: r.finished_at })),
  ]
  const ids = [...new Set(recent.map((r) => r.learnerId).filter(Boolean))]
  const passed = new Set()
  const unlocked = new Set()
  const lessonsRead = new Map()
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100)
    const [exams, lessons, paid, enrolled] = await Promise.all([
      readAll(() => admin.from('exam_attempts').select('learner_id').eq('kind', 'post').eq('passed', true).in('learner_id', some).order('id')),
      readAll(() => admin.from('lesson_progress').select('learner_id, lesson_id').in('learner_id', some).order('id')),
      readAll(() => admin.from('lesson_entitlements').select('learner_id').in('learner_id', some).order('learner_id').order('chapter')),
      readAll(() => admin.from('enrollments').select('learner_id').in('learner_id', some).order('learner_id').order('cohort_id')),
    ])
    for (const r of exams) passed.add(r.learner_id)
    for (const r of [...paid, ...enrolled]) unlocked.add(r.learner_id)
    for (const r of lessons) {
      if (!lessonsRead.has(r.learner_id)) lessonsRead.set(r.learner_id, new Set())
      lessonsRead.get(r.learner_id).add(r.lesson_id)
    }
  }
  const learners = stalledLearners({ recent, passed, unlocked, lessonsRead, now })
  const out = { learners: learners.length, queued: 0, skipped: 0 }
  for (let i = 0; i < learners.length; i += MAX_REPORT) {
    const { data, error } = await admin.rpc('jia_learning_reminders', {
      action: 'enqueue',
      payload: { sourceClient: 'firstaid', courseId: 'firstaid', learners: learners.slice(i, i + MAX_REPORT) },
    })
    if (error) throw error
    if (data?.off) out.off = true
    out.queued += data?.queued || 0
    out.skipped += data?.skipped || 0
  }
  return out
}
