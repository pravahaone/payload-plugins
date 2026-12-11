import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { idOf } from '@pravahaone/shared'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import { SEND_ISSUE_TASK } from '../jobs/send-issue'
import type { ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG } from '../slugs'
import type { Issue } from '../types'

/**
 * Returns the tags of a document that people can subscribe to, with the
 * frequency each mails at. A tag may be an id or a populated document,
 * depending on the depth the document was read at.
 */
export const subscribableTagsOf = async ({
  options,
  payload,
  req,
  tags,
}: {
  options: ResolvedSubscriptionOptions
  payload: Payload
  req?: PayloadRequest
  tags: unknown
}): Promise<{ frequency: string; id: number | string }[]> => {
  const ids = (Array.isArray(tags) ? tags : [])
    .map((tag: unknown) => idOf(tag))
    .filter((id) => id !== undefined && id !== null)

  if (ids.length === 0) return []

  const found = await payload.find({
    collection: options.tags,
    where: {
      and: [
        { id: { in: ids } },
        { 'newsletter.subscribable': { equals: true } },
      ],
    },
    depth: 0,
    limit: ids.length,
    pagination: false,
    overrideAccess: true,
    req,
  })

  return found.docs.map((tag) => {
    const newsletter = (tag as { newsletter?: { frequency?: string } })
      .newsletter
    return { frequency: newsletter?.frequency ?? 'immediate', id: tag.id }
  })
}

/**
 * Record an issue and queue its send behind the cancel window. The issue
 * is created with the request, so it joins the write that caused it; the
 * job is queued with the same request for the same reason, and runs only
 * once the window has passed.
 */
export const createIssue = async ({
  kind,
  options,
  payload,
  reason,
  req,
  source,
  title,
  tagIds,
}: {
  kind: 'publish' | 'resend'
  options: ResolvedSubscriptionOptions
  payload: Payload
  reason?: string
  req?: PayloadRequest
  source: { collection: string; id: number | string }
  title: string
  tagIds: (number | string)[]
}): Promise<Issue> => {
  const sendAt = new Date(
    Date.now() + options.cancelWindowMinutes * 60_000,
  ).toISOString()

  const issue = await payload.create({
    collection: ISSUES_SLUG,
    data: {
      kind,
      reason,
      sendAt,
      source: { relationTo: source.collection, value: source.id },
      status: 'scheduled',
      title,
      tags: tagIds,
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

  return issue as Issue
}

/**
 * Returns a document's title in the app's default language, for the issue's
 * title; its id where it has none.
 */
export const titleOf = async ({
  collection,
  id,
  payload,
  req,
}: {
  collection: string
  id: number | string
  payload: Payload
  req?: PayloadRequest
}): Promise<string> => {
  const doc = (await payload.findByID({
    collection: collection as never,
    id,
    depth: 0,
    locale: defaultLocaleOf(payload) as TypedLocale,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as { title?: unknown } | null
  return typeof doc?.title === 'string' && doc.title ? doc.title : String(id)
}
