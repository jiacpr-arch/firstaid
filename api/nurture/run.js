// Daily LINE cron (vercel.json, 10:00 Bangkok), gated by CRON_SECRET. Three independent jobs, one failing never stops
// the others: class reminders, the report of stalled learners to the Hub, and the after-lesson messages.
// Everything is sent by the Hub from @jiatrainer (api/_lib/hubLine.js) to learners who linked LINE and have not
// opted out (line_identities.nurture_opted_out) or unfriended the OA.
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js'
import { runScheduledClassReminders } from '../_lib/classReminder.js'
import { reportStalledLearners } from '../_lib/learningReminder.js'
import { runNurture } from '../_lib/nurture.js'

export const config = { maxDuration: 60 }

async function attempt(name, job) {
  try {
    return await job()
  } catch (err) {
    console.error(`${name} failed`, err)
    return { error: err.message || String(err) }
  }
}

export default async function handler(req, res) {
  const { CRON_SECRET } = process.env
  // Fail closed: without the shared secret this endpoint could be triggered by
  // anyone to fire a mass LINE push (spam + API cost), so refuse to run.
  if (!CRON_SECRET) {
    return res.status(500).json({ ok: false, error: 'CRON_SECRET not configured' })
  }
  if (req.headers.authorization !== `Bearer ${CRON_SECRET}`) {
    return res.status(401).json({ ok: false, error: 'unauthorized' })
  }

  const admin = getSupabaseAdmin()
  if (!admin) return res.status(200).json({ ok: true, skipped: true, reason: 'supabase not configured' })

  const classReminders = await attempt('class reminders', () => runScheduledClassReminders(admin))
  const learningReminders = await attempt('learning reminders', () => reportStalledLearners(admin))
  const nurture = await attempt('nurture', () => runNurture(admin))
  return res.status(200).json({ ok: true, classReminders, learningReminders, nurture })
}
