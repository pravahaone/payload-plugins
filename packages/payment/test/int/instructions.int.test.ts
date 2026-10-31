import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { paymentInstructionsEndpoint } from '../../src'

/**
 * The ways to pay outside the processor, in a site that is not
 * Pravaha: worded for whoever asks, refused where a row means nothing,
 * written by those the site's permission names.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the ways to pay outside the processor', () => {
  const ask = async (query: string) => {
    const req = await createPayloadRequest({ payload })
    Object.assign(req, { searchParams: new URLSearchParams(query) })
    const response = (await paymentInstructionsEndpoint.handler(
      req,
    )) as Response
    return (
      (await response.json()) as {
        instructions: { label: string; lines: string[]; method: string }[]
      }
    ).instructions
  }

  it('are fields the platform words for whoever asks, by what each row is offered for', async () => {
    await payload.updateGlobal({
      slug: 'payment-instructions',
      data: {
        methods: [
          { method: 'check', payee: 'Example Organization' },
          {
            link: 'https://paypal.example/donate',
            method: 'paypal',
            offeredFor: ['donations'],
          },
          { method: 'bank-transfer' },
        ],
      } as never,
      overrideAccess: true,
    })
    const donations = await ask('for=donations&locale=en')
    expect(donations.map((row) => row.method)).toEqual([
      'check',
      'paypal',
      'bank-transfer',
    ])
    expect(donations[0]!.lines).toEqual([
      'Make your check payable to Example Organization.',
    ])
    // Bank details are asked for unless the organization published them.
    expect(donations[2]!.lines).toEqual(['Ask us for the bank details.'])
    // A PayPal donate button is not how a stay is paid.
    expect((await ask('for=bookings')).map((row) => row.method)).toEqual([
      'check',
      'bank-transfer',
    ])
  })

  it('refuse a row that means nothing, and a second row for one method', async () => {
    const save = (methods: unknown[]) =>
      payload.updateGlobal({
        slug: 'payment-instructions',
        data: { methods } as never,
        overrideAccess: true,
      })
    await expect(save([{ method: 'paypal' }])).rejects.toThrow(/link/i)
    await expect(save([{ method: 'zelle' }])).rejects.toThrow(/handle/i)
    await expect(save([{ method: 'other' }])).rejects.toThrow(/name/i)
    await expect(
      save([{ method: 'check' }, { method: 'check', payee: 'Another' }]),
    ).rejects.toThrow(/methods/i)
    // Few fields are compulsory: a check row with nothing typed is whole,
    // and "other" may repeat.
    await save([
      { method: 'check' },
      { method: 'other', name: 'Bill pay' },
      { method: 'other', name: 'Stock' },
    ])
  })

  it('show bank details to a visitor only while they are published, now and in every saved version', async () => {
    const bank = {
      accountName: 'Example Organization',
      accountNumber: '000123456789',
      bankName: 'Example Bank',
      method: 'bank-transfer',
      routingNumber: '011000015',
      swift: 'EXAMPLEXX',
    }
    const save = (bankDetails: string) =>
      payload.updateGlobal({
        slug: 'payment-instructions',
        data: { methods: [{ ...bank, bankDetails }] } as never,
        overrideAccess: true,
      })
    const asVisitor = async () =>
      (
        (await payload.findGlobal({
          slug: 'payment-instructions',
          overrideAccess: false,
        })) as { methods: Record<string, unknown>[] }
      ).methods[0]!

    await save('published')
    expect(await asVisitor()).toMatchObject({ accountNumber: '000123456789' })

    // Withdrawn: the stored numbers stay, and no visitor reads them.
    await save('on-request')
    const shown = await asVisitor()
    for (const name of [
      'accountName',
      'accountNumber',
      'bankName',
      'routingNumber',
      'swift',
    ]) {
      expect(shown[name]).toBeUndefined()
    }
    await expect(
      payload.findGlobalVersions({
        slug: 'payment-instructions',
        overrideAccess: false,
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('are written by whoever keeps the ways to pay, and say who changed them', async () => {
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `instructions-${Date.now()}${STAFF_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `instructions-member-${Date.now()}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await expect(
      payload.updateGlobal({
        slug: 'payment-instructions',
        data: { methods: [] } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/not allowed/)
    const saved = await payload.updateGlobal({
      slug: 'payment-instructions',
      data: { methods: [{ method: 'check' }] } as never,
      depth: 0,
      overrideAccess: false,
      user: staff as never,
    })
    expect((saved as { updatedBy?: unknown }).updatedBy).toEqual({
      relationTo: 'users',
      value: staff.id,
    })
  })
})
