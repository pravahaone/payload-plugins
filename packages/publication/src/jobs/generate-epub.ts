import { createHash } from 'node:crypto'

import type { Payload, TaskConfig } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import { buildEpub, type EpubChapter, type EpubImage } from '../epub/build'
import { richTextToXhtml, type EmbeddedImage } from '../epub/html'
import { entryTree, type EntryNode } from '../lib/tree'
import { epubLocalesOf } from '../options'
import { ENTRIES_SLUG, FILES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import type { Publication, PublicationEntry, PublicationFile } from '../types'

export const GENERATE_EPUB_TASK = 'publicationGenerateEpub'

export type GenerateEpubInput = { locale: string; publicationId: string }
type Output = { fileId: null | string; reason?: string }

type MediaLike = {
  alt?: null | string
  filename?: null | string
  id: number | string
  mimeType?: null | string
  url?: null | string
}

const isMedia = (value: unknown): value is MediaLike =>
  Boolean(value) && typeof value === 'object' && 'id' in (value as object)

/** The bytes of an uploaded image, from wherever the site serves it. */
const fetchImage = async (
  payload: Payload,
  media: MediaLike,
): Promise<Uint8Array | undefined> => {
  if (!media.url) return undefined
  try {
    const response = await fetch(
      new URL(media.url, payload.config.serverURL).toString(),
    )
    if (!response.ok) return undefined
    return new Uint8Array(await response.arrayBuffer())
  } catch {
    return undefined
  }
}

/**
 * The images an ePub embeds, collected as the chapters are rendered so each
 * upload is fetched once however many entries use it. An image that cannot
 * be fetched is left out of the book; the entry's text stands on its own.
 */
class Images {
  private readonly byId = new Map<string, EmbeddedImage | undefined>()
  readonly files: EpubImage[] = []
  private readonly pending: Promise<void>[] = []

  /** Payload, whose site the images are fetched from. */
  constructor(private readonly payload: Payload) {}

  resolve(upload: Record<string, unknown>): EmbeddedImage | undefined {
    if (!isMedia(upload)) return undefined
    const key = String(upload.id)
    if (!this.byId.has(key)) {
      const extension = (upload.filename ?? '').split('.').pop() || 'jpg'
      const href = `images/${this.byId.size + 1}.${extension}`
      const image: EmbeddedImage = { alt: upload.alt ?? '', href }
      this.byId.set(key, image)
      this.pending.push(
        fetchImage(this.payload, upload).then((data) => {
          if (data) {
            this.files.push({
              data,
              href,
              mimetype: upload.mimeType || 'image/jpeg',
            })
          } else {
            this.byId.set(key, undefined)
          }
        }),
      )
    }
    return this.byId.get(key)
  }

  /** The hrefs that resolved to bytes; a chapter's reference to any other is dropped. */
  async settle(): Promise<Set<string>> {
    await Promise.all(this.pending)
    return new Set(this.files.map((file) => file.href))
  }
}

const stripMissingImages = (body: string, present: Set<string>): string =>
  body.replace(
    /<figure><img src="([^"]+)"[^>]*\/><\/figure>/g,
    (match, href: string) => (present.has(href) ? match : ''),
  )

/** A digest of what the book was made from, to tell a regeneration from a repeat. */
const contentHashOf = (
  publication: { updatedAt?: string },
  entries: readonly PublicationEntry[],
): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        publication.updatedAt,
        entries.map((entry) => [entry.id, entry.path, entry.updatedAt]),
      ]),
    )
    .digest('hex')

const chaptersOf = (
  nodes: readonly EntryNode[],
  depth: number,
  images: Images,
  locale: string,
): EpubChapter[] =>
  nodes.flatMap((node) => [
    {
      body: richTextToXhtml(node.entry.body, {
        image: (upload) => images.resolve(upload),
      }),
      byline: bylineOf(node.entry.byline, locale),
      depth,
      id: String(node.entry.id),
      title: node.entry.title,
    },
    ...chaptersOf(node.children, depth + 1, images, locale),
  ])

const nameOf = (record: unknown): string | undefined =>
  record &&
  typeof record === 'object' &&
  typeof (record as { name?: unknown }).name === 'string'
    ? (record as { name: string }).name
    : undefined

/** The names a byline's biographies carry, as one phrase in the book's language. */
const bylineOf = (byline: unknown, locale: string): string | undefined => {
  const names = (Array.isArray(byline) ? byline : [])
    .map(nameOf)
    .filter((name): name is string => Boolean(name))
  return names.length > 0
    ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
    : undefined
}

/**
 * Generates one language's ePub of a publication from its published
 * entries and stores it as a file of the publication. Queued when the
 * publication publishes and when one of its entries does; a run whose
 * entries have not changed since the stored file was made only clears the
 * stale flag. The previous file of the same language is deleted once the
 * new one is stored, so a reader never finds no download between the two.
 */
