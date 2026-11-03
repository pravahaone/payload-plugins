import type { Payload, PayloadRequest, Where } from 'payload'

import { isSubscribedToAnyTag } from '../lib/eligibility'
import { SUBSCRIBERS_SLUG, SUPPRESSIONS_SLUG } from '../slugs'
import {
  accountsFor,
  findAccounts,
  stopsMail,
  type Account,
} from '../subscribers/accounts'
import type { Subscriber } from '../types'

/** The fields the recipient decision reads. */
export type RecipientCandidate = Pick<
  Subscriber,
  'account' | 'email' | 'id' | 'subscriptions'
>

/**
 * Returns the query for the candidate subscribers of a set of tags, after the
 * cursor `after`. It only narrows: {@link isSubscribedToAnyTag} decides, since
 * a query on an array can match the tag and the status on different rows.
 *
 * The `: Where` annotation is required: without it TypeScript infers the
 * `and` array as a union of object types whose absent keys are `undefined`,
 * which `Where`'s index signature does not accept.
 */
export const candidateSubscribersWhere = (
  tagIds: readonly (number | string)[],
  after?: string | null,
): Where => {
  const and: Where[] = [
    { 'subscriptions.tag': { in: [...tagIds] } },
    { 'subscriptions.status': { equals: 'subscribed' } },
  ]

  if (after) {
    // Numeric ids compare as numbers, uuids as text; the cursor is stored
    // as text to hold either, so the cast happens at the one place that
    // knows the comparison is ordered.
    const numeric = Number(after)

    and.push({
      id: {
        greater_than:
          Number.isFinite(numeric) && after.trim() !== '' ? numeric : after,
      },
    })
  }

  return { and }
}

/**
 * The candidates of a page an issue for `tagIds` mails, each with the
 * accounts that speak for it: subscribed by the row's own decision (and,
 * given `asOf`, before it), not suppressed, and no account memorialized,
 * restricted or closed (`stopsMail`), read in one query for the page.
 */
export const mailableAmong = async <T extends RecipientCandidate>({
  asOf,
  candidates,
  payload,
  req,
  tagIds,
}: {
  asOf?: null | string
  candidates: readonly T[]
  payload: Payload
  req?: PayloadRequest
  tagIds: readonly (number | string)[]
}): Promise<{ accounts: Account[]; subscriber: T }[]> => {
  const subscribed = candidates.filter(
    (subscriber) =>
      subscriber.email &&
      isSubscribedToAnyTag(subscriber.subscriptions, tagIds, asOf),
  )
  const [suppressed, accounts] = await Promise.all([
    suppressedAmong(
      payload,
      subscribed.map((subscriber) => subscriber.email),
      req,
    ),
    findAccounts(payload, subscribed, req),
  ])
  return subscribed
    .filter((subscriber) => !suppressed.has(subscriber.email.toLowerCase()))
    .map((subscriber) => ({
      accounts: accountsFor(accounts, subscriber),
      subscriber,
    }))
    .filter(({ accounts: theirs }) => !theirs.some(stopsMail))
}

/**
 * How many people an issue for these tags would reach: the candidates,
 * decided per row, minus the suppressed and those an account stops, and,
 * given `asOf` (an issue's `createdAt`), anyone subscribed after it, so the
 * number staff confirm, and the one an issue reports, is the number the
 * job attempts. Counted in pages from the cursor `after` with `total` so
 * far, until the list ends (`done`) or the clock reaches `until`, so a job
 * counts a long list across runs and a request stops in time.
 */
export const countRecipientsUntil = async ({
  after = null,
  asOf,
  payload,
  req,
  tagIds,
  total = 0,
  until = Number.POSITIVE_INFINITY,
}: {
  after?: null | string
  asOf?: null | string
  payload: Payload
  req?: PayloadRequest
  tagIds: readonly (number | string)[]
  total?: number
  until?: number
}): Promise<{ after: null | string; done: boolean; total: number }> => {
  for (;;) {
    if (Date.now() >= until) return { after, done: false, total }

    const page = (await payload.find({
      collection: SUBSCRIBERS_SLUG,
      where: candidateSubscribersWhere(tagIds, after),
      sort: 'id',
      limit: 200,
      pagination: false,
      depth: 0,
      select: { account: true, email: true, subscriptions: true },
      overrideAccess: true,
      req,
      // The selected fields as the module's type: a site with no generated
      // types gets the fallback rather than unknowns.
    })) as { docs: RecipientCandidate[] }

    if (page.docs.length === 0) return { after, done: true, total }

    total += (
      await mailableAmong({
        asOf,
        candidates: page.docs,
        payload,
        req,
        tagIds,
      })
    ).length
    after = String(page.docs[page.docs.length - 1]!.id)
  }
}

/**
 * The suppressed addresses among `emails`, lowercased. Checked per page
 * rather than joined: suppressions are keyed on the address and live in
 * their own collection so that they survive a subscriber being erased.
 */
const suppressedAmong = async (
  payload: Payload,
  emails: readonly string[],
  req?: PayloadRequest,
): Promise<Set<string>> => {
  const suppressed = new Set<string>()

  if (emails.length === 0) return suppressed

  const rows = await payload.find({
    collection: SUPPRESSIONS_SLUG,
    where: { email: { in: emails.map((email) => email.toLowerCase()) } },
    limit: emails.length,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })

  for (const row of rows.docs) suppressed.add(row.email.toLowerCase())

  return suppressed
}
