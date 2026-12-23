import { generateCertCode } from './certCode.js'
import { notifyCertIssued } from './certNotify.js'
import { recordPracticalAtHub } from './hubPractical.js'
import { CPR_EXAM_REQUIRED, isCprExam } from './cprExam.js'

// ออกใบเซอร์ภาคปฏิบัติจากแถว attendance ที่อนุมัติแล้ว (idempotent)
// คืน { status, body } ให้ผู้เรียกส่งต่อเป็น HTTP response หรือใช้ภายในเซิร์ฟเวอร์
export async function issuePracticalCertificate(admin, attendanceId) {
  if (!attendanceId) return { status: 400, body: { error: 'Missing attendanceId' } }

  const { data: att, error: aErr } = await admin
    .from('attendance')
    .select('learner_id, learner_name, status, session_id')
    .eq('id', attendanceId)
    .single()
  if (aErr || !att) return { status: 404, body: { error: 'Attendance not found' } }
  if (att.status !== 'approved') return { status: 409, body: { error: 'Attendance not approved' } }

  const { data: session } = await admin
    .from('practical_sessions')
    .select('title, location, instructor_id, cohort_id')
    .eq('id', att.session_id)
    .single()

  // ใบภาคปฏิบัติชื่อ JIA ออกได้เฉพาะคลาสของ JIA / ผู้สอนที่ JIA รับรอง (cohorts.jia_certified — owner decision
  // 14 Nov 2026, supabase/class-jia-certified.sql) คลาสผู้สอนภายนอกที่ยังไม่รับรอง: เช็คชื่อ/ให้คะแนนได้ตามปกติ
  // แต่ไม่ออกใบ — เปิดสิทธิ์ทีหลังแล้วกด "ส่งใหม่" ในแท็บใบประกาศ (grantPractical) ก็ออกให้ย้อนหลังได้
  const certified = await classIssuesJiaCert(admin, session?.cohort_id)
  if (certified === null) return { status: 503, body: { error: 'Could not read the class certificate setting' } }
  if (!certified) return { status: 200, body: { ok: false, reason: 'not_jia_certified' } }

  // ต้องผ่านทฤษฎีก่อน: ใบทฤษฎีของแอป หรือ Post-test ที่เซิร์ฟเวอร์ตรวจแล้วว่าผ่าน
  // (ใบทฤษฎีของแอปออกเมื่อนักเรียนกรอกฟอร์มรับใบเอง — คนที่ผ่าน Post-test แต่ไม่ได้กรอกฟอร์ม
  // ได้ใบออนไลน์จากระบบกลางแล้ว แต่ใบปฏิบัติค้างตลอด: ซีเอ็มเอ รุ่นที่ 2/2569, 8 พ.ย. 2569)
  if (!await theoryPassed(admin, att.learner_id)) {
    // Defer — api/certificates/issue-theory.js retries (retryPracticalForLearner) once it is issued.
    return { status: 202, body: { ok: false, reason: 'Theory cert not yet issued — will retry' } }
  }

  // Idempotent
  const { data: existing } = await admin
    .from('certificates')
    .select('*')
    .eq('learner_id', att.learner_id)
    .eq('kind', 'practical')
    .maybeSingle()
  if (existing) return withHub(admin, existing, att.learner_id)

  // รอบที่มีสถานี: ต้องผ่านฐานสอบ CPR + AED (เช็คที่นี่ที่เดียว ทุกทางที่ออกใบผ่านฟังก์ชันนี้)
  if (!await practicalExamSatisfied(admin, att.session_id, att.learner_id)) {
    return { status: 409, body: { error: CPR_EXAM_REQUIRED, reason: 'cpr_exam_required' } }
  }

  const cert = {
    learner_id: att.learner_id,
    kind: 'practical',
    code: generateCertCode(),
    issued_at: new Date().toISOString(),
    learner_name: att.learner_name,
    source_ref: attendanceId,
    location: session?.location || null,
  }
  const { data, error } = await admin.from('certificates').insert(cert).select().single()
  if (error) {
    // Lost a race with a concurrent issue — return the row that won, no double ping.
    if (error.code === '23505') {
      const { data: winner } = await admin
        .from('certificates')
        .select('*')
        .eq('learner_id', att.learner_id)
        .eq('kind', 'practical')
        .maybeSingle()
      if (winner) return withHub(admin, winner, att.learner_id)
    }
    return { status: 500, body: { error: error.message } }
  }

  // A genuinely new practical cert means the learner just finished the in-person
  // session — alert the admin on LINE with the running tally for the day. Never
  // allowed to fail issuance: notifyCertIssued swallows its own errors.
  await notifyCertIssued(admin, {
    kind: 'practical',
    learnerName: data.learner_name,
    location: data.location,
    code: data.code,
    issuedAt: data.issued_at,
  })

  return withHub(admin, data, att.learner_id)
}

