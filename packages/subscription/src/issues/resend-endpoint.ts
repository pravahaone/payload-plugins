import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../access'
import type { ResolvedSubscriptionOptions } from '../options'
import { SUBSCRIBERS_SLUG } from '../slugs'
import { createIssue, subscribableTagsOf, titleOf } from './create-issue'
import {
  candidateSubscribersWhere,
  countRecipientsUntil,
  readersOf,
  type RecipientLimits,
} from './recipients'

// server-strings: staff — an admin sends a document again from the admin panel

type Body = { collection?: unknown; id?: unknown; reason?: unknown }

/** How long a preview counts exactly before it confirms an upper bound. */
const PREVIEW_BUDGET_MS = 10_000

/** The listed document a request names, or the response that refuses it. */
const sourceOf = async (
  req: PayloadRequest,
  options: ResolvedSubscriptionOptions,
): Promise<
  | { error: Response }
  | { collection: string; doc: Record<string, unknown>; id: number | string }
> => {
  const body = await readJsonBody<Body>(req)
  const collection = typeof body.collection === 'string' ? body.collection : ''
  const id =
    typeof body.id === 'string' || typeof body.id === 'number' ? body.id : ''

  if (!options.collections.some((entry) => entry.slug === collection) || !id) {
    return {
      error: Response.json(
        { error: 'Name a document of a collection that mails.' },
        { status: 400 },
      ),
    }
  }

  try {
    const doc = (await req.payload.findByID({
      collection: collection as never,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Record<string, unknown>
    return { collection, doc, id }
  } catch {
    return {
      error: Response.json({ error: 'Document not found.' }, { status: 404 }),
    }
  }
}

/**
 * Returns the ids of the document's subscribable tags, from the field its
 * collection names.
 */
const tagIdsOf = async (
  payload: Payload,
  req: PayloadRequest,
  options: ResolvedSubscriptionOptions,
  { collection, doc }: { collection: string; doc: Record<string, unknown> },
) => {
  const field =
    options.collections.find((entry) => entry.slug === collection)?.tagsField ??
    'tags'
  return (
    await subscribableTagsOf({ options, payload, req, tags: doc[field] })
  ).map((tag) => tag.id)
}

/**
 * Returns how many a second send would reach: counted as the send decides,
 * or, for a list too long to count within `PREVIEW_BUDGET_MS`, the number of
 * subscribers with a matching subscription, which the send can only narrow,
 * with `estimated` set.
 */
const recipientsOf = async (
  payload: Payload,
  req: PayloadRequest,
  tagIds: readonly (number | string)[],
  limits: RecipientLimits,
): Promise<{ estimated: boolean; recipients: number }> => {
  if (tagIds.length === 0) return { estimated: false, recipients: 0 }
  const counted = await countRecipientsUntil({
    limits,
    payload,
    req,
    tagIds,
    until: Date.now() + PREVIEW_BUDGET_MS,
  })
  if (counted.done) return { estimated: false, recipients: counted.total }
  const { totalDocs } = await payload.count({
    collection: SUBSCRIBERS_SLUG,
    overrideAccess: true,
    req,
    where: candidateSubscribersWhere(tagIds),
  })
  return { estimated: true, recipients: totalDocs }
}

/**
 * The `POST /api/issues/preview` endpoint, which returns what sending a
 * document again would do, for the confirmation that names the recipient
 * count. Needs `readIssues`.
 */
export const previewResendEndpoint = (
  options: ResolvedSubscriptionOptions,
): Endpoint => ({
  method: 'post',
  path: '/preview',
  handler: async (req) => {
    if (!hasAnyPermission(req, 'readIssues')) {
      return Response.json(
        { error: 'You may not preview a second send.' },
        { status: 403 },
      )
    }

    const source = await sourceOf(req, options)
    if ('error' in source) return source.error

    const tagIds = await tagIdsOf(req.payload, req, options, source)
    const { estimated, recipients } = await recipientsOf(
      req.payload,
      req,
      tagIds,
      {
        mayRead: await readersOf({
          options,
          payload: req.payload,
          source: { collection: source.collection, id: source.id },
        }),
      },
    )

    // answer: what a second send would reach, as counts
    return Response.json({
      estimated,
      published: source.doc._status === 'published',
      recipients,
      tags: tagIds.length,
    })
  },
})

/**
 * The `POST /api/issues/resend` endpoint, which sends a published document
 * again as a new issue, with the reason recorded. Needs `resendIssues`, apart
 * from the right to edit the document, since a second send mails every
 * subscriber of its tags.
 */
export const resendEndpoint = (
  options: ResolvedSubscriptionOptions,
): Endpoint => ({
  method: 'post',
  path: '/resend',
  handler: async (req) => {
    if (!hasAnyPermission(req, 'resendIssues')) {
      return Response.json(
        { error: 'You may not send a document again.' },
        { status: 403 },
      )
    }

    const raw = await readJsonBody<Body>(req)
    const reason = typeof raw.reason === 'string' ? raw.reason.trim() : ''

    if (!reason) {
      return Response.json(
        {
          error:
            'Say why this is being sent again; the reason is recorded on the issue.',
        },
        { status: 400 },
      )
    }

    const source = await sourceOf(req, options)
    if ('error' in source) return source.error

    if (source.doc._status !== 'published') {
      return Response.json(
        { error: 'Only a published document can be sent.' },
        { status: 409 },
      )
    }

    const tagIds = await tagIdsOf(req.payload, req, options, source)

    if (tagIds.length === 0) {
      return Response.json(
        {
          error: 'The document is under no tag that people can subscribe to.',
        },
        { status: 409 },
      )
    }

    const issue = await createIssue({
      kind: 'resend',
      options,
      payload: req.payload,
      reason: reason.slice(0, 500),
      req,
      source: { collection: source.collection, id: source.id },
      title: await titleOf({
        collection: source.collection,
        id: source.id,
        payload: req.payload,
        req,
      }),
      tagIds,
    })

    // answer: the new issue's id and send time
    return Response.json({
      ok: true,
      issue: issue.id,
      sendAt: issue.sendAt,
    })
  },
})
