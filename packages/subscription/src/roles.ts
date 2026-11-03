import type { SubscriptionAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the plugin's permissions.
 */
export const SUBSCRIPTION_PERMISSIONS = {
  manageIssueRecords: 'subscription.manageIssueRecords',
  manageSubscribers: 'subscription.manageSubscribers',
  removeSuppressions: 'subscription.removeSuppressions',
  readIssues: 'subscription.readIssues',
  resendIssues: 'subscription.resendIssues',
} as const satisfies Record<keyof SubscriptionAccess, string>
