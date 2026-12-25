import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { hasSmsConsent } from '../src/account/phones'
import { resolveProfileOptions } from '../src/options'
import { setSmsConsent } from '../src/users/hooks/set-sms-consent'
import { payloadWith } from './options'

const WORDS = {
  en: 'I agree to receive text messages from Example Organization.',
  es: 'Acepto recibir mensajes de texto de Example Organization.',
}
const NOW = '2026-12-22T12:00:00.000Z'
const NONE = { agreed: false, agreedAt: null, locale: null, words: null }
const HELD = {
  agreed: true,
  agreedAt: '2026-11-01T09:30:00.000Z',
  locale: 'en',
  words: 'The words shown in November.',
}

const asking = payloadWith({ sms: { consent: { words: WORDS } } })
const notAsking = payloadWith()

/** The rows `setSmsConsent` leaves for a save of account 7. */
const save = (
  phones: Record<string, unknown>[],
  {
    context = {},
    payload = asking,
    stored = [],
    user = { collection: 'users', id: 7 },
  }: {
    context?: Record<string, unknown>
    payload?: unknown
    stored?: Record<string, unknown>[]
    user?: null | Record<string, unknown>
  } = {},
) =>
  (
    setSmsConsent({
      collection: {} as never,
      context: {} as never,
      data: { phones } as never,
      operation: 'update',
      originalDoc: { id: 7, phones: stored } as never,
      req: { context, payload, user } as never,
    }) as { phones: { smsConsent: unknown }[] }
  ).phones.map((row) => row.smsConsent)

