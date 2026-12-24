// คนที่มาจากคลิป LINE @jia1669 (owner, 24 ธ.ค. 2569): ท้ายเกมชวนคุยกับเซลล์ทาง LINE ส่วนตัว
// ผู้เล่นทางอื่นเห็นปุ่มเดิม — จำเฉพาะในแท็บนี้ (sessionStorage)
export const CLIP_CAMPAIGN = 'jia1669_clips';
export const CLIP_SALES_LINE = 'https://line.me/ti/p/j49G_AG579';
const KEY = 'clip_visitor';

export function clipFromQuery(search) {
  const p = new URLSearchParams(search);
  if (p.get('utm_campaign') !== CLIP_CAMPAIGN) return null;
  return (p.get('utm_content') || '').replace(/[^\w-]/g, '').slice(0, 40) || 'unknown';
}

export function rememberClip(search, store) {
  const clip = clipFromQuery(search);
  if (clip) store.setItem(KEY, clip);
  else if (new URLSearchParams(search).has('utm_campaign')) store.removeItem(KEY);
  return store.getItem(KEY);
}

// อ่านตอนโหลดโมดูล — ก่อนที่แอปจะลบ query ออกจาก URL
function readClip() {
  if (typeof window === 'undefined') return null;
  try { return rememberClip(window.location.search, window.sessionStorage); }
  catch { return clipFromQuery(window.location.search); }
}
export const visitorClip = readClip();
