import { describe, expect, it } from 'vitest'

import { getEarnedProfileBadges, type ProfileBadgeContext } from '../src/lib'
import { countYearsBetween } from '../src/lib/profile-badges'
import type { User } from '../src/types'

const context = (
  fields: Partial<User>,
  rest: Partial<ProfileBadgeContext> = {},
): ProfileBadgeContext => ({
  checklistComplete: false,
  eligibility: null,
  modules: {},
  now: new Date('2026-09-19T12:00:00Z'),
  user: {
    createdAt: '2026-01-01T00:00:00Z',
    email: 'a@example.test',
    id: 1,
    ...fields,
  } as User,
  ...rest,
})

const earned = (ctx: ProfileBadgeContext) =>
  getEarnedProfileBadges(ctx).map((badge) => badge.id)

describe('profile badges', () => {
  it('gives a new member none', () => {
    expect(earned(context({}))).toEqual([])
  })

  it('marks five whole years, not the fifth calendar year', () => {
    expect(earned(context({ createdAt: '2021-09-20T00:00:00Z' }))).toEqual([])
    expect(earned(context({ createdAt: '2021-09-19T00:00:00Z' }))).toEqual([
      'long-time-member',
    ])
    expect(
      countYearsBetween(
        new Date(Date.UTC(2021, 8, 20)),
        new Date(Date.UTC(2026, 8, 19)),
      ),
    ).toBe(4)
  })

  it('waits for the enrollment facts before calling a profile complete', () => {
    expect(earned(context({}, { checklistComplete: true }))).toEqual([])
    expect(
      earned(
        context(
          {},
          {
            checklistComplete: true,
            eligibility: {} as ProfileBadgeContext['eligibility'],
          },
        ),
      ),
    ).toEqual(['profile-complete'])
  })
})
