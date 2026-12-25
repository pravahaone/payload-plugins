import type { DefaultNodeTypes } from '@payloadcms/richtext-lexical'
import {
  convertLexicalToHTML,
  LinkHTMLConverter,
  TextHTMLConverter,
  type HTMLConvertersFunction,
} from '@payloadcms/richtext-lexical/html'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import {
  createHeadingAnchors,
  getHeadingText,
} from '@pravahaone/payload-content/lib'

/** Escapes `&`, `<`, `>` and `"` for XML text and attribute values. */
export const escapeXml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** An image the body references, resolved to a file in the package. */
export type EmbeddedImage = {
  /** The path inside the ePub, relative to the content directory. */
  href: string
  alt: string
}

export type XhtmlOptions = {
  /**
   * Returns the href of a linked document, a file inside the ePub or a full
   * address, or nothing to render the link's text alone.
   */
  href?: (doc: { relationTo?: string; value?: unknown }) => string | undefined
  /** Resolves an upload node to an embedded image, or nothing to omit it. */
  image?: (upload: Record<string, unknown>) => EmbeddedImage | undefined
}

/** Renders a link with Payload's own link converter and the given options. */
const drawLink =
  (options: Parameters<typeof LinkHTMLConverter>[0]) =>
  (args: unknown): string =>
    (LinkHTMLConverter(options).link as (args: never) => string)(args as never)

/**
 * Returns Payload's own HTML converters, which write well-formed, escaped
 * markup with void elements closed, with four replaced: a heading carries
 * the anchor the app's pages derive from its text (`createHeadingAnchors`,
 * one per body), an upload becomes an image inside the ePub with its rich-text
 * `caption` under it, and a link to a document goes where `options.href` says,
 * or is rendered as its text where that says nothing, and a passage marked
 * with its language carries it.
 */
const converters =
  (options: XhtmlOptions): HTMLConvertersFunction<DefaultNodeTypes> =>
  ({ defaultConverters }) => {
    const anchorOf = createHeadingAnchors()
    return {
      ...defaultConverters,
      heading: ({ node, nodesToHTML }) => {
        const tag = /^h[1-6]$/.test(node.tag) ? node.tag : 'h2'
        const text = getHeadingText(node)
        const id = text ? ` id="${escapeXml(anchorOf(text))}"` : ''
        return `<${tag}${id}>${nodesToHTML({ nodes: node.children }).join('')}</${tag}>`
      },
      link: (args) => {
        const { node, nodesToHTML } = args
        if (node.fields.linkType !== 'internal') {
          return drawLink({})(args)
        }
        const href = options.href?.(
          (node.fields.doc ?? {}) as { relationTo?: string; value?: unknown },
        )
        if (!href) return nodesToHTML({ nodes: node.children }).join('')
        return drawLink({ internalDocToHref: () => href })(args)
      },
      text: (args) => {
        const text = (TextHTMLConverter.text as (args: never) => string)(
          args as never,
        )
        // Payload's text state keeps the mark; `dir` as the app's pages set it.
        const lang = (args.node as { $?: { lang?: unknown } }).$?.lang
        if (typeof lang !== 'string' || !lang) return text
        const code = escapeXml(lang)
        return `<span lang="${code}" xml:lang="${code}" dir="auto">${text}</span>`
      },
      upload: ({ node, nodesToHTML }) => {
        const { value } = node
        const upload =
          value && typeof value === 'object'
            ? (value as unknown as Record<string, unknown>)
            : undefined
        const image =
          upload && options.image ? options.image(upload) : undefined
        if (!image) return ''
        const caption = (upload?.caption as null | SerializedEditorState)?.root
        const figcaption =
          caption && getHeadingText(caption)
            ? `<figcaption>${nodesToHTML({ nodes: caption.children }).join('')}</figcaption>`
            : ''
        return `<figure><img src="${escapeXml(image.href)}" alt="${escapeXml(image.alt)}"/>${figcaption}</figure>`
      },
    }
  }

/**
 * Renders an entry's rich-text body as XHTML, one element per top-level
 * node.
 */
export const richTextToXhtml = (
  value: unknown,
  options: XhtmlOptions = {},
): string => {
  const data = value as null | SerializedEditorState
  if (!data?.root) return ''
  return convertLexicalToHTML({
    converters: converters(options),
    data,
    disableContainer: true,
  })
}
