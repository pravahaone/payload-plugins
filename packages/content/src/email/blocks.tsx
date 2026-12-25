import { Text } from 'react-email'

import {
  EmailUpload,
  Heading,
  Link,
  Paragraph,
  type BlockContext,
  type BlockRenderer,
  type UploadDocument,
} from '@pravahaone/payload-messaging/email'

import { getSaying } from '../lib/saying'

/** Returns whether a link's document was read, so that it has an address. */
const isPopulated = (reference: unknown): boolean => {
  const value = (reference as { value?: unknown } | null)?.value
  return typeof value === 'object' && value !== null
}

/**
 * Renders a call to action as its text, then each link by its label in a
 * paragraph of its own. The links go through the message's rich text, so
 * they get their addresses as every link in it does.
 */
const cta: BlockRenderer = (fields, { richText }) => {
  const links = (Array.isArray(fields.links) ? fields.links : []) as {
    link?: Record<string, unknown>
  }[]
  const paragraphs = links.flatMap(({ link }) =>
    link?.label &&
    (link.type === 'custom' ? link.url : isPopulated(link.reference))
      ? [
          {
            children: [
              {
                children: [{ format: 0, text: link.label, type: 'text' }],
                fields:
                  link.type === 'custom'
                    ? { linkType: 'custom', url: link.url }
                    : { doc: link.reference, linkType: 'internal' },
                type: 'link',
              },
            ],
            type: 'paragraph',
          },
        ]
      : [],
  )
  return (
    <>
      {richText(fields.richText)}
      {richText({ root: { children: paragraphs, type: 'root' } })}
    </>
  )
}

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
const mediaBlock: BlockRenderer = (fields, { site, theme }) => (
  <EmailUpload site={site} theme={theme} upload={fields.media} />
)

const absolute = (href: string, siteUrl: string): string =>
  href.startsWith('/') ? `${siteUrl}${href}` : href

/** Returns the style of small print under a picture or a saying. */
const smallPrint = ({ theme }: BlockContext) => ({
  color: theme.colors['ink-muted'],
  fontFamily: theme.fonts.body,
  fontSize: 13,
  lineHeight: 1.5,
  margin: '-8px 0 16px',
})

/**
 * Renders a saying set off by a colored edge, with who said it and where
 * under it. A picked record not yet published renders nothing, as on the
 * page.
 */
const quote: BlockRenderer = (fields, context) => {
  const record = fields.quote as { _status?: unknown } | null | undefined
  if (typeof record === 'object' && record?._status === 'draft') return null
  const saying = getSaying(fields as Parameters<typeof getSaying>[0])
  if (!saying) return null
  const { theme } = context
  const credit = [
    saying.speaker?.name,
    saying.attribution,
    saying.work,
    saying.reference,
  ].filter(Boolean)
  return (
    <blockquote
      style={{
        borderLeft: `${Math.max(theme.ruleWidth, 2)}px solid ${theme.colors.brand}`,
        margin: '0 0 16px',
        padding: '2px 0 2px 16px',
      }}
    >
      <Text
        style={{
          color: theme.colors.ink,
          fontFamily: theme.fonts.body,
          fontSize: 17,
          lineHeight: 1.6,
          margin: 0,
          whiteSpace: 'pre-line',
        }}
      >
        {saying.text}
      </Text>
      {credit.length > 0 ? (
        <Text style={{ ...smallPrint(context), margin: '6px 0 0' }}>
          {`${credit.join(', ')}`}
        </Text>
      ) : null}
    </blockquote>
  )
}

/** Renders the pictures one under another, each with its caption. */
const gallery: BlockRenderer = (fields, context) => {
  const pictures = Array.isArray(fields.pictures)
    ? (fields.pictures as { caption?: unknown; image?: unknown }[])
    : []
  return (
    <>
      {pictures.map((picture, index) => (
        <div key={index}>
          <EmailUpload
            site={context.site}
            theme={context.theme}
            upload={picture.image}
          />
          {typeof picture.caption === 'string' && picture.caption ? (
            <Text style={smallPrint(context)}>{picture.caption}</Text>
          ) : null}
        </div>
      ))}
    </>
  )
}

/**
 * Renders a video as its poster and title, both linking to the video where
 * it is hosted, since an email client plays no embed.
 */
const videoEmbed: BlockRenderer = (fields, context) => {
  const url = typeof fields.url === 'string' ? fields.url : ''
  if (!url) return null
  const title = typeof fields.title === 'string' ? fields.title : url
  const { theme } = context
  return (
    <>
      {typeof fields.poster === 'object' && fields.poster !== null ? (
        <Link href={url} style={{ textDecoration: 'none' }} theme={theme}>
          <EmailUpload
            site={context.site}
            theme={context.theme}
            upload={fields.poster}
          />
        </Link>
      ) : null}
      <Paragraph theme={theme}>
        <Link href={url} theme={theme}>
          {`▶ ${title}`}
        </Link>
      </Paragraph>
    </>
  )
}

/** Renders files as a list of links by their labels, each with its date. */
const documents: BlockRenderer = (fields, { site, theme }) => {
  const items = Array.isArray(fields.items)
    ? (fields.items as { date?: unknown; file?: unknown; label?: unknown }[])
    : []
  const day = new Intl.DateTimeFormat(site.locale, {
    dateStyle: 'long',
    // A day-only date is stored at noon UTC.
    timeZone: 'UTC',
  })
  const rows = items.flatMap((item, index) => {
    const file = item.file as UploadDocument | null | undefined
    if (typeof file !== 'object' || !file?.url) return []
    const label = typeof item.label === 'string' && item.label
    return [
      <li key={index} style={{ margin: '0 0 4px' }}>
        <Link href={absolute(file.url, site.url)} theme={theme}>
          {label || file.filename || file.url}
        </Link>
        {typeof item.date === 'string' && item.date ? (
          <span style={{ color: theme.colors['ink-muted'] }}>
            {` · ${day.format(new Date(item.date))}`}
          </span>
        ) : null}
      </li>,
    ]
  })
  if (rows.length === 0) return null
  return (
    <>
      {typeof fields.heading === 'string' && fields.heading ? (
        <Heading as="h3" theme={theme}>
          {fields.heading}
        </Heading>
      ) : null}
      <ul
        style={{
          color: theme.colors.ink,
          fontFamily: theme.fonts.body,
          fontSize: 16,
          lineHeight: 1.6,
          margin: '0 0 16px',
          paddingLeft: 24,
        }}
      >
        {rows}
      </ul>
    </>
  )
}

/**
 * The plugin's email renderers for the blocks a post's body may hold, by
 * block slug, for `RichText`'s `blocks` and the sender's check. Each lays a
 * block out with tables and inline styles, as the rest of a message is.
 */
export const contentEmailBlocks: Record<string, BlockRenderer> = {
  banner,
  code,
  cta,
  documents,
  gallery,
  mediaBlock,
  quote,
  videoEmbed,
}
