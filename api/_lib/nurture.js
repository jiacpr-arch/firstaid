import { FREE_LESSON_IDS, BUY_NUDGE, buyNudgeEligible, buyNudgeMessage } from './nurtureBuyNudge.js'
import { classReminderLines, sendViaHub } from './hubLine.js'
import { readAll } from './learningReminder.js'

// ข้อความหลังเรียน ส่งทาง @jiatrainer ผ่าน Hub (hubLine.js) ครั้งเดียวต่อคนต่อแบบ:
//   completed — สอบ Post-test ผ่านครั้งแรกไม่เกิน 3 วัน: แสดงความยินดี (ชวนคลาสปฏิบัติเฉพาะคนที่ยังไม่ได้อยู่ในคลาส)
//   buy_nudge — เรียนหมวดฟรีครบ 1–7 วันแล้วยังไม่ซื้อ: ชวนปลดล็อกทั้งคอร์ส
// จำกัดช่วงวันไว้เพื่อไม่ให้คนที่เรียนไปนานแล้วได้ข้อความย้อนหลังทั้งชุด
export const COMPLETED = 'completed'
export const COMPLETED_MAX_DAYS = 3
export const BUY_NUDGE_MAX_DAYS = 7
const DAY_MS = 86_400_000
const APP_URL = process.env.VITE_PUBLIC_BASE_URL || 'https://firstaid.morroo.com'
const FOOTER = '\n\n— JIA TRAINER CENTER'
// @jiatrainer ไม่มีระบบรับคำว่า "หยุด" — ข้อความขายจึงให้ทักทีมงานแทน
const SALES_FOOTER = `\n\nไม่ต้องการรับข้อความแบบนี้ ทักบอกทีมงานในแชทนี้ได้เลยค่ะ${FOOTER}`

export function nurtureMessage(campaign, { enrolled = false, appUrl = APP_URL } = {}) {
  if (campaign === BUY_NUDGE) return buyNudgeMessage(appUrl) + SALES_FOOTER
  const invite = enrolled ? '' : (
    '\n\nก้าวต่อไปคือลงมือจริง ฝึกกดหน้าอกและใช้ AED กับหุ่นในคลาสปฏิบัติ ' +
    'เพื่อให้ช่วยคนได้จริงตอนฉุกเฉิน สนใจรอบอบรม ทักแชทนี้ได้เลยค่ะ'
  )
  return '🎉 ยินดีด้วยค่ะ! คุณสอบผ่านหลักสูตรปฐมพยาบาลออนไลน์แล้ว' +
    `\n\n📄 ดูใบประกาศ 👉 ${appUrl}/certificate` + invite + (enrolled ? FOOTER : SALES_FOOTER)
}

// pure — เลือกข้อความเดียวต่อคน หรือ null
export function pickCampaign({ firstPassedAt, lessonsRead, lastReadAt, purchased, enrolled, sent, now }) {
  if (firstPassedAt) {
    const age = now - Date.parse(firstPassedAt)
    return !sent.has(COMPLETED) && age >= 0 && age < COMPLETED_MAX_DAYS * DAY_MS ? COMPLETED : null
  }
  if (!lastReadAt || now - Date.parse(lastReadAt) >= BUY_NUDGE_MAX_DAYS * DAY_MS) return null
  return buyNudgeEligible({ lessonsRead, lastReadAt, purchased, enrolled, alreadySent: sent.has(BUY_NUDGE), now }) ? BUY_NUDGE : null
}

async function loadCandidates(admin, now) {
  const since = (days) => new Date(now - days * DAY_MS).toISOString()
  const [passes, reads] = await Promise.all([
    readAll(() => admin.from('exam_attempts').select('learner_id').eq('kind', 'post').eq('passed', true).gte('finished_at', since(COMPLETED_MAX_DAYS)).order('id')),
    readAll(() => admin.from('lesson_progress').select('learner_id').in('lesson_id', FREE_LESSON_IDS).gte('read_at', since(BUY_NUDGE_MAX_DAYS)).order('id')),
  ])
  const ids = [...new Set([...passes, ...reads].map((r) => r.learner_id).filter(Boolean))]
  const people = new Map(ids.map((id) => [id, { firstPassedAt: null, lessonsRead: new Set(), lastReadAt: null, purchased: false, enrolled: false, sent: new Set(), now }]))
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100)
    const [exams, lessons, logs, paid, enrolled] = await Promise.all([
      readAll(() => admin.from('exam_attempts').select('learner_id, finished_at').eq('kind', 'post').eq('passed', true).in('learner_id', some).order('id')),
      readAll(() => admin.from('lesson_progress').select('learner_id, lesson_id, read_at').in('learner_id', some).order('id')),
      readAll(() => admin.from('line_nurture_log').select('learner_id, campaign').in('learner_id', some).order('id')),
      readAll(() => admin.from('lesson_entitlements').select('learner_id').in('learner_id', some).order('learner_id').order('chapter')),
      readAll(() => admin.from('enrollments').select('learner_id').in('learner_id', some).order('learner_id').order('cohort_id')),
    ])
    for (const r of exams) {
      const p = people.get(r.learner_id)
      if (!p.firstPassedAt || r.finished_at < p.firstPassedAt) p.firstPassedAt = r.finished_at
    }
    for (const r of lessons) {
      const p = people.get(r.learner_id)
      p.lessonsRead.add(r.lesson_id)
      if (!p.lastReadAt || r.read_at > p.lastReadAt) p.lastReadAt = r.read_at
    }
    for (const r of logs) people.get(r.learner_id).sent.add(r.campaign)
    for (const r of paid) people.get(r.learner_id).purchased = true
    for (const r of enrolled) people.get(r.learner_id).enrolled = true
  }
  return people
}

export async function runNurture(admin, { now = Date.now(), send = sendViaHub } = {}) {
  const out = { candidates: 0, noLine: 0, sent: 0, failed: 0, unknown: 0 }
  const picked = []
  for (const [learnerId, p] of await loadCandidates(admin, now)) {
    const campaign = pickCampaign(p)
    if (campaign) picked.push({ learnerId, campaign, text: nurtureMessage(campaign, p) })
  }
  out.candidates = picked.length
  if (!picked.length) return out

  const { on, identities } = await classReminderLines(admin, picked.map((p) => p.learnerId))
  if (!on) return { ...out, off: true }
  const lineOf = new Map(identities.filter((i) => !i.nurture_opted_out).map((i) => [i.learner_id, i.line_user_id]))
  const toSend = picked.filter((p) => lineOf.has(p.learnerId))
  out.noLine = picked.length - toSend.length
  if (!toSend.length) return out

  // จอง log ก่อนส่ง (บันทึกไม่ได้ = ไม่ส่ง) แล้วคืนเฉพาะคนที่รู้แน่ว่าส่งไม่สำเร็จ ให้รอบหน้าลองใหม่
  const sentAt = new Date(now).toISOString()
  const { error } = await admin.from('line_nurture_log').insert(toSend.map((p) => ({
    learner_id: p.learnerId, line_user_id: lineOf.get(p.learnerId), campaign: p.campaign, sent_at: sentAt,
  })))
  if (error) throw error
  const states = await send(toSend)
  for (const p of toSend) out[states.get(p.learnerId)] += 1
  const failed = toSend.filter((p) => states.get(p.learnerId) === 'failed').map((p) => p.learnerId)
  if (failed.length) {
    const { error: undo } = await admin.from('line_nurture_log').delete().eq('sent_at', sentAt).in('learner_id', failed)
    if (undo) console.error('nurture: log release failed', undo)
  }
  return out
}
