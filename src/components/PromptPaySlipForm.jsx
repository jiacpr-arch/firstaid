import { useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { sendPaymentSlip } from '../utils/checkout'
import { readSlipImage } from '../utils/slipImage'

const ERRORS = {
  buyer_required: 'กรอกเบอร์โทรที่ใช้ตอนซื้อ เช่น 0812345678',
  bad_reference: 'เลขในสลิปไม่ถูกต้อง ตรวจดูอีกครั้ง',
  bad_image: 'ใช้รูปสลิป JPG, PNG หรือ WEBP ขนาดไม่เกิน 3 MB',
  rate_limited: 'ส่งบ่อยเกินไป รอสักครู่แล้วลองใหม่ หรือทัก LINE @jiacpr',
  network: 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
}
const FAILED = 'ส่งสลิปไม่สำเร็จ ลองใหม่อีกครั้ง หรือทัก LINE @jiacpr ไม่ต้องโอนซ้ำ'
const DONE = {
  opened: 'ได้รับสลิปแล้ว ปลดล็อกที่ซื้อให้ครบแล้ว เริ่มเรียนได้เลย ไม่ต้องโอนซ้ำ',
  review: 'ได้รับสลิปแล้ว ทีมงานกำลังตรวจให้ ไม่ต้องโอนซ้ำ · สอบถาม LINE @jiacpr',
}

// โอนพร้อมเพย์แล้วแต่ยังไม่ปลดล็อก — ส่งสลิป เลขตรงกับ QR ของตัวเอง = เปิดทันที (api/checkout/slip.js)
// guest = ยังไม่ล็อกอิน (ต้องกรอกเบอร์ที่ใช้ตอนซื้อ) · onStatus('login') = หน้า /buy ผูกกับบัญชีต่อเอง
export default function PromptPaySlipForm({ guest = false, onStatus }) {
  const [reference, setReference] = useState('')
  const [phone, setPhone] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (!file) { setError('แนบรูปสลิปก่อนส่ง'); return }
    setBusy(true)
    setError('')
    let image
    try { image = await readSlipImage(file) } catch { setError(ERRORS.bad_image); setBusy(false); return }
    const out = await sendPaymentSlip({ reference, image, phone: phone.trim() || undefined })
    setBusy(false)
    if (out.error) { setError(ERRORS[out.error] || FAILED); return }
    setDone(DONE[out.status] || '')
    onStatus?.(out.status)
  }

  if (done) {
    return (
      <div className="callout callout-info" style={{ marginTop: 14, textAlign: 'left' }} role="status" data-testid="slip-done">
        <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom' }} /> {done}
      </div>
    )
  }

  return (
    <details className="card" style={{ marginTop: 14, textAlign: 'left' }} data-testid="slip-form">
      <summary className="text-body-strong" style={{ cursor: 'pointer' }}>โอนพร้อมเพย์แล้ว แต่ยังไม่ปลดล็อก? ส่งสลิปที่นี่</summary>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        <input className="input" type="tel" inputMode="tel" autoComplete="tel" maxLength={16} required={guest}
          placeholder={guest ? 'เบอร์โทรที่ใช้ตอนซื้อ' : 'เบอร์โทรที่ใช้ตอนซื้อ (ถ้าซื้อก่อนเข้าสู่ระบบ)'} aria-label="เบอร์โทรที่ใช้ตอนซื้อ"
          value={phone} onChange={(e) => setPhone(e.target.value)} />
        <input className="input" type="text" required maxLength={60} placeholder="เลขที่อินวอยซ์ในสลิป" aria-label="เลขที่อินวอยซ์ในสลิป"
          value={reference} onChange={(e) => setReference(e.target.value)} />
        <div className="text-caption">
          มักเป็นตัวเลข 11 หลัก บางธนาคารเขียนว่า “รหัสอ้างอิง 1” หรือ “Ref. 1” ไม่ใช่รหัสของธนาคารที่อยู่บนสุดของสลิป
        </div>
        <input type="file" required accept="image/jpeg,image/png,image/webp" aria-label="รูปสลิป" style={{ maxWidth: '100%' }}
          onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {error && <div className="callout callout-warning" role="alert">{error}</div>}
        <button type="submit" disabled={busy} className="btn btn-primary btn-block">
          {busy ? <><Loader2 size={16} className="spin" /> กำลังตรวจสลิป…</> : 'ส่งสลิป'}
        </button>
      </form>
    </details>
  )
}
