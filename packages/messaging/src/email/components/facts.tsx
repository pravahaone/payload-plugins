import { Fragment, type ReactNode } from 'react'
import { Section, Text } from 'react-email'

import type { EmailTheme } from '../theme'

/** One line of a facts box: what it is, and what it was. */
export type Fact = {
  label: string
  /** A string, or several lines as an array of them. */
  value: ReactNode | readonly string[]
}

/**
 * The particulars a transactional message confirms (an amount and a
 * date, a place and a time), set apart on the sunken surface so a reader
 * scanning for them finds them, and a client that reads only the text
 * part still gets label over value in order.
 */
export const Facts = ({
  items,
  theme,
}: {
  items: readonly Fact[]
  theme: EmailTheme
}) => (
  <Section
    style={{
      backgroundColor: theme.colors['surface-sunken'],
      borderRadius: theme.radius,
      margin: '0 0 16px',
      padding: 16,
    }}
  >
    {items.map(({ label, value }, index) => {
      const last = index === items.length - 1
      const lines = Array.isArray(value)
        ? (value as readonly string[])
        : [value]
      return (
        <Fragment key={label}>
          <Text
            style={{
              color: theme.colors['ink-muted'],
              fontFamily: theme.fonts.body,
              fontSize: 13,
              lineHeight: 1.4,
              margin: '0 0 4px',
            }}
          >
            {label}
          </Text>
          {lines.map((line, lineIndex) => (
            <Text
              key={lineIndex}
              style={{
                color: theme.colors.ink,
                fontFamily: theme.fonts.body,
                fontSize: 16,
                lineHeight: 1.4,
                margin:
                  lineIndex < lines.length - 1
                    ? '0 0 4px'
                    : last
                      ? 0
                      : '0 0 12px',
              }}
            >
              {line as ReactNode}
            </Text>
          ))}
        </Fragment>
      )
    })}
  </Section>
)
