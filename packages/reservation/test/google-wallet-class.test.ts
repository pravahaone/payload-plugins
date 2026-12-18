import { decodeJwt } from 'jose'
import { describe, expect, it } from 'vitest'

import { getReservationEmailMessages } from '../src/email/messages'
import {
  buildGoogleSaveUrl,
  GOOGLE_SAVE_URL,
} from '../src/server/wallet/google'
import type { TicketPass } from '../src/server/wallet/ticket-pass'
import { createTestWalletOptions } from '../src/testing'

/**
 * In an `any-sessions` event there is one Google Wallet class per event and
 * language, shared by every guest's pass. The class carries nothing of one
 * guest, so two guests who hold different sessions get the same class, with
 * the event's dates; each guest's own times are on their ticket object.
 */

const morning = {
  end: '2027-10-04T02:30:00.000Z',
  label: 'Day 1',
  place: null,
  start: '2027-10-04T00:30:00.000Z',
  text: 'Monday, October 4, 2027 at 6:00 AM',
}
const nextWeek = {
  end: '2027-10-11T02:30:00.000Z',
  label: 'Day 2',
  place: null,
  start: '2027-10-11T00:30:00.000Z',
  text: 'Monday, October 11, 2027 at 6:00 AM',
}

const passFor = (
  code: string,
  holder: string,
  sessions: TicketPass['sessions'],
): TicketPass => ({
  checkInCode: 'K7Q2MX',
  code,
  colors: { background: '#fbfcfd', foreground: '#1b1d1f', label: '#595b5d' },
  event: {
    end: nextWeek.end,
    id: '42',
    start: morning.start,
    title: 'Morning walk',
  },
  guests: 1,
  holder,
  labels: getReservationEmailMessages('en').labels,
  locale: 'en',
  organization: 'Example Organization',
  scanUrl: `https://example.org/events/check-in/${code}`,
  sessions,
  ticketUrl: `https://example.org/en/events/check-in/${code}?k=a-key`,
  timezone: 'Asia/Kolkata',
  venue: { name: 'The main hall' },
})

const wallet = createTestWalletOptions()

const classOf = async (pass: TicketPass) => {
  const url = await buildGoogleSaveUrl(pass, wallet.google, {
    origin: 'https://example.org',
    secret: 'a-payload-secret',
  })
  const claims = decodeJwt(url.slice(GOOGLE_SAVE_URL.length)) as {
    payload: { eventTicketClasses: Record<string, unknown>[] }
  }
  return claims.payload.eventTicketClasses[0]!
}

describe('the Google Wallet class of an any-sessions event', () => {
  it('is the same for two guests who hold different sessions', async () => {
    const first = await classOf(
      passFor('RSV-AAAA0000AAAA0000-AAAA0000AA', 'Ana', [morning]),
    )
    const second = await classOf(
      passFor('RSV-BBBB1111BBBB1111-BBBB1111BB', 'Ben', [nextWeek]),
    )
    expect(second.id).toBe(first.id)
    expect(second).toEqual(first)
    expect(first.dateTime).toEqual({
      end: '2027-10-11T08:00:00.000+05:30',
      start: '2027-10-04T06:00:00.000+05:30',
    })
  })
})
