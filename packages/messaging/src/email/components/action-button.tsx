import type { ReactNode } from 'react'
import { Button, Section } from 'react-email'

import type { EmailTheme } from '../theme'

/**
 * The one call to action a transactional message carries. A bulletproof
 * button: padding on the anchor itself, a solid `brand` background, and
 * `brand-ink` for the label, so it reads in every client without images or
 * CSS the client may drop.
 */
export const ActionButton = ({
  children,
  href,
  theme,
}: {
  children: ReactNode
  href: string
  theme: EmailTheme
}) => (
  <Section style={{ margin: '24px 0' }}>
    <Button
      href={href}
      style={{
        backgroundColor: theme.colors.brand,
        borderRadius: theme.radius,
        boxSizing: 'border-box',
        color: theme.colors['brand-ink'],
        display: 'inline-block',
        fontFamily: theme.fonts.body,
        fontSize: 16,
        fontWeight: 600,
        lineHeight: '24px',
        padding: '12px 24px',
        textDecoration: 'none',
      }}
    >
      {children}
    </Button>
  </Section>
)
