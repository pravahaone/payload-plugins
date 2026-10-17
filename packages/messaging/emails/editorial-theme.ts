import type { MailTheme } from '../src/email'

/** A serif look on a warm palette, for the previews and the tests that render them. */
export const EDITORIAL_THEME: MailTheme = {
  colors: {
    brand: '#821829',
    'brand-ink': '#fffbf1',
    ink: '#1f1d17',
    'ink-muted': '#5e5a53',
    rule: '#1f1d17',
    surface: '#fffbf1',
    'surface-raised': '#ffffff',
    'surface-sunken': '#faf3e3',
  },
  display: 'serif',
  radius: 0,
  ruleWidth: 2,
}
