import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest, TypedLocale } from 'payload'

import { getId } from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

import { SEND_ISSUE_TASK } from '../jobs/send-issue'
import {
  getSubscriptionOptions,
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
export const getIssueTags = async ({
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
    .map((tag: unknown) => getId(tag))
    .filter((id) => id !== undefined && id !== null)

  if (ids.length === 0) return []

  const found = await payload.find({
    collection: options.slugMap.tags,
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
 * Returns whether `source` already has an issue of `kind`, a cancelled one
 * included, since a document is mailed once on publish and reminded of once.
 * Read inside the caller's write, after its row lock, so a second request
 * for the same document sees the first one's issue.
 */
export const hasIssue = async ({
  kind,
  payload,
  req,
  source,
}: {
  kind: 'publish' | 'reminder'
  payload: Payload
  req?: PayloadRequest
  source: { collection: string; id: number | string }
}): Promise<boolean> =>
  (
    await payload.count({
      collection: ISSUES_SLUG,
      overrideAccess: true,
      req,
      trash: true,
      where: {
        and: [
          { kind: { equals: kind } },
          { 'source.relationTo': { equals: source.collection } },
          { 'source.value': { equals: String(source.id) } },
        ],
      },
    })
  ).totalDocs > 0

/** The accounts, by id, and the addresses a send leaves out. */
type IssueExcept = {
  accounts?: (number | string)[]
  emails?: string[]
}

/**
 * Creates an issue and queues its send after the cancel window (none for a
 * reminder), or at `sendAt` where that is later. Both use `req`, so they join
 * the write that caused them.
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
  // A reminder waits out no cancel window: whom it leaves out (`except`)
  // is read now, and a wait would leave out nobody who acts in it.
  const window = kind === 'reminder' ? 0 : options.cancelWindowMinutes
  const sendAt = new Date(
    Math.max(Date.now() + window * 60_000, at?.getTime() ?? 0),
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
export const getDocumentTitle = async ({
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
    locale: getDefaultLocale(payload) as TypedLocale,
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
  const options = getSubscriptionOptions(payload)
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
  if (
    kind === 'reminder' &&
    (await hasIssue({ kind, payload, req, source: { collection, id } }))
  ) {
    return null
  }
  const tags = await getIssueTags({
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
    title: await getDocumentTitle({ collection, id, payload, req }),
    tagIds: tags.map((tag) => tag.id),
  })
}
