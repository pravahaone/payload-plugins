import type { SubscriptionAccess } from './options'

/**
 * The capability name for each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const SUBSCRIPTION_PERMISSIONS = {
  manageIssueRecords: 'subscription.manageIssueRecords',
  manageSubscribers: 'subscription.manageSubscribers',
  removeSuppressions: 'subscription.removeSuppressions',
  readIssues: 'subscription.readIssues',
  resendIssues: 'subscription.resendIssues',
} as const satisfies Record<keyof SubscriptionAccess, string>
