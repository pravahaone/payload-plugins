import type { User } from '../types'
import type { EnrollmentEligibility } from './enrollment-eligibility'

/** What the checklist's items read. */
export type ProfileEnrichmentContext = {
  /** From `useEnrollmentEligibility`; null while it is still loading. */
  eligibility: EnrollmentEligibility | null
  /** What other plugins know about the member, keyed by plugin. */
  modules: Record<string, Record<string, unknown>>
  user: User
}

/**
 * One optional step on every account page's checklist, computed from live
 * data, never stored or dismissed. Its text is message keys, full paths.
 */
export type ProfileEnrichmentItem = {
  /** Message key of the action's label. */
  actionLabel: string
  /** Message key of the sentence that says why. */
  description: string
  /** A link for an item off the Profile tab, from the locale. */
  href?: (locale: string) => string
  id: string
  isComplete: (ctx: ProfileEnrichmentContext) => boolean
  isEligible: (ctx: ProfileEnrichmentContext) => boolean
  /**
   * The id of an element on the Profile tab, its first input focused; from
   * another tab, the link's fragment. Unused with `href`.
   */
  targetId?: string
  /** Message key of the item's name. */
  title: string
}

/**
 * The plugin's own steps, in the order every surface shows them: another
 * address, the ways in, then the name. An app or a plugin may add its own,
 * which follow.
 */
export const PROFILE_ENRICHMENT_ITEMS: ProfileEnrichmentItem[] = [
  {
    // Open while the account holds one address.
    id: 'another-address',
    title: 'profile.nudges.items.anotherAddress.title',
    description: 'profile.nudges.items.anotherAddress.description',
    actionLabel: 'profile.nudges.items.anotherAddress.action',
    // The email addresses card's add button.
    targetId: 'account-emails-add',
    isComplete: ({ user }) => (user.emails ?? []).length > 1,
    isEligible: () => true,
  },
  {
    id: 'passkey',
    title: 'profile.nudges.items.passkey.title',
    description: 'profile.nudges.items.passkey.description',
    actionLabel: 'profile.nudges.items.passkey.action',
    href: (locale: string) => `/${locale}/account/security#account-passkeys`,
    isComplete: ({ eligibility }) => Boolean(eligibility?.hasPasskey),
    isEligible: ({ eligibility }) => Boolean(eligibility?.canAddPasskey),
  },
  {
    // Only with a password, the one sign-in the second factor guards.
    id: 'two-factor',
    title: 'profile.nudges.items.twoFactor.title',
    description: 'profile.nudges.items.twoFactor.description',
    actionLabel: 'profile.nudges.items.twoFactor.action',
    href: (locale: string) => `/${locale}/account/security#account-two-factor`,
    isComplete: ({ user }) =>
      Boolean((user as User & { twoFactorEnabled?: boolean }).twoFactorEnabled),
    isEligible: ({ eligibility }) => Boolean(eligibility?.hasPassword),
  },
  {
    // A second step by email or text alone: whoever holds the mailbox that
    // resets the password reads the code too.
    id: 'stronger-second-step',
    title: 'profile.nudges.items.strongerSecondStep.title',
    description: 'profile.nudges.items.strongerSecondStep.description',
    actionLabel: 'profile.nudges.items.strongerSecondStep.action',
    href: (locale: string) => `/${locale}/account/security#account-two-factor`,
    isComplete: ({ eligibility, user }) =>
      Boolean(
        eligibility?.hasPasskey ||
        (user as User & { authenticatorApp?: boolean }).authenticatorApp,
      ),
    isEligible: ({ eligibility, user }) =>
      Boolean(
        eligibility?.canEnroll &&
        (user as User & { twoFactorEnabled?: boolean }).twoFactorEnabled,
      ),
  },
  {
    id: 'name',
    title: 'profile.nudges.items.name.title',
    description: 'profile.nudges.items.name.description',
    actionLabel: 'profile.nudges.items.name.action',
    targetId: 'account-name',
    isComplete: ({ user }) =>
      Boolean(user.givenName?.trim() || user.familyName?.trim()),
    isEligible: () => true,
  },
  // No avatar step: the avatar comes from a linked account or Gravatar, with
  // nothing to do here.
]

/**
 * Returns the items this member is eligible for, each with whether it is done.
 */
export const getProfileEnrichmentChecklist = (
  ctx: ProfileEnrichmentContext,
  items: readonly ProfileEnrichmentItem[] = PROFILE_ENRICHMENT_ITEMS,
): { complete: boolean; item: ProfileEnrichmentItem }[] =>
  items
    .filter((item) => item.isEligible(ctx))
    .map((item) => ({ complete: item.isComplete(ctx), item }))

/**
 * One optional step as data, for a page, a mail or an app alike: whether it
 * is done, its text as message keys, and where the member acts on it.
 */
export type OptionalStep = Pick<
  ProfileEnrichmentItem,
  'actionLabel' | 'description' | 'id' | 'targetId' | 'title'
> & {
  complete: boolean
  /** The page the member acts on, from the app's root, with its fragment. */
  href: string
}

/** A member's optional steps in order, and the first one still open. */
export type OptionalSteps = {
  firstOpen: null | OptionalStep
  steps: OptionalStep[]
}

/** What the server answers about a member's optional steps. */
export type OptionalStepsAnswer = OptionalSteps & {
  /** The facts the steps were read from. */
  eligibility: EnrollmentEligibility
}

/**
 * Builds the member's optional steps as data, in the items' order, with the
 * first open one: the one every surface names. A step on the Profile tab
 * links there with its target as the fragment.
 */
export const buildOptionalSteps = (
  ctx: ProfileEnrichmentContext,
  locale: string,
  items: readonly ProfileEnrichmentItem[] = PROFILE_ENRICHMENT_ITEMS,
): OptionalSteps => {
  const steps = getProfileEnrichmentChecklist(ctx, items).map(
    ({ complete, item }): OptionalStep => ({
      id: item.id,
      complete,
      title: item.title,
      description: item.description,
      actionLabel: item.actionLabel,
      href: item.href
        ? item.href(locale)
        : `/${locale}/account#${item.targetId ?? ''}`,
      ...(item.targetId && !item.href ? { targetId: item.targetId } : {}),
    }),
  )
  return { firstOpen: steps.find((step) => !step.complete) ?? null, steps }
}
