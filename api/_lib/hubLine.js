// ส่ง LINE ถึงผู้เรียนผ่าน Hub (@jiatrainer) — LINE_CHANNEL_ACCESS_TOKEN ของเว็บนี้เป็นของ OA คนละ provider ส่งถึงผู้เรียนไม่ได้
// Hub: 20270724120000_class_reminder_lines.sql + Edge Function learning-reminder (โปรเจกต์ Supabase เดียวกัน)
const BATCH = 40 // เพดานต่อครั้งของ Hub

// ใครส่งถึงได้บ้าง (ผูก LINE แล้ว และไม่ได้เลิกเป็นเพื่อน) + สวิตช์เปิดส่งหรือยัง
export async function classReminderLines(admin, learnerIds) {
  const { data, error } = await admin.rpc('jia_class_reminder_lines', { learner_ids: learnerIds })
  if (error) throw error
  return {
    on: data.on === true,
    identities: data.learners.map((l) => ({ learner_id: l.learnerId, line_user_id: l.to, nurture_opted_out: l.optedOut })),
  }
}

// messages: [{ learnerId, text }] → Map(learnerId -> 'sent' | 'failed' | 'unknown')
// 'unknown' = คำขอขาดกลางทาง อาจส่งไปแล้วก็ได้ ผู้เรียกต้องไม่ส่งซ้ำเอง
export async function sendViaHub(messages, { fetchImpl = fetch } = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const out = new Map()
  for (let i = 0; i < messages.length; i += BATCH) {
    const batch = messages.slice(i, i + BATCH)
    let state = 'unknown'
    let results = []
    try {
      const resp = await fetchImpl(`${process.env.VITE_SUPABASE_URL}/functions/v1/learning-reminder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-service-key': key },
        body: JSON.stringify({ messages: batch.map(({ learnerId, text }) => ({ learnerId, text })) }),
        signal: AbortSignal.timeout(50_000),
      })
      const body = await resp.json().catch(() => null)
      if (Array.isArray(body?.results)) results = body.results
      else {
        // Hub ตอบเองว่าไม่ได้ส่ง (ปิดสวิตช์/token ผิด/ไม่ผ่านสิทธิ์) — ต่างจาก gateway ตัดกลางทาง
        if (body?.off || body?.error) state = 'failed'
        console.error('hub LINE: nothing confirmed', resp.status, body?.off ? 'off' : body?.error)
      }
    } catch (err) {
      console.error('hub LINE: no answer', err)
    }
    const byId = new Map(results.map((r) => [r.learnerId, r]))
    for (const { learnerId } of batch) {
      const r = byId.get(learnerId)
      if (r && !r.ok) console.error('hub LINE: push failed', r.error)
      out.set(learnerId, r ? (r.ok ? 'sent' : 'failed') : state)
    }
    if (!results.length) { // ล่มทั้งชุด ไม่ลองชุดถัดไป
      for (const { learnerId } of messages.slice(i + BATCH)) out.set(learnerId, 'failed')
      break
    }
  }
  return out
}
