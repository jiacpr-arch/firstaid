import test from 'node:test'
import assert from 'node:assert/strict'
import { COURSE_SETS, STATION_NAMES } from '../../src/data/courseSets.js'
import { LESSON_PLANS, MANUAL_REVIEWED, STATION_SHEETS } from '../../src/data/courseManual.js'
import { CHECKLIST_LIST, FIRST_AID_CHECKLISTS } from '../../src/data/checklists/firstAidChecklists.js'
import { algorithms } from '../../src/courses/firstaid/algorithms.js'
import { validateExamResult } from './stationLogic.js'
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

test('ใบสอนที่อนุมัติแล้วใช้เป็นใบประเมินได้ครบทั้ง 18 ฐาน', () => {
  assert.equal(MANUAL_REVIEWED, true)
  assert.equal(Object.keys(STATION_SHEETS).length, 18)
  assert.equal(CHECKLIST_LIST.length, 24)
  for (const [code, sheet] of Object.entries(STATION_SHEETS)) {
    assert.equal(sheet.title, STATION_NAMES[code], code)
    assert.equal(suggestedChecklistId(`ฐาน 4: ${STATION_NAMES[code]}`), code)
    const c = FIRST_AID_CHECKLISTS[code]
    assert.ok(c.scenario && sheet.equipment, code)
    assert.deepEqual(c.items.map((i) => i.no), c.items.map((_, i) => i + 1), code)
    const critical = c.items.filter((i) => i.critical)
    assert.ok(critical.length, code)
    const all = Object.fromEntries(c.items.map((i) => [i.no, true]))
    assert.equal(validateExamResult({ checklist: c, checklistId: code, checklistItems: all, passed: true }).ok, true, code)
    const miss = { ...all, [critical[0].no]: false }
    assert.equal(validateExamResult({ checklist: c, checklistId: code, checklistItems: miss, passed: true }).ok, false, code)
  }
})

test('ผังช่วยชีวิต: ทุกทางไปถึงขั้นที่มีอยู่จริง และจมน้ำช่วยหายใจก่อนกดหน้าอก', () => {
  for (const a of algorithms) {
    const ids = new Set(a.steps.map((s) => s.id))
    for (const s of a.steps) {
      for (const k of ['nextId', 'yesNextId', 'noNextId']) if (s[k]) assert.ok(ids.has(s[k]), `${a.id} ${s.id} ${k}`)
      if (s.targetId) assert.ok(algorithms.some((x) => x.id === s.targetId), `${a.id} ${s.id}`)
    }
  }
  const d = Object.fromEntries(algorithms.find((a) => a.id === 'drowning').steps.map((s) => [s.id, s]))
  assert.equal(d.s3.noNextId, 'call')
  assert.equal(d.call.nextId, 'breaths')
  assert.match(d.breaths.text, /ช่วยหายใจ 2 ครั้งก่อน/)
  assert.equal(d.breaths.nextId, 'cpr')
})
