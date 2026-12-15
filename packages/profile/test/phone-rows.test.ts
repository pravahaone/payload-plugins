import { describe, expect, it } from 'vitest'

import { assertVerifiedPhoneForSms } from '../src/users/hooks/assert-verified-phone-for-sms'
import { setPhoneVerification } from '../src/users/hooks/set-phone-verification'
import { syncPrimaryPhone } from '../src/users/hooks/sync-primary-phone'
import { payloadWith, testPermissions } from './options'

/** Payload as the plugin leaves it, the site's permissions read off the person asked about. */
const payload = payloadWith({ access: testPermissions })

/**
 * The hooks behind phone verification (its write model and its
 * mirror), called as the pure functions they are with only the hook args
 * each reads; `as never` stands in for the rest.
 */
const req = (overrides: Record<string, unknown> = {}) =>
  ({ context: {}, payload, user: null, ...overrides }) as never

const call = (
  hook: typeof setPhoneVerification,
  args: {
    data: Record<string, unknown>
    originalDoc?: Record<string, unknown>
    req?: unknown
  },
) =>
  hook({
    collection: {} as never,
    context: {} as never,
    data: args.data,
    operation: 'update',
    originalDoc: args.originalDoc as never,
    req: (args.req ?? req()) as never,
  }) as Record<string, unknown>

describe('setPhoneVerification - the row-id swap guard', () => {
  const stored = {
    phones: [
      {
        id: 'r1',
        number: '+13125550134',
        verified: true,
        verifiedAt: '2026-09-14T00:00:00.000Z',
        isPrimary: true,
      },
    ],
  }

  it('leaves a resubmitted, unchanged number verified - even typed un-normalized', () => {
    const out = call(setPhoneVerification, {
      data: {
        phones: [{ id: 'r1', number: '(312) 555-0134', isPrimary: true }],
      },
      originalDoc: stored,
    })
    expect((out.phones as unknown[])[0]).toMatchObject({
      verified: true,
      verifiedAt: '2026-09-14T00:00:00.000Z',
      isPrimary: true,
    })
  })

  it('strips verification and primary when the number changes under a stored row id', () => {
    const out = call(setPhoneVerification, {
      data: {
        phones: [
          { id: 'r1', number: '+13125550199', verified: true, isPrimary: true },
        ],
      },
      originalDoc: stored,
    })
    expect((out.phones as unknown[])[0]).toMatchObject({
      number: '+13125550199',
      verified: false,
      verifiedAt: null,
      isPrimary: false,
    })
  })

  it('writes a brand-new row unverified whatever the request claimed', () => {
    const out = call(setPhoneVerification, {
      data: {
        phones: [{ number: '+13125550101', verified: true, isPrimary: true }],
      },
      originalDoc: { phones: [] },
    })
    expect((out.phones as unknown[])[0]).toMatchObject({
      verified: false,
      isPrimary: false,
    })
  })

  it('lets a member clear isPrimary on their verified row, but not set it on an unverified one', () => {
    const cleared = call(setPhoneVerification, {
      data: {
        phones: [{ id: 'r1', number: '+13125550134', isPrimary: false }],
      },
      originalDoc: stored,
    })
    expect((cleared.phones as unknown[])[0]).toMatchObject({
      verified: true,
      isPrimary: false,
    })

    const unverified = {
      phones: [
        { id: 'r2', number: '+13125550177', verified: false, isPrimary: false },
      ],
    }
    const set = call(setPhoneVerification, {
      data: { phones: [{ id: 'r2', number: '+13125550177', isPrimary: true }] },
      originalDoc: unverified,
    })
    expect((set.phones as unknown[])[0]).toMatchObject({
      verified: false,
      isPrimary: false,
    })
  })

  it('stands down for a sanctioned verification write and for an admin', () => {
    const flagged = call(setPhoneVerification, {
      data: {
        phones: [
          { id: 'r2', number: '+13125550177', verified: true, isPrimary: true },
        ],
      },
      originalDoc: {
        phones: [{ id: 'r2', number: '+13125550177', verified: false }],
      },
      req: req({ context: { phoneVerificationWrite: true } }),
    })
    expect((flagged.phones as unknown[])[0]).toMatchObject({
      verified: true,
      isPrimary: true,
    })

    const admin = call(setPhoneVerification, {
      data: {
        phones: [{ number: '+13125550177', verified: true, isPrimary: true }],
      },
      originalDoc: { phones: [] },
      req: req({ user: { may: 'all' } }),
    })
    expect((admin.phones as unknown[])[0]).toMatchObject({
      verified: true,
      isPrimary: true,
    })
  })

  it('does nothing to a write that does not carry phones', () => {
    const out = call(setPhoneVerification, {
      data: { name: 'x' },
      originalDoc: stored,
    })
    expect(out).toEqual({ name: 'x' })
  })
})

