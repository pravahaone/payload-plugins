import { describe, expect, it } from 'vitest'

import { TICKET_LINK_PARAM, buildTicketLinkPath } from '../src/lib'
import {
  computeTicketCode,
  computeTicketLinkKey,
  verifyTicketLinkKey,
} from '../src/server/ticket-code'

const secret = 'a-payload-secret'
const code = computeTicketCode(secret, '01a0fcf4-9949-725c-82b6-4068d88ace43')
const other = computeTicketCode(secret, '01a0fcf4-9949-725c-82b6-4068d88ace44')

describe('the key a ticket link carries', () => {
  it('opens that one ticket, under this secret only', () => {
    const key = computeTicketLinkKey(secret, code)
    expect(key).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(verifyTicketLinkKey(secret, code, key)).toBe(true)
    expect(verifyTicketLinkKey(secret, other, key)).toBe(false)
    expect(verifyTicketLinkKey('another-secret', code, key)).toBe(false)
  })

  it('is refused when it is short, long or not base64url', () => {
    const key = computeTicketLinkKey(secret, code)
    expect(verifyTicketLinkKey(secret, code, key.slice(0, 10))).toBe(false)
    expect(verifyTicketLinkKey(secret, code, `${key}AA`)).toBe(false)
    expect(verifyTicketLinkKey(secret, code, '')).toBe(false)
  })

  it('is taken in the one spelling the server writes', () => {
    // 22 characters carry 132 bits for 128: the last one's low four bits
    // are spare, so a neighbor decodes to the same bytes.
    const key = computeTicketLinkKey(secret, code)
    const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
    const last = alphabet.indexOf(key.at(-1) ?? '')
    const twin = `${key.slice(0, -1)}${alphabet[last ^ 1]}`
    expect(Buffer.from(twin, 'base64url')).toEqual(
      Buffer.from(key, 'base64url'),
    )
    expect(verifyTicketLinkKey(secret, code, twin)).toBe(false)
  })

  it('is not the ticket code’s own tag', () => {
    expect(code).not.toContain(computeTicketLinkKey(secret, code))
  })

  it('rides on the ticket’s path as one query parameter', () => {
    const key = computeTicketLinkKey(secret, code)
    expect(buildTicketLinkPath('hi', code, key)).toBe(
      `/hi/events/check-in/${code}?${TICKET_LINK_PARAM}=${key}`,
    )
  })
})
