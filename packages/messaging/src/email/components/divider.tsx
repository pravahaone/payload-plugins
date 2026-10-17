import { Hr } from 'react-email'

import type { EmailTheme } from '../theme'

/** A horizontal rule in the theme's `rule` color at its `ruleWidth`. */
export const Divider = ({ theme }: { theme: EmailTheme }) => (
  <Hr
    style={{
      border: 'none',
      borderTop: `${theme.ruleWidth}px solid ${theme.colors.rule}`,
      margin: '24px 0',
    }}
  />
)
