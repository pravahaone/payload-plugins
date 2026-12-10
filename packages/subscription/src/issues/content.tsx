import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import {
  emailImageSource,
  renderEmail,
  unrenderedBlockTypes,
  type UploadDocument,
} from '@pravahaone/payload-messaging/email'
import { siteEmailContext } from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'
import { siteLocaleCodesOf } from '@pravahaone/shared/payload'

import { NewsletterIssue } from '../email/newsletter-issue'
import type {
  IssueContent,
  IssueKind,
  ResolvedSubscriptionOptions,
} from '../options'
import type { Issue } from '../types'

/** The message in one language, as kept on the issue. */
export type IssueLocaleContent = IssueContent & {
  /** The archive copy: the message without a recipient's footer. */
  html: string
  /** Absolute, for the "view in browser" line. */
  webUrl?: string
}

/** The message in every language the site serves. */
export type IssueSnapshot = Record<string, IssueLocaleContent>

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined

/**
 * The conventional reading of a document: the fields the posts of Payload's
 * website template carry, and the content module's. A collection shaped
 * differently supplies `toIssue`.
 */
const conventionalIssue = (
  doc: Record<string, unknown>,
  collection: string,
  locale: string,
): IssueContent => {
  const meta = doc.meta as { description?: unknown } | undefined
  const newsletter = doc.newsletter as { visibility?: unknown } | undefined
  // An email-only document has no page to view in the browser.
  const onWeb = newsletter?.visibility !== 'email'
  // The credited names as one phrase in the issue's language: the content
  // plugin's byline, populated by the read, and its printed names after
  // it, else the template's authors.
  const own = [doc.byline, doc.printedByline].flatMap((list) =>
    Array.isArray(list) ? list : [],
  )
  const credited = own.length > 0 ? own : doc.populatedAuthors
  const names = Array.isArray(credited)
    ? (credited as { name?: unknown }[])
        .map((entry) => text(entry?.name))
        .filter((name): name is string => Boolean(name))
    : []
  const path = text(doc.path)
  const slug = text(doc.slug)
  const byline =
    names.length > 0
      ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
      : ''

  return {
    body: doc.content,
    byline: byline || undefined,
    image: doc.heroImage,
    preheader: text(meta?.description),
    subject: text(doc.title) ?? '',
    // At the document's stored address where the collection keeps one (a
    // post's is its kind's segment and its slug), else under the collection.
    webPath: onWeb
      ? path
        ? `/${path}`
        : slug
          ? `/${collection}/${slug}`
          : undefined
      : undefined,
  }
}

/**
 * Returns a listed collection's document as an issue's content in `locale`:
 * `null` where its `toIssue` declines, undefined where the collection is not
 * listed; throws `NotFound` where the document is missing.
 */
export const readIssueContent = async ({
  collection,
  id,
  kind,
  locale,
  options,
  payload,
  req,
}: {
  collection: string
  id: number | string
  kind: IssueKind
  locale: string
  options: ResolvedSubscriptionOptions
  payload: Payload
  req?: PayloadRequest
}): Promise<IssueContent | undefined> => {
  const listed = options.collections.find((entry) => entry.slug === collection)
  if (!listed) return undefined

  // Depth 2 so upload nodes inside the rich text arrive populated; the
  // renderer sizes an image from its document.
  const doc = (await payload.findByID({
    collection: listed.slug,
    id,
    depth: 2,
    locale: locale as TypedLocale,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as unknown as Record<string, unknown> | null

  if (!doc) return undefined

  return listed.toIssue
    ? listed.toIssue(doc, locale, { kind, payload })
    : conventionalIssue(doc, listed.slug, locale)
}

/**
 * Returns the feature image as the template takes it, from a populated
 * upload; undefined for anything but an image.
 */
const imageOf = (
  image: unknown,
  site: { locale: string; name: string; url: string },
):
  | { alt: string; height?: number; src: string; width?: number }
  | undefined => {
  if (typeof image !== 'object' || image === null) return undefined
  const upload = image as UploadDocument
  if (!upload.url || !upload.mimeType?.startsWith('image/')) return undefined
  return { alt: upload.alt ?? '', ...emailImageSource(upload, site) }
}

/**
 * Render an issue's message for one recipient, or the archive copy when no
 * recipient is given.
 */
export const renderIssueMessage = async ({
  content,
  email,
  locale,
  options,
  payload,
  postalAddress,
  preferencesUrl,
  unsubscribeUrl,
}: {
  content: IssueLocaleContent
  email?: string
  locale: string
  options: ResolvedSubscriptionOptions
  payload: Payload
  postalAddress?: string[]
  preferencesUrl?: string
  unsubscribeUrl?: string
}): Promise<{ html: string; text: string }> => {
  const context = await siteEmailContext(payload, locale)
  return renderEmail(
    <NewsletterIssue
      blocks={options.blocks}
      body={content.body}
      browserUrl={content.webUrl}
      byline={content.byline}
      context={context}
      email={email}
      heading={content.subject}
      image={imageOf(content.image, context.site)}
      postalAddress={postalAddress}
      preferencesUrl={preferencesUrl}
      preview={content.preheader}
      unsubscribeUrl={unsubscribeUrl}
    />,
  )
}

/**
 * Take the issue's content from its source in every language, and render
 * the archive copy of each. Refuses a body with a block the mail renderer
 * cannot lay out, which would leave a gap in every copy. A digest supplies
 * its own body and comes through `snapshotFrom` instead.
 */
export const takeSnapshot = async ({
  issue,
  options,
  payload,
  req,
}: {
  issue: Issue
  options: ResolvedSubscriptionOptions
  payload: Payload
  req?: PayloadRequest
}): Promise<{ error: string } | { snapshot: IssueSnapshot }> => {
  const source = issue.source
  if (!source) return { error: 'issue has no source document' }

  const collection = source.relationTo
  const id = idOf(source.value)

  const contents: Record<string, IssueContent> = {}
  for (const locale of siteLocaleCodesOf(payload)) {
    const content = await readIssueContent({
      collection,
      id,
      kind: issue.kind,
      locale,
      options,
      payload,
      req,
    })
    if (content?.body) contents[locale] = content
  }

  return snapshotFrom({ contents, options, payload })
}

/** Render the archive copy of each language's content, refusing unrenderable blocks. */
export const snapshotFrom = async ({
  contents,
  options,
  payload,
}: {
  contents: Record<string, IssueContent>
  options: ResolvedSubscriptionOptions
  payload: Payload
}): Promise<{ error: string } | { snapshot: IssueSnapshot }> => {
  const snapshot: IssueSnapshot = {}

  for (const [locale, content] of Object.entries(contents)) {
    const missing = unrenderedBlockTypes(content.body, options.blocks)
    if (missing.length > 0) {
      return {
        error: `the body uses blocks the mail renderer cannot lay out: ${missing.join(', ')}`,
      }
    }

    const webUrl = content.webPath
      ? `${payload.config.serverURL}/${locale}${content.webPath}`
      : undefined
    const localized: IssueLocaleContent = { ...content, html: '', webUrl }
    const { html } = await renderIssueMessage({
      content: localized,
      locale,
      options,
      payload,
    })
    snapshot[locale] = { ...localized, html }
  }

  if (Object.keys(snapshot).length === 0) {
    return { error: 'the source has no renderable body' }
  }

  return { snapshot }
}
