/** The path of the page that completes a double opt-in. */
export const CONFIRM_PATH = '/newsletter/confirm'

/** The path of the page a mailing's unsubscribe link opens. */
export const UNSUBSCRIBE_PATH = '/newsletter/unsubscribe'

/** The paths of the plugin's pages; the app mounts a page at each. */
export const SUBSCRIPTION_PATHS = [CONFIRM_PATH, UNSUBSCRIBE_PATH] as const
