import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import {
  getEmailImageSource,
  Link,
  Paragraph,
  renderEmail,
  renderEmailTemplate,
  getUnrenderedBlockTypes,
  type BlockRenderer,
  type UploadDocument,
} from '@pravahaone/payload-messaging/email'
import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'
import { getId } from '@pravahaone/shared'
import { getSiteLocaleCodes } from '@pravahaone/shared/payload'

import { getNewsletterEmailMessages } from '../email/get-newsletter-email-messages'
import { NewsletterIssue } from '../email/newsletter-issue'
import type {
  IssueContent,
  IssueKind,
  ResolvedSubscriptionOptions,
} from '../options'
import type { Issue } from '../types'

/** The element an email renders from, as `renderEmail` takes it. */
type IssueElement = Parameters<typeof renderEmail>[0]

/** The message in one language, as kept on the issue. */
export type IssueLocaleContent = IssueContent & {
  /** The archive copy: the message without a recipient's footer. */
  html: string
  /** The page's absolute URL, for the "view in browser" line. */
  webUrl?: string
}

/** The message in every language the app serves. */
export type IssueSnapshot = Record<string, IssueLocaleContent>

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined

/**
 * Returns an issue's content from the fields of the posts of Payload's
 * website template and of the content plugin's; a collection of another
 * shape supplies `toIssue`.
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
export const getIssueContent = async ({
  collection,
  draft,
  id,
  kind,
  locale,
  options,
  payload,
  req,
}: {
  collection: string
  /** The latest version, a draft included, as a test mail reads it. */
  draft?: boolean
  id: number | string
  kind: IssueKind
  locale: string
  options: ResolvedSubscriptionOptions
  payload: Payload
  req?: PayloadRequest
}): Promise<IssueContent | null | undefined> => {
  const listed = options.collections.find((entry) => entry.slug === collection)
  if (!listed) return undefined

  // Depth 2 so upload nodes inside the rich text arrive populated; the
  // renderer sizes an image from its document.
  const doc = (await payload.findByID({
    collection: listed.slug,
    id,
    depth: 2,
    draft,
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
const getImage = (
  image: unknown,
  site: { locale: string; name: string; url: string },
):
  | { alt: string; height?: number; src: string; width?: number }
  | undefined => {
  if (typeof image !== 'object' || image === null) return undefined
  const upload = image as UploadDocument
  if (!upload.url || !upload.mimeType?.startsWith('image/')) return undefined
  return { alt: upload.alt ?? '', ...getEmailImageSource(upload, site) }
}

/**
 * Builds an issue's message for one recipient, or the archive copy when no
 * recipient is given.
 */
const issueMessage = async ({
  content,
  email,
  locale,
  options,
  payload,
  postalAddress,
  preferencesUrl,
  topics,
  unsubscribeUrl,
}: {
  content: IssueLocaleContent
  email?: string
  locale: string
  options: ResolvedSubscriptionOptions
  payload: Payload
  postalAddress?: string[]
  preferencesUrl?: string
  topics?: { name: string; unsubscribeUrl: string }[]
  unsubscribeUrl?: string
}): Promise<IssueElement> => {
  const context = await buildSiteEmailContext(payload, locale)
  const { webUrl } = content
  // A block with no email renderer is a line that links to the page, where
  // the document has one.
  const onSite: BlockRenderer = (_, { theme }) => (
    <Paragraph muted theme={theme}>
      <Link href={webUrl!} theme={theme}>
        {getNewsletterEmailMessages(locale, context.messages).issue.onSite}
      </Link>
    </Paragraph>
  )
  const blocks = webUrl
    ? {
        ...Object.fromEntries(
          getUnrenderedBlockTypes(content.body, options.blocks).map((type) => [
            type,
            onSite,
          ]),
        ),
        ...options.blocks,
      }
    : options.blocks
  return (
    <NewsletterIssue
      blocks={blocks}
      body={content.body}
      browserUrl={content.webUrl}
      byline={content.byline}
      context={context}
      email={email}
      heading={content.subject}
      image={getImage(content.image, context.site)}
      postalAddress={postalAddress}
      preferencesUrl={preferencesUrl}
      preview={content.preheader}
      topics={topics}
      unsubscribeUrl={unsubscribeUrl}
    />
  )
}

/**
 * Renders an issue's message for one recipient, or the archive copy when no
 * recipient is given.
 */
export const renderIssueMessage = async (
  args: Parameters<typeof issueMessage>[0],
): Promise<{ html: string; text: string }> =>
  renderEmail(await issueMessage(args))

/**
 * Returns what renders one issue for each reader of a mailing. The message
 * is rendered once for each language and set of topics, and each reader's
 * address and unsubscribe links are filled into it. Made once per run of
 * the send job, for one issue.
 */
export const createIssueRenderer = ({
  options,
  payload,
  postalAddress,
}: {
  options: ResolvedSubscriptionOptions
  payload: Payload
  postalAddress?: string[]
}) => {
  const templates = new Map<
    string,
    Promise<
      (values: { email: string; unsubscribeUrl: string }) => {
        html: string
        text: string
      }
    >
  >()
  return async ({
    content,
    email,
    locale,
    topics,
    unsubscribeUrl,
  }: {
    content: IssueLocaleContent
    email: string
    locale: string
    /** The issue's tags the reader holds, each named in their language. */
    topics: { id: number | string; name: string }[]
    unsubscribeUrl: string
  }): Promise<{ html: string; text: string }> => {
    const key = [locale, ...topics.map((topic) => topic.id)].join(' ')
    if (!templates.has(key)) {
      templates.set(
        key,
        renderEmailTemplate(['email', 'unsubscribeUrl'], (slot) =>
          issueMessage({
            content,
            email: slot.email,
            locale,
            options,
            payload,
            postalAddress,
            preferencesUrl: `${payload.config.serverURL}/${locale}${options.accountPath}`,
            topics: topics.map((topic) => ({
              name: topic.name,
              unsubscribeUrl: `${slot.unsubscribeUrl}&tag=${encodeURIComponent(String(topic.id))}`,
            })),
            unsubscribeUrl: slot.unsubscribeUrl,
          }),
        ),
      )
    }
    return (await templates.get(key)!)({ email, unsubscribeUrl })
  }
}

/**
 * Takes the issue's content from its source in every published language and
 * renders the archive copy of each. A block with no email renderer becomes a
 * link to the page; a document with no page and such a block is refused. A
 * digest has its own body and uses `renderSnapshot` instead.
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
}): Promise<
  { declined: true } | { error: string } | { snapshot: IssueSnapshot }
> => {
  const source = issue.source
  if (!source) return { error: 'issue has no source document' }

  const collection = source.relationTo
  const id = getId(source.value)

  // What was unpublished since the issue was made is not sent: a language
  // unpublished on its own is left out, and with every one unpublished
  // the issue goes. A status per language is Payload's `localizeStatus`.
  const { _status: status } = ((await payload.findByID({
    collection: collection as never,
    depth: 0,
    disableErrors: true,
    id: id!,
    locale: 'all',
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
    select: { _status: true } as never,
  })) ?? {}) as { _status?: unknown }
  const publishedIn = (locale: string): boolean =>
    status === undefined ||
    (typeof status === 'string'
      ? status === 'published'
      : (status as Record<string, unknown> | null)?.[locale] === 'published')
  const locales = getSiteLocaleCodes(payload).filter(publishedIn)
  if (locales.length === 0) return { declined: true }

  const contents: Record<string, IssueContent> = {}
  for (const locale of locales) {
    const content = await getIssueContent({
      collection,
      id,
      kind: issue.kind,
      locale,
      options,
      payload,
      req,
    })
    // The source's own `toIssue` says there is nothing to send.
    if (content === null) return { declined: true }
    if (content?.body) contents[locale] = content
  }

  return renderSnapshot({ contents, options, payload })
}

/**
 * Renders the archive copy of each language's content; refuses a block with
 * no email renderer where there is no page to link to.
 */
export const renderSnapshot = async ({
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
    const webUrl = content.webPath
      ? `${payload.config.serverURL}/${locale}${content.webPath}`
      : undefined
    const missing = getUnrenderedBlockTypes(content.body, options.blocks)
    if (missing.length > 0 && !webUrl) {
      return {
        error: `the body uses blocks the mail renderer cannot lay out: ${missing.join(', ')}`,
      }
    }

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
