// Daily LINE nurture cron — class reminders, the 'completed' and 'buy_nudge' messages, and the daily
// report of stalled learners to the Hub, which sends those reminders itself (api/_lib/learningReminder.js).
// Triggered by Vercel cron (see vercel.json) and gated by
// CRON_SECRET. Reuses pushLineMessage (Messaging API) + the service-role
// Supabase client.
//
// Depends on the `line_identities` table from the LINE Login feature (PR #29):
// it maps line_user_id -> learner_id. Until that table exists this endpoint
// returns { skipped: true } without sending anything, so it is safe to ship
// ahead of the login feature.
//
// Consent model: implied (learner logged in with LINE + added @jiacpr). Every
// message carries an opt-out footer; opting out is recorded by api/line/webhook.js
// into line_identities.nurture_opted_out, which we filter on here.
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js'
import { pushLineMessage } from '../_lib/lineMessage.js'
import { runScheduledClassReminders } from '../_lib/classReminder.js'
import { reportStalledLearners } from '../_lib/learningReminder.js'
import { BUY_NUDGE, buyNudgeEligible, buyNudgeMessage } from '../_lib/nurtureBuyNudge.js'

export const config = { maxDuration: 60 }

const MAX_PER_RUN = 200 // กัน rate limit + runaway

const APP_URL = process.env.VITE_PUBLIC_BASE_URL || 'https://firstaid.morroo.com'
const FOOTER = '\n\n— พิมพ์ "หยุด" หากไม่ต้องการรับข้อความแบบนี้'

function messageFor(campaign) {
  if (campaign === BUY_NUDGE) return buyNudgeMessage(APP_URL) + FOOTER
  // completed
  return (
    '🎉 ยินดีด้วย! คุณเรียนจบหลักสูตรปฐมพยาบาลออนไลน์แล้ว 🙌\n\n' +
    'ทฤษฎีแน่นแล้ว — ก้าวต่อไปคือ "ลงมือจริง" มาฝึกกดหน้าอก + ใช้ AED กับหุ่นจริง ' +
    'ในคลาส practical กับครู Jia เพื่อให้ช่วยคนได้จริงตอนฉุกเฉิน\n\n' +
    `สนใจรอบอบรม ทักแชทนี้ได้เลย 👉 ${APP_URL}/certificate` + FOOTER
  )
}

