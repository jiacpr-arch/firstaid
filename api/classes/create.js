import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js'
import { applyCors } from '../_lib/cors.js'
import { rateLimited } from '../_lib/rateLimit.js'
import { requireAdmin } from '../_lib/requireAdmin.js'
import { createClass } from '../_lib/classes.js'
import { buildCourseStations, courseSetById, defaultStationCodes } from '../../src/data/courseSets.js'

// แอดมินสร้างคลาสใหม่ (หน้า /admin/teach) — คืนรหัสคลาส (นักเรียน) + รหัสผู้ช่วย (สแกน/เช็คชื่อ)
// เฉพาะแอดมินเท่านั้น: ไม่มีการสร้างคลาสจากหน้าสาธารณะ
export default async function handler(req, res) {
  if (applyCors(req, res)) return
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return }

  const user = await requireAdmin(req, res)
  if (!user) return
  if (rateLimited(req, res, { key: 'class-create', limit: 30, windowMs: 60 * 60_000 })) return
  const admin = getSupabaseAdmin()

  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : ''
  const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 120) : ''
  if (name.length < 2) { res.status(400).json({ error: 'กรุณาตั้งชื่อคลาส (อย่างน้อย 2 ตัวอักษร)' }); return }
  // คลาสรวม CPR + ปฐมพยาบาล (สร้างโค้ดเรียน CPR ออนไลน์ให้ด้วย — ดู api/_lib/classes.js)
  const includesCpr = req.body?.includesCpr === true
  // ไม่ส่งมา = คลาสของ JIA (ค่าเดิม) — ผู้สอนภายนอกที่ยังไม่รับรอง แอดมินเอาติ๊กออก
  const jiaCertified = req.body?.jiaCertified !== false
  const startsOn = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.startsOn || '') ? req.body.startsOn : null
  // จำนวนผู้เรียน (cohorts.max_students) — ใส่ได้ทุกคลาส; คลาส CPR ใช้ตั้งโควตาโค้ดด้วย
  const seatsNum = Number(req.body?.seats)
  const seats = Number.isInteger(seatsNum) && seatsNum > 0 ? Math.min(seatsNum, 500) : null
  // ชุดหลักสูตรตามอาชีพ/สถานที่: ใส่ฐานแกน + ฐานหลักให้ตั้งแต่สร้างคลาส (ปรับทีหลังได้ที่แท็บปฏิบัติ)
  const courseSetId = req.body?.courseSetId || null
  const course = courseSetId ? courseSetById(courseSetId) : null
  if (courseSetId && !course) { res.status(400).json({ error: 'ไม่รู้จักหลักสูตรนี้ ลองเลือกใหม่' }); return }
  const stations = course
    ? buildCourseStations(course, defaultStationCodes(course), { withExam: req.body?.withExam === true })
    : []

  try {
    const cls = await createClass(admin, {
      name, location: location || null, instructorName: req.body?.instructorName, includesCpr, startsOn, seats, jiaCertified, stations,
    })
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).json({ ok: true, ...cls })
  } catch (err) {
    console.error('class create failed', err)
    res.status(500).json({ error: 'สร้างคลาสไม่สำเร็จ ลองใหม่อีกครั้ง' })
  }
}
