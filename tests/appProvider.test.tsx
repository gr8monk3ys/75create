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
      </AppProvider>,
    ),
  )
  await wait()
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
