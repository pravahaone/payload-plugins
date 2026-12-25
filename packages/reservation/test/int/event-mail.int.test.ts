import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { buildEventMail } from '../../src/build-event-mail'

/**
 * An event staff cancelled is not mailed to subscribers as if it were on. `buildEventMail` is the `toIssue` of events
 * for the digest and the announcement; `null` means "nothing to send".
 */

let payload: Payload
const HOUR = 60 * 60 * 1000

beforeAll(async () => {
  payload = await getPayload({ config })
})
afterAll(async () => {
  await payload.db.destroy?.()
})

const cancelledEvent = () => ({
  cancelled: true,
  endTime: new Date(Date.now() + 50 * HOUR).toISOString(),
  slug: 'retreat',
  startTime: new Date(Date.now() + 48 * HOUR).toISOString(),
  title: 'Weekend retreat',
  venue: null,
})

describe('a cancelled event in subscribers’ mail', () => {
  it('gives no mail for a cancelled event (digest, announcement)', () => {
    const mail = buildEventMail({
      event: cancelledEvent() as never,
      locale: 'en',
      payload,
    })
    expect(
      mail && {
        subject: mail.subject,
        text: JSON.stringify(mail.body).slice(0, 300),
      },
    ).toBeNull()
  })

  it('gives no "you can still register" reminder for a cancelled event', () => {
    const mail = buildEventMail({
      event: cancelledEvent() as never,
      locale: 'en',
      payload,
      reminder: true,
    })
    expect(
      mail && {
        subject: mail.subject,
        text: JSON.stringify(mail.body).slice(0, 300),
      },
    ).toBeNull()
  })
})

describe('the link to register in subscribers’ mail, by the registration dates', () => {
  const linked = (more: object) =>
    JSON.stringify(
      buildEventMail({
        event: {
          ...cancelledEvent(),
          cancelled: false,
          registrationOpen: true,
          ...more,
        } as never,
        locale: 'en',
        payload,
      })?.body,
    ).includes('events/retreat')

  it('is there before the opening time, and gone after the closing time', () => {
    expect(linked({})).toBe(true)
    expect(
      linked({
        registrationOpensAt: new Date(Date.now() + HOUR).toISOString(),
      }),
    ).toBe(true)
    expect(
      linked({
        registrationClosesAt: new Date(Date.now() - HOUR).toISOString(),
      }),
    ).toBe(false)
  })
})
