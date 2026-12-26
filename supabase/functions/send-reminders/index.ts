// Email reminder sender (Supabase Edge Function, Deno runtime).
//
// Schedule it every 15 minutes (Dashboard → Edge Functions → Schedules, or
// pg_cron + pg_net). Each run emails users whose local reminder time falls in
// the just-elapsed 15-minute window — only when a running challenge's today
// isn't made yet, and only users with no working push subscription (push is
// the primary channel; email is the fallback, so nobody is nudged twice).
//
// Secrets:
//   RESEND_API_KEY   required — resend.com API key
//   REMINDER_FROM    required — a sender on a domain verified in Resend
//   REMINDER_SECRET  required — shared secret; callers must send it as
//                    `x-reminder-secret`. Without this the function URL is an
//                    open email-sending endpoint billed to your account.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { reminderDue, secretMatches } from '../_shared/schedule.ts'
import { usersWithTodayOpen } from '../_shared/pending.ts'

const WINDOW_MIN = 15
/** PostgREST caps a response at 1000 rows, so profiles are read in pages. */
const PAGE_SIZE = 500
/** Resend is rate-limited; send in small concurrent batches, not all at once. */
const BATCH_SIZE = 10

interface Profile {
  id: string
  email: string
  tz: string | null
  late_night_buffer_hrs: number | null
  reminder_time: string | null
}

function isDue(profile: Profile, now: Date): boolean {
  return reminderDue(profile.reminder_time, profile.tz, now, WINDOW_MIN)
}

async function sendReminder(
  profile: Profile,
  resendKey: string,
  from: string,
): Promise<boolean> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: profile.email,
      subject: 'Make your mark — 75 Create',
      text:
        'This is your daily 75 Create reminder.\n\n' +
        'Today is still open. Check in, meet your rules and stamp the grid before ' +
        'the day rolls over.\n',
    }),
  })
  return res.ok
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('REMINDER_SECRET')
  if (!secret) {
    return new Response('REMINDER_SECRET is not configured', { status: 500 })
  }
  if (!secretMatches(req.headers.get('x-reminder-secret'), secret)) {
    return new Response('Forbidden', { status: 403 })
  }

  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) {
    return new Response('RESEND_API_KEY is not configured', { status: 500 })
  }
  const from = Deno.env.get('REMINDER_FROM')
  if (!from) {
    return new Response('REMINDER_FROM is not configured', { status: 500 })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  const now = new Date()
  let sent = 0
  let failed = 0
  let scanned = 0

  for (let page = 0; ; page++) {
    const from_ = page * PAGE_SIZE
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, tz, late_night_buffer_hrs, reminder_time')
      .not('reminder_time', 'is', null)
      .order('id', { ascending: true })
      .range(from_, from_ + PAGE_SIZE - 1)

    if (error) return new Response(error.message, { status: 500 })
    const profiles = (data ?? []) as Profile[]
    if (profiles.length === 0) break
    scanned += profiles.length

    const timely = profiles.filter((p) => isDue(p, now))
    let open: Set<string>
    try {
      open = await usersWithTodayOpen(supabase, timely, now)
    } catch (e) {
      return new Response((e as Error).message, { status: 500 })
    }
    const pushed = new Set<string>()
    if (open.size > 0) {
      const subs = await supabase
        .from('push_subscriptions')
        .select('user_id')
        .is('failed_at', null)
        .in('user_id', [...open])
      if (subs.error) return new Response(subs.error.message, { status: 500 })
      for (const row of subs.data ?? []) pushed.add(row.user_id)
    }
    const due = timely.filter((p) => open.has(p.id) && !pushed.has(p.id))
    for (let i = 0; i < due.length; i += BATCH_SIZE) {
      const results = await Promise.all(
        due
          .slice(i, i + BATCH_SIZE)
          .map((p) =>
            sendReminder(p, resendKey, from).catch(() => false),
          ),
      )
      for (const ok of results) ok ? sent++ : failed++
    }

    if (profiles.length < PAGE_SIZE) break
  }

  return new Response(JSON.stringify({ scanned, sent, failed }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
