import { getId } from '@pravahaone/shared'

import { buildPublicationPath } from '../lib/paths'
import { getPublicationOptions } from '../options'
import { ENTRIES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import { buildReaderArgs, type ReaderContext } from './read'

type Reference = { relationTo?: string; value?: unknown }

/**
 * A link to a publication or an entry, wherever it sits: a rich text's
 * link node (`fields.doc`) or a link field (`reference`). `point` rewrites
 * it as a custom link to a URL.
 */
type FoundLink = { point: (url: string) => void; target: Reference }

const ours = (target: unknown): target is Reference =>
  (target as Reference | null)?.relationTo === ENTRIES_SLUG ||
  (target as Reference | null)?.relationTo === PUBLICATIONS_SLUG

const linksIn = (value: unknown, found: FoundLink[] = []): FoundLink[] => {
  if (Array.isArray(value)) {
    for (const item of value) linksIn(item, found)
    return found
  }
  if (!value || typeof value !== 'object') return found
  const node = value as Record<string, unknown> & {
    fields?: Record<string, unknown> & { doc?: unknown; linkType?: string }
  }
  if (
    node.type === 'link' &&
    node.fields?.linkType === 'internal' &&
    ours(node.fields.doc)
  ) {
    const fields = node.fields
    found.push({
      point: (url) => {
        node.fields = { ...fields, linkType: 'custom', url }
      },
      target: fields.doc as Reference,
    })
  } else if (node.type === 'reference' && ours(node.reference)) {
    found.push({
      point: (url) => {
        node.type = 'custom'
        node.url = url
      },
      target: node.reference,
    })
  }
  for (const child of Object.values(node)) linksIn(child, found)
  return found
}

/**
 * Returns a rich text, or any document's fields (a page's blocks), with its
 * links to publications and entries rewritten to their reader paths: an
 * entry's stored path is relative to its publication, and a publication
 * sits under `basePath`, which a link rendered in the browser cannot know.
 * A link to a document the reader may not open is left as it is.
 */
export const resolvePublicationLinks = async <T>(
  context: ReaderContext,
  body: T,
): Promise<T> => {
  if (!body || typeof body !== 'object') return body
  const copy = structuredClone(body)
  const links = linksIn(copy)
  if (links.length === 0) return body

  const getIds = (collection: string) =>
    links.flatMap(({ target }) =>
      target.relationTo === collection
        ? [getId(target.value as never)].filter((id) => id !== undefined)
        : [],
    )
  const { payload, locale } = context
  const [entries, publications] = await Promise.all([
    payload.find({
      collection: ENTRIES_SLUG,
      ...buildReaderArgs(context),
      depth: 1,
      limit: 0,
      pagination: false,
      where: { id: { in: getIds(ENTRIES_SLUG) } },
    }),
    payload.find({
      collection: PUBLICATIONS_SLUG,
      ...buildReaderArgs(context),
      depth: 0,
      limit: 0,
      pagination: false,
      where: { id: { in: getIds(PUBLICATIONS_SLUG) } },
    }),
  ])
  const { basePath } = getPublicationOptions(payload)
  const addresses = new Map<string, string>()
  for (const publication of publications.docs as {
    id: unknown
    slug?: string | null
  }[]) {
    addresses.set(
      `${PUBLICATIONS_SLUG}:${String(publication.id)}`,
      buildPublicationPath(basePath, locale, publication.slug),
    )
  }
  for (const entry of entries.docs as {
    id: unknown
    path?: string | null
    publication?: unknown
  }[]) {
    const slug = (entry.publication as { slug?: string | null } | null)?.slug
    if (slug) {
      addresses.set(
        `${ENTRIES_SLUG}:${String(entry.id)}`,
        buildPublicationPath(basePath, locale, slug, entry.path),
      )
    }
  }
  for (const { point, target } of links) {
    const url = addresses.get(
      `${target.relationTo}:${String(getId(target.value as never))}`,
    )
    if (url) point(url)
  }
  return copy
}
