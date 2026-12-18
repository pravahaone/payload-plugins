import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getHouseDay } from '../../src/server/stay-check-in'

/**
 * The house desk's `?day=` gives no error for an impossible date, and
 * builds no lists for a day the calendar does not have: it shows today, as
 * for a malformed one.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
let houseId: number | string
let admin: { id: number | string }

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [
          {
            type: 'text',
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text,
            version: 1,
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
})

beforeAll(async () => {
  payload = await getPayload({ config })
  const waiver = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: 'published',
      body: paragraph('Stay terms.'),
      effectiveDate: new Date().toISOString(),
      slug: `house-day-terms-${stamp}`,
      title: `House-day terms ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  const stayType = await payload.create({
    collection: 'stay-types',
    data: {
      active: true,
      duration: 60,
      name: `House-day ${stamp}`,
      waiver: waiver.id,
    } as never,
    overrideAccess: true,
  })
  const house = await payload.create({
    collection: 'locations',
    data: {
      name: `House-day house ${stamp}`,
      slug: `house-day-house-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  houseId = house.id
  await payload.create({
    collection: 'stay-rooms',
    data: {
      active: true,
      location: houseId,
      name: `House-day room ${stamp}`,
      services: [stayType.id],
    } as never,
    overrideAccess: true,
  })
  admin = (await payload.create({
    collection: 'users',
    data: {
      email: `house-day-${stamp}@example.test`,
      familyName: 'Staff',
      givenName: 'Ada',
      grants: [{ note: 'test', role: 'reservation:administrator' }],
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as never
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the house desk asked for an impossible day', () => {
  it('answers with a real day, and no error', async () => {
    const req = await createPayloadRequest({ payload, user: admin as never })
    // Precondition: a good day works.
    const good = await getHouseDay({ day: '2027-03-05', houseId, req })
    expect(good.day).toBe('2027-03-05')

    const outOfRange = await getHouseDay({
      day: '2027-13-45',
      houseId,
      req,
    }).then(
      (answer) => ({ day: answer.day, error: null as null | string }),
      (error: Error) => ({
        day: null,
        error: `${error.name}: ${error.message}`,
      }),
    )
    expect.soft(outOfRange.error, 'error for ?day=2027-13-45').toBeNull()

    const rolledOver = await getHouseDay({ day: '2027-02-30', houseId, req })
    expect
      .soft(
        rolledOver.day,
        'lists built for ?day=2027-02-30, a day that does not exist',
      )
      .not.toBe('2027-02-30')
  })
})
