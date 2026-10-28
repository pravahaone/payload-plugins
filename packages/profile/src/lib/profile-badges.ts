import type { ProfileEnrichmentContext } from './profile-enrichment'

/** What a badge reads: the checklist's context, its completeness, the time. */
export type ProfileBadgeContext = ProfileEnrichmentContext & {
  /** Whether every optional step the member is eligible for is done. */
  checklistComplete: boolean
  now: Date
}

/**
 * An acknowledgment on the member's own account page, seen by them alone:
 * computed from live data and never stored, so none goes stale or is granted
 * by editing a field. Its text is message keys, full paths.
 */
export type ProfileBadge = {
  /** Message key of the sentence that says what earned it. */
  description: string
  /** A lucide icon, by its kebab-case name. */
  icon: string
  id: string
  isEarned: (ctx: ProfileBadgeContext) => boolean
  /** Message key of the badge's name. */
  label: string
  /** Arguments for both messages. */
  values?: (ctx: ProfileBadgeContext) => Record<string, number | string>
}

/** How many years a member has been one before the badge shows. */
const LONG_TIME_MEMBER_YEARS = 5

/** Returns the whole years between two dates, by the UTC calendar. */
export const yearsBetween = (from: Date, to: Date): number => {
  const years = to.getUTCFullYear() - from.getUTCFullYear()
  const before =
    to.getUTCMonth() < from.getUTCMonth() ||
    (to.getUTCMonth() === from.getUTCMonth() &&
      to.getUTCDate() < from.getUTCDate())
  return before ? years - 1 : years
}

/**
 * Profile's own badges; a site adds its own, a role's or a gift's, through
 * `AccountNudgesProvider`.
 */
export const PROFILE_BADGES: ProfileBadge[] = [
  {
    id: 'long-time-member',
    icon: 'hourglass',
    label: 'profile.badges.longTime.label',
    description: 'profile.badges.longTime.description',
    isEarned: ({ now, user }) =>
      Boolean(user.createdAt) &&
      yearsBetween(new Date(user.createdAt), now) >= LONG_TIME_MEMBER_YEARS,
    values: ({ user }) => ({
      year: String(new Date(user.createdAt).getUTCFullYear()),
    }),
  },
  {
    // Waits for the enrollment facts, so it never appears and then leaves.
    id: 'profile-complete',
    icon: 'badge-check',
    label: 'profile.badges.complete.label',
    description: 'profile.badges.complete.description',
    isEarned: ({ checklistComplete, eligibility }) =>
      eligibility !== null && checklistComplete,
  },
]

/** The badges this member has earned, in the order they are registered. */
export const getEarnedProfileBadges = (
  ctx: ProfileBadgeContext,
  badges: readonly ProfileBadge[] = PROFILE_BADGES,
): ProfileBadge[] => badges.filter((badge) => badge.isEarned(ctx))
