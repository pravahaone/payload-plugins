import type { User } from '../types'

/**
 * Returns whether the user has yet to accept `currentTermsVersion`, if one is
 * set: equality, not order, as a version is free text. Shared by server and
 * client.
 */
export const needsTermsAcceptance = (
  user: Pick<User, 'termsAcceptedVersion'> | null | undefined,
  currentTermsVersion: string | null | undefined,
): boolean =>
  Boolean(
    currentTermsVersion &&
    user &&
    user.termsAcceptedVersion !== currentTermsVersion,
  )

/**
 * A member's answer on reminders of the optional steps: it sets the reminder
 * outside the account area and the avatar's count, never the checklist or
 * what is required. Kept in the browser, sparing a schema change: one device.
 */
export type NudgeReminders =
  | { mode: 'later'; until: number }
  | { mode: 'off' }
  | { mode: 'on' }

/** How long "remind me later" keeps the reminder away. */
export const NUDGE_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

/** Returns where a member's answer is kept in `localStorage`. */
export const buildNudgeRemindersKey = (userId: number | string): string =>
  `pravaha:account-nudges:${userId}`

/** Reads a stored answer; anything unreadable means nothing was said. */
export const parseNudgeReminders = (
  stored: null | string | undefined,
): NudgeReminders => {
  if (!stored) return { mode: 'on' }
  try {
    const value = JSON.parse(stored) as Partial<{
      mode: string
      until: number
    }>
    if (value.mode === 'off') return { mode: 'off' }
    if (value.mode === 'later' && typeof value.until === 'number') {
      return { mode: 'later', until: value.until }
    }
  } catch {
    // Falls through: a value this plugin did not write.
  }
  return { mode: 'on' }
}

/** Returns whether the reminder outside the account area may show now. */
export const shouldShowReminder = (
  reminders: NudgeReminders,
  now: number,
): boolean =>
  reminders.mode === 'on' ||
  (reminders.mode === 'later' && now >= reminders.until)

/**
 * Returns the avatar's number: required steps always, optional ones until
 * reminders are off, as a number that never clears stops being read.
 */
export const countOutstandingNudges = ({
  openOptional,
  reminders,
  required,
}: {
  openOptional: number
  reminders: NudgeReminders
  required: number
}): number => required + (reminders.mode === 'off' ? 0 : openOptional)
