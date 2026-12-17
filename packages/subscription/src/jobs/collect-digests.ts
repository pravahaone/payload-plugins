import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TaskConfig, TypedLocale } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { getSiteTimezone } from '@pravahaone/shared'
import {
  buildPublishedWhere,
  getDefaultLocale,
  getSiteLocaleCodes,
} from '@pravahaone/shared/payload'

import {
  buildDigestContent,
  buildExcerpt,
  type DigestItem,
} from '../digests/build-digest-body'
import { getDigestWindow } from '../digests/digest-schedule'
import { getNewsletterEmailMessages } from '../email/get-newsletter-email-messages'
import { getIssueContent, renderSnapshot } from '../issues/get-issue-content'
import { createReaderCheck } from '../issues/recipients'
import type { IssueContent, ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG } from '../slugs'
import type { TagFrequency } from '../tags/frequencies'
import { SEND_ISSUE_TASK } from './send-issue'

const COLLECT_DIGESTS_TASK = 'subscriptionCollectDigests'

type Output = { issued: number }

type DigestTag = {
  id: number | string
  newsletter?: { frequency?: TagFrequency | null } | null
  slug?: string
  title?: string
}

/** A listed document first published under a tag within a window. */
type Published = { collection: string; id: number | string }

/**
 * Returns the listed documents first published under `tagId` after `from`
 * and by `to` that mail. A digest is one message to everyone, so a document
 * only its readers get is in it only where a visitor may read it.
 */
const publishedBetween = async ({
  from,
  options,
  payload,
  req,
  tagId,
  to,
}: {
  from: Date
  options: ResolvedSubscriptionOptions
  payload: Payload
  req: PayloadRequest
  tagId: number | string
  to: Date
}): Promise<Published[]> => {
  const found: Published[] = []

  for (const { slug, tagsField } of options.collections) {
    const page = await payload.find({
      collection: slug,
      where: {
        and: [
          { [tagsField]: { equals: tagId } },
          {
            'newsletter.firstPublishedAt': {
              greater_than: from.toISOString(),
              less_than_equal: to.toISOString(),
            },
          },
          { 'newsletter.sendOnPublish': { not_equals: false } },
          { 'newsletter.visibility': { not_equals: 'web' } },
          buildPublishedWhere(payload, slug),
        ],
      },
      depth: 0,
      limit: 0,
      pagination: false,
      sort: 'newsletter.firstPublishedAt',
      overrideAccess: true,
      req,
    })

    for (const doc of page.docs) {
      const source = { collection: slug, id: doc.id }
      if (await createReaderCheck({ options, payload, source })) continue
      found.push(source)
    }
  }

  return found
}

/**
 * The `subscriptionCollectDigests` task, which collects what was first
 * published under each daily or weekly tag up to its latest slot into one
 * issue per tag, once per slot. Runs every hour; a run that finds the slot
 * taken, or nothing published, creates nothing. The digest's content is
 * composed here, and its send is queued after the cancel window.
 */
export const collectDigestsTask = (
  options: ResolvedSubscriptionOptions,
): TaskConfig<{ input: Record<string, never>; output: Output }> => ({
  slug: COLLECT_DIGESTS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'issued', type: 'number' }],
  retries: 0,
  // One run at a time: two would each find a tag's slot free and each
  // make its digest.
  concurrency: { key: () => 'subscription-collect-digests' },
  schedule: [{ cron: '0 0 * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    if (options.disabled) return { output: { issued: 0 } }
    const { payload } = req
    const now = new Date()
    let issued = 0

    const tags = await payload.find({
      collection: options.slugMap.tags,
      where: {
        and: [
          { 'newsletter.subscribable': { equals: true } },
          { 'newsletter.frequency': { in: ['daily', 'weekly'] } },
        ],
      },
      depth: 0,
      limit: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })

    for (const tag of tags.docs as unknown as DigestTag[]) {
      // One tag's fault, such as a post that cannot be read, is logged and
      // keeps no other tag from its digest.
      try {
        const frequency = tag.newsletter?.frequency ?? 'immediate'
        if (frequency === 'immediate') continue

        const previous = await payload.findOne({
          collection: ISSUES_SLUG,
          where: {
            and: [{ kind: { equals: 'digest' } }, { tags: { equals: tag.id } }],
          },
          depth: 0,
          sort: '-createdAt',
          overrideAccess: true,
          req,
          // A cancelled digest held its slot.
          trash: true,
        })
        const last = previous?.createdAt ? new Date(previous.createdAt) : null

        const window = getDigestWindow(
          frequency,
          last,
          now,
          options.digest,
          getSiteTimezone(payload),
        )
        if (!window) continue

        const published = await publishedBetween({
          ...window,
          options,
          payload,
          req,
          tagId: tag.id,
        })
        if (published.length === 0) continue

        const contents: Record<string, IssueContent> = {}

        for (const locale of getSiteLocaleCodes(payload)) {
          const localizedTag = (await payload.findByID({
            collection: options.slugMap.tags,
            id: tag.id,
            depth: 0,
            locale: locale as TypedLocale,
            overrideAccess: true,
            req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          })) as unknown as DigestTag

          const items: DigestItem[] = []
          for (const { collection, id } of published) {
            const content = await getIssueContent({
              collection,
              id,
              kind: 'digest',
              locale,
              options,
              payload,
              req,
            })
            if (!content?.body) continue
            items.push({
              body: content.body,
              excerpt: content.preheader ?? buildExcerpt(content.body),
              title: content.subject,
              url: content.webPath
                ? `${payload.config.serverURL}/${locale}${content.webPath}`
                : undefined,
            })
          }
          if (items.length === 0) continue

          const strings = getNewsletterEmailMessages(
            locale,
            getMessagingOptions(payload).messages,
          ).digest
          const values = {
            count: items.length,
            since: window.from,
            // A tag with no title in the language is named by its slug.
            tag: localizedTag.title || localizedTag.slug || '',
          }
          contents[locale] = buildDigestContent({
            blocks: options.blocks,
            items,
            preheader: formatMessage(locale, strings.preheader, values),
            readMore: strings.readMore,
            subject: formatMessage(locale, strings.subject, values),
          })
        }

        const taken = await renderSnapshot({ contents, options, payload })
        if ('error' in taken) {
          payload.logger.error({
            msg: 'Digest not issued',
            tagId: tag.id,
            error: taken.error,
          })
          continue
        }

        const sendAt = new Date(
          now.getTime() + options.cancelWindowMinutes * 60_000,
        ).toISOString()
        const defaultLocale = getDefaultLocale(payload)

        const issue = await payload.create({
          collection: ISSUES_SLUG,
          data: {
            content: taken.snapshot,
            items: published.map(({ collection, id }) => ({
              relationTo: collection,
              value: id,
            })),
            kind: 'digest',
            sendAt,
            status: 'scheduled',
            title:
              contents[defaultLocale]?.subject ??
              Object.values(contents)[0]?.subject ??
              String(tag.id),
            tags: [tag.id],
          } as never,
          overrideAccess: true,
          req,
        })

        await payload.jobs.queue({
          input: { issueId: String(issue.id) },
          req,
          task: SEND_ISSUE_TASK,
          waitUntil: new Date(sendAt),
          overrideAccess: true,
        })

        issued += 1
      } catch (error) {
        payload.logger.error({ msg: 'Digest not issued', tagId: tag.id, error })
      }
    }

    return { output: { issued } }
  },
})
