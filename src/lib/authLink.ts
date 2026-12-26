// What went wrong with a sign-in that came back as a link (a magic link, or
// the return from Google). Supabase puts it in the URL, and the redirect to
// /signin would otherwise drop it without a word.

/** A message for the person, or null when the URL carries no sign-in error. */
export function authLinkError(href: string): string | null {
  const url = new URL(href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const param = (name: string) => hash.get(name) ?? url.searchParams.get(name)
  const code = param('error_code')
  const error = param('error')
  if (!code && !error) return null
  // Only our own words: anyone can write a link with an error_description.
  if (code === 'otp_expired') {
    return 'That sign-in link has expired or was already used. Enter your email for a new one.'
  }
  if (error === 'access_denied') return 'That sign-in was cancelled. Try again when you’re ready.'
  return 'That sign-in didn’t go through. Try again.'
}
