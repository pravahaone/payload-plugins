import type { Payload, PayloadRequest, Where } from 'payload'

import { isSubscribedToAnyTag } from '../lib/eligibility'
import type { ResolvedSubscriptionOptions } from '../options'
import { SUBSCRIBERS_SLUG, SUPPRESSIONS_SLUG } from '../slugs'
import {
  getRowAccounts,
  getSubscriberAccounts,
  isMailStopped,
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
export const buildCandidateSubscribersWhere = (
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
 * The request context key under which a read asks the collection's own read
 * access alone: set by a send that asks whether a subscriber may read an
 * email-only document, which reaches its readers by mail. Server-side only,
 * as every context is.
 */
export const MAIL_READ = 'newsletterMailRead'

/**
 * The people a send leaves out beyond the rules every send keeps: the
 * accounts and addresses an issue names (`except`), and, for a source listed
 * with `readersOnly`, whoever `mayRead` says may not read it.
 */
export type RecipientLimits = {
  except?: { accounts?: string[]; emails?: string[] } | null
  mayRead?: (accounts: readonly Account[]) => Promise<boolean>
}

/**
 * Returns whether a person may read a listed document by its collection's
 * read access: as their account, or as a visitor for `null`. Asked past the
 * narrowing that hides an email-only document, which its readers get by mail.
 */
const canReadSource = async (
  payload: Payload,
  source: { collection: string; id: number | string },
  user: null | Record<string, unknown>,
): Promise<boolean> =>
  (
    await payload.count({
      collection: source.collection as never,
      context: { [MAIL_READ]: true },
      overrideAccess: false,
      user: user as never,
      where: { id: { equals: source.id } },
    })
  ).totalDocs > 0

/**
 * Returns the `mayRead` of a send from `source`, or undefined where its
 * collection is not listed with `readersOnly` or a visitor may read the
 * document. An account is read whole, as a signed-in request carries it, and
 * asked once.
 */
export const createReaderCheck = async ({
  options,
  payload,
  source,
}: {
  options: ResolvedSubscriptionOptions
  payload: Payload
  source: { collection: string; id: number | string }
}): Promise<RecipientLimits['mayRead']> => {
  const listed = options.collections.find(
    (entry) => entry.slug === source.collection,
  )
  if (!listed?.readersOnly) return undefined
  // What a visitor may read is taken as readable by every account.
  if (await canReadSource(payload, source, null)) return undefined
  const asked = new Map<string, Promise<boolean>>()
  const reads = (id: number | string) => {
    const key = String(id)
    if (!asked.has(key)) {
      asked.set(
        key,
        payload
          .findByID({
            collection: options.slugMap.users,
            depth: 0,
            id,
            overrideAccess: true,
          })
          .then((user) =>
            canReadSource(payload, source, {
              ...user,
              collection: options.slugMap.users,
            }),
          )
          .catch(() => false),
      )
    }
    return asked.get(key)!
  }
  return async (accounts) => {
    for (const account of accounts) if (await reads(account.id)) return true
    return false
  }
}

/**
 * Returns whether the issue's `except` names a subscriber, by an account or
 * the address.
 */
const excepted = (
  except: RecipientLimits['except'],
  email: string,
  accounts: readonly Account[],
): boolean =>
  Boolean(
    except &&
    (except.emails?.includes(email.toLowerCase()) ||
      accounts.some((account) =>
        except.accounts?.includes(String(account.id)),
      )),
  )

/**
 * Returns the candidates of a page that an issue for `tagIds` mails, each
 * with its accounts: subscribed by the row's own check (and, given `asOf`,
 * before it), not suppressed, with no account memorialized, restricted or
 * closed (`isMailStopped`), read in one query for the page; then, given
 * `limits`, none the issue leaves out.
 */
export const getMailableCandidates = async <T extends RecipientCandidate>({
  asOf,
  candidates,
  limits,
  payload,
  req,
  tagIds,
}: {
  asOf?: null | string
  candidates: readonly T[]
  limits?: RecipientLimits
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
    getSubscriberAccounts(payload, subscribed, req),
  ])
  const mailable = subscribed
    .filter((subscriber) => !suppressed.has(subscriber.email.toLowerCase()))
    .map((subscriber) => ({
      accounts: getRowAccounts(accounts, subscriber),
      subscriber,
    }))
    .filter(
      ({ accounts: theirs, subscriber }) =>
        !theirs.some(isMailStopped) &&
        !excepted(limits?.except, subscriber.email, theirs),
    )
  const mayRead = limits?.mayRead
  if (!mayRead) return mailable
  const reading = await Promise.all(
    mailable.map(({ accounts: theirs }) => mayRead(theirs)),
  )
  return mailable.filter((_, index) => reading[index])
}

/**
 * Counts how many people an issue for these tags would reach, by the rules of
 * {@link getMailableCandidates}, so the number staff confirm, and the one an
 * issue reports, is the number the job attempts. Counts in pages from the
 * cursor `after` with `total` so far, until the list ends (`done`) or the
 * clock reaches `until`, so a job counts a long list across runs and a
 * request stops in time.
 */
export const countRecipientsUntil = async ({
  after = null,
  asOf,
  limits,
  payload,
  req,
  tagIds,
  total = 0,
  until = Number.POSITIVE_INFINITY,
}: {
  after?: null | string
  asOf?: null | string
  limits?: RecipientLimits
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
      where: buildCandidateSubscribersWhere(tagIds, after),
      sort: 'id',
      limit: 200,
      pagination: false,
      depth: 0,
      select: { account: true, email: true, subscriptions: true },
      overrideAccess: true,
      req,
      // The selected fields as the plugin's type: an app with no generated
      // types gets the fallback rather than unknowns.
    })) as { docs: RecipientCandidate[] }

    if (page.docs.length === 0) return { after, done: true, total }

    total += (
      await getMailableCandidates({
        asOf,
        candidates: page.docs,
        limits,
        payload,
        req,
        tagIds,
      })
    ).length
    after = String(page.docs[page.docs.length - 1]!.id)
  }
}

/**
 * Returns the suppressed addresses among `emails`, in lower case. Checked per
 * page rather than joined, since suppressions live in their own collection,
 * by address, so that they outlive an erased subscriber.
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
