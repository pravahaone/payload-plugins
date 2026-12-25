import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { mergeUsers } from '../../src/account/merge-users'
import {
  hasSmsConsent,
  updatePhoneRows,
  type PhoneRow,
} from '../../src/account/phones'
import {
  getProfileOptions,
  type ResolvedProfileOptions,
} from '../../src/options'
import { exportDataEndpoint } from '../../src/users/endpoints/export-data'

/**
 * The consent to texts a member gives for one of their numbers, as the
 * `users` collection stores it on an app with `sms.consent`.
 */

const WORDS = {
  en: 'I agree to receive text messages from Example Organization.',
}

let payload: Payload
let member: { id: number | string }
let sms: ResolvedProfileOptions['sms']

const line = () => String(Math.floor(Math.random() * 9000) + 1000)

/** The member's own save of their numbers, as the account page sends it. */
const saveAsMember = async (
  phones: Record<string, unknown>[],
): Promise<PhoneRow[]> =>
  (
    (await payload.update({
      collection: 'users',
      data: { phones } as never,
      depth: 0,
      id: member.id,
      overrideAccess: false,
      user: { ...member, collection: 'users' } as never,
    })) as { phones: PhoneRow[] }
  ).phones

/** An account's journal entries that name `number`, oldest first. */
const readJournal = async (
  number: string,
  account: number | string = member.id,
) =>
  (
    await payload.find({
      collection: 'user-journal',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      sort: 'createdAt',
      where: {
        and: [{ user: { equals: account } }, { detail: { contains: number } }],
      },
    })
  ).docs.map(({ detail, event }) => [event, detail])

