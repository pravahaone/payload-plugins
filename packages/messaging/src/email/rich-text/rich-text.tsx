import type { CSSProperties, ReactNode } from 'react'
import { Img, Text } from 'react-email'

import type {
  SerializedAutoLinkNode,
  SerializedBlockNode,
  SerializedInlineBlockNode,
  SerializedLinkNode,
  SerializedListItemNode,
  SerializedListNode,
  SerializedTextNode,
} from '@payloadcms/richtext-lexical'
import {
  IS_BOLD,
  IS_CODE,
  IS_HIGHLIGHT,
  IS_ITALIC,
  IS_STRIKETHROUGH,
  IS_SUBSCRIPT,
  IS_SUPERSCRIPT,
  IS_UNDERLINE,
  type SerializedLexicalNode,
} from '@payloadcms/richtext-lexical/lexical'
import {
  convertLexicalNodesToJSX,
  LinebreakJSXConverter,
  TabJSXConverter,
  type JSXConverter,
  type JSXConverterArgs,
  type JSXConverters,
} from '@payloadcms/richtext-lexical/react'

import { isFootnote, numberFootnotes, type Footnote } from '@pravahaone/shared'

import { Divider } from '../components/divider'
import { CONTENT_WIDTH } from '../components/email-layout'
import { Heading, Link, Paragraph } from '../components/typography'
import type { EmailSite } from '../context'
import type { EmailTheme } from '../theme'
import {
  isRichTextValue,
  getNodeText,
  type InternalLink,
  type UploadDocument,
} from './nodes'

/**
 * What a block renderer may draw with: the theme, the app's `site`, and a
 * renderer for rich text inside the block.
 */
export type BlockContext = {
  /** Renders a rich-text value inside the block with the same renderer. */
  richText: (content: unknown) => ReactNode
  site: EmailSite
  theme: EmailTheme
}

/** A function that renders one of the app's blocks from the block's fields. */
export type BlockRenderer = (
  fields: Record<string, unknown>,
  context: BlockContext,
) => ReactNode

export type RichTextProps = {
  /** A rich-text field's value; anything that is not one renders nothing. */
  content: unknown
  site: EmailSite
  theme: EmailTheme
  /**
   * Where an internal link points. The default is the document's stored
   * `path` under the locale, else a path from its slug: a document of
   * `pages` at the locale root, any other collection's under the
   * collection's slug. A link whose document was not populated, or whose
   * `path` is `null`, cannot be resolved and renders as its text.
   */
  hrefFor?: (link: InternalLink, site: EmailSite) => string | undefined
  /** Renderers for blocks the editor allows, by block slug. */
  blocks?: Record<string, BlockRenderer>
}

type Renderer = Required<Pick<RichTextProps, 'blocks' | 'hrefFor'>> &
  Pick<RichTextProps, 'site' | 'theme'>

const HEADINGS = { h1: 'h1', h2: 'h2', h3: 'h3' } as const

const MONOSPACE =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"

/** The largest image the card can show at twice the density of the column. */
const IMAGE_SOURCE_WIDTH = 2 * CONTENT_WIDTH

/**
 * Returns a path as an absolute URL on the app's origin; a full URL is left
 * alone.
 */
const absolute = (href: string, site: EmailSite): string =>
  href.startsWith('/') ? `${site.url}${href}` : href

const defaultHrefFor = (
  { relationTo, value }: InternalLink,
  site: EmailSite,
): string | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const { path: stored, slug } = value as { path?: unknown; slug?: unknown }
  // The address the document keeps (a page under its parent, a post under
  // its kind's segment), else one made from its slug.
  if (typeof stored === 'string' && stored) {
    return `${site.url}/${site.locale}/${stored}`
  }
  // A `null` path is a document that has no address yet.
  if (stored === null || typeof slug !== 'string') return undefined
  const path = relationTo === 'pages' ? `/${slug}` : `/${relationTo}/${slug}`
  return `${site.url}/${site.locale}${path}`
}

/**
 * Returns an element's alignment and indent as inline style; Lexical stores
 * them on the element rather than as style.
 */
const elementStyle = (node: {
  format?: unknown
  indent?: unknown
}): CSSProperties => {
  const style: CSSProperties = {}
  if (
    node.format === 'center' ||
    node.format === 'right' ||
    node.format === 'justify'
  ) {
    style.textAlign = node.format
  } else if (node.format === 'end') {
    style.textAlign = 'right'
  }
  if (typeof node.indent === 'number' && node.indent > 0) {
    style.paddingLeft = node.indent * 24
  }
  return style
}

