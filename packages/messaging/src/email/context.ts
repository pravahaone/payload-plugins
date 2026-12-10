import type { AppMessages } from '../options'
import type { EmailTheme } from './theme'

/** What every email carries about the app it comes from. */
export type EmailSite = {
  /** The app's name, as the header and footer print it. */
  name: string
  /** The app's absolute origin, for links and images. */
  url: string
  /** The locale the message is written in, set as the document's `lang`. */
  locale: string
}

/**
 * What a message is rendered for. Passed explicitly rather than through React
 * context: messages render inside Next's server layer, where `react` ships
 * without `createContext`, and the same tree must render under plain React
 * in tests and the preview server.
 */
export type EmailContext = {
  /**
   * The app's own strings over the plugins', the `messages` option; none in a
   * test or the preview server.
   */
  messages?: AppMessages
  site: EmailSite
  theme: EmailTheme
}
