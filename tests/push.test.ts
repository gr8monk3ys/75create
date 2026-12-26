import { afterEach, beforeEach, describe, it, expect } from 'bun:test'
import { reminderChannelNote, showNotification } from '@/lib/push'

describe('reminderChannelNote', () => {
  const plain = { push: 'unsubscribed', canNotify: true, email: false } as const

  it('promises an email only when this build sends them', () => {
    expect(reminderChannelNote(plain)).not.toMatch(/email/i)
    expect(reminderChannelNote({ ...plain, email: true })).toMatch(/email/i)
  })

  it('says when this browser cannot show a notification at all', () => {
    // iPhone Safari in a tab has no Notification: "while the app is open" is false there.
    expect(reminderChannelNote({ push: 'unsupported', canNotify: false, email: false })).toMatch(/Home Screen/)
    expect(reminderChannelNote({ push: 'unsupported', canNotify: false, email: true })).toMatch(/email/i)
  })

  it('names push and a refusal for what they are', () => {
    expect(reminderChannelNote({ ...plain, push: 'subscribed' })).toMatch(/app closed/)
    expect(reminderChannelNote({ ...plain, push: 'denied' })).toMatch(/blocked/)
  })
})

describe('showNotification', () => {
  const shown: string[] = []
  const define = (registration: unknown) => {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: () => Promise.resolve(registration) },
    })
  }
  beforeEach(() => {
    shown.length = 0
    Object.assign(globalThis, {
      // Android Chrome and installed iOS apps have Notification, but only a
      // service worker may show one: the constructor throws.
      Notification: class {
        constructor() {
          throw new TypeError('Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.')
        }
      },
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    Reflect.deleteProperty(globalThis, 'Notification')
  })

  it('goes through the service worker, the only way that works on a phone', async () => {
    define({ active: {}, showNotification: (title: string) => Promise.resolve(void shown.push(title)) })
    await showNotification('75 Create', {})
    expect(shown).toEqual(['75 Create'])
  })

  it('never throws at the page: a missed reminder must not take the app down', async () => {
    define(undefined)
    await showNotification('75 Create', {})
    expect(shown).toEqual([])
  })
})
