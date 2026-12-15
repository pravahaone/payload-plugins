/**
 * The plugin's resolved options, its collections' slugs, the paths of its
 * pages and the task that schedules an issue, without loading the rest of
 * the plugin.
 *
 * @packageDocumentation
 */
export { getSubscriptionOptions } from './options'
export { SUBSCRIPTION_PATHS } from './paths'
export {
  ISSUES_SLUG,
  SCHEDULE_ISSUE_TASK,
  SUBSCRIBERS_SLUG,
  SUPPRESSIONS_SLUG,
} from './slugs'