describe('syncPrimaryPhone - users.phoneNumber follows the verified primary', () => {
  const runSyncPrimaryPhone = (
    data: Record<string, unknown>,
    originalDoc?: Record<string, unknown>,
  ) =>
    syncPrimaryPhone({
      collection: {} as never,
      context: {} as never,
      data,
      operation: 'update',
      originalDoc: originalDoc as never,
      req: req(),
    }) as Record<string, unknown>

  it('mirrors the row that is both primary and verified, normalized', () => {
    const out = runSyncPrimaryPhone({
      phones: [
        { number: '+13125550101', verified: true, isPrimary: false },
        { number: '(312) 555-0134', verified: true, isPrimary: true },
      ],
    })
    expect(out.phoneNumber).toBe('+13125550134')
    expect(out.phoneNumberVerified).toBe(true)
  })

  it('mirrors nothing from an unverified primary, and resets a STORED sms channel', () => {
    const out = runSyncPrimaryPhone(
      {
        phones: [{ number: '+13125550134', verified: false, isPrimary: true }],
      },
      { twoFactorOtpChannel: 'sms' },
    )
    expect(out.phoneNumber).toBeNull()
    expect(out.phoneNumberVerified).toBe(false)
    expect(out.twoFactorOtpChannel).toBe('email')
  })

  it('leaves a CHANGE to sms alone (assertVerifiedPhoneForSms has already ruled on it)', () => {
    const out = runSyncPrimaryPhone(
      { twoFactorOtpChannel: 'sms' },
      { phones: [], twoFactorOtpChannel: 'email' },
    )
    expect(out.phoneNumber).toBeNull()
    expect(out.twoFactorOtpChannel).toBe('sms')
  })

  it('resets a stored sms even when the write carries sms along (the field phase fills it in)', () => {
    const out = runSyncPrimaryPhone(
      { phones: [], twoFactorOtpChannel: 'sms' },
      { twoFactorOtpChannel: 'sms' },
    )
    expect(out.twoFactorOtpChannel).toBe('email')
  })

  it('recomputes from the stored rows when the write does not carry phones', () => {
    const out = runSyncPrimaryPhone(
      { name: 'unrelated' },
      { phones: [{ number: '+13125550134', verified: true, isPrimary: true }] },
    )
    expect(out.phoneNumber).toBe('+13125550134')
    expect(out.phoneNumberVerified).toBe(true)
  })

  it('leaves an email channel alone', () => {
    const out = runSyncPrimaryPhone(
      { phones: [] },
      { twoFactorOtpChannel: 'email' },
    )
    expect(out.phoneNumber).toBeNull()
    expect(out.twoFactorOtpChannel).toBeUndefined()
  })
})

describe('assertVerifiedPhoneForSms - sms needs a verified primary, read from the STORED rows', () => {
  const runSetPhoneVerification = (
    data: Record<string, unknown>,
    originalDoc?: Record<string, unknown>,
  ) =>
    assertVerifiedPhoneForSms({
      collection: {} as never,
      context: {} as never,
      data,
      operation: 'update',
      originalDoc: originalDoc as never,
      req: req(),
    })

  const verifiedPrimary = {
    phones: [
      { id: 'r1', number: '+13125550134', verified: true, isPrimary: true },
    ],
  }

  it('accepts sms when the stored list has a verified primary and the write does not carry phones', () => {
    expect(() =>
      runSetPhoneVerification({ twoFactorOtpChannel: 'sms' }, verifiedPrimary),
    ).not.toThrow()
  })

  it('refuses sms when nothing verified is primary', () => {
    expect(() =>
      runSetPhoneVerification({ twoFactorOtpChannel: 'sms' }, { phones: [] }),
    ).toThrow(/verified primary phone/)
    expect(() =>
      runSetPhoneVerification(
        { twoFactorOtpChannel: 'sms' },
        {
          phones: [
            {
              id: 'r1',
              number: '+13125550134',
              verified: false,
              isPrimary: true,
            },
          ],
        },
      ),
    ).toThrow(/verified primary phone/)
  })

  it('prefers the rows in the write over the stored ones when both exist', () => {
    // The write removes the verified primary and asks for sms at once.
    expect(() =>
      runSetPhoneVerification(
        { phones: [], twoFactorOtpChannel: 'sms' },
        verifiedPrimary,
      ),
    ).toThrow(/verified primary phone/)
  })

  it('does NOT refuse a stored sms merely carried along by a write that drops the primary', () => {
    // The field phase fills twoFactorOtpChannel from the stored doc, so the
    // write removing the last verified number arrives with sms in data.
    // That is the mirror's case to reset, not this hook's to refuse.
    expect(() =>
      runSetPhoneVerification(
        { phones: [], twoFactorOtpChannel: 'sms' },
        { ...verifiedPrimary, twoFactorOtpChannel: 'sms' },
      ),
    ).not.toThrow()
  })

  it('ignores every other channel value', () => {
    expect(() =>
      runSetPhoneVerification({ twoFactorOtpChannel: 'email' }, { phones: [] }),
    ).not.toThrow()
    expect(() =>
      runSetPhoneVerification({ name: 'x' }, { phones: [] }),
    ).not.toThrow()
  })
})
