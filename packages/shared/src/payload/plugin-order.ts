/**
 * Where each plugin runs (Payload's `order`, lower first; unordered plugins
 * are 0 and keep their place in the site's list), by what it needs to exist
 * before it runs, so a site lists the plugins in any order.
 */
export const PLUGIN_ORDER = {
  /** A platform's own plugin: the registry every module writes to, and the collections every module extends. */
  platform: -100,
  /** Delivery: the site's mail adapter wrapped and the text service installed, ahead of the modules that send through both. */
  delivery: -60,
  /** Accounts: the users collection and the profile on it, ahead of every module that adds to it. */
  accounts: -55,
  /** Money: the processor's customer on users, the inbox and the ways to pay, which every module that charges extends. */
  payments: -50,
  /** Content, beside a site's own unordered plugins. */
  content: 0,
  /** What extends content's collections: places, publications, newsletters. */
  onContent: 10,
  /** What belongs to a place and an account: a donation, a booking, an order. */
  onPlaces: 20,
  /** What covers every module's registrations: the search index, translation. */
  overAll: 100,
  /** Content's closing plugin: what reads every module's listings, searches and blocks once all are registered. */
  contentClosing: Number.MAX_SAFE_INTEGER - 1,
  /** A platform's closing plugin, after every other. */
  closing: Number.MAX_SAFE_INTEGER,
} as const
