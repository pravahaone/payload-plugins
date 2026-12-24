import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'

/**
 * The profile and the payment plugin in one app: the auth adapter refuses to
 * delete a user whom another table still requires, and a payment report
 * requires its member.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Makes an account with one payment report. */
const createReported = async () => {
  const { id } = await payload.create({
    collection: 'users',
    data: {
      email: `reported-${crypto.randomUUID()}@example.test`,
      name: 'Reported Payment',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
  const report = await payload.create({
    collection: 'payment-reports',
    data: {
      amount: 1200,
      currency: 'usd',
      member: id,
      method: 'zelle',
      reportedAt: new Date().toISOString(),
      status: 'open',
      target: 'store.orders',
    } as never,
    overrideAccess: true,
  })
  return { id, report: report.id }
}

const count = async (collection: 'payment-reports' | 'users', id: unknown) =>
  (
    await payload.count({
      collection,
      overrideAccess: true,
      where: { id: { equals: id } },
    })
  ).totalDocs

describe('deleting an account with a payment report', () => {
  it('deletes both once the account is erased', async () => {
    const { id, report } = await createReported()
    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id,
      overrideAccess: true,
    })
    await payload.delete({ collection: 'users', id, overrideAccess: true })
    expect(await count('users', id)).toBe(0)
    expect(await count('payment-reports', report)).toBe(0)
  })

  it('keeps both when the delete is refused', async () => {
    const { id, report } = await createReported()
    const staff = await createReported()
    await expect(
      payload.delete({
        collection: 'users',
        id,
        overrideAccess: true,
        user: { collection: 'users', id: staff.id } as never,
      }),
    ).rejects.toMatchObject({ status: 409 })
    expect(await count('users', id)).toBe(1)
    expect(await count('payment-reports', report)).toBe(1)
  })
})
