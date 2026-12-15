/**
 * The requests the subscriber pages and the preference center make, as plain
 * functions with no React, for any app to call. The hooks of `./client/react`
 * are built on them.
 *
 * @packageDocumentation
 */
export {
  confirmSubscription,
  fetchHeldSubscriptions,
  type HeldSubscription,
  savePreferences,
  fetchSubscribableTags,
  subscribe,
  unsubscribe,
} from './subscriptions'