const linkHref = (
  { fields }: SerializedAutoLinkNode | SerializedLinkNode,
  renderer: Renderer,
): string | undefined => {
  if (fields?.linkType === 'internal') {
    return fields.doc
      ? renderer.hrefFor(fields.doc as InternalLink, renderer.site)
      : undefined
  }
  return fields?.url ? absolute(fields.url, renderer.site) : undefined
}

/**
 * Returns the rendition of an upload a mail client should fetch: the smallest
 * generated size that still covers the column at twice its width, else the
 * original, sized to the card with the aspect ratio kept. The width is set
 * so Outlook, which ignores `max-width`, still fits the image to the card.
 * Absolute, as every mail URL is.
 */
export const getEmailImageSource = (
  upload: UploadDocument,
  site: EmailSite,
): { height?: number; src: string; width: number } => {
  const candidates = Object.values(upload.variants ?? {})
    .filter(
      (size): size is { url: string; width: number; height?: number } =>
        typeof size?.url === 'string' &&
        typeof size.width === 'number' &&
        size.width >= IMAGE_SOURCE_WIDTH,
    )
    .sort((a, b) => a.width - b.width)
  const source = candidates[0] ?? {
    height: upload.height,
    url: upload.url ?? '',
    width: upload.width,
  }
  const width =
    typeof source.width === 'number'
      ? Math.min(source.width, CONTENT_WIDTH)
      : CONTENT_WIDTH
  const height =
    typeof source.width === 'number' && typeof source.height === 'number'
      ? Math.round((source.height / source.width) * width)
      : undefined

  return { height, src: absolute(source.url, site), width }
}

/**
 * An upload drawn in a mail: an image sized to the card
 * ({@link getEmailImageSource}), or a link to a file by its name, at its
 * absolute URL. An upload that is not populated, or has no URL, draws
 * nothing.
 */
export const EmailUpload = ({
  alt,
  site,
  theme,
  upload,
}: {
  /** The image's description where it is placed, else the upload's `alt`. */
  alt?: null | string
  site: EmailSite
  theme: EmailTheme
  /** An upload field's value, drawn only when populated. */
  upload: unknown
}): ReactNode => {
  if (typeof upload !== 'object' || upload === null) return null
  const doc = upload as UploadDocument
  if (!doc.url) return null

  if (!doc.mimeType?.startsWith('image/')) {
    return (
      <Paragraph theme={theme}>
        <Link href={absolute(doc.url, site)} theme={theme}>
          {doc.filename ?? doc.url}
        </Link>
      </Paragraph>
    )
  }

  const source = getEmailImageSource(doc, site)

  return (
    <Img
      alt={alt || doc.alt || ''}
      height={source.height}
      src={source.src}
      style={{
        borderRadius: theme.radius,
        display: 'block',
        height: 'auto',
        margin: '0 0 16px',
        maxWidth: '100%',
      }}
      width={source.width}
    />
  )
}

/**
 * Returns a text node with its inline formatting from its format bits,
 * innermost first, and its marked language.
 */
const textElement = (
  node: SerializedTextNode,
  theme: EmailTheme,
): ReactNode => {
  const format = typeof node.format === 'number' ? node.format : 0
  let content: ReactNode = node.text ?? ''
  if (format & IS_CODE) {
    content = (
      <code
        style={{
          backgroundColor: theme.colors['surface-sunken'],
          borderRadius: 3,
          fontFamily: MONOSPACE,
          fontSize: '0.95em',
          padding: '1px 4px',
        }}
      >
        {content}
      </code>
    )
  }
  if (format & IS_HIGHLIGHT) {
    content = (
      <span style={{ backgroundColor: theme.colors['surface-sunken'] }}>
        {content}
      </span>
    )
  }
  if (format & IS_SUBSCRIPT) content = <sub>{content}</sub>
  if (format & IS_SUPERSCRIPT) content = <sup>{content}</sup>
  if (format & IS_STRIKETHROUGH) content = <s>{content}</s>
  if (format & IS_UNDERLINE) content = <u>{content}</u>
  if (format & IS_ITALIC) content = <em>{content}</em>
  if (format & IS_BOLD) content = <strong>{content}</strong>
  // A run marked with its language, as Payload's text state keeps it,
  // carries `lang`, so a mail client picks the script's font, and
  // `dir="auto"`, so its direction follows the text.
  const lang = (node as { $?: { lang?: unknown } }).$?.lang
  const marked = typeof lang === 'string' && lang ? lang : undefined
  return (
    <span dir={marked ? 'auto' : undefined} lang={marked}>
      {content}
    </span>
  )
}

