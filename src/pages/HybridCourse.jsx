import { Link } from 'react-router-dom'
import { ArrowLeft, Check, Clock, MessageCircle, Phone, Award } from 'lucide-react'
import { HYBRID_2H_COURSE as C } from '../config/pricing'
import { lineMessageUrl } from '../utils/lineLinks'
import Seo from '../components/Seo'

// หน้าหลักสูตรไฮบริด 2 ชม. (/hybrid-2h) — สาธารณะ ใช้เป็นลิงก์ส่งลูกค้า เนื้อหาเดียวกับเอกสารหลักสูตรฉบับลูกค้า
// ไม่มีปุ่มจ่ายเงิน: ทัก LINE @jiacpr หรือโทร แล้วทีมงานออกใบเสนอราคา

const lineBtn = { background: '#06C755', color: '#fff', border: 'none', fontWeight: 800 }
const baht = (n) => n.toLocaleString('th-TH')

const OUTCOMES = [
  'ประเมินสถานการณ์ฉุกเฉิน ขอความช่วยเหลือ และโทร 1669 ได้ทันเวลา',
  'ทำ CPR ผู้ใหญ่ที่หมดสติและไม่หายใจได้ถูกต้องตามขั้นตอน',
  'ใช้เครื่อง AED ได้อย่างปลอดภัย',
  'ช่วยผู้สำลัก จัดท่าตะแคงกึ่งคว่ำ และห้ามเลือดพร้อมพันแผลเบื้องต้น',
]

const SCHEDULE = [
  ['0:00–0:10', 'เช็กชื่อ ชี้แจงขั้นตอนและกติกาการสอบ'],
  ['0:10–0:50', 'ฝึก CPR และการใช้เครื่อง AED กับหุ่นฝึก'],
  ['0:50–1:05', 'ฝึกช่วยผู้สำลัก'],
  ['1:05–1:15', 'ฝึกจัดท่าตะแคงกึ่งคว่ำ'],
  ['1:15–1:30', 'ฝึกห้ามเลือดและพันแผล'],
  ['1:30–1:55', 'สอบปฏิบัติ CPR + AED รายบุคคล'],
  ['1:55–2:00', 'สรุปผลและแจ้งผู้ที่ต้องสอบซ่อม'],
]

const CRITERIA = [
  ['แบบทดสอบออนไลน์ (Post-test)', 'ได้คะแนนไม่ต่ำกว่า 80% ทำที่บ้านก่อนวันอบรม'],
  ['สอบปฏิบัติ CPR + AED', 'ผู้สอนประเมินตามใบตรวจ 11 ข้อ ต้องทำข้อวิกฤต 8 ข้อให้ครบทุกข้อ และคะแนนรวมไม่ต่ำกว่า 80%'],
  ['ข้อมูลผู้เรียน', 'ล็อกอินด้วย LINE และมีชื่อผู้เรียนในระบบ เพื่อออกใบประกาศให้ถูกชื่อ'],
]

const CLASS_SIZE = [
  ['1–7 คน', '1'],
  ['8–14 คน', '2'],
  ['15–21 คน', '3'],
  ['22–28 คน', '4'],
  ['เกิน 28 คน', 'แยกเป็นหลายรอบ'],
]

const TERMS = [
  ['อุปกรณ์ฝึก', 'Jia Training Center จัดหาให้ทั้งหมด'],
  ['สอบซ่อม', `สอบซ่อมได้ทันทีในวันอบรมเดียวกัน สูงสุด ${C.retakeMax} ครั้ง หากยังไม่ผ่านครบ ${C.retakeMax} ครั้ง ให้มาสอบซ่อมที่ Jia The Street ในรอบถัดไป`],
  ['เลื่อน/ยกเลิกรอบ', 'แจ้งล่วงหน้าอย่างน้อย 7 วัน เลื่อนหรือยกเลิกได้โดยไม่มีค่าใช้จ่าย · แจ้งล่วงหน้า 3–6 วัน เลื่อนได้ 1 ครั้งภายใน 30 วัน · แจ้งน้อยกว่า 3 วันหรือไม่มาตามนัด คิดค่าบริการตามจำนวนที่นั่งที่จองไว้ · ลดจำนวนผู้เรียนได้เมื่อแจ้งล่วงหน้าอย่างน้อย 3 วัน · หาก Jia Training Center เป็นฝ่ายเลื่อนหรือยกเลิกรอบ จะเลื่อนรอบให้ หรือคืนเงินเต็มจำนวนตามที่ลูกค้าเลือก'],
]

