import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TaskConfig, TypedLocale } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { messagingOptions } from '@pravahaone/payload-messaging/server'
import {
  publishedWhere,
  defaultLocaleOf,
  siteLocaleCodesOf,
} from '@pravahaone/shared/payload'

import { digestContent, excerptOf, type DigestItem } from '../digests/compose'
import { digestDueAt, digestPeriodMs } from '../digests/schedule'
import { newsletterEmailMessages } from '../email/messages'
import { readIssueContent, snapshotFrom } from '../issues/content'
import { readersOf } from '../issues/recipients'
import type { IssueContent, ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG } from '../slugs'
import type { TagFrequency } from '../tags/frequencies'
import { SEND_ISSUE_TASK } from './send-issue'

const COLLECT_DIGESTS_TASK = 'subscriptionCollectDigests'

type Output = { issued: number }

type DigestTag = {
  id: number | string
  newsletter?: { frequency?: TagFrequency | null } | null
  title?: string
}

/** A document of a listed collection that published under a tag in a window. */
type Published = { collection: string; id: number | string }

/**
 * What published under `tagId` since `since`: documents of the listed
 * collections whose first publish fell in the window and which mail. A
 * digest is one message to everyone, so a document only its readers get
 * is in it only where a visitor may read it.
 */
const publishedSince = async ({
  options,
  payload,
  req,
  since,
  tagId,
}: {
  options: ResolvedSubscriptionOptions
  payload: Payload
  req: PayloadRequest
  since: Date
  tagId: number | string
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
              greater_than: since.toISOString(),
            },
          },
          { 'newsletter.sendOnPublish': { not_equals: false } },
          { 'newsletter.visibility': { not_equals: 'web' } },
          publishedWhere(payload, slug),
        ],
      },
      depth: 0,
      limit: 200,
      pagination: false,
      sort: 'newsletter.firstPublishedAt',
      overrideAccess: true,
      req,
    })

    for (const doc of page.docs) {
      const source = { collection: slug, id: doc.id }
      if (await readersOf({ options, payload, source })) continue
      found.push(source)
    }
  }

  return found
}

/**
 * Collect what published under each digest tag since its last digest
 * into one issue per tag, when the tag's slot has come. Runs every
 * hour through the job runner; a run that finds nothing due, or nothing
 * published, issues nothing. The digest's content is composed here, since
 * the documents it collects are fixed at this moment, and its send is
 * queued behind the same cancel window as any issue.
 */
export const collectDigestsTask = (
  options: ResolvedSubscriptionOptions,
): TaskConfig<{ input: Record<string, never>; output: Output }> => ({
  slug: COLLECT_DIGESTS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'issued', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 0 * * * *', queue: 'default' }],
  handler: async ({ req }) => {
    const { payload } = req
    const now = new Date()
    let issued = 0

    const tags = await payload.find({
      collection: options.tags,
      where: {
        and: [
          { 'newsletter.subscribable': { equals: true } },
          { 'newsletter.frequency': { in: ['daily', 'weekly'] } },
        ],
      },
      depth: 0,
      limit: 200,
      pagination: false,
      overrideAccess: true,
      req,
    })

    for (const tag of tags.docs as unknown as DigestTag[]) {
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

      const due = digestDueAt(frequency, last, options.digest)
      if (!due || due > now) continue

      const since = last ?? new Date(now.getTime() - digestPeriodMs(frequency))
      const published = await publishedSince({
        options,
        payload,
        req,
        since,
        tagId: tag.id,
      })
      if (published.length === 0) continue

      const contents: Record<string, IssueContent> = {}

      for (const locale of siteLocaleCodesOf(payload)) {
        const localizedTag = (await payload.findByID({
          collection: options.tags,
          id: tag.id,
          depth: 0,
          locale: locale as TypedLocale,
          fallbackLocale: defaultLocaleOf(payload) as TypedLocale,
          overrideAccess: true,
          req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
        })) as unknown as DigestTag

        const items: DigestItem[] = []
        for (const { collection, id } of published) {
          const content = await readIssueContent({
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
            excerpt: content.preheader ?? excerptOf(content.body),
            title: content.subject,
            url: content.webPath
              ? `${payload.config.serverURL}/${locale}${content.webPath}`
              : undefined,
          })
        }
        if (items.length === 0) continue

        const strings = newsletterEmailMessages(
          locale,
          messagingOptions(payload).messages,
        ).digest
        const values = {
          count: items.length,
          since,
          tag: localizedTag.title ?? '',
        }
        contents[locale] = digestContent({
          blocks: options.blocks,
          items,
          preheader: formatMessage(locale, strings.preheader, values),
          readMore: strings.readMore,
          subject: formatMessage(locale, strings.subject, values),
        })
      }

      const taken = await snapshotFrom({ contents, options, payload })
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
      const defaultLocale = defaultLocaleOf(payload)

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
    }

    return { output: { issued } }
  },
})