/** Returns the context a block renderer draws with, bound to this render. */
const blockContext = (renderer: Renderer): BlockContext => ({
  richText: (content) => render(content, renderer),
  site: renderer.site,
  theme: renderer.theme,
})

/**
 * Returns the converters of the blocks that have a renderer in `blocks`, at
 * the root (`div`) or inline (`span`); a block with no renderer is left out.
 */
const blockConverters = (
  renderer: Renderer,
  Wrapper: 'div' | 'span',
): Record<
  string,
  JSXConverter<SerializedBlockNode | SerializedInlineBlockNode>
> =>
  Object.fromEntries(
    Object.entries(renderer.blocks).map(([blockType, renderBlock]) => [
      blockType,
      ({ node }) => (
        <Wrapper>
          {renderBlock(
            node.fields as Record<string, unknown>,
            blockContext(renderer),
          )}
        </Wrapper>
      ),
    ]),
  )

/**
 * Returns Payload's rich-text converters with the email components for every
 * node: styles inline, in the theme's colors and fonts. Alignment and indent
 * are set here, as padding a mail client keeps, so Payload's own are off.
 */
const mailConverters = (renderer: Renderer): JSXConverters => {
  const { theme } = renderer
  return {
    // A line break and a tab render as Payload's own do.
    ...LinebreakJSXConverter,
    ...TabJSXConverter,
    autolink: ({ node, nodesToJSX }) => linkElement(node, nodesToJSX, renderer),
    blocks: blockConverters(renderer, 'div'),
    heading: ({ node, nodesToJSX }) => (
      <Heading
        as={HEADINGS[node.tag as keyof typeof HEADINGS] ?? 'h4'}
        style={elementStyle(node)}
        theme={theme}
      >
        {nodesToJSX({ nodes: node.children })}
      </Heading>
    ),
    horizontalrule: <Divider theme={theme} />,
    inlineBlocks: {
      // In brackets, so the text part keeps it apart from the word. Not a
      // link: few mail clients follow one inside a message.
      footnote: ({ node }) => {
        const { number } = node as { number?: number }
        return number ? (
          <sup style={{ fontSize: '0.75em', lineHeight: 0 }}>
            {`[${number}]`}
          </sup>
        ) : null
      },
      // After it, so an app's own block of that name is drawn by the app.
      ...blockConverters(renderer, 'span'),
    },
    link: ({ node, nodesToJSX }) => linkElement(node, nodesToJSX, renderer),
    list: ({ node, nodesToJSX, parent }) =>
      listElement(node, nodesToJSX({ nodes: node.children }), {
        nested: parent.type === 'listitem',
        theme,
      }),
    listitem: ({ node, nodesToJSX, parent }) =>
      listItemElement(node, nodesToJSX({ nodes: node.children }), {
        check: (parent as Partial<SerializedListNode>).listType === 'check',
      }),
    // A blank line in the editor is spacing the margins already give.
    paragraph: ({ node, nodesToJSX }) =>
      node.children.length === 0 ? null : (
        <Paragraph style={elementStyle(node)} theme={theme}>
          {nodesToJSX({ nodes: node.children })}
        </Paragraph>
      ),
    quote: ({ node, nodesToJSX }) => (
      <blockquote
        style={{
          borderLeft: `${Math.max(theme.ruleWidth, 2)}px solid ${theme.colors.brand}`,
          margin: '0 0 16px',
          padding: '2px 0 2px 16px',
          ...elementStyle(node),
        }}
      >
        <Text
          style={{
            color: theme.colors['ink-muted'],
            fontFamily: theme.fonts.body,
            fontSize: 16,
            lineHeight: 1.6,
            margin: 0,
          }}
        >
          {nodesToJSX({ nodes: node.children })}
        </Text>
      </blockquote>
    ),
    text: ({ node }) => textElement(node, theme),
    // A node with no converter still gives its words, as a paragraph at
    // the root and a run inside one: a mail with a gap where a table was
    // is a defect the reader cannot report. A block with no renderer gives
    // nothing; `getUnrenderedBlockTypes` lets the sender find it first.
    unknown: ({ node, parent }) => {
      if (node.type === 'block' || node.type === 'inlineBlock') return null
      const text = getNodeText(node)
      if (!text) return null
      return parent.type === 'root' ? (
        <Paragraph theme={theme}>{text}</Paragraph>
      ) : (
        <span>{text}</span>
      )
    },
    upload: ({ node }) => {
      const fields = node.fields as { alt?: unknown } | undefined
      return (
        <EmailUpload
          alt={typeof fields?.alt === 'string' ? fields.alt : undefined}
          site={renderer.site}
          theme={renderer.theme}
          upload={node.value}
        />
      )
    },
  }
}

