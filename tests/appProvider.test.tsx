import { fromAny } from '@total-typescript/shoehorn'
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import type { SupabaseClient } from '@supabase/supabase-js'

// The app's shell with a backend configured, against a stand-in for Supabase.

const events: string[] = []
type AuthListener = (event: string, session: unknown) => void
let listener: AuthListener = () => {}
let session: { user: { id: string; email: string } } | null = null

/** Any query: chainable, and resolves to an empty result. */
const query: unknown = new Proxy(() => query, {
  get: (_t, key) =>
    key === 'then' ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null }) : () => query,
})

const client = {
  auth: {
    onAuthStateChange: (cb: AuthListener) => {
      listener = cb
      cb('INITIAL_SESSION', session)
      return { data: { subscription: { unsubscribe: () => {} } } }
    },
    signOut: async (options?: { scope?: string }) => {
      events.push(`signOut started (${options?.scope})`)
      await new Promise((r) => setTimeout(r, 20))
      session = null
      listener('SIGNED_OUT', null)
      events.push('signOut finished')
      return { error: null }
    },
  },
  from: () => query,
}

await mock.module('@/lib/backend', () => ({ supabaseConfigured: true }))
await mock.module('@/lib/supabase', () => ({
  supabase: fromAny<SupabaseClient, typeof client>(client),
  ARTIFACTS_BUCKET: 'artifacts',
}))
const { AppProvider, useApp } = await import('@/components/AppProvider')
const { ReminderScheduler } = await import('@/components/ReminderScheduler')
const { LocalRepository } = await import('@/lib/localRepository')
const { createChallengeSession } = await import('@/lib/challengeSession')
const { DEFAULT_RULES } = await import('@/lib/types')

let app: ReturnType<typeof useApp>
function Probe() {
  const value = useApp()
  useEffect(() => {
    app = value
  }, [value])
  return null
}

const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
const wait = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)))

/** Open the app at a path, as a fresh visit, and let it settle. */
async function visit(path: string): Promise<() => void> {
  window.history.replaceState(null, '', path)
  const root = createRoot(document.createElement('div'))
  await act(async () =>
    root.render(
      <AppProvider>
        <Probe />
        <ReminderScheduler />
      </AppProvider>,
    ),
  )
  // The first visit loads the sync layer from disk, so wait for it, not a time.
  for (let i = 0; i < 100 && (i === 0 || app.loading); i++) await wait()
  return () => act(() => root.unmount())
}

describe('AppProvider with a backend', () => {
  beforeEach(() => {
    env.IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    events.length = 0
    session = null
  })
  afterAll(() => {
    env.IS_REACT_ACT_ENVIRONMENT = false
    window.history.replaceState(null, '', '/')
  })

  it('signs out for real before it says so', async () => {
    // The page leaves with a hard navigation next. A sign-out still in
    // flight then dies with it, and the next visit is signed straight in.
    session = { user: { id: 'uid-1', email: 'a@b.com' } }
    const close = await visit('/settings')
    expect(app.user?.email).toBe('a@b.com')

    await act(async () => {
      await app.signOut()
      events.push('told the page')
    })
    // On this device only: the laptop stays signed in.
    expect(events).toEqual(['signOut started (local)', 'signOut finished', 'told the page'])
    await wait()
    expect(app.user).toBeNull()
    close()
  })

  it('keeps what a failed magic link said, past the redirect to sign in', async () => {
    const close = await visit('/dashboard#error=access_denied&error_code=otp_expired')
    window.history.replaceState(null, '', '/signin')
    await wait()
    expect(app.user).toBeNull()
    expect(app.linkError).toMatch(/expired/)
    close()
  })
})

describe('the in-page reminder', () => {
  let subscription: object | null = null
  let shown: string[] = []

  beforeEach(() => {
    env.IS_REACT_ACT_ENVIRONMENT = true
    localStorage.clear()
    subscription = null
    shown = []
    session = { user: { id: 'uid-1', email: 'a@b.com' } }
    const registration = {
      active: {},
      pushManager: { getSubscription: () => Promise.resolve(subscription) },
      showNotification: (title: string) => Promise.resolve(void shown.push(title)),
    }
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: () => Promise.resolve(registration) },
    })
    Object.assign(globalThis, {
      PushManager: class {},
      // As on Android: permission can be granted, the constructor throws.
      Notification: class {
        static permission = 'granted'
        constructor() {
          throw new TypeError('Illegal constructor')
        }
      },
    })
    // A running challenge, today unmade, and a reminder due since midnight.
    const repo = new LocalRepository()
    repo.saveUser({
      id: 'uid-1',
      email: 'a@b.com',
      tz: 'UTC',
      lateNightBufferHrs: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      reminderTime: null,
    })
    repo.setSignedIn(true)
    createChallengeSession(repo).start({
      medium: 'writing',
      rules: DEFAULT_RULES.map((r) => ({ ...r })),
      missPolicy: 'classic',
      start: 'today',
      whyNote: '',
    })
  })
  afterAll(() => {
    env.IS_REACT_ACT_ENVIRONMENT = false
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Reflect.deleteProperty(globalThis, 'Notification')
    Reflect.deleteProperty(globalThis, 'PushManager')
  })

  it('shows on a phone, once a day', async () => {
    const close = await visit('/dashboard')
    act(() => app.setReminder('00:00'))
    await wait()
    expect(shown).toEqual(['75 Create'])
    close()
    const closeAgain = await visit('/dashboard')
    expect(shown).toEqual(['75 Create'])
    closeAgain()
  })

  it('stays quiet once push is on, even if it was turned on since the app opened', async () => {
    const close = await visit('/dashboard')
    subscription = {}
    act(() => app.setReminder('00:00'))
    await wait()
    expect(shown).toEqual([])
    close()
  })
})
