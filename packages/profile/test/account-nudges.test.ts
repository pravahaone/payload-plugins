import { describe, expect, it } from 'vitest'

import {
  countOutstandingNudges,
  buildOptionalSteps,
  getProfileEnrichmentChecklist,
  shouldShowReminder,
  needsTermsAcceptance,
  NUDGE_SNOOZE_MS,
  parseNudgeReminders,
  PROFILE_ENRICHMENT_ITEMS,
} from '../src/lib'
import { getEnrollmentEligibility } from '../src/lib/enrollment-eligibility'
import type { User } from '../src/types'

const member = (fields: Partial<User> = {}): User =>
  ({ email: 'a@example.test', id: 1, ...fields }) as User

const canEnroll = {
  canAddPasskey: true,
  canEnroll: true,
  hasPasskey: false,
  hasPassword: true,
} as Parameters<typeof getProfileEnrichmentChecklist>[0]['eligibility']

describe('the enrichment checklist', () => {
  it('lists what a member is eligible for, done and not', () => {
    const rows = getProfileEnrichmentChecklist({
      eligibility: canEnroll,
      modules: {},
      user: member({ givenName: 'Asha' }),
    })

    expect(rows.map((row) => [row.item.id, row.complete])).toEqual([
      ['another-address', false],
      ['passkey', false],
      ['two-factor', false],
      ['name', true],
    ])
  })

  it('keeps one order: another address, the ways in, then the name', () => {
    const rows = getProfileEnrichmentChecklist({
      eligibility: { ...canEnroll!, hasPasskey: false },
      modules: {},
      user: member({ twoFactorEnabled: true } as Partial<User>),
    })

    expect(rows.map((row) => row.item.id)).toEqual([
      'another-address',
      'passkey',
      'two-factor',
      'stronger-second-step',
      'name',
    ])
  })

  it('asks for another address while the member has one', () => {
    const step = (emails: { address: string }[]) =>
      getProfileEnrichmentChecklist({
        eligibility: canEnroll,
        modules: {},
        user: member({ emails } as Partial<User>),
      }).find((row) => row.item.id === 'another-address')?.complete

    expect(step([])).toBe(false)
    expect(step([{ address: 'a@example.test' }])).toBe(false)
    expect(
      step([{ address: 'a@example.test' }, { address: 'b@example.test' }]),
    ).toBe(true)
  })

  it('answers each step with where to act, and the first open one', () => {
    const { firstOpen, steps } = buildOptionalSteps(
      {
        eligibility: { ...canEnroll!, hasPasskey: true },
        modules: {},
        user: member({
          emails: [
            { address: 'a@example.test' },
            { address: 'b@example.test' },
          ],
        } as Partial<User>),
      },
      'es',
    )

    expect(steps.map((step) => [step.id, step.complete, step.href])).toEqual([
      ['another-address', true, '/es/account#account-emails-add'],
      ['passkey', true, '/es/account/security#account-passkeys'],
      ['two-factor', false, '/es/account/security#account-two-factor'],
      ['name', false, '/es/account#account-name'],
    ])
    expect(firstOpen?.id).toBe('two-factor')
    expect(firstOpen?.actionLabel).toBe('profile.nudges.items.twoFactor.action')
  })

  it('answers no first open step once every step is done', () => {
    const { firstOpen } = buildOptionalSteps(
      {
        eligibility: null,
        modules: {},
        user: member({
          emails: [
            { address: 'a@example.test' },
            { address: 'b@example.test' },
          ],
          givenName: 'Asha',
        } as Partial<User>),
      },
      'en',
    )

    expect(firstOpen).toBeNull()
  })

  it('asks a member whose second step is email or text alone for a passkey or an app', () => {
    const step = (fields: Partial<User>, hasPasskey = false) =>
      getProfileEnrichmentChecklist({
        eligibility: { ...canEnroll!, hasPasskey },
        modules: {},
        user: member({ twoFactorEnabled: true, ...fields } as Partial<User>),
      }).find((row) => row.item.id === 'stronger-second-step')?.complete

    expect(step({})).toBe(false)
    expect(step({ authenticatorApp: true } as Partial<User>)).toBe(true)
    expect(step({}, true)).toBe(true)
    expect(
      getProfileEnrichmentChecklist({
        eligibility: canEnroll,
        modules: {},
        user: member(),
      }).map((row) => row.item.id),
    ).not.toContain('stronger-second-step')
  })

  it('leaves out a step the member cannot take yet', () => {
    const rows = getProfileEnrichmentChecklist({
      eligibility: null,
      modules: {},
      user: member(),
    })

    expect(rows.map((row) => row.item.id)).toEqual(['another-address', 'name'])
  })

  it('names its text by message key', () => {
    for (const item of PROFILE_ENRICHMENT_ITEMS) {
      for (const key of [item.title, item.description, item.actionLabel]) {
        expect(key).toMatch(/^profile\.nudges\.items\.\w+\.\w+$/)
      }
    }
  })
})

