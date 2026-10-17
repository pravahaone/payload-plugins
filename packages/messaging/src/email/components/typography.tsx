import type { CSSProperties, ReactNode } from 'react'
import { Heading as BaseHeading, Link as BaseLink, Text } from 'react-email'

import type { EmailTheme } from '../theme'

const HEADING_SIZES = { h1: 26, h2: 21, h3: 18, h4: 16 } as const

/** A heading in the display font; `as` follows the outline, `h1` once. */
export const Heading = ({
  as = 'h1',
  children,
  style,
  theme,
}: {
  as?: keyof typeof HEADING_SIZES
  children: ReactNode
  style?: CSSProperties
  theme: EmailTheme
}) => {
  return (
    <BaseHeading
      as={as}
      style={{
        color: theme.colors.ink,
        fontFamily: theme.fonts.display,
        fontSize: HEADING_SIZES[as],
        fontWeight: 600,
        lineHeight: 1.25,
        margin: as === 'h1' ? '0 0 16px' : '28px 0 8px',
        ...style,
      }}
    >
      {children}
    </BaseHeading>
  )
}

/** Body copy at the reading size. */
export const Paragraph = ({
  children,
  muted = false,
  style,
  theme,
}: {
  children: ReactNode
  /**
   * Whether the text is secondary, in the theme's `ink-muted`, which keeps a
   * 4.5:1 contrast.
   */
  muted?: boolean
  style?: CSSProperties
  theme: EmailTheme
}) => (
  <Text
    style={{
      color: muted ? theme.colors['ink-muted'] : theme.colors.ink,
      fontFamily: theme.fonts.body,
      fontSize: muted ? 14 : 16,
      lineHeight: 1.6,
      margin: '0 0 16px',
      ...style,
    }}
  >
    {children}
  </Text>
)

/**
 * An inline link in the theme's `brand` color, underlined so that color is
 * not the only cue.
 */
export const Link = ({
  children,
  href,
  style,
  theme,
}: {
  children: ReactNode
  href: string
  style?: CSSProperties
  theme: EmailTheme
}) => (
  <BaseLink
    href={href}
    style={{
      color: theme.colors.brand,
      textDecoration: 'underline',
      ...style,
    }}
  >
    {children}
  </BaseLink>
)
