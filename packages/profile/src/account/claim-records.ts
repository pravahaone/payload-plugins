import type {
  CollectionAfterChangeHook,
  CollectionSlug,
  Payload,
  TaskConfig,
} from 'payload'

import { profileOptions } from '../options'
import type { User } from '../types'
import { normalizeEmail } from './user-emails'

/** The task that links the records at an account's newly verified addresses. */
const CLAIM_RECORDS_TASK = 'profileClaimRecords'

/** The scheduled task that links new records at addresses accounts hold. */
const CLAIM_NEW_RECORDS_TASK = 'profileClaimNewRecords'

/** How far back the first sweep looks for rows no account holds yet. */
const SWEEP_WINDOW_MS = 24 * 60 * 60 * 1000
/** The key, in Payload's key-value store, of the last whole sweep's start. */
const SWEEP_SINCE_KEY = 'profile:claimNewRecords:since'
/**
 * How far before the last sweep's start a sweep reads from: a row is stamped
 * before its write commits.
 */
const SWEEP_OVERLAP_MS = 5 * 60 * 1000

/** Returns the value at a dotted path of a document read at depth 0. */
const valueAt = (doc: Record<string, unknown>, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)[key]
          : undefined,
      doc,
    )

/**
 * Links to the account every row of the app's `records` at one of
 * `addresses` that no account holds yet, and returns how many it linked.
 * Throws when the account does not hold every address yet (its verifying
 * write not committed, or rolled back), so the job retries later.
 *
 * Only the link is written, straight to the database, so no hook rewrites
 * the row's address or name. Each row is its own statement, so a row the
 * collection refuses (a second registration for an event the account
 * already holds) stays as it was and the others are linked.
 */
const claimRecords = async (
  payload: Payload,
  userId: number | string,
  addresses: readonly string[],
  /** Only rows written since: the sweep's window, so it scans no older rows. */
  since?: string,
): Promise<number> => {
  const account = (await payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: userId,
    overrideAccess: true,
  })) as null | Pick<User, 'emails'>
  const held = new Set((account?.emails ?? []).map((row) => row.address))
  const claimed = [...new Set(addresses.map(normalizeEmail))]
  if (claimed.some((address) => !held.has(address))) {
    throw new Error(
      `profile: account ${String(userId)} does not hold every address to claim yet`,
    )
  }
  let linked = 0
  for (const { collection, email, link, where } of profileOptions(payload)
    .records) {
    if (!payload.collections[collection as CollectionSlug]) continue
    for (const address of claimed) {
      // `like` is Payload's case-insensitive match; the exact address is
      // told below.
      const { docs } = await payload.find({
        collection: collection as CollectionSlug,
        depth: 0,
        overrideAccess: true,
        pagination: false,
        where: {
          and: [
            { [email]: { like: address } },
            { [link]: { exists: false } },
            ...(since ? [{ createdAt: { greater_than_equal: since } }] : []),
            ...(where ? [where] : []),
          ],
        },
      })
      for (const doc of docs as unknown as Record<string, unknown>[]) {
        const at = valueAt(doc, email)
        if (typeof at !== 'string' || normalizeEmail(at) !== address) continue
        try {
          await payload.db.updateOne({
            collection: collection as CollectionSlug,
            data: { [link]: userId },
            id: doc.id as number | string,
            returning: false,
          })
          linked += 1
        } catch (error) {
          payload.logger.warn({
            err: error,
            msg: `profile: ${collection} ${String(doc.id)} at a verified address is left unlinked`,
          })
        }
      }
    }
  }
  return linked
}

/**
 * Link the rows of the site's `records` written since the last whole
 * sweep (a day, the first time) that no account holds, at an address an
 * account already holds: a gift given signed out,
 * an order placed as a guest, a booking a visitor or the desk made. Each
 * address has one holder, by the unique index on `emails`, which claims it
 * as a verification does. A sweep where a claim failed leaves the mark
 * where it was, so the next reads those rows again. Says how many rows it
 * linked.
 */
