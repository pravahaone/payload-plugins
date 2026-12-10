/**
 * The `order` of each kind of plugin (Payload's, lower first; a plugin
 * without one is 0 and keeps its place in the app's list), by what must
 * exist before it runs, so an app may list its plugins in any order.
 */
export const PLUGIN_ORDER = {
  /** First: a base plugin with a registry and collections others extend. */
  platform: -100,
  /** Delivery: the mail adapter wrapped and the text service installed. */
  delivery: -60,
  /** Accounts: the users collection and its profile, which others extend. */
  accounts: -55,
  /** Payments: the processor's customer, the inbox and the ways to pay. */
  payments: -50,
  /** Content, beside an app's own unordered plugins. */
  content: 0,
  /** What extends content's collections: places, publications, newsletters. */
  onContent: 10,
  /** What belongs to a place or an account: a donation, a booking. */
  onPlaces: 20,
  /** What mails the documents of the plugins before it: newsletters. */
  onModules: 30,
  /** What reads every plugin's registrations: search index, translation. */
  overAll: 100,
  /** Content's closing plugin, which reads every plugin's registrations. */
  contentClosing: Number.MAX_SAFE_INTEGER - 1,
  /** The app's closing plugin, after every other. */
  closing: Number.MAX_SAFE_INTEGER,
} as const
