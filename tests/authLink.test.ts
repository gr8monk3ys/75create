import { describe, it, expect } from 'bun:test'
import { authLinkError } from '@/lib/authLink'

const at = (rest: string) => authLinkError(`https://75create.test/dashboard${rest}`)

describe('authLinkError', () => {
  it('explains an expired or already used magic link', () => {
    expect(
      at('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'),
    ).toMatch(/expired or was already used/)
  })

  it('explains a cancelled Google sign-in, wherever the error is carried', () => {
    expect(at('?error=access_denied&error_description=x')).toMatch(/cancelled/)
    expect(at('#error=access_denied')).toMatch(/cancelled/)
  })

  it('never repeats the text a link carries: anyone can write a link', () => {
    const message = at('#error=server_error&error_description=Call+this+number')
    expect(message).toMatch(/Try again/)
    expect(message).not.toContain('Call')
  })

  it('is silent on an ordinary visit, a working link and a share link', () => {
    expect(at('')).toBeNull()
    expect(at('#access_token=abc&refresh_token=def')).toBeNull()
    expect(at('#eyJtZWRpdW0iOiJtaXhlZCJ9')).toBeNull()
  })
})
