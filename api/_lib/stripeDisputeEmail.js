// Stripe has not credited a PromptPay payment whose slip matches our QR: email Stripe the evidence and ask for the money, copying the
// Bank of Thailand and ourselves. Once per slip. Same text as jiacpr-arch/morroo lib/billing/stripe-dispute-email.ts (keep them alike).
// Nobody has checked the slip with the bank, and the email says so. The buyer's account and phone are left out.
const SITE = 'firstaid.morroo.com'
const DEFAULT_FROM = 'JIA <noreply@morroo.com>' // morroo.com is the domain already verified in Resend for the MorRoo emails
const MERCHANT_EMAIL = 'jiacpr@gmail.com' // Stripe replies here, and it is copied on every email
export const STRIPE_TO = ['support-reply@stripe.com', 'complaints@stripe.com']
export const DISPUTE_CC = ['fcc@bot.or.th', MERCHANT_EMAIL] // Bank of Thailand, Financial Consumer Protection Center
const STRIPE_ACCOUNT = 'acct_1Mg3IKIc4kSsV3DK'

/** p: { claimId, paymentIntentId, amount (baht), slipReference, reportedAt, accessGranted } */
export function disputeEmail(p) {
  const amount = Number(p.amount ?? 0).toFixed(2)
  const reported = (locale) =>
    new Date(p.reportedAt).toLocaleString(locale, { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' })
  return {
    subject: `PromptPay payment not credited to merchant Jia1669: ${p.paymentIntentId} / ขอให้ตรวจสอบเงินพร้อมเพย์ที่ร้านค้าไม่ได้รับ`,
    text: [
      'Dear Stripe Support and Stripe Complaints Team,',
      'Cc: Financial Consumer Protection Center, Bank of Thailand',
      '',
      '(สรุปภาษาไทยสำหรับ ศคง. ธนาคารแห่งประเทศไทย อยู่ท้ายอีเมล)',
      '',
      'A customer reports paying our PromptPay QR code and sent the attached bank slip, but Stripe has not marked the payment as succeeded or credited us.',
      '',
      `- Merchant: Jia1669 (${SITE}), account ${STRIPE_ACCOUNT}`,
      `- PaymentIntent: ${p.paymentIntentId}`,
      `- Amount: THB ${amount}`,
      `- Reference on slip: ${p.slipReference}. It matches the reference in the QR code Stripe issued for this PaymentIntent.`,
      `- Reported by customer: ${reported('en-GB')} (Bangkok, UTC+7)`,
      '',
      'We matched the reference number ourselves. We have not verified the slip with the bank.',
      ...(p.accessGranted ? ['The customer already has what they bought, so we are the party that has not been paid.'] : []),
      '',
      'Please:',
      '1. Trace this payment and tell us where the money is now: with Stripe, with your Thai banking partner, in the PromptPay system, or on its way back to the customer.',
      p.accessGranted
        ? '2. Credit the money to our Stripe balance instead of refunding the customer. If you cannot, tell us in writing which rule prevents it.'
        : '2. Do not refund the customer before contacting us.',
      '3. Tell us why the payment was not confirmed, and raise it with your Thai banking partner and National ITMX, the PromptPay operator, if the cause is on their side.',
      '',
      'สรุปสำหรับ ศคง. ธนาคารแห่งประเทศไทย',
      '',
      `ลูกค้าแจ้งว่าโอนเงินผ่าน QR พร้อมเพย์ของร้านค้า ซึ่งรับเงินผ่าน Stripe จำนวน ${amount} บาท และส่งสลิปตามไฟล์แนบ เลขอ้างอิง ${p.slipReference} ตรงกับ QR ที่ออกให้ แต่ Stripe ยังไม่ยืนยันยอดและร้านค้ายังไม่ได้รับเงิน (ลูกค้าแจ้งเมื่อ ${reported('th-TH')})`,
      'ร้านค้าตรวจเฉพาะเลขอ้างอิง ยังไม่ได้ตรวจสอบสลิปกับธนาคาร',
      ...(p.accessGranted ? ['ลูกค้าได้รับสินค้าจากร้านค้าแล้ว'] : []),
      'จึงขอแจ้งเรื่องไว้ และขอคำแนะนำว่าร้านค้าควรดำเนินการอย่างไรต่อ รวมถึงขอให้ช่วยประสานบริษัท เนชั่นแนล ไอทีเอ็มเอ๊กซ์ จำกัด หากเกี่ยวข้องกับระบบพร้อมเพย์',
      '',
      'Regards,',
      'JIA Team',
      'Merchant: Jia1669',
    ].join('\n'),
  }
}

/** Never throws: false means a person has to write to Stripe. slip: { extension (no dot), base64 } */
export async function emailStripeDispute(payment, slip, { fetcher = fetch, env = process.env } = {}) {
  const key = env.RESEND_API_KEY
  if (!key) { console.error('Stripe dispute email not configured'); return false }
  try {
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `stripe-dispute-${payment.claimId}`, // a repeated run must not write to the regulator twice
      },
      body: JSON.stringify({
        from: env.STRIPE_DISPUTE_EMAIL_FROM || DEFAULT_FROM, to: STRIPE_TO, cc: DISPUTE_CC, reply_to: MERCHANT_EMAIL,
        ...disputeEmail(payment),
        attachments: [{ filename: `bank-slip-${payment.slipReference}.${slip.extension}`, content: slip.base64 }],
      }),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) console.error('Stripe dispute email refused', res.status)
    return res.ok
  } catch {
    console.error('Stripe dispute email failed')
    return false
  }
}
