import { describe, it, expect } from 'bun:test'

/** Load next.config.mjs as a build would, with only these settings. */
function load(env: Record<string, string>) {
  const run = Bun.spawnSync({
    cmd: [
      process.execPath,
      '-e',
      "const c = (await import('./next.config.mjs')).default; const [all] = await c.headers(); console.log(all.headers[0].value)",
    ],
    cwd: `${import.meta.dir}/..`,
    env: { PATH: process.env.PATH ?? '', ...env },
  })
  return { ok: run.exitCode === 0, out: run.stdout.toString(), err: run.stderr.toString() }
}

const SUPABASE = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://ref.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
}

describe('build settings', () => {
  it('builds with none, and with the example file\'s empty ones', () => {
    expect(load({}).out).toContain("connect-src 'self';")
    expect(load({ NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '' }).ok).toBe(true)
  })

  it('lets the app reach its Supabase project and nothing else', () => {
    expect(load(SUPABASE).out).toContain("connect-src 'self' https://ref.supabase.co wss://ref.supabase.co;")
  })

  it('stops a half-configured backend, which would silently ship local-only', () => {
    const half = load({ NEXT_PUBLIC_SUPABASE_URL: 'https://ref.supabase.co' })
    expect(half.ok).toBe(false)
    expect(half.err).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  })

  it('stops reminder settings that need the backend and would do nothing', () => {
    for (const name of ['NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'NEXT_PUBLIC_EMAIL_REMINDERS']) {
      const alone = load({ [name]: '1' })
      expect(alone.ok).toBe(false)
      expect(alone.err).toContain(name)
      expect(load({ ...SUPABASE, [name]: '1' }).ok).toBe(true)
    }
  })
})
