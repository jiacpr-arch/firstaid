import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import CourseSetSelect from '../components/checkin/CourseSetSelect'
import { CORE_STATIONS, STATION_NAMES, courseSetById } from '../data/courseSets'
import {
  COMMON_NOTES, COMMON_TIMELINE, LESSON_PLANS, MANUAL_REVIEWED, OPEN_DECISIONS, STATION_SHEETS,
} from '../data/courseManual'
import { suggestedChecklistId } from '../data/checkinStations'
import { CHECKLISTS_REVIEWED, FIRST_AID_CHECKLISTS } from '../data/checklists/firstAidChecklists'

// แผนการสอน 24 หลักสูตร + ใบสอนรายฐาน (/admin/courses?set=<id>) — อ่านอย่างเดียว ไม่บันทึกคะแนน
const h2 = { fontSize: 18, fontWeight: 700, margin: '24px 0 8px' }

function Row({ label, children }) {
  return (
    <div style={{ padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
      <div className="text-caption">{label}</div>
      <div className="text-body">{children}</div>
    </div>
  )
}

// ฐานที่มีใบประเมินตรวจแล้วใช้ใบเดิมของระบบ; ฐานใหม่ใช้ใบสอนฉบับร่าง
function sheetFor(code) {
  const draft = STATION_SHEETS[code]
  if (draft) {
    return { ...draft, reviewed: MANUAL_REVIEWED, items: draft.items.map(([no, text, critical]) => ({ no, text, critical: !!critical })) }
  }
  const checklist = FIRST_AID_CHECKLISTS[suggestedChecklistId(STATION_NAMES[code])]
  return checklist ? { scenario: checklist.scenario, items: checklist.items, reviewed: CHECKLISTS_REVIEWED } : null
}

function StationSheet({ code }) {
  const sheet = sheetFor(code)
  if (!sheet) return null
  return (
    <details className="card" style={{ padding: '12px 14px', marginTop: 8 }}>
      <summary style={{ cursor: 'pointer' }}>
        <span className="text-body-strong">{code} {STATION_NAMES[code]}</span>{' '}
        <span className={sheet.reviewed ? 'badge badge-success' : 'badge badge-warning'}>{sheet.reviewed ? 'ตรวจแล้ว' : 'ร่าง'}</span>
      </summary>
      <Row label="โจทย์">{sheet.scenario}</Row>
      {sheet.equipment && <Row label="อุปกรณ์">{sheet.equipment}</Row>}
      {sheet.minutes && <Row label="เวลา">{sheet.minutes} นาที</Row>}
      <ol style={{ margin: '10px 0 0', paddingLeft: 24, listStyle: 'decimal', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {sheet.items.map((it) => <li key={it.no} className="text-body">{it.critical && <b>★ </b>}{it.text}</li>)}
      </ol>
      {sheet.caution && <div className="callout">ระวัง: {sheet.caution}</div>}
    </details>
  )
}

export default function AdminCourses() {
  const [params, setParams] = useSearchParams()
  const course = courseSetById(params.get('set'))
  const plan = course && LESSON_PLANS[course.id]
  const choose = (id) => setParams(id ? { set: id } : {}, { replace: true })

  return (
    <div className="page-container">
      <Link to="/admin" className="btn btn-ghost"><ArrowLeft size={16} /> หน้าควบคุม</Link>
      <h1 className="text-title" style={{ marginTop: 8 }}>แผนการสอน 24 หลักสูตร</h1>

      {!MANUAL_REVIEWED && (
        <div className="callout callout-danger" role="note">
          <b>ฉบับร่าง — ห้ามใช้สอนจนกว่าอาจารย์จะอนุมัติ</b>
          <div>แผนและใบสอนที่ติดป้าย “ร่าง” ยังไม่ได้เทียบกับแนวทางฉบับล่าสุด และใช้ให้คะแนนสอบหรือออกใบประกาศไม่ได้</div>
        </div>
      )}

      <label className="label" htmlFor="course-plan">เลือกหลักสูตร</label>
      <CourseSetSelect id="course-plan" value={course?.id || ''} onChange={choose} placeholder="— เลือกตามอาชีพหรือสถานที่ —" />

      {plan && (
        <>
          <h2 style={h2}>{plan.title}</h2>
          <div className="card">
            <Row label="เป้าหมาย">{plan.goal}</Row>
            {plan.rows.map(([label, text]) => <Row key={label} label={label}>{text}</Row>)}
            <Row label="ฐานเลือก">{course.elective.map((c) => STATION_NAMES[c]).join(' · ')}</Row>
          </div>
          <h2 style={h2}>ใบสอนรายฐาน</h2>
          <div className="text-caption">★ = ข้อที่ต้องทำได้ทุกข้อ · แตะชื่อฐานเพื่อเปิดดู</div>
          {[...CORE_STATIONS, ...course.main].map((c) => <StationSheet key={`${course.id}-${c}`} code={c} />)}
          <div className="text-body-strong" style={{ marginTop: 16 }}>ฐานเลือก</div>
          {course.elective.map((c) => <StationSheet key={`${course.id}-${c}`} code={c} />)}
        </>
      )}

      <h2 style={h2}>90 นาทีแรก (เหมือนกันทุกหลักสูตร)</h2>
      <div className="card">
        {COMMON_TIMELINE.map(([time, activity, text]) => <Row key={time} label={`นาที ${time} · ${activity}`}>{text}</Row>)}
      </div>
      <div className="card" style={{ marginTop: 8 }}>
        {COMMON_NOTES.map(([label, text]) => <Row key={label} label={label}>{text}</Row>)}
      </div>

      {!MANUAL_REVIEWED && (
        <>
          <h2 style={h2}>จุดที่อาจารย์ต้องตัดสินก่อนใช้สอน</h2>
          <div className="card">
            {OPEN_DECISIONS.map(([label, text]) => <Row key={label} label={label}>{text}</Row>)}
          </div>
        </>
      )}
    </div>
  )
}
