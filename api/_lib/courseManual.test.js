import test from 'node:test'
import assert from 'node:assert/strict'
import { COURSE_SETS, STATION_NAMES } from '../../src/data/courseSets.js'
import { LESSON_PLANS, MANUAL_REVIEWED, STATION_SHEETS } from '../../src/data/courseManual.js'
import { suggestedChecklistId } from '../../src/data/checkinStations.js'

test('ทุกหลักสูตรมีแผน และแผนอ้างถึงฐานหลักของชุดครบ', () => {
  assert.deepEqual(Object.keys(LESSON_PLANS).sort(), COURSE_SETS.map((c) => c.id).sort())
  for (const c of COURSE_SETS) {
    const plan = LESSON_PLANS[c.id]
    assert.ok(plan.title && plan.goal, c.id)
    const labels = plan.rows.map((r) => r[0])
    assert.equal(new Set(labels).size, labels.length, c.id)
    const text = plan.rows.map((r) => r[1]).join(' ')
    for (const code of c.main) assert.match(text, new RegExp(`${code}(?!\\d)`), `${c.id} ${code}`)
  }
})

test('ทุกฐานมีใบสอนใบเดียว: ใบที่ตรวจแล้ว หรือใบร่าง', () => {
  for (const [code, name] of Object.entries(STATION_NAMES)) {
    assert.notEqual(!!STATION_SHEETS[code], !!suggestedChecklistId(name), code)
  }
  for (const [code, s] of Object.entries(STATION_SHEETS)) {
    assert.ok(s.scenario && s.equipment && s.items.some((i) => i[2]), code)
  }
})

test('ใบร่างใช้ให้คะแนนสอบไม่ได้จนกว่าจะอนุมัติ', () => {
  assert.equal(MANUAL_REVIEWED, false)
  for (const code of Object.keys(STATION_SHEETS)) assert.equal(suggestedChecklistId(`ฐาน 4: ${STATION_NAMES[code]}`), null)
})
