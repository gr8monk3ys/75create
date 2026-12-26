/** @type {import('next').NextConfig} */

// Everything the app talks to, so the CSP can be closed down to exactly that.
// Supabase is optional: when its URL isn't configured, the connect-src stays
// same-origin only.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

// A backend setting that can't take effect stops the build. Otherwise a typo
// in the hosting settings quietly ships the local-only app.
if (Boolean(supabaseUrl) !== Boolean(supabaseKey)) {
  const missing = supabaseUrl ? 'NEXT_PUBLIC_SUPABASE_ANON_KEY' : 'NEXT_PUBLIC_SUPABASE_URL'
  throw new Error(`${missing} is missing. Set both Supabase settings, or neither (see docs/go-live.md).`)
}
for (const name of ['NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'NEXT_PUBLIC_EMAIL_REMINDERS']) {
  if (process.env[name] && !supabaseUrl) {
    throw new Error(`${name} needs the Supabase settings to do anything (see docs/go-live.md).`)
  }
}

const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : null
const supabaseWs = supabaseOrigin ? supabaseOrigin.replace(/^https/, 'wss') : null
const errorEndpoint = process.env.NEXT_PUBLIC_ERROR_ENDPOINT

const connectSrc = ["'self'", supabaseOrigin, supabaseWs, errorEndpoint].filter(Boolean)

// script-src carries 'unsafe-inline' because every route here is statically
// prerendered: a nonce would require per-request rendering through middleware,
// which would cost the static export and the offline shell that depends on it.
// Fonts are self-hosted by next/font, so no external font or style host is
// needed, and the app makes no third-party requests at all.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "manifest-src 'self'",
  "worker-src 'self'",
  `connect-src ${connectSrc.join(' ')}`,
  'upgrade-insecure-requests',
].join('; ')

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    // The app needs none of these; deny them rather than leave them ambient.
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
]

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // The worker must never be served stale, or a deploy can't roll out.
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, must-revalidate' }],
      },
    ]
  },
}

export default nextConfig
