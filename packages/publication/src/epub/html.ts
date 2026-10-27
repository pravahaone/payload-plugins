import type { DefaultNodeTypes } from '@payloadcms/richtext-lexical'
import {
  convertLexicalToHTML,
  type HTMLConvertersFunction,
} from '@payloadcms/richtext-lexical/html'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { headingAnchors } from '@pravahaone/payload-content/lib'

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
  /** Resolves an upload node to an embedded image, or nothing to omit it. */
  image?: (upload: Record<string, unknown>) => EmbeddedImage | undefined
}

const textOf = (node: { children?: unknown[]; text?: unknown }): string =>
  typeof node.text === 'string'
    ? node.text
    : ((node.children ?? []) as { children?: unknown[]; text?: unknown }[])
        .map(textOf)
        .join('')

/**
 * Payload's own HTML converters, which already write well-formed, escaped
 * markup with void elements closed, with two of ours over them: a heading
 * carries the anchor the site derives from its text (`headingAnchors`, one
 * allocator per body), and an upload becomes the image embedded in the
 * book rather than a link to the site.
 */
const converters =
  (options: XhtmlOptions): HTMLConvertersFunction<DefaultNodeTypes> =>
  ({ defaultConverters }) => {
    const anchorOf = headingAnchors()
    return {
      ...defaultConverters,
      heading: ({ node, nodesToHTML }) => {
        const tag = /^h[1-6]$/.test(node.tag) ? node.tag : 'h2'
        const text = textOf(node).trim()
        const id = text ? ` id="${escapeXml(anchorOf(text))}"` : ''
        return `<${tag}${id}>${nodesToHTML({ nodes: node.children }).join('')}</${tag}>`
      },
      upload: ({ node }) => {
        const { value } = node
        const upload =
          value && typeof value === 'object'
            ? (value as unknown as Record<string, unknown>)
            : undefined
        const image =
          upload && options.image ? options.image(upload) : undefined
        if (!image) return ''
        return `<figure><img src="${escapeXml(image.href)}" alt="${escapeXml(image.alt)}"/></figure>`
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