describe('the number on the avatar', () => {
  it('counts what is required and the open optional steps', () => {
    expect(
      countOutstandingNudges({
        openOptional: 3,
        reminders: { mode: 'on' },
        required: 1,
      }),
    ).toBe(4)
  })

  it('keeps counting through "remind me later"', () => {
    expect(
      countOutstandingNudges({
        openOptional: 3,
        reminders: { mode: 'later', until: Date.now() + NUDGE_SNOOZE_MS },
        required: 0,
      }),
    ).toBe(3)
  })

  it('drops the optional steps once reminders are off, never the required', () => {
    expect(
      countOutstandingNudges({
        openOptional: 3,
        reminders: { mode: 'off' },
        required: 1,
      }),
    ).toBe(1)
  })
})

describe('reminders', () => {
  it('reads what it wrote and treats anything else as unsaid', () => {
    expect(parseNudgeReminders(JSON.stringify({ mode: 'off' }))).toEqual({
      mode: 'off',
    })
    expect(
      parseNudgeReminders(JSON.stringify({ mode: 'later', until: 5 })),
    ).toEqual({ mode: 'later', until: 5 })
    expect(parseNudgeReminders('{"mode":"later"}')).toEqual({ mode: 'on' })
    expect(parseNudgeReminders('not json')).toEqual({ mode: 'on' })
    expect(parseNudgeReminders(null)).toEqual({ mode: 'on' })
  })

  it('stays away until the snooze ends, and for good when off', () => {
    expect(shouldShowReminder({ mode: 'on' }, 10)).toBe(true)
    expect(shouldShowReminder({ mode: 'later', until: 20 }, 10)).toBe(false)
    expect(shouldShowReminder({ mode: 'later', until: 20 }, 20)).toBe(true)
    expect(shouldShowReminder({ mode: 'off' }, 10)).toBe(false)
  })
})

describe('changed terms', () => {
  it('asks only when published terms differ from the accepted version', () => {
    expect(needsTermsAcceptance(member(), null)).toBe(false)
    expect(
      needsTermsAcceptance(member({ termsAcceptedVersion: '2' }), '2'),
    ).toBe(false)
    expect(
      needsTermsAcceptance(member({ termsAcceptedVersion: '1' }), '2'),
    ).toBe(true)
  })
})

describe('the checklist on a site with a way in off', () => {
  it('offers no passkey step where passkeys are off, and counts no stored one', () => {
    const eligibility = getEnrollmentEligibility({
      accounts: [{ providerId: 'credential' }],
      emailVerified: true,
      passkeyCount: 1,
      signIn: { passkey: false },
    })
    expect(eligibility).toMatchObject({
      canAddPasskey: false,
      canEnroll: true,
      hasPasskey: false,
      hasPassword: true,
    })
  })

  it('counts no stored password where passwords are off', () => {
    expect(
      getEnrollmentEligibility({
        accounts: [{ providerId: 'credential' }],
        emailVerified: true,
        passkeyCount: 0,
        signIn: { password: false },
      }),
    ).toMatchObject({ canAddPasskey: true, hasPassword: false })
  })
})