/** Returns a link with an address, or its words where none can be made. */
const linkElement = (
  node: SerializedAutoLinkNode | SerializedLinkNode,
  nodesToJSX: JSXConverterArgs['nodesToJSX'],
  renderer: Renderer,
): ReactNode => {
  const href = linkHref(node, renderer)
  const children = nodesToJSX({ nodes: node.children })
  return href ? (
    <Link href={href} theme={renderer.theme}>
      {children}
    </Link>
  ) : (
    <span>{children}</span>
  )
}

const listElement = (
  node: SerializedListNode,
  items: ReactNode,
  { nested, theme }: { nested: boolean; theme: EmailTheme },
): ReactNode => {
  const ordered = node.tag === 'ol' || node.listType === 'number'
  const check = node.listType === 'check'
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag
      style={{
        color: theme.colors.ink,
        fontFamily: theme.fonts.body,
        fontSize: 16,
        lineHeight: 1.6,
        listStyleType: check ? 'none' : undefined,
        margin: nested ? '4px 0 0' : '0 0 16px',
        paddingLeft: check ? 0 : 24,
        ...elementStyle(node),
      }}
    >
      {items}
    </Tag>
  )
}

/**
 * Returns a list item; one that holds only a sublist shows no marker of its
 * own.
 */
const listItemElement = (
  node: SerializedListItemNode,
  children: ReactNode,
  { check }: { check: boolean },
): ReactNode => {
  const only = node.children as SerializedLexicalNode[]
  const sublistOnly =
    only.length > 0 && only.every((child) => child.type === 'list')
  return (
    <li
      style={{
        listStyleType: sublistOnly ? 'none' : undefined,
        margin: '0 0 4px',
      }}
    >
      {check ? `${node.checked ? '☑' : '☐'} ` : null}
      {children}
    </li>
  )
}

const render = (content: unknown, renderer: Renderer): ReactNode =>
  isRichTextValue(content) ? (
    <>
      {convertLexicalNodesToJSX({
        converters: mailConverters(renderer),
        disableIndent: true,
        disableTextAlign: true,
        nodes: content.root.children,
        parent: content.root,
      })}
    </>
  ) : null

/** Returns the notes under a line, numbered as their references are. */
const footnoteList = (
  footnotes: readonly Footnote[],
  renderer: Renderer,
): ReactNode => (
  <>
    <Divider theme={renderer.theme} />
    {listElement(
      { listType: 'number', tag: 'ol' } as SerializedListNode,
      footnotes.map(({ note, number }) => (
        <li key={number}>{render(note, renderer)}</li>
      )),
      { nested: false, theme: renderer.theme },
    )}
  </>
)

/**
 * Returns the block types a value uses that `blocks` has no renderer for. A
 * sender checks this before rendering, since a block without a renderer
 * leaves a gap in every copy of the message.
 */
export const getUnrenderedBlockTypes = (
  content: unknown,
  blocks: Record<string, BlockRenderer> = {},
): string[] => {
  if (!isRichTextValue(content)) return []
  const missing = new Set<string>()
  const walk = (node: SerializedLexicalNode): void => {
    if (isFootnote(node)) return
    if (node.type === 'block' || node.type === 'inlineBlock') {
      const { blockType } =
        (node as SerializedBlockNode | SerializedInlineBlockNode).fields ?? {}
      if (typeof blockType === 'string' && !(blockType in blocks)) {
        missing.add(blockType)
      }
    }
    for (const child of (node as { children?: SerializedLexicalNode[] })
      .children ?? []) {
      walk(child)
    }
  }
  for (const node of content.root.children) walk(node)
  return [...missing].sort()
}

/**
 * A rich-text field's value laid out for mail: every node in the theme's
 * colors and fonts, styles inline, images sized to the card, links absolute.
 * The same tree gives the text part its links and its list markers, so
 * nothing here is rendered twice. Its footnotes are listed at its end.
 */
export const RichText = ({
  blocks = {},
  content,
  hrefFor = defaultHrefFor,
  site,
  theme,
}: RichTextProps) => {
  const renderer = { blocks, hrefFor, site, theme }
  const { footnotes, value } = numberFootnotes(content)
  return (
    <>
      {render(value, renderer)}
      {footnotes.length > 0 && footnoteList(footnotes, renderer)}
    </>
  )
}
