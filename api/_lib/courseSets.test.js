import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COURSE_GROUPS, COURSE_SETS, STATION_NAMES, buildCourseStations, courseSetById, defaultStationCodes,
} from '../../src/data/courseSets.js'
import { suggestedChecklistId } from '../../src/data/checkinStations.js'
import { replaceStations } from './replaceStations.js'

test('24 ชุด: id ไม่ซ้ำ, หมวดและรหัสฐานมีจริง, ฐานไม่ซ้ำในชุด', () => {
  assert.equal(COURSE_SETS.length, 24)
  assert.equal(new Set(COURSE_SETS.map((c) => c.id)).size, 24)
  const groups = new Set(COURSE_GROUPS.map((g) => g.id))
  for (const c of COURSE_SETS) {
    assert.ok(groups.has(c.group), c.id)
    const codes = [...defaultStationCodes(c), ...c.elective]
    assert.equal(new Set(codes).size, codes.length, c.id)
    for (const code of codes) assert.ok(STATION_NAMES[code], `${c.id} ${code}`)
  }
})

test('เลขฐานเรียงต่อกันตามที่เลือก และฐานสอบใส่เมื่อสั่งเท่านั้น', () => {
  const building = courseSetById('building')
  assert.deepEqual(buildCourseStations(building, ['S4', 'K2', 'S6']).map((s) => s.name), [
    'ฐาน 1: CPR ผู้ใหญ่ + AED', 'ฐาน 2: เจ็บหน้าอก/อัมพาต', 'ฐาน 3: กระดูกหัก/เข้าเฝือก',
  ])
  const withExam = buildCourseStations(building, ['K2'], { withExam: true })
  assert.deepEqual(withExam.at(-1), { name: 'สอบปฏิบัติ', kind: 'exam' })
  assert.deepEqual(buildCourseStations(building, [], { withExam: true }), [])
})

test('ใบประเมินแนะนำยังถูกแม้เลขฐานเปลี่ยน; ทุกฐานในชุดมีใบ ฐานที่ครูตั้งเองคืน null', () => {
  assert.equal(suggestedChecklistId('ฐาน 3: ห้ามเลือดและพันแผล'), 'bleeding')
  const expected = { K2: 'cprAed', K3: 'choking', K4: 'recovery', S1: 'bleeding', S3: 'burns', S4: 'fracture' }
  for (const [code, name] of Object.entries(STATION_NAMES)) {
    assert.equal(suggestedChecklistId(`ฐาน 9: ${name}`), expected[code] || code, code)
  }
  assert.equal(suggestedChecklistId('สอบปฏิบัติ'), 'cprAed')
  assert.equal(suggestedChecklistId('ฐาน 9: ฐานที่ครูตั้งเอง'), null)
})

function fakeAdmin({ checkins = 0, old = [], insertError = null }) {
  const log = []
  return {
    log,
    from(table) {
      return {
        select: () => ({ eq: async () => (table === 'station_checkins' ? { count: checkins } : { data: old }) }),
        insert(rows) { log.push(['insert', rows]); return { select: async () => ({ data: insertError ? null : rows, error: insertError }) } },
        delete: () => ({ in: async (_c, ids) => { log.push(['delete', ids]); return { error: null } } }),
      }
    },
  }
}
const rows = [{ name: 'ก', kind: 'practice' }, { name: 'ข', kind: 'exam' }]

test('replaceStations: ใส่ชุดใหม่ก่อนลบเฉพาะฐานเดิม', async () => {
  const admin = fakeAdmin({ old: [{ id: 'a' }, { id: 'b' }] })
  const out = await replaceStations(admin, 's1', rows)
  assert.equal(out.ok, true)
  assert.deepEqual(admin.log.map((l) => l[0]), ['insert', 'delete'])
  assert.deepEqual(admin.log[0][1].map((r) => r.sort_order), [0, 1])
  assert.deepEqual(admin.log[1][1], ['a', 'b'])
})

test('replaceStations: มีผลเช็คชื่อแล้ว หรือใส่ชุดใหม่ไม่สำเร็จ = ไม่ลบอะไร', async () => {
  const used = fakeAdmin({ checkins: 1, old: [{ id: 'a' }] })
  assert.equal((await replaceStations(used, 's1', rows)).status, 409)
  assert.deepEqual(used.log, [])
  const broken = fakeAdmin({ old: [{ id: 'a' }], insertError: new Error('x') })
  await assert.rejects(replaceStations(broken, 's1', rows))
  assert.deepEqual(broken.log.map((l) => l[0]), ['insert'])
})