const claimNewRecords = async (payload: Payload): Promise<number> => {
  const startedAt = Date.now()
  const mark = await payload.kv.get<string>(SWEEP_SINCE_KEY)
  const since = new Date(
    mark ? Date.parse(mark) - SWEEP_OVERLAP_MS : startedAt - SWEEP_WINDOW_MS,
  ).toISOString()
  const keepMark = () =>
    payload.kv.set(SWEEP_SINCE_KEY, new Date(startedAt).toISOString())
  const addresses = new Set<string>()
  for (const { collection, email, link, where } of profileOptions(payload)
    .records) {
    if (!payload.collections[collection as CollectionSlug]) continue
    const { docs } = await payload.find({
      collection: collection as CollectionSlug,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      // The address alone, a dotted path as a nested selection.
      select: email
        .split('.')
        .reduceRight<unknown>(
          (inner, key) => ({ [key]: inner }),
          true,
        ) as never,
      where: {
        and: [
          { [link]: { exists: false } },
          { createdAt: { greater_than_equal: since } },
          ...(where ? [where] : []),
        ],
      },
    })
    for (const doc of docs as unknown as Record<string, unknown>[]) {
      const at = valueAt(doc, email)
      if (typeof at === 'string' && at) addresses.add(normalizeEmail(at))
    }
  }
  if (addresses.size === 0) {
    await keepMark()
    return 0
  }
  const { docs: holders } = await payload.find({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { 'emails.address': { in: [...addresses] } },
  })
  let linked = 0
  let failed = false
  for (const holder of holders as unknown as Pick<User, 'emails' | 'id'>[]) {
    const held = (holder.emails ?? [])
      .map((row) => row.address)
      .filter((address) => addresses.has(address))
    try {
      linked += await claimRecords(payload, holder.id, held, since)
    } catch (error) {
      // One account's claim failing leaves the others' to run; the next
      // sweep finds its rows again.
      failed = true
      payload.logger.warn({
        err: error,
        msg: `profile: the sweep left the records at account ${String(holder.id)}'s addresses unlinked`,
      })
    }
  }
  if (!failed) await keepMark()
  return linked
}

/**
 * Queue the claim of every address a change to an account verified (a
 * row of `emails` it did not have before), beside the change, outside its
 * transaction, so no failure of the queue or of a claim undoes the
 * verification; the claim waits until the account holds the address.
 * Nothing where the site named no records.
 */
export const queueRecordClaims: CollectionAfterChangeHook<User> = async ({
  doc,
  previousDoc,
  req,
}) => {
  if (profileOptions(req.payload).records.length === 0) return doc
  const before = new Set((previousDoc?.emails ?? []).map((row) => row.address))
  const addresses = (doc.emails ?? [])
    .map((row) => row.address)
    .filter((address) => !before.has(address))
  if (addresses.length === 0) return doc
  try {
    await req.payload.jobs.queue({
      input: { addresses, user: String(doc.id) },
      overrideAccess: true,
      task: CLAIM_RECORDS_TASK,
    } as never)
  } catch (error) {
    // A claim never costs the verification: a queue that refuses it is
    // logged, and the rows wait for staff to link them.
    req.payload.logger.error({
      err: error,
      msg: `profile: the records at ${addresses.length} newly verified address(es) were not queued for claiming`,
      userId: doc.id,
    })
  }
  return doc
}

/** The claim as the site's job runner runs it. */
export const claimRecordsTask: TaskConfig<{
  input: { addresses: string[]; user: string }
  output: { linked: number }
}> = {
  slug: CLAIM_RECORDS_TASK,
  inputSchema: [
    { name: 'user', type: 'text', required: true },
    { name: 'addresses', type: 'json', required: true },
  ],
  outputSchema: [{ name: 'linked', type: 'number' }],
  // Until the verifying write has committed; a write rolled back runs out.
  retries: { attempts: 5, backoff: { delay: 30_000, type: 'exponential' } },
  handler: async ({ input, req }) => ({
    output: {
      linked: await claimRecords(req.payload, input.user, input.addresses),
    },
  }),
}

/**
 * The sweep as the site's job runner runs it, every quarter hour:
 * what is written at an address an account already holds is linked within
 * the quarter, signed in or not, and after a runner that was down, at its
 * first run back.
 */
export const claimNewRecordsTask: TaskConfig<{
  input: Record<string, never>
  output: { linked: number }
}> = {
  slug: CLAIM_NEW_RECORDS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'linked', type: 'number' }],
  retries: 0,
  schedule: [{ cron: '0 */15 * * * *', queue: 'default' }],
  handler: async ({ req }) => ({
    output: { linked: await claimNewRecords(req.payload) },
  }),
}
