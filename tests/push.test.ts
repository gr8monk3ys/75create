import { describe, it, expect } from 'bun:test'
import { reminderChannelNote } from '@/lib/push'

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