export const generateEpubTask: TaskConfig<{
  input: GenerateEpubInput
  output: Output
}> = {
  slug: GENERATE_EPUB_TASK,
  inputSchema: [
    { name: 'publicationId', type: 'text', required: true },
    { name: 'locale', type: 'text', required: true },
  ],
  outputSchema: [
    { name: 'fileId', type: 'text' },
    { name: 'reason', type: 'text' },
  ],
  retries: 2,
  /*
    One generation per publication and language at a time, and one pending:
    a newer queueing supersedes a pending older one with the same key, so a
    burst of publishes costs one run, and two runs never race for the same
    file name or delete each other's output.
  */
  concurrency: {
    key: ({ input }) => `epub:${input.publicationId}:${input.locale}`,
    supersedes: true,
  },
  /*
    No `req` on any call below. The jobs of one run share the runner's
    request, and the local API keeps a create's `file` and `data` on the
    request while it works, so two generations passing the same `req` wrote
    each other's bytes under each other's name. Without it every call gets
    a request of its own.
  */
  handler: async ({ input, req: { payload } }) => {
    const { locale, publicationId } = input
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    const publication = (await payload.findByID({
      collection: PUBLICATIONS_SLUG,
      id: publicationId,
      depth: 1,
      locale: locale as never,
      overrideAccess: true,
    })) as Publication
    // Nothing for a draft, a digitized edition, or a kind and language the
    // site's `epub` option leaves out: the option may have changed since
    // the job was queued.
    if (!epubLocalesOf(payload, publication).includes(locale)) {
      return {
        output: { fileId: null, reason: 'not generated for this publication' },
      }
    }

    const entries = (
      await payload.find({
        collection: ENTRIES_SLUG,
        where: {
          and: [
            { publication: { equals: publicationId } },
            // In this language or in the default one: an entry nobody has
            // translated yet is in the book in the default language.
            publishedWhere(payload, ENTRIES_SLUG, locale),
          ],
        },
        depth: 1,
        limit: 1000,
        locale: locale as never,
        pagination: false,
        overrideAccess: true,
        sort: '_order',
      })
    ).docs as PublicationEntry[]

    const contentHash = contentHashOf(publication, entries)
    const previous = await payload.find({
      collection: FILES_SLUG,
      where: {
        and: [
          { publication: { equals: publicationId } },
          { kind: { equals: 'epub' } },
          { locale: { equals: locale } },
        ],
      },
      depth: 0,
      limit: 10,
      pagination: false,
      overrideAccess: true,
    })
    const files = previous.docs as PublicationFile[]
    const current = files.find((file) => file.contentHash === contentHash)
    if (current) {
      await markGenerated(
        payload,
        publicationId,
        publication.epubGeneratedAt ?? undefined,
      )
      return { output: { fileId: String(current.id), reason: 'unchanged' } }
    }

    const images = new Images(payload)
    const cover = isMedia(publication.cover) ? publication.cover : undefined
    const coverBytes = cover ? await fetchImage(payload, cover) : undefined
    const chapters = chaptersOf(entryTree(entries), 0, images, locale)
    const present = await images.settle()
    for (const chapter of chapters)
      chapter.body = stripMissingImages(chapter.body, present)

    const bytes = buildEpub({
      // The creators are the publication's byline, never its editors' accounts.
      authors: (publication.byline ?? [])
        .map(nameOf)
        .filter((name): name is string => Boolean(name)),
      chapters,
      cover:
        cover && coverBytes
          ? {
              data: coverBytes,
              href: `images/cover.${(cover.filename ?? '').split('.').pop() || 'jpg'}`,
              mimetype: cover.mimeType || 'image/jpeg',
            }
          : undefined,
      description: publication.meta?.description ?? undefined,
      identifier: `urn:pravaha:publication:${publication.id}:${locale}`,
      images: images.files,
      language: locale,
      modified: new Date(),
      title: publication.title,
    })

    const created = await payload.create({
      collection: FILES_SLUG,
      data: {
        access: publication.access,
        contentHash,
        kind: 'epub',
        locale,
        publication: publication.id,
      },
      file: {
        data: Buffer.from(bytes),
        mimetype: 'application/epub+zip',
        name: `${publication.slug}-${locale}.epub`,
        size: bytes.byteLength,
      },
      overrideAccess: true,
    })

    for (const file of files) {
      await payload.delete({
        collection: FILES_SLUG,
        id: file.id,
        overrideAccess: true,
      })
    }
    await markGenerated(payload, publicationId, new Date().toISOString())
    return { output: { fileId: String(created.id) } }
  },
}

const markGenerated = (
  payload: Payload,
  publicationId: string,
  epubGeneratedAt: string | undefined,
) =>
  payload.update({
    collection: PUBLICATIONS_SLUG,
    id: publicationId,
    data: {
      epubGeneratedAt: epubGeneratedAt ?? new Date().toISOString(),
      epubStale: false,
    },
    context: { publicationSkip: true },
    depth: 0,
    overrideAccess: true,
  })
