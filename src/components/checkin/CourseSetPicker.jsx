import { useState } from 'react'
import { ListPlus } from 'lucide-react'
import {
  CORE_STATIONS, COURSE_GROUPS, COURSE_SETS, STATION_NAMES,
  buildCourseStations, courseSetById, defaultStationCodes,
} from '../../data/courseSets'

// ปุ่ม "เลือกชุดหลักสูตร": เลือกอาชีพ/สถานที่ → ติ๊กฐาน → ส่งรายการฐานให้ onApply
// existingCount > 0 = ชุดใหม่จะแทนฐานเดิม (server ไม่ยอมถ้ามีผลเช็คชื่อ/คะแนนแล้ว)
export default function CourseSetPicker({ existingCount, busy, onApply }) {
  const [open, setOpen] = useState(false)
  const [courseId, setCourseId] = useState('')
  const [picked, setPicked] = useState(() => new Set())
  const [withExam, setWithExam] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const course = courseSetById(courseId)
  const stations = course ? buildCourseStations(course, picked, { withExam }) : []

  const choose = (id) => {
    const next = courseSetById(id)
    setCourseId(id)
    setPicked(new Set(next ? defaultStationCodes(next) : []))
    setConfirming(false)
  }

  const toggle = (code) => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(code)) next.add(code)
      return next
    })
    setConfirming(false)
  }

  const close = () => { setOpen(false); choose(''); setWithExam(false) }

  const apply = async () => {
    if (existingCount > 0 && !confirming) { setConfirming(true); return }
    if (await onApply(stations)) close()
    else setConfirming(false)
  }

  if (!open) {
    return (
      <button type="button" className={`btn btn-block ${existingCount ? 'btn-secondary' : 'btn-primary'}`} disabled={busy} onClick={() => setOpen(true)}>
        <ListPlus size={16} /> {existingCount ? 'เปลี่ยนเป็นชุดหลักสูตรอื่น' : 'เลือกชุดหลักสูตร'}
      </button>
    )
  }

  const group = (title, codes) => (
    <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
      <legend className="label">{title}</legend>
      {codes.map((code) => (
        <label key={code} className="text-body" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, cursor: 'pointer' }}>
          <input type="checkbox" checked={picked.has(code)} disabled={busy} onChange={() => toggle(code)} style={{ width: 18, height: 18 }} />
          {STATION_NAMES[code]}
        </label>
      ))}
    </fieldset>
  )

  return (
    <div>
      <label className="label" htmlFor="course-set">ชุดหลักสูตร</label>
      <select id="course-set" className="input" value={courseId} disabled={busy} onChange={(e) => choose(e.target.value)}>
        <option value="">— เลือกตามอาชีพหรือสถานที่ —</option>
        {COURSE_GROUPS.map((g) => (
          <optgroup key={g.id} label={g.label}>
            {COURSE_SETS.filter((c) => c.group === g.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </optgroup>
        ))}
      </select>

      {course && (
        <>
          {course.note && <div className="callout">{course.note}</div>}
          {group('ฐานแกน (ทุกหลักสูตร)', CORE_STATIONS)}
          {group('ฐานหลักของหลักสูตรนี้', course.main)}
          {group('ฐานเลือก (เพิ่มได้)', course.elective)}
          <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
            <legend className="label">การสอบ</legend>
            <label className="text-body" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, cursor: 'pointer' }}>
              <input
                type="checkbox" checked={withExam} disabled={busy} style={{ width: 18, height: 18 }}
                onChange={(e) => { setWithExam(e.target.checked); setConfirming(false) }}
              />
              เพิ่มฐานสอบปฏิบัติ (CPR + AED)
            </label>
            <div className="text-caption">
              {withExam
                ? 'ผู้ที่สอบฐานนี้ผ่านและสอบหลังเรียนผ่านแล้ว จะได้ใบประกาศภาคปฏิบัติเต็มหลักสูตร — ชื่อชุดหลักสูตรยังไม่ขึ้นบนใบ'
                : 'ไม่มีฐานสอบ = ระบบจะไม่ออกใบประกาศภาคปฏิบัติของคลาสนี้'}
            </div>
          </fieldset>
        </>
      )}

      {confirming && (
        <div className="callout callout-danger" role="alert">
          ฐานเดิม {existingCount} ฐานจะถูกลบและแทนด้วยชุดนี้ — กดอีกครั้งเพื่อยืนยัน
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={busy || picked.size === 0} onClick={apply}>
          {busy ? 'กำลังบันทึก…' : confirming ? `ยืนยันแทนฐานเดิมด้วย ${stations.length} ฐาน` : `ใช้ชุดนี้ (${stations.length} ฐาน)`}
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>ยกเลิก</button>
      </div>
    </div>
  )
}