// true = คลาสนี้ออกใบภาคปฏิบัติชื่อ JIA ได้, false = ไม่ได้, null = อ่านค่าไม่ได้ (ไม่ออก — ส่งใหม่ทีหลังได้)
// รอบอบรมที่ไม่ผูกคลาส (รอบเก่าที่แอดมินสร้างเอง) = ของ JIA
export async function classIssuesJiaCert(admin, cohortId) {
  if (!cohortId) return true
  const { data, error } = await admin.from('cohorts').select('jia_certified').eq('id', cohortId).maybeSingle()
  if (error) return null
  return data ? data.jia_certified !== false : true
}

// The learner is shown the Hub's practical certificate, not this row: report the pass there too.
// Re-sending is a no-op at the Hub (keyed on the attendance that earned the certificate), so every
// path that lands on an issued certificate — new, already there, or a retry — sends it. Non-fatal.
async function withHub(admin, certificate, learnerId) {
  const hub = await recordPracticalAtHub(admin, { learnerId, attendanceId: certificate.source_ref })
  return { status: 200, body: { certificate, hub } }
}

// ลองออกใบเซอร์ภาคปฏิบัติอีกครั้งเมื่อเงื่อนไขที่ขาดมาถึงทีหลัง — ใช้ตอนเพิ่งได้ใบเซอร์ทฤษฎี
// (issue-theory.js): นักเรียนที่มาเรียนจริง/สอบผ่านก่อนทำ post-test ผ่าน เดิมจะค้าง 202 ตลอดไป
// คงกติกาเดิมของระบบสถานี (instructor-checkin.js / station-checkin.js): รอบที่มีสถานี ใบเซอร์ออกเมื่อ
// สอบผ่านที่ฐานสอบ CPR + AED เท่านั้น — รอบที่ไม่มีสถานี การเช็คชื่อที่อนุมัติแล้วพอ
// คืนผลของ issuePracticalCertificate หรือ null ถ้ายังไม่มีรอบไหนที่ออกได้
export async function retryPracticalForLearner(admin, learnerId) {
  const { data: rows, error } = await admin
    .from('attendance')
    .select('id, session_id, checked_in_at')
    .eq('learner_id', learnerId)
    .eq('status', 'approved')
    .order('checked_in_at', { ascending: false })
    .limit(10)
  if (error) throw error
  for (const att of rows || []) {
    if (await practicalExamSatisfied(admin, att.session_id, learnerId)) {
      return issuePracticalCertificate(admin, att.id)
    }
  }
  return null
}

async function theoryPassed(admin, learnerId) {
  const { data: theory } = await admin
    .from('certificates')
    .select('id')
    .eq('learner_id', learnerId)
    .eq('kind', 'theory')
    .maybeSingle()
  if (theory) return true
  // exam_attempts เขียนโดยเซิร์ฟเวอร์เท่านั้น (api/exams/submit.js ตรวจกับเฉลยจริง) — passed เชื่อได้
  const { data: post } = await admin
    .from('exam_attempts')
    .select('passed')
    .eq('learner_id', learnerId)
    .eq('kind', 'post')
    .eq('passed', true)
    .limit(1)
  return !!post?.length
}

async function practicalExamSatisfied(admin, sessionId, learnerId) {
  const { data: stations, error } = await admin
    .from('session_stations').select('id, name, kind').eq('session_id', sessionId)
  if (error) throw error
  if (!stations?.length) return true
  const byId = new Map(stations.filter((st) => st.kind === 'exam').map((st) => [st.id, st]))
  if (!byId.size) return false
  const { data: passes, error: pErr } = await admin
    .from('station_checkins')
    .select('station_id, checklist_id')
    .eq('session_id', sessionId)
    .eq('learner_id', learnerId)
    .eq('passed', true)
  if (pErr) throw pErr
  return (passes || []).some((p) => isCprExam(byId.get(p.station_id), p.checklist_id))
}
