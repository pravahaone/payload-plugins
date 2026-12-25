import type { Payload, TaskConfig } from 'payload'

import { getBylineNames, formatByline } from '@pravahaone/payload-content/lib'
import { getId } from '@pravahaone/shared'
import { buildPublishedWhere } from '@pravahaone/shared/payload'

import {
  buildEpub,
  getChapterFileName,
  type EpubChapter,
  type EpubImage,
} from '../epub/build-epub'
import { getGlossaryUrl } from '../epub/get-glossary-url'
import { richTextToXhtml, type EmbeddedImage } from '../epub/rich-text-to-xhtml'
import { extractHeadings } from '../lib/headings'
import {
  getEntryNumbers,
  buildEntryTree,
  flattenTree,
  type EntryNode,
} from '../lib/tree'
import {
  getEpubLocales,
  isKindNumbered,
  getPublicationOptions,
} from '../options'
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
  variants?: null | Record<string, null | { url?: null | string } | undefined>
}

/** How long one image may take to download before the ePub leaves it out. */
const IMAGE_TIMEOUT_MS = 15_000

const isMedia = (value: unknown): value is MediaLike =>
  Boolean(value) && typeof value === 'object' && 'id' in (value as object)

/**
 * Fetches an uploaded image's bytes from the app's URL: its `large` variant
 * where the upload collection makes one, else the original. Returns nothing
 * on an error or once `IMAGE_TIMEOUT_MS` has passed.
 */
export const fetchImage = async (
  payload: Payload,
  media: MediaLike,
): Promise<Uint8Array | undefined> => {
  const url = media.variants?.large?.url ?? media.url
  if (!url) return undefined
  try {
    const response = await fetch(
      new URL(url, payload.config.serverURL).toString(),
      { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) },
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
 * be fetched is left out; the entry's text is kept.
 */
class Images {
  private readonly byId = new Map<string, EmbeddedImage | undefined>()
  readonly files: EpubImage[] = []
  private readonly pending: Promise<void>[] = []

  /** Payload, whose `serverURL` relative image URLs are fetched from. */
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

  /**
   * Waits for every fetch and returns the hrefs that got bytes; the caller
   * drops a chapter's reference to any other.
   */
  async settle(): Promise<Set<string>> {
    await Promise.all(this.pending)
    return new Set(this.files.map((file) => file.href))
  }
}

/**
 * Returns a chapter's body without the images that are not in the ePub. The
 * caption of such an image is text of the entry, so it stays.
 */
export const stripMissingImages = (
  body: string,
  present: Set<string>,
): string =>
  body
    .replace(/<img src="([^"]+)"[^>]*\/>/g, (match, href: string) =>
      present.has(href) ? match : '',
    )
    .replaceAll('<figure></figure>', '')

const buildChapters = (
  nodes: readonly EntryNode[],
  depth: number,
  images: Images,
  locale: string,
  href: (doc: { relationTo?: string; value?: unknown }) => string | undefined,
  numbers: ReadonlyMap<string, string>,
): EpubChapter[] =>
  nodes.flatMap((node) => [
    {
      body: richTextToXhtml(node.entry.body, {
        href,
        image: (upload) => images.resolve(upload),
      }),
      byline: formatByline(node.entry, locale) || undefined,
      depth,
      id: String(node.entry.id),
      sections: extractHeadings(node.entry.body)
        .filter((heading) => heading.level === 2)
        .map(({ id, text }) => ({ id, title: text })),
      title: [numbers.get(String(node.entry.id)), node.entry.title]
        .filter(Boolean)
        .join(' '),
    },
    ...buildChapters(node.children, depth + 1, images, locale, href, numbers),
  ])

/**
 * The `publicationGenerateEpub` task, which builds one locale's ePub of a
 * publication from its published entries and stores it in
 * `publication-files`, with the time its entries were read. The previous
 * file of that locale is deleted only once the new one is stored, so the
 * download never goes missing in between.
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
    request, and the Local API keeps a create's `file` and `data` on the
    request while it works, so two generations given the same `req` would
    store each other's bytes under each other's name. Without it every call
    gets a request of its own.
  */
  handler: async ({ input, req: { payload } }) => {
    const { locale, publicationId } = input
    // Cast to the plugin's type: an app with no generated types gets the
    // fallback rather than Payload's untyped document.
    const publication = (await payload.findByID({
      collection: PUBLICATIONS_SLUG,
      id: publicationId,
      depth: 1,
      locale: locale as never,
      overrideAccess: true,
    })) as Publication
    // Nothing for a draft, a digitized publication, or a kind and locale the
    // `epub` option leaves out: the option may have changed since the job
    // was queued.
    if (!getEpubLocales(payload, publication).includes(locale)) {
      return {
        output: { fileId: null, reason: 'not generated for this publication' },
      }
    }

    // Before the entries are read: a change made while the book is built
    // leaves it out of date.
    const builtFrom = new Date().toISOString()
    const entries = (
      await payload.find({
        collection: ENTRIES_SLUG,
        where: {
          and: [
            { publication: { equals: publicationId } },
            // In this language or in the default one: an entry nobody has
            // translated yet is in the book in the default language.
            buildPublishedWhere(payload, ENTRIES_SLUG, locale),
          ],
        },
        depth: 1,
        limit: 0,
        locale: locale as never,
        pagination: false,
        overrideAccess: true,
        sort: ['_order', 'createdAt'],
      })
    ).docs as PublicationEntry[]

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
      limit: 0,
      pagination: false,
      overrideAccess: true,
    })
    const files = previous.docs as PublicationFile[]
    const images = new Images(payload)
    const cover = isMedia(publication.cover) ? publication.cover : undefined
    const coverBytes = cover ? await fetchImage(payload, cover) : undefined
    const tree = buildEntryTree(entries)
    // A link to an entry of the book goes to its chapter's file, and a term
    // to the glossary page.
    const chapterFiles = new Map(
      flattenTree(tree).map(({ entry }, index) => [
        String(entry.id),
        getChapterFileName(index),
      ]),
    )
    const chapters = buildChapters(
      tree,
      0,
      images,
      locale,
      (doc) =>
        doc.relationTo === ENTRIES_SLUG
          ? chapterFiles.get(String(getId(doc.value as never)))
          : getGlossaryUrl(payload, doc, locale),
      isKindNumbered(payload, publication.kind)
        ? getEntryNumbers(tree)
        : new Map(),
    )
    const present = await images.settle()
    for (const chapter of chapters)
      chapter.body = stripMissingImages(chapter.body, present)

    const bytes = buildEpub({
      // The creators are the publication's byline, never its editors' accounts.
      authors: getBylineNames(publication),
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
      // Built from the app's URL and the publication's id, so a change of
      // slug keeps it.
      identifier: `${new URL(getPublicationOptions(payload).basePath, payload.config.serverURL || 'http://localhost').toString()}/${String(publication.id)}/${locale}`,
      images: images.files,
      language: locale,
      modified: new Date(),
      title: publication.title,
    })

    const created = await payload.create({
      collection: FILES_SLUG,
      data: {
        builtFrom,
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
    await markGenerated(payload, publicationId)
    return { output: { fileId: String(created.id) } }
  },
}

/**
 * Stamps `epubGeneratedAt` on the publication's stored row through the
 * adapter, which leaves an editor's pending draft alone.
 */
const markGenerated = (payload: Payload, publicationId: string) =>
  payload.db.updateOne({
    collection: PUBLICATIONS_SLUG,
    data: { epubGeneratedAt: new Date().toISOString() },
    id: publicationId,
    returning: false,
  })