export default async function handler(req, res) {
  const { CRON_SECRET } = process.env
  // Fail closed: without the shared secret this endpoint could be triggered by
  // anyone to fire a mass LINE push (spam + API cost), so refuse to run.
  if (!CRON_SECRET) {
    return res.status(500).json({ ok: false, error: 'CRON_SECRET not configured' })
  }
  if (req.headers.authorization !== `Bearer ${CRON_SECRET}`) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }

  const admin = getSupabaseAdmin()
  if (!admin) return res.status(200).json({ ok: true, skipped: true, reason: 'supabase not configured' })

  // 0) เตือนนักเรียนในคลาสที่ยังเรียนออนไลน์ไม่ครบ ก่อนวันเรียน 3 วัน / 1 วัน (api/_lib/classReminder.js)
  // แยกจาก nurture ด้านล่าง — พังก็ไม่ทำให้ nurture หยุด
  let classReminders
  try {
    classReminders = await runScheduledClassReminders(admin)
  } catch (err) {
    console.error('class reminders failed', err)
    classReminders = { error: err.message || String(err) }
  }

  // 0.5) เรียนค้าง: ส่งรายชื่อให้ Hub ส่งทาง @jiatrainer — แยกจากส่วนอื่น พังก็ไม่ทำให้ nurture หยุด
  let learningReminders
  try {
    learningReminders = await reportStalledLearners(admin)
  } catch (err) {
    console.error('learning reminders failed', err)
    learningReminders = { error: err.message || String(err) }
  }

  // 1) ผู้เรียนที่ล็อกอิน LINE และยังไม่ opt-out — ตารางมาจาก PR #29
  const { data: identities, error: idErr } = await admin
    .from('line_identities')
    .select('line_user_id, learner_id, nurture_opted_out')
    .or('nurture_opted_out.is.null,nurture_opted_out.eq.false')
  if (idErr) {
    // ตารางยังไม่มี (PR #29 ยังไม่ merge) หรือ query พัง — ข้ามอย่างนิ่ม
    return res.status(200).json({ ok: true, classReminders, learningReminders, skipped: true, reason: idErr.message })
  }
  if (!identities?.length) return res.status(200).json({ ok: true, classReminders, learningReminders, sent: 0, reason: 'no recipients' })

  const learnerIds = [...new Set(identities.map((r) => r.learner_id).filter(Boolean))]

  // 2) ดึง progress + ประวัติส่ง แบบ bulk แล้วจัดกลุ่มใน JS (เลี่ยง N+1)
  const [{ data: progress }, { data: exams }, { data: logs }, { data: paid }, { data: enrolled }] = await Promise.all([
    admin.from('lesson_progress').select('learner_id, lesson_id, read_at').in('learner_id', learnerIds),
    admin.from('exam_attempts').select('learner_id, kind, passed').in('learner_id', learnerIds),
    admin.from('line_nurture_log').select('learner_id, campaign, sent_at').in('learner_id', learnerIds),
    admin.from('lesson_entitlements').select('learner_id').in('learner_id', learnerIds),
    admin.from('enrollments').select('learner_id').in('learner_id', learnerIds),
  ])
  // buy_nudge: ถ้าอ่านสองตารางนี้ไม่ได้ (null) ถือว่า "ไม่รู้" → ไม่ส่งชวนซื้อรอบนี้ ดีกว่าส่งผิดคน
  const canNudge = Array.isArray(paid) && Array.isArray(enrolled)
  const paidIds = new Set((paid || []).map((r) => r.learner_id))
  const enrolledIds = new Set((enrolled || []).map((r) => r.learner_id))

  const byLearner = new Map()
  const ensure = (id) => {
    if (!byLearner.has(id)) byLearner.set(id, { lessons: new Set(), lastReadAt: null, postPassed: false, logs: [] })
    return byLearner.get(id)
  }
  for (const r of progress || []) {
    const e = ensure(r.learner_id)
    e.lessons.add(r.lesson_id)
    if (!e.lastReadAt || r.read_at > e.lastReadAt) e.lastReadAt = r.read_at
  }
  for (const r of exams || []) {
    if (r.kind === 'post' && r.passed) ensure(r.learner_id).postPassed = true
  }
  for (const r of logs || []) ensure(r.learner_id).logs.push(r)

  const now = Date.now()
  const sentCampaign = (e, c) => e.logs.some((l) => l.campaign === c)

  // 3) เลือก campaign เดียวต่อคน (completed > buy_nudge)
  const toSend = []
  for (const { line_user_id, learner_id } of identities) {
    if (!line_user_id || !learner_id) continue
    const e = byLearner.get(learner_id)
    if (!e) continue
    if (e.lessons.size === 0) continue

    let campaign = null
    if (e.postPassed) {
      if (!sentCampaign(e, 'completed')) campaign = 'completed'
    } else if (canNudge && buyNudgeEligible({
      lessonsRead: e.lessons, lastReadAt: e.lastReadAt, now,
      purchased: paidIds.has(learner_id), enrolled: enrolledIds.has(learner_id),
      alreadySent: sentCampaign(e, BUY_NUDGE),
    })) {
      campaign = BUY_NUDGE
    }
    if (campaign) toSend.push({ line_user_id, learner_id, campaign })
    if (toSend.length >= MAX_PER_RUN) break
  }

  // 4) ส่ง + log (ส่งไม่สำเร็จไม่ log เพื่อให้รอบหน้าลองใหม่)
  let sent = 0
  for (const item of toSend) {
    // ข้อความชวนซื้อ: จอง log ก่อนส่ง — บันทึกไม่ได้ (เช่นยังไม่รัน supabase/nurture-buy-nudge.sql) = ไม่ส่ง
    // กันกรณีส่งสำเร็จแต่ไม่มี log แล้วลูกค้าได้ข้อความขายซ้ำทุกวัน; ส่งไม่ผ่านค่อยลบ log ให้รอบหน้าลองใหม่
    if (item.campaign === BUY_NUDGE) {
      const { data: row, error } = await admin
        .from('line_nurture_log')
        .insert({ learner_id: item.learner_id, line_user_id: item.line_user_id, campaign: item.campaign })
        .select('id')
        .single()
      if (error || !row) continue
      const pushed = await pushLineMessage(item.line_user_id, messageFor(item.campaign))
      if (pushed.ok) sent += 1
      else await admin.from('line_nurture_log').delete().eq('id', row.id).then(() => {}, () => {})
      continue
    }
    const result = await pushLineMessage(item.line_user_id, messageFor(item.campaign))
    if (result.ok) {
      sent += 1
      await admin
        .from('line_nurture_log')
        .insert({ learner_id: item.learner_id, line_user_id: item.line_user_id, campaign: item.campaign })
        .then(() => {}, () => {})
    }
  }

  return res.status(200).json({ ok: true, classReminders, learningReminders, candidates: toSend.length, sent })
}
