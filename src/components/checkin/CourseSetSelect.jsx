import { COURSE_GROUPS, COURSE_SETS } from '../../data/courseSets'

// ช่องเลือกหลักสูตร 24 ชุด แบ่งตามหมวดอาชีพ/สถานที่
export default function CourseSetSelect({ id, value, disabled, onChange, placeholder }) {
  return (
    <select id={id} className="input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {COURSE_GROUPS.map((g) => (
        <optgroup key={g.id} label={g.label}>
          {COURSE_SETS.filter((c) => c.group === g.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </select>
  )
}
