import {
  buildEditorState,
  type DefaultNodeTypes,
  type SerializedHeadingNode,
  type SerializedLinkNode,
  type SerializedParagraphNode,
  type SerializedTextNode,
} from '@payloadcms/richtext-lexical'

import {
  isRichTextValue,
  getNodeText,
  getUnrenderedBlockTypes,
  type BlockRenderer,
} from '@pravahaone/payload-messaging/email'

import type { IssueContent } from '../options'

/** One document as the digest lists it. */
export type DigestItem = {
  /** The document's body, inlined when it has no page of its own. */
  body: unknown
  excerpt?: string
  title: string
  /** Absolute; absent for an email-only document. */
  url?: string
}

const text = (value: string): SerializedTextNode => ({
  detail: 0,
  format: 0,
  mode: 'normal',
  style: '',
  text: value,
  type: 'text',
  // oxlint-disable-next-line typescript/no-deprecated -- Lexical's node types require it
  version: 1,
})

const element = { direction: null, format: '', indent: 0 } as const

const paragraph = (
  children: DefaultNodeTypes[],
): SerializedParagraphNode<DefaultNodeTypes> => ({
  ...element,
  children,
  textFormat: 0,
  textStyle: '',
  type: 'paragraph',
  // oxlint-disable-next-line typescript/no-deprecated -- Lexical's node types require it
  version: 1,
})

const link = (
  url: string,
  label: string,
): SerializedLinkNode<DefaultNodeTypes> => ({
  ...element,
  children: [text(label)],
  fields: { linkType: 'custom', newTab: false, url },
  type: 'link',
  // oxlint-disable-next-line typescript/no-deprecated -- Lexical's node types require it
  version: 3,
})

const heading = (
  children: DefaultNodeTypes[],
): SerializedHeadingNode<DefaultNodeTypes> => ({
  ...element,
  children,
  tag: 'h2',
  type: 'heading',
  // oxlint-disable-next-line typescript/no-deprecated -- Lexical's node types require it
  version: 1,
})

/**
 * Returns the first paragraph of a body as plain text, for an item without a
 * description.
 */
export const buildExcerpt = (body: unknown, max = 280): string | undefined => {
  if (!isRichTextValue(body)) return undefined
  for (const node of body.root.children) {
    if (node.type !== 'paragraph') continue
    const value = getNodeText(node).trim()
    if (!value) continue
    return value.length > max ? `${value.slice(0, max - 1).trimEnd()}…` : value
  }
  return undefined
}

/**
 * Builds a digest's body as one rich-text value, as an editor would write it:
 * each item's title as a heading (a link, when the document has a page), its
 * excerpt and a link to the page. An email-only document is inlined whole,
 * since it has nowhere else to be read, unless it holds a block `blocks` has
 * no renderer for: then its excerpt stands in, so the tag's digest still goes.
 */
export const buildDigestBody = (
  items: readonly DigestItem[],
  readMore: string,
  blocks: Record<string, BlockRenderer> = {},
) => {
  const children: DefaultNodeTypes[] = []

  items.forEach((item, index) => {
    children.push(
      heading([item.url ? link(item.url, item.title) : text(item.title)]),
    )

    if (item.url) {
      if (item.excerpt) children.push(paragraph([text(item.excerpt)]))
      children.push(paragraph([link(item.url, readMore)]))
    } else if (
      isRichTextValue(item.body) &&
      getUnrenderedBlockTypes(item.body, blocks).length === 0
    ) {
      children.push(...(item.body.root.children as DefaultNodeTypes[]))
    } else if (item.excerpt) {
      children.push(paragraph([text(item.excerpt)]))
    }

    if (index < items.length - 1) {
      // oxlint-disable-next-line typescript/no-deprecated -- Lexical's node types require it
      children.push({ type: 'horizontalrule', version: 1 })
    }
  })

  return buildEditorState({ nodes: children })
}

/** Builds a digest's content in one language, for the issue. */
export const buildDigestContent = ({
  blocks,
  items,
  preheader,
  readMore,
  subject,
}: {
  blocks?: Record<string, BlockRenderer>
  items: readonly DigestItem[]
  preheader: string
  readMore: string
  subject: string
}): IssueContent => ({
  body: buildDigestBody(items, readMore, blocks),
  preheader,
  subject,
})
