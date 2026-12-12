import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { idOf } from '@pravahaone/shared'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import { SEND_ISSUE_TASK } from '../jobs/send-issue'
import {
  subscriptionOptions,
  type IssueKind,
  type ResolvedSubscriptionOptions,
} from '../options'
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

/** The accounts, by id, and the addresses a send leaves out. */
type IssueExcept = {
  accounts?: (number | string)[]
  emails?: string[]
}

/**
 * Record an issue and queue its send behind the cancel window, or at
 * `sendAt` where that is later. The issue is created with the request, so
 * it joins the write that caused it; the job is queued with the same
 * request for the same reason, and runs only once the window has passed.
 */
export const createIssue = async ({
  except,
  kind,
  options,
  payload,
  reason,
  req,
  sendAt: at,
  source,
  title,
  tagIds,
}: {
  except?: IssueExcept
  kind: Exclude<IssueKind, 'digest'>
  options: ResolvedSubscriptionOptions
  payload: Payload
  reason?: string
  req?: PayloadRequest
  sendAt?: Date
  source: { collection: string; id: number | string }
  title: string
  tagIds: (number | string)[]
}): Promise<Issue> => {
  const sendAt = new Date(
    Math.max(
      Date.now() + options.cancelWindowMinutes * 60_000,
      at?.getTime() ?? 0,
    ),
  ).toISOString()

  const issue = await payload.create({
    collection: ISSUES_SLUG,
    data: {
      except: except
        ? {
            accounts: (except.accounts ?? []).map(String),
            emails: (except.emails ?? []).map((email) => email.toLowerCase()),
          }
        : undefined,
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

/**
 * Creates an issue that sends a published document of a listed collection to
 * the subscribers of its subscribable tags, as a resend does, leaving out the
 * accounts and addresses in `except`. Returns null where the plugin is
 * disabled, the document is not published or is under no subscribable tag,
 * or a reminder for it exists already (a cancelled one included). Throws for
 * a collection that is not listed.
 *
 * @example
 * ```ts
 * await scheduleIssue({ collection: 'events', id, kind: 'reminder', payload })
 * ```
 */
export const scheduleIssue = async ({
  collection,
  except,
  id,
  kind = 'resend',
  payload,
  reason,
  req,
  sendAt,
}: {
  collection: string
  except?: IssueExcept
  id: number | string
  kind?: 'reminder' | 'resend'
  payload: Payload
  reason?: string
  req?: PayloadRequest
  sendAt?: Date
}): Promise<Issue | null> => {
  const options = subscriptionOptions(payload)
  if (options.disabled) return null
  const listed = options.collections.find((entry) => entry.slug === collection)
  if (!listed) {
    throw new Error(`subscription: "${collection}" is not a listed collection.`)
  }
  const doc = (await payload.findByID({
    collection: listed.slug,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })) as unknown as Record<string, unknown>
  if (doc._status !== 'published') return null
  if (kind === 'reminder') {
    const { totalDocs } = await payload.count({
      collection: ISSUES_SLUG,
      overrideAccess: true,
      req,
      trash: true,
      where: {
        and: [
          { kind: { equals: 'reminder' } },
          { 'source.relationTo': { equals: collection } },
          { 'source.value': { equals: String(id) } },
        ],
      },
    })
    if (totalDocs > 0) return null
  }
  const tags = await subscribableTagsOf({
    options,
    payload,
    req,
    tags: doc[listed.tagsField],
  })
  if (tags.length === 0) return null
  return createIssue({
    except,
    kind,
    options,
    payload,
    reason,
    req,
    sendAt,
    source: { collection, id },
    title: await titleOf({ collection, id, payload, req }),
    tagIds: tags.map((tag) => tag.id),
  })
}
