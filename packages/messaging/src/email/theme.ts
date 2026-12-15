/** The colors of mail, named as the app's theme tokens are. */
type MailColor =
  | 'brand'
  | 'brand-ink'
  | 'ink'
  | 'ink-muted'
  | 'rule'
  | 'surface'
  | 'surface-raised'
  | 'surface-sunken'

/**
 * The app's look as mail can carry it: the colors as sRGB hex, serif or
 * sans-serif headings, and the corner radius and rule width in pixels. Mail
 * loads none of the app's CSS or fonts, so this is all of the app's theme
 * that reaches an inbox.
 */
export type MailTheme = {
  colors: Record<MailColor, string>
  display: 'sans' | 'serif'
  radius: number
  ruleWidth: number
}

/**
 * The mail theme as every component reads it: the colors, and installed
 * font stacks for the headings (`display`) and everything else (`body`).
 */
export type EmailTheme = {
  colors: Record<MailColor, string>
  fonts: { display: string; body: string }
  radius: number
  ruleWidth: number
}

const SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const SERIF = "Georgia, 'Times New Roman', serif"

/** The mail theme where the app gives none: graphite, cobalt, sans-serif. */
export const NEUTRAL_THEME: MailTheme = {
  colors: {
    brand: '#0369da',
    'brand-ink': '#fbfcfd',
    ink: '#1b1d1f',
    'ink-muted': '#595b5d',
    rule: '#dddee0',
    surface: '#fbfcfd',
    'surface-raised': '#ffffff',
    'surface-sunken': '#f2f4f5',
  },
  display: 'sans',
  radius: 8,
  ruleWidth: 1,
}

/** Returns a mail theme with the font stacks its headings and body use. */
export const resolveEmailTheme = ({
  colors,
  display,
  radius,
  ruleWidth,
}: MailTheme = NEUTRAL_THEME): EmailTheme => ({
  colors,
  fonts: { body: SANS, display: display === 'serif' ? SERIF : SANS },
  radius,
  ruleWidth,
})
