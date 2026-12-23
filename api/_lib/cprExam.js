import { suggestedChecklistId } from '../../src/data/checkinStations.js'

// ใบประกาศภาคปฏิบัติต้องสอบผ่าน CPR ผู้ใหญ่ + AED เสมอ (owner decision 23 ธ.ค. 2026) — ผ่านฐานสอบอื่นอย่างเดียวไม่พอ
export const CPR_CHECKLIST_ID = 'cprAed'
export const CPR_EXAM_REQUIRED = 'ยังไม่ผ่านฐานสอบ CPR + AED จึงยังไม่ออกใบประกาศภาคปฏิบัติ'

// ฐานสอบนี้นับเป็นฐาน CPR + AED ไหม: ดูใบประเมินที่บันทึกไว้ก่อน (ครูเปลี่ยนใบตอนให้คะแนนได้)
// ไม่มีใบ (ให้ผ่านแบบรวม/ย้อนหลัง) ดูจากชื่อฐาน; ฐานที่ครูตั้งชื่อเองต้องมีคำว่า CPR
export function isCprExam(station, checklistId = null) {
  if (station?.kind !== 'exam') return false
  const id = checklistId || suggestedChecklistId(station.name)
  return id ? id === CPR_CHECKLIST_ID : /cpr/i.test(station.name || '')
}
