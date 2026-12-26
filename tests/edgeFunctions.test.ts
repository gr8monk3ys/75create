import { describe, it, expect, beforeAll, beforeEach, mock } from 'bun:test'

// The Edge Functions run on Deno. Their only Deno APIs are env and serve, so
// both are stubbed here and each function's real handler is called directly.

type Handler = (req: Request) => Promise<Response>

const env: Record<string, string | undefined> = {}
const handlers: Record<string, Handler> = {}
let loading = ''
let removed: string[] = []
let deletedUsers: string[] = []
let files: string[] = []

const client = {
  auth: {
    getUser: () => Promise.resolve({ data: { user: { id: 'uid-1' } }, error: null }),
    admin: {
      deleteUser: (id: string) => {
        deletedUsers.push(id)
        return Promise.resolve({ error: null })
      },
    },
  },
  storage: {
    from: () => ({
      list: (_folder: string, opts: { limit?: number; offset?: number } = {}) => {
        const from = opts.offset ?? 0
        const page = files.slice(from, from + Math.min(opts.limit ?? 100, 1000))
        return Promise.resolve({ data: page.map((name) => ({ name })), error: null })
      },
      remove: (paths: string[]) => {
        removed.push(...paths)
        return Promise.resolve({ error: null })
      },
    }),
  },
}

beforeAll(async () => {
  await mock.module('npm:@supabase/supabase-js@2', () => ({ createClient: () => client }))
  Object.assign(globalThis, {
    Deno: {
      env: { get: (name: string) => env[name] },
      serve: (handler: Handler) => {
        handlers[loading] = handler
      },
    },
  })
  for (const name of ['delete-account', 'send-reminders', 'send-push']) {
    loading = name
    await import(`../supabase/functions/${name}/index.ts`)
  }
})

beforeEach(() => {
  for (const k of Object.keys(env)) delete env[k]
  removed = []
  deletedUsers = []
  files = []
})

const call = (name: string, init: RequestInit) => handlers[name]!(new Request('https://fn.test/', init))

describe('delete-account', () => {
  it('lets the browser send the headers supabase-js puts on every call', async () => {
    // Any header missing here fails the preflight, and the account survives.
    const res = await call('delete-account', { method: 'OPTIONS' })
    const allowed = (res.headers.get('Access-Control-Allow-Headers') ?? '').split(',').map((h) => h.trim())
    expect(allowed).toEqual(expect.arrayContaining(['authorization', 'apikey', 'x-client-info', 'content-type']))
  })

  it('deletes the caller and every one of their files', async () => {
    files = Array.from({ length: 230 }, (_, i) => `img-${i}`)
    const res = await call('delete-account', { method: 'POST', headers: { Authorization: 'Bearer t' } })
    expect(res.status).toBe(200)
    expect(deletedUsers).toEqual(['uid-1'])
    expect(removed).toHaveLength(230)
  })

  it('refuses a call with no session', async () => {
    expect((await call('delete-account', { method: 'POST' })).status).toBe(401)
    expect(deletedUsers).toEqual([])
  })
})

describe('reminder senders', () => {
  it('say which secret is missing instead of failing one user at a time', async () => {
    env.REMINDER_SECRET = 's'
    env.RESEND_API_KEY = 'k'
    const res = await call('send-reminders', { method: 'POST', headers: { 'x-reminder-secret': 's' } })
    expect(res.status).toBe(500)
    expect(await res.text()).toContain('REMINDER_FROM')
  })

  it('turn away a caller without the shared secret', async () => {
    env.REMINDER_SECRET = 's'
    env.PUSH_SECRET = 's'
    expect((await call('send-reminders', { method: 'POST' })).status).toBe(403)
    expect((await call('send-push', { method: 'POST' })).status).toBe(403)
  })

  it('can be called by a scheduler: the shared secret is the check, not a user token', async () => {
    const config = Bun.TOML.parse(await Bun.file(`${import.meta.dir}/../supabase/config.toml`).text())
    expect(config).toMatchObject({
      functions: {
        'delete-account': { verify_jwt: true },
        'send-reminders': { verify_jwt: false },
        'send-push': { verify_jwt: false },
      },
    })
  })
})
