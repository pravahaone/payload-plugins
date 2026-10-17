import { Img, Section } from 'react-email'

import type { EmailTheme } from '../theme'

/**
 * One picture set on its own line (a ticket's QR code, a map), sized
 * explicitly, since a client that ignores styles still honors the
 * attributes, and centered on the surface. The alt text stands in for it
 * where images are blocked, so it says what the picture is for, not what it
 * shows; the text part leaves the picture out.
 */
export const Image = ({
  alt,
  height,
  src,
  theme,
  width,
}: {
  alt: string
  height: number
  src: string
  theme: EmailTheme
  width: number
}) => (
  <Section style={{ margin: '0 0 16px', textAlign: 'center' }}>
    <Img
      alt={alt}
      height={height}
      src={src}
      style={{
        border: `1px solid ${theme.colors.rule}`,
        borderRadius: theme.radius,
        display: 'inline-block',
        height,
        width,
      }}
      width={width}
    />
  </Section>
)
