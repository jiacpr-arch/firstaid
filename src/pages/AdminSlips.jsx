import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { adminFetch } from '../utils/adminFetch'
import { COURSE_BUNDLE_CHAPTER } from '../config/pricing'

const fmtDate = (iso) => new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })

const REASONS = {
  another_waiting: 'เลขตรง แต่ลูกค้ามีสลิปอื่นที่ยังไม่ยืนยันอยู่',
  reference_used: 'เลขนี้หรือรายการนี้ใช้เปิดสิทธิ์ไปแล้ว',
  rejected_before: 'รายการนี้เคยถูกเอาสิทธิ์คืน',
  open_failed: 'เลขตรง แต่ระบบเปิดสิทธิ์ไม่สำเร็จ',
}

const itemText = (i) => (!i ? 'ไม่พบรายการซื้อที่ตรงกัน' : i.chapter === COURSE_BUNDLE_CHAPTER ? 'ทั้งคอร์ส' : `หมวด ${i.chapter}`)

async function call(opts) {
  const res = await adminFetch('/api/checkout/slips', opts)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

function Row({ s, onDone }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const ready = !busy && note.trim().length >= 5

  const act = async (decision) => {
    if (decision === 'reject' && !window.confirm(s.opened ? 'สลิปไม่จริง และเอาสิทธิ์ที่สลิปนี้เปิดคืน?' : 'บันทึกว่าสลิปนี้ไม่จริง?')) return
    setBusy(true)
    setMsg('')
    try {
      const out = await call({ method: 'POST', body: JSON.stringify({ id: s.id, decision, note }) })
      if (out.paid) window.alert('ยอดเงินของรายการนี้เข้าแล้ว จึงไม่ได้เอาสิทธิ์คืน')
      onDone()
    } catch (e) {
      setMsg(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="card" data-testid="slip-row">
      <div style={{ display: 'flex', gap: 12 }}>
        {s.imageUrl ? (
          <a href={s.imageUrl} target="_blank" rel="noopener noreferrer" style={{ flexShrink: 0 }}>
            <img src={s.imageUrl} alt="รูปสลิป" style={{ width: 96, height: 128, objectFit: 'cover', border: '1px solid var(--color-border)' }} />
          </a>
        ) : <div className="text-caption">เปิดรูปไม่ได้</div>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="text-body-strong">{s.name || '(ไม่ระบุชื่อ)'} · {s.phone || '-'}</div>
          <span className={`badge ${s.status === 'waiting' ? 'badge-success' : 'badge-warning'}`} style={{ whiteSpace: 'normal' }}>
            {s.status === 'waiting' ? (s.opened ? 'เลขตรง เปิดสิทธิ์แล้ว รอยอดยืนยัน' : 'เลขตรง รอลูกค้าล็อกอิน หรือมีสิทธิ์นี้อยู่แล้ว')
              : REASONS[s.reason] || 'เลขไม่ตรง ยังไม่เปิดสิทธิ์'}
          </span>
          <div className="text-caption">{itemText(s.item)}{s.amountThb ? ` · ฿${s.amountThb}` : ''}</div>
          <div className="text-caption">เลขในสลิป {s.reference} · ส่งเมื่อ {fmtDate(s.createdAt)}</div>
          {s.paymentIntent && <div className="text-caption" style={{ wordBreak: 'break-all' }}>{s.paymentIntent}</div>}
          {s.emailedAt && <div className="text-caption">ส่งอีเมลถึง Stripe แล้ว {fmtDate(s.emailedAt)}</div>}
          {s.emailFailed && <div className="text-caption" style={{ color: 'var(--color-danger, #B91C1C)' }}>ส่งอีเมลถึง Stripe ไม่สำเร็จ ต้องส่งเอง</div>}
        </div>
      </div>
      <input className="input" style={{ marginTop: 10 }} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500}
        placeholder="เหตุผล (อย่างน้อย 5 ตัวอักษร)" aria-label="เหตุผล" />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={!ready} onClick={() => act('close')}>
          ปิดเรื่อง{s.opened ? ' (สิทธิ์คงอยู่)' : ''}
        </button>
        <button type="button" className="btn btn-secondary" style={{ flex: 1 }} disabled={!ready} onClick={() => act('reject')}>
          สลิปไม่จริง{s.opened ? ' เอาสิทธิ์คืน' : ''}
        </button>
      </div>
      {msg && <div className="callout callout-warning" style={{ marginTop: 8 }} role="alert">{msg}</div>}
    </div>
  )
}

// สลิปพร้อมเพย์ที่ยังไม่จบ (/admin/slips) — ระบบตรวจแค่เลขอ้างอิง ทีมงานต้องดูรูปเอง
export default function AdminSlips() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    call()
      .then((d) => { if (!cancelled) { setRows(d.slips || []); setError('') } })
      .catch((e) => { if (!cancelled) { setRows([]); setError(e.message) } })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [reloadKey])

  const refresh = () => { setLoading(true); setReloadKey((k) => k + 1) }

  return (
    <div className="page-container">
      <Link to="/admin" className="btn btn-ghost" style={{ marginTop: 8 }}><ArrowLeft size={16} /> กลับ</Link>
      <div style={{ display: 'flex', alignItems: 'center', margin: '8px 0' }}>
        <h1 className="text-title" style={{ flex: 1, margin: 0 }}>สลิปพร้อมเพย์</h1>
        <button type="button" className="btn btn-secondary" disabled={loading} onClick={refresh}><RefreshCw size={14} /> รีเฟรช</button>
      </div>
      <div className="text-caption" style={{ marginBottom: 12 }}>
        ดูรูปสลิปทุกใบ: ระบบตรวจแค่เลขอ้างอิง ไม่ได้ตรวจว่าเงินเข้าจริง เมื่อยอดเข้า Stripe รายการจะปิดเองภายใน 15 นาที
      </div>
      {error && <div className="callout callout-warning" role="alert">โหลดไม่สำเร็จ: {error}</div>}
      {loading && <div className="text-caption" style={{ textAlign: 'center', padding: 12 }}>กำลังโหลด…</div>}
      {!loading && !error && !rows.length && <div className="text-caption" style={{ textAlign: 'center', padding: 12 }}>ไม่มีสลิปค้าง</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map((s) => <Row key={s.id} s={s} onDone={refresh} />)}
      </div>
    </div>
  )
}