describe('the consent to texts kept on a phone number', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(NOW))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("is stamped with the server's time and the app's words in the language the page names", () => {
    expect(
      save([
        { number: '+13125550134', smsConsent: { agreed: true, locale: 'es' } },
      ]),
    ).toEqual([{ agreed: true, agreedAt: NOW, locale: 'es', words: WORDS.es }])
  })

  it('takes no date and no words from the request', () => {
    expect(
      save([
        {
          number: '+13125550134',
          smsConsent: {
            agreed: true,
            agreedAt: '2020-01-01T00:00:00.000Z',
            locale: 'en',
            words: 'Words the request made up.',
          },
        },
      ]),
    ).toEqual([{ agreed: true, agreedAt: NOW, locale: 'en', words: WORDS.en }])
  })

  it('is not kept where the box is not ticked, or the page names no language the app has words for', () => {
    expect(
      save([
        { number: '+13125550134' },
        { number: '+13125550135', smsConsent: { agreed: false } },
        { number: '+13125550136', smsConsent: { agreed: true } },
        { number: '+13125550137', smsConsent: { agreed: true, locale: 'fr' } },
        {
          number: '+13125550138',
          smsConsent: { agreed: true, locale: 'constructor' },
        },
      ]),
    ).toEqual([NONE, NONE, NONE, NONE, NONE])
  })

  it('keeps its first date and words while the number stays, and ends when the box is unticked', () => {
    const stored = [{ id: 'r1', number: '+13125550134', smsConsent: HELD }]
    expect(
      save(
        [
          {
            id: 'r1',
            number: '(312) 555-0134',
            smsConsent: { agreed: true, locale: 'es' },
          },
        ],
        { stored },
      ),
    ).toEqual([HELD])
    // A save that says nothing of the box, as a row action sends.
    expect(save([{ id: 'r1', number: '+13125550134' }], { stored })).toEqual([
      HELD,
    ])
    expect(
      save(
        [{ id: 'r1', number: '+13125550134', smsConsent: { agreed: false } }],
        { stored },
      ),
    ).toEqual([NONE])
  })

  it('does not pass to another number written into the same row', () => {
    const stored = [{ id: 'r1', number: '+13125550134', smsConsent: HELD }]
    expect(save([{ id: 'r1', number: '+13125550199' }], { stored })).toEqual([
      NONE,
    ])
    expect(
      save(
        [
          {
            id: 'r1',
            number: '+13125550199',
            // The row as it was read: no sign that the box was ticked again.
            smsConsent: { agreed: true, locale: 'en' },
          },
        ],
        { stored },
      ),
    ).toEqual([NONE])
    // Sent as a new row, the tick is for the new number.
    expect(
      save(
        [
          {
            number: '+13125550199',
            smsConsent: { agreed: true, locale: 'en' },
          },
        ],
        { stored },
      ),
    ).toEqual([{ agreed: true, agreedAt: NOW, locale: 'en', words: WORDS.en }])
    // The next save ticks the box for the number the row now holds.
    expect(
      save(
        [
          {
            id: 'r1',
            number: '+13125550199',
            smsConsent: { agreed: true, locale: 'en' },
          },
        ],
        { stored: [{ id: 'r1', number: '+13125550199', smsConsent: NONE }] },
      ),
    ).toEqual([{ agreed: true, agreedAt: NOW, locale: 'en', words: WORDS.en }])
  })

  it('is given by nobody but the member: staff and the server keep what is stored', () => {
    const stored = [{ id: 'r1', number: '+13125550134' }]
    const ticked = [
      {
        id: 'r1',
        number: '+13125550134',
        smsConsent: { agreed: true, locale: 'en' },
      },
    ]
    for (const user of [null, { collection: 'users', id: 8 }]) {
      expect(save(ticked, { stored, user })).toEqual([NONE])
    }
    // Nor do they take one away.
    const held = [{ id: 'r1', number: '+13125550134', smsConsent: HELD }]
    expect(
      save(
        [{ id: 'r1', number: '+13125550134', smsConsent: { agreed: false } }],
        { stored: held, user: null },
      ),
    ).toEqual([HELD])
  })

  it('passes as the server read it in a write by `updatePhoneRows`, as when accounts merge', () => {
    expect(
      save([{ number: '+13125550134', smsConsent: HELD }], {
        context: { phoneVerificationWrite: true },
        user: null,
      }),
    ).toEqual([HELD])
  })

  it('is not given on an app that asks for none, and stays until the member ends it', () => {
    const stored = [{ id: 'r1', number: '+13125550134', smsConsent: HELD }]
    const ended = { id: 'r1', number: '+13125550134', smsConsent: NONE }
    expect(save([ended], { payload: notAsking, stored })).toEqual([NONE])
    expect(
      save([ended], {
        payload: notAsking,
        stored,
        user: { collection: 'users', id: 8 },
      }),
    ).toEqual([HELD])
    expect(
      save(
        [
          { id: 'r1', number: '+13125550134' },
          {
            number: '+13125550135',
            smsConsent: { agreed: true, locale: 'en' },
          },
        ],
        { payload: notAsking, stored },
      ),
    ).toEqual([HELD, NONE])
  })

  it('stays with a number sent back without its row’s id', () => {
    const stored = [{ id: 'r1', number: '+13125550134', smsConsent: HELD }]
    expect(save([{ number: '(312) 555-0134' }], { stored })).toEqual([HELD])
    expect(
      save([{ number: '+13125550134', smsConsent: { agreed: false } }], {
        stored,
      }),
    ).toEqual([NONE])
    expect(save([{ number: '+13125550199' }], { stored })).toEqual([NONE])
  })

  it('is not read as given on an account that is closed or memorialized', () => {
    const phones = [
      { number: '+13125550134', smsConsent: HELD, verified: true },
    ]
    for (const closed of [{ deletedAt: NOW }, { memorializedAt: NOW }]) {
      expect(
        hasSmsConsent({ ...closed, phones } as never, '+13125550134'),
      ).toBe(false)
    }
  })

  it('is read for one number of the account', () => {
    const user = {
      phones: [
        { number: '+13125550134', smsConsent: HELD, verified: true },
        { number: '+13125550135', smsConsent: NONE, verified: true },
        { number: '+13125550136', verified: true },
      ],
    } as never
    expect(hasSmsConsent(user, '+13125550134')).toBe(true)
    expect(hasSmsConsent(user, '+13125550135')).toBe(false)
    expect(hasSmsConsent(user, '+13125550136')).toBe(false)
    expect(hasSmsConsent(user, '+13125550199')).toBe(false)
    expect(hasSmsConsent({ phones: null } as never, '+13125550134')).toBe(false)
  })

  // Anyone can type a number and tick the box; only a code proves it theirs.
  it('is not read as given for a number the member has not verified', () => {
    for (const verified of [false, null, undefined]) {
      const user = {
        phones: [{ number: '+13125550134', smsConsent: HELD, verified }],
      } as never
      expect(hasSmsConsent(user, '+13125550134'), String(verified)).toBe(false)
    }
  })
})

describe('the `sms.consent` option', () => {
  it('is off where the app gives none', () => {
    expect(resolveProfileOptions().sms.consent).toBeUndefined()
  })

  it('keeps the words of each locale, without the empty ones', () => {
    expect(
      resolveProfileOptions({
        sms: { consent: { words: { en: ` ${WORDS.en} `, es: '  ' } } },
      }).sms.consent,
    ).toEqual({ words: { en: WORDS.en } })
  })

  it('stops the start where it has no words', () => {
    for (const words of [{}, { en: '' }] as Record<string, string>[]) {
      expect(() =>
        resolveProfileOptions({ sms: { consent: { words } } }),
      ).toThrow('sms.consent.words')
    }
  })
})
