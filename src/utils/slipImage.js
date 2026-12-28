// รูปสลิป → data URL ที่ server รับ (JPEG/PNG/WEBP ไม่เกิน 3 MB); ใหญ่กว่านั้นย่อเป็น JPEG ก่อน
const MAX_BYTES = 3 * 1024 * 1024

const dataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

export async function readSlipImage(file) {
  if (file.size <= MAX_BYTES && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return dataUrl(file)
  const bitmap = await createImageBitmap(file) // เปิดไม่ได้ = ไม่ใช่รูป → throw
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85)
}