function Rows({ rows }) {
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto', marginTop: 8 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <tbody>
          {rows.map(([a, b], i) => (
            <tr key={a} style={{ borderBottom: i === rows.length - 1 ? 0 : '1px solid var(--color-border)' }}>
              <td style={{ padding: '10px 12px', fontWeight: 700, verticalAlign: 'top', whiteSpace: 'nowrap' }}>{a}</td>
              <td style={{ padding: '10px 12px', verticalAlign: 'top' }}>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const h2 = { fontSize: 18, fontWeight: 800, margin: '24px 0 4px' }

export default function HybridCourse() {
  return (
    <div className="page-container" data-testid="hybrid-course-page">
      <Seo title="หลักสูตร CPR & AED และปฐมพยาบาล แบบไฮบริด 2 ชั่วโมง | FirstAid Morroo" path="/hybrid-2h"
        description="เรียนทฤษฎีออนไลน์ก่อนวันอบรม แล้วฝึกปฏิบัติและสอบหน้างานเพียง 2 ชั่วโมง ผู้สอน 1 คนต่อผู้เรียนไม่เกิน 7 คน อุปกรณ์ครบ ผู้ผ่านเกณฑ์รับใบประกาศนียบัตร" />
      <Link to="/instructors" className="text-caption" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <ArrowLeft size={16} /> สำหรับผู้สอน / องค์กร
      </Link>
      <div className="text-eyebrow" style={{ marginTop: 8 }}>หลักสูตรสำหรับองค์กรและกลุ่ม</div>
      <h1 className="text-display">CPR & AED และปฐมพยาบาลเบื้องต้น แบบไฮบริด 2 ชั่วโมง</h1>
      <p className="text-caption" style={{ marginTop: 4 }}>
        เรียนทฤษฎีออนไลน์ด้วยตนเองก่อนวันอบรม แล้วใช้เวลาหน้างานเพียง 2 ชั่วโมงสำหรับฝึกปฏิบัติและสอบทักษะ
        ผู้ผ่านเกณฑ์ได้รับใบประกาศนียบัตรจาก Jia Training Center
      </p>

      <section className="card" style={{ marginTop: 12, border: '2px solid var(--color-brand)' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 34, fontWeight: 800, color: 'var(--color-brand)' }} data-testid="hybrid-price">฿{baht(C.pricePerPerson)}</span>
          <span className="text-caption">/ คน</span>
        </div>
        <ul className="text-body" style={{ margin: '8px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <li>รวมสิทธิ์เรียนออนไลน์ ผู้สอนและผู้ช่วยวันอบรม การสอบ และใบประกาศนียบัตรดิจิทัล</li>
          <li>อุปกรณ์ฝึกทั้งหมด Jia Training Center จัดหาให้</li>
          <li>ผู้สอน 1 คน ต่อผู้เรียนไม่เกิน {C.maxPerInstructor} คน</li>
        </ul>
        <a href={lineMessageUrl('สนใจหลักสูตรไฮบริด 2 ชม. (CPR & AED + ปฐมพยาบาล) ขอใบเสนอราคา\nจำนวนผู้เรียนประมาณ ___ คน สถานที่ ______')}
          target="_blank" rel="noopener noreferrer" className="btn btn-block" style={{ ...lineBtn, marginTop: 12 }} data-testid="hybrid-line">
          <MessageCircle size={18} /> ขอใบเสนอราคาทาง LINE @jiacpr
        </a>
        <a href={`tel:${C.phone}`} className="btn btn-secondary btn-block" style={{ marginTop: 8 }} data-testid="hybrid-phone">
          <Phone size={18} /> โทร {C.phoneDisplay}
        </a>
      </section>

      <h2 style={h2}>ผู้เรียนจะทำอะไรได้</h2>
      <div className="card" style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {OUTCOMES.map((t) => (
          <div key={t} className="text-body" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <Check size={16} color="var(--color-brand)" style={{ flexShrink: 0, marginTop: 4 }} /> <span>{t}</span>
          </div>
        ))}
      </div>

      <h2 style={h2}>รูปแบบการเรียน</h2>
      <p className="text-body">
        <b>ก่อนวันอบรม:</b> ผู้เรียนล็อกอินด้วย LINE เรียนบทเรียนสั้น ๆ ผ่านมือถือหรือคอมพิวเตอร์ตามเวลาของตนเอง
        แล้วทำแบบทดสอบให้ผ่าน แนะนำให้เรียนจบอย่างน้อย 1 วันก่อนวันอบรม ระบบส่งข้อความเตือนทาง LINE ก่อนวันอบรม 3 วันและ 1 วัน
      </p>
      <h3 style={{ fontSize: 16, fontWeight: 700, margin: '12px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Clock size={16} /> วันอบรมหน้างาน 2 ชั่วโมง
      </h3>
      <Rows rows={SCHEDULE} />

      <h2 style={h2}>เกณฑ์ผ่านและใบประกาศนียบัตร</h2>
      <p className="text-body">ผู้เรียนต้องผ่านครบ 3 ข้อจึงได้รับใบประกาศนียบัตร</p>
      <Rows rows={CRITERIA} />
      <p className="text-caption" style={{ marginTop: 6, display: 'flex', gap: 6 }}>
        <Award size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        ใบประกาศนียบัตรออกเป็นไฟล์ดิจิทัลหลังผ่านครบทั้ง 3 ข้อ ผู้ที่ยังไม่ผ่านจะได้รับแจ้งว่าต้องเตรียมเพิ่มในส่วนใด
      </p>

      <h2 style={h2}>ขนาดชั้นเรียนและผู้สอน</h2>
      <Rows rows={CLASS_SIZE.map(([n, t]) => [n, t === 'แยกเป็นหลายรอบ' ? t : `ผู้สอน ${t} คน`])} />

      <h2 style={h2}>เงื่อนไข</h2>
      <Rows rows={TERMS} />

      <h2 style={h2}>เตรียมอะไรในวันอบรม</h2>
      <ul className="text-body" style={{ margin: '4px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>แต่งกายสบาย คล่องตัว เพราะต้องคุกเข่ากดหน้าอกบนพื้น</li>
        <li>เปิดหน้า QR ประจำตัวผู้เรียนไว้บนมือถือให้พร้อมสแกนเช็กชื่อ</li>
        <li>มาถึงก่อนเวลาเริ่ม 10 นาที เพราะตาราง 2 ชั่วโมงไม่มีเวลาเผื่อสำหรับผู้มาสาย</li>
        <li>สถานที่: ห้องโล่งพอให้ผู้เรียนนอนและคุกเข่าฝึกบนพื้นได้ คนละประมาณ 2 ตารางเมตร มีปลั๊กไฟและสัญญาณอินเทอร์เน็ต</li>
      </ul>
    </div>
  )
}
