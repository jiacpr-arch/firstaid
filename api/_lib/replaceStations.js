// เปลี่ยนฐานทั้งชุดของ session (ปุ่ม "เลือกชุดหลักสูตร") — ทำได้เฉพาะเมื่อยังไม่มีผลเช็คชื่อ/คะแนน
// เพราะลบฐานแล้วผลของฐานนั้นหายตาม (cascade); ใส่ชุดใหม่ก่อนค่อยลบชุดเดิม กันเหลือคลาสที่ไม่มีฐาน
export async function replaceStations(admin, sessionId, rows) {
  const { count, error: cErr } = await admin
    .from('station_checkins').select('id', { count: 'exact', head: true }).eq('session_id', sessionId)
  if (cErr) throw cErr
  if (count) return { ok: false, status: 409, error: 'มีผลเช็คชื่อหรือคะแนนในฐานเดิมแล้ว เปลี่ยนชุดไม่ได้ — เพิ่มหรือลบทีละฐานแทน' }

  const { data: old, error: oErr } = await admin
    .from('session_stations').select('id').eq('session_id', sessionId)
  if (oErr) throw oErr

  const { data, error } = await admin
    .from('session_stations')
    .insert(rows.map((s, i) => ({ session_id: sessionId, name: s.name, kind: s.kind, sort_order: i })))
    .select('id, name, kind, sort_order')
  if (error) throw error

  if (old?.length) {
    const { error: dErr } = await admin.from('session_stations').delete().in('id', old.map((s) => s.id))
    if (dErr) throw dErr
  }
  return { ok: true, stations: data }
}