beforeAll(async () => {
  payload = await getPayload({ config })
  sms = getProfileOptions(payload).sms
  sms.consent = { words: WORDS }
  member = await payload.create({
    collection: 'users',
    data: {
      email: `consent-${Date.now().toString(36)}@example.test`,
      emailVerified: true,
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  sms.consent = undefined
  // The last case merges the member away; a merged account is in the trash.
  await payload
    .delete({
      collection: 'users',
      id: member.id,
      overrideAccess: true,
      trash: true,
    })
    .catch(() => undefined)
  await payload.db.destroy?.()
})

describe('a consent to texts on a phone number', () => {
  it("is stored with the server's own date and the app's words when the member ticks the box, and with nothing when they do not", async () => {
    const ticked = `+1312555${line()}`
    const unticked = `+1312666${line()}`
    const before = Date.now()
    const rows = await saveAsMember([
      {
        number: ticked,
        smsConsent: {
          agreed: true,
          agreedAt: '2020-01-01T00:00:00.000Z',
          locale: 'en',
          words: 'Words the request made up.',
        },
      },
      { number: unticked, smsConsent: { agreed: false, locale: 'en' } },
    ])

    expect(rows[0]!.smsConsent).toMatchObject({
      agreed: true,
      locale: 'en',
      words: WORDS.en,
    })
    const agreedAt = Date.parse(rows[0]!.smsConsent!.agreedAt!)
    expect(agreedAt).toBeGreaterThanOrEqual(before - 1000)
    expect(agreedAt).toBeLessThanOrEqual(Date.now() + 1000)
    expect(rows[1]!.smsConsent).toMatchObject({ agreed: false })
    expect(rows[1]!.smsConsent?.agreedAt ?? null).toBeNull()
    expect(rows[1]!.smsConsent?.words ?? null).toBeNull()

    const stored = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
    })) as { phones: PhoneRow[] }
    // A ticked box is a claim until a code proves the number the member's.
    expect(hasSmsConsent(stored, ticked)).toBe(false)
    expect(hasSmsConsent(stored, unticked)).toBe(false)

    // As the endpoint that takes the code marks a number.
    const verified = await updatePhoneRows({
      mutate: (current) =>
        current.map((row) => ({ ...row, verified: true }) as PhoneRow),
      payload,
      req: await createPayloadRequest({ payload }),
      userId: member.id,
    })
    expect(hasSmsConsent({ phones: verified }, ticked)).toBe(true)
    expect(hasSmsConsent({ phones: verified }, unticked)).toBe(false)
    const read = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
    })) as { phones: PhoneRow[] }
    expect(hasSmsConsent(read, ticked)).toBe(true)
    expect(
      read.phones.find((row) => row.number === ticked)?.smsConsent?.agreedAt,
    ).toBe(rows[0]!.smsConsent!.agreedAt)
  })

  it('stays, with its first date, through a save that sends the rows back, and ends when the box is unticked', async () => {
    const number = `+1312777${line()}`
    const [first] = await saveAsMember([
      { number, smsConsent: { agreed: true, locale: 'en' } },
    ])
    const given = first!.smsConsent!.agreedAt

    const [again] = await saveAsMember([{ ...first }])
    expect(again!.smsConsent).toMatchObject({ agreed: true, agreedAt: given })
    // The journal has the one entry of the tick, and none of the save after.
    expect(await readJournal(number)).toEqual([
      [
        'sms-consent-given',
        `Agreed to receive text messages at ${number}, on a page in en, in these words: "${WORDS.en}"`,
      ],
    ])

    // Saves of another field that ask for some fields only (Payload's
    // `select`), the member's own and one with the server's rights: their
    // document lacks the numbers or the consents, and no consent ended.
    for (const [select, asMember] of [
      [{ givenName: true }, true],
      [{ email: true }, false],
      [{ phones: { number: true } }, true],
    ] as const) {
      await payload.update({
        collection: 'users',
        data: { givenName: `Renamed ${line()}` } as never,
        depth: 0,
        id: member.id,
        select,
        ...(asMember
          ? {
              overrideAccess: false,
              user: { ...member, collection: 'users' } as never,
            }
          : { overrideAccess: true }),
      })
    }
    expect((await readJournal(number)).map(([event]) => event)).toEqual([
      'sms-consent-given',
    ])

    const [ended] = await saveAsMember([
      { ...again, smsConsent: { agreed: false } },
    ])
    expect(ended!.smsConsent).toMatchObject({ agreed: false })
    expect(ended!.smsConsent?.agreedAt ?? null).toBeNull()
    // The row no longer says a consent was held; the journal does.
    const endedDetail = `Ended the consent to text messages at ${number} that was given on ${given}.`
    expect((await readJournal(number))[1]).toEqual([
      'sms-consent-ended',
      endedDetail,
    ])

    // Both are the member's own acts: their download has them in full.
    const download = (await (
      await exportDataEndpoint.handler(
        await createPayloadRequest({
          payload,
          user: { ...member, collection: 'users' } as never,
        }),
      )
    ).json()) as { history: { detail?: string; event: string }[] }
    expect(
      download.history
        .filter(({ detail }) => detail?.includes(number))
        .map(({ event }) => event),
    ).toEqual(['sms-consent-given', 'sms-consent-ended'])
  })

  it('is not given for a changed number by the row sent back as it was read', async () => {
    const number = `+1312333${line()}`
    const changed = `+1312444${line()}`
    const [first] = await saveAsMember([
      { number, smsConsent: { agreed: true, locale: 'en' } },
    ])
    const [row] = await saveAsMember([{ ...first, number: changed }])
    expect(row!.smsConsent).toMatchObject({ agreed: false })
    expect(row!.smsConsent?.agreedAt ?? null).toBeNull()
    expect(await readJournal(changed)).toEqual([])
    expect((await readJournal(number)).map(([event]) => event)).toEqual([
      'sms-consent-given',
      'sms-consent-ended',
    ])

    // Ticked for the new number, which a page sends as a new row.
    const third = `+1312222${line()}`
    const [given] = await saveAsMember([
      { number, smsConsent: { agreed: true, locale: 'en' } },
    ])
    const [anew] = await saveAsMember([
      { ...given, id: undefined, number: third },
    ])
    expect(anew!.smsConsent).toMatchObject({ agreed: true, locale: 'en' })
  })

  it('is not given by a write that is not the member’s own', async () => {
    const number = `+1312888${line()}`
    const { phones } = (await payload.update({
      collection: 'users',
      data: {
        phones: [{ number, smsConsent: { agreed: true, locale: 'en' } }],
      } as never,
      depth: 0,
      id: member.id,
      overrideAccess: true,
    })) as { phones: PhoneRow[] }
    expect(phones[0]!.smsConsent).toMatchObject({ agreed: false })
    expect(phones[0]!.smsConsent?.agreedAt ?? null).toBeNull()
  })

  it('goes to the account that stays where both held the number', async () => {
    const number = `+1312999${line()}`
    const accounts = await Promise.all(
      ['twice-stays', 'twice-goes'].map((name) =>
        payload.create({
          collection: 'users',
          data: {
            email: `${name}-${Date.now().toString(36)}@example.test`,
            emailVerified: true,
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    const [stays, goes] = accounts as unknown as [
      { id: number | string },
      { id: number | string },
    ]
    const given = {
      agreed: true,
      agreedAt: '2026-11-01T09:30:00.000Z',
      locale: 'en',
      words: WORDS.en,
    }
    for (const [id, row] of [
      [stays.id, { number, verified: false }],
      [goes.id, { number, smsConsent: given, verified: true }],
    ] as const) {
      await updatePhoneRows({
        mutate: () => [row as unknown as PhoneRow],
        payload,
        req: await createPayloadRequest({ payload }),
        userId: id,
      })
    }
    try {
      await mergeUsers({
        loserId: String(goes.id),
        payload,
        req: await createPayloadRequest({ payload }),
        survivorId: String(stays.id),
      })
      const kept = (await payload.findByID({
        collection: 'users',
        depth: 0,
        id: stays.id,
        overrideAccess: true,
      })) as { phones: PhoneRow[] }
      expect(kept.phones).toHaveLength(1)
      expect(kept.phones[0]!.smsConsent).toMatchObject(given)
    } finally {
      for (const { id } of accounts) {
        await payload
          .delete({
            collection: 'users',
            id,
            overrideAccess: true,
            trash: true,
          })
          .catch(() => undefined)
      }
    }
  })

  it('goes with its number to the account that stays when two accounts merge', async () => {
    const number = `+1312999${line()}`
    const [given] = await saveAsMember([
      { number, smsConsent: { agreed: true, locale: 'en' } },
    ])
    const stays = await payload.create({
      collection: 'users',
      data: {
        email: `consent-stays-${Date.now().toString(36)}@example.test`,
        emailVerified: true,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // Verified, as a number a site may text: the yes goes with it.
    await updatePhoneRows({
      mutate: (current) =>
        current.map((row) => ({ ...row, verified: true }) as PhoneRow),
      payload,
      req: await createPayloadRequest({ payload }),
      userId: member.id,
    })
    try {
      await mergeUsers({
        loserId: String(member.id),
        payload,
        req: await createPayloadRequest({ payload }),
        survivorId: String(stays.id),
      })
      const kept = (await payload.findByID({
        collection: 'users',
        depth: 0,
        id: stays.id,
        overrideAccess: true,
      })) as { phones: PhoneRow[] }
      expect(hasSmsConsent(kept, number)).toBe(true)
      // The merge journals no consent; the entry of the tick moves with it.
      expect(
        (await readJournal(number, stays.id)).map(([event]) => event),
      ).toEqual(['sms-consent-given'])
      expect(
        kept.phones.find((row) => row.number === number)?.smsConsent,
      ).toMatchObject({
        agreedAt: given!.smsConsent!.agreedAt,
        locale: 'en',
        words: WORDS.en,
      })
    } finally {
      await payload.delete({
        collection: 'users',
        id: stays.id,
        overrideAccess: true,
        trash: true,
      })
    }
  })
})
