import { describe, expect, it, vi } from 'vitest'

import { recordSmsConsent } from '../src/users/hooks/record-sms-consent'

const GIVEN = {
  agreed: true,
  agreedAt: '2026-11-01T09:30:00.000Z',
  locale: 'en',
  words: 'I agree to receive text messages from Example Organization.',
}
const NONE = { agreed: false, agreedAt: null, locale: null, words: null }
const NUMBER = '+13125550134'

let lastFindByID: ReturnType<typeof vi.fn> | undefined

/** The journal entries a save of account 7 writes, as event and detail. */
const save = async (
  before: Record<string, unknown>[] | undefined,
  after: Record<string, unknown>[] | undefined,
  {
    context = {},
    data = {},
    select,
    stored = [],
  }: {
    context?: Record<string, unknown>
    data?: Record<string, unknown>
    select?: Record<string, unknown>
    /** The rows as stored after the save, for a document without them. */
    stored?: Record<string, unknown>[]
  } = {},
) => {
  const create = vi.fn(async () => ({}))
  const findByID = vi.fn(async () => ({ id: 7, phones: stored }))
  const req = { context, payload: { create, findByID } }
  // A save that asked for some fields only hands back a document without
  // the ones it left out (Payload's `select`).
  const doc = after === undefined ? { id: 7 } : { id: 7, phones: after }
  lastFindByID = findByID
  await expect(
    recordSmsConsent({
      collection: {} as never,
      context: {} as never,
      data: data as never,
      doc: doc as never,
      operation: 'update',
      previousDoc: { id: 7, phones: before } as never,
      req: req as never,
      select: select as never,
    }),
  ).resolves.toBe(doc)
  for (const [written] of create.mock.calls as unknown as [
    Record<string, unknown>,
  ][]) {
    expect(written).toMatchObject({
      collection: 'user-journal',
      overrideAccess: true,
      req,
    })
    expect((written.data as { user: unknown }).user).toBe(7)
  }
  return (
    create.mock.calls as unknown as [
      { data: { detail: string; event: string } },
    ][]
  ).map(([{ data: entry }]) => [entry.event, entry.detail])
}

describe("the journal's record of a consent to texts", () => {
  it('gets one entry when a consent is given, with the number, the language and the words', async () => {
    expect(
      await save(
        [{ number: NUMBER, smsConsent: NONE }],
        [{ number: NUMBER, smsConsent: GIVEN }],
      ),
    ).toEqual([
      [
        'sms-consent-given',
        'Agreed to receive text messages at +13125550134, on a page in en, in these words: "I agree to receive text messages from Example Organization."',
      ],
    ])
    expect(
      await save(undefined, [{ number: NUMBER, smsConsent: GIVEN }]),
    ).toHaveLength(1)
  })

  it('gets one entry when the box is unticked, with the date the consent was given', async () => {
    expect(
      await save(
        [{ number: NUMBER, smsConsent: GIVEN }],
        [{ number: NUMBER, smsConsent: NONE }],
      ),
    ).toEqual([
      [
        'sms-consent-ended',
        'Ended the consent to text messages at +13125550134 that was given on 2026-11-01T09:30:00.000Z.',
      ],
    ])
  })

  it('gets one entry when a number that held a consent is changed or removed', async () => {
    const ended = [
      [
        'sms-consent-ended',
        'The consent to text messages at +13125550134 that was given on 2026-11-01T09:30:00.000Z ended: the number was changed or removed.',
      ],
    ]
    expect(
      await save(
        [{ number: NUMBER, smsConsent: GIVEN }],
        [{ number: '+13125550199', smsConsent: NONE }],
      ),
    ).toEqual(ended)
    expect(await save([{ number: NUMBER, smsConsent: GIVEN }], [])).toEqual(
      ended,
    )
  })

  it('gets one entry for each number of a save that changes several', async () => {
    expect(
      (
        await save(
          [
            { number: NUMBER, smsConsent: GIVEN },
            { number: '+13125550135', smsConsent: NONE },
            { number: '+13125550136', smsConsent: GIVEN },
          ],
          [
            { number: NUMBER, smsConsent: NONE },
            { number: '+13125550135', smsConsent: GIVEN },
            { number: '+13125550136', smsConsent: GIVEN },
          ],
        )
      ).map(([event]) => event),
    ).toEqual(['sms-consent-ended', 'sms-consent-given'])
  })

  it('gets none from a save that leaves each consent as it was', async () => {
    const rows = [
      { number: NUMBER, smsConsent: GIVEN, verified: false },
      { number: '+13125550135', smsConsent: NONE },
      { number: '+13125550136' },
    ]
    expect(
      await save(rows, [{ ...rows[0], verified: true }, rows[1]!, rows[2]!]),
    ).toEqual([])
    // Moved to another row: the same number, the same consent.
    expect(await save(rows, [rows[2]!, rows[1]!, rows[0]!])).toEqual([])
  })

  it('gets none from a merge, which carries a consent, or from an erasure', async () => {
    expect(
      await save([], [{ number: NUMBER, smsConsent: GIVEN }], {
        context: { mergingAccounts: true },
      }),
    ).toEqual([])
    expect(
      await save([{ number: NUMBER, smsConsent: GIVEN }], [], {
        context: { mergingAccounts: true },
      }),
    ).toEqual([])
    expect(
      await save([{ number: NUMBER, smsConsent: GIVEN }], [], {
        data: { erasedAt: '2026-12-22T12:00:00.000Z' },
      }),
    ).toEqual([])
  })

  it('reads the numbers as stored when the save handed back a document without them', async () => {
    const rows = [{ number: NUMBER, smsConsent: GIVEN }]
    // A save of another field that asked for some fields only.
    expect(await save(rows, undefined, { stored: rows })).toEqual([])
    expect(lastFindByID).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'users',
        id: 7,
        overrideAccess: true,
        select: { phones: true },
        trash: true,
      }),
    )
    // One that asked for a part of each row: the consent is left out.
    expect(
      await save(rows, [{ number: NUMBER }], {
        select: { phones: { number: true } },
        stored: rows,
      }),
    ).toEqual([])
    // The same kind of save that did end a consent still says so.
    expect(
      await save(rows, undefined, {
        stored: [{ number: NUMBER, smsConsent: NONE }],
      }),
    ).toEqual([
      [
        'sms-consent-ended',
        'Ended the consent to text messages at +13125550134 that was given on 2026-11-01T09:30:00.000Z.',
      ],
    ])
  })

  it('reads nothing more when the save handed back the numbers', async () => {
    const rows = [{ number: NUMBER, smsConsent: GIVEN }]
    expect(await save(rows, rows)).toEqual([])
    expect(lastFindByID).not.toHaveBeenCalled()
  })
})
