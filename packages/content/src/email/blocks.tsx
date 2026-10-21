import { Img, Text } from 'react-email'

import {
  CONTENT_WIDTH,
  emailImageSource,
  Paragraph,
  type BlockContext,
  type BlockRenderer,
  type UploadDocument,
} from '@pravahaone/payload-messaging/email'

/** The banner's edge color, by the meaning the editor chose. */
const BANNER_EDGE: Record<string, string> = {
  error: '#b42318',
  info: '',
  success: '#067647',
  warning: '#b54708',
}

/** Renders a callout: the content set off by a colored edge. */
const banner: BlockRenderer = (fields, { richText, theme }) => {
  const style = typeof fields.style === 'string' ? fields.style : 'info'
  const edge = BANNER_EDGE[style] || theme.colors.brand
  return (
    <table
      cellPadding={0}
      cellSpacing={0}
      role="presentation"
      style={{ margin: '0 0 16px', width: '100%' }}
      width="100%"
    >
      <tbody>
        <tr>
          <td
            style={{
              backgroundColor: theme.colors['surface-sunken'],
              borderLeft: `4px solid ${edge}`,
              borderRadius: theme.radius,
              padding: '12px 16px 0',
            }}
          >
            {richText(fields.content)}
          </td>
        </tr>
      </tbody>
    </table>
  )
}

const MONOSPACE =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"

/** Renders code as written, in a monospace block that keeps line breaks. */
const code: BlockRenderer = (fields, { theme }) => {
  const source = typeof fields.code === 'string' ? fields.code : ''
  if (!source) return null
  return (
    <Text
      style={{
        backgroundColor: theme.colors['surface-sunken'],
        borderRadius: theme.radius,
        color: theme.colors.ink,
        fontFamily: MONOSPACE,
        fontSize: 13,
        lineHeight: 1.5,
        margin: '0 0 16px',
        overflowWrap: 'anywhere',
        padding: '12px 16px',
        whiteSpace: 'pre-wrap',
      }}
    >
      {source}
    </Text>
  )
}

/** Renders an image from the media library, sized to the card. */
const mediaBlock: BlockRenderer = (fields, context) =>
  uploadElement(fields.media, context)

const uploadElement = (media: unknown, { site, theme }: BlockContext) => {
  if (typeof media !== 'object' || media === null) return null
  const upload = media as UploadDocument
  if (!upload.url) return null

  if (!upload.mimeType?.startsWith('image/')) {
    return (
      <Paragraph theme={theme}>
        <a
          href={absolute(upload.url, site.url)}
          style={{ color: theme.colors.brand }}
        >
          {upload.filename ?? upload.url}
        </a>
      </Paragraph>
    )
  }

  const source = emailImageSource(upload, site)
  return (
    <Img
      alt={upload.alt ?? ''}
      height={source.height}
      src={source.src}
      style={{
        borderRadius: theme.radius,
        display: 'block',
        height: 'auto',
        margin: '0 0 16px',
        maxWidth: '100%',
      }}
      width={Math.min(source.width, CONTENT_WIDTH)}
    />
  )
}

const absolute = (href: string, siteUrl: string): string =>
  href.startsWith('/') ? `${siteUrl}${href}` : href

/**
 * The plugin's email renderers for the blocks a post's body may hold, by
 * block slug, for `RichText`'s `blocks` and the sender's check. Each lays a
 * block out with tables and inline styles, as the rest of a message is.
 */
export const contentEmailBlocks: Record<string, BlockRenderer> = {
  banner,
  code,
  mediaBlock,
}
