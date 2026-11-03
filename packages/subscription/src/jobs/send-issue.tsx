import type { Payload, TaskConfig } from 'payload'
import { wait } from 'payload/shared'

import {
  batchMaxOf,
  deliverBatch,
  emailSender,
  hasBulkTransport,
  type BatchMessage,
} from '@pravahaone/payload-messaging/server'
import { idOf } from '@pravahaone/shared'

import {
  renderIssueMessage,
  takeSnapshot,
  type IssueSnapshot,
} from '../issues/content'
import {
  candidateSubscribersWhere,
  countRecipientsUntil,
  mailableAmong,
  type RecipientCandidate,
} from '../issues/recipients'
import { createToken } from '../lib/tokens'
import { defaultLocaleOf } from '../locales'
import type { ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG, SUBSCRIBERS_SLUG } from '../slugs'
import { mailLocale } from '../subscribers/accounts'
import type { Issue, Subscriber } from '../types'

/** A candidate recipient with the language their mail comes in. */
type Recipient = RecipientCandidate &
  Pick<Subscriber, 'preferredLocale' | 'unsubscribeToken'>

export const SEND_ISSUE_TASK = 'subscriptionSendIssue'

/** Stop and carry on in the next job rather than risk a platform timeout. */
const WALL_CLOCK_BUDGET_MS = 60_000

/**
 * Resend allows 10 req/s per team; one batch call carries up to 100
 * messages, so this pace is far below the ceiling and leaves headroom for
 * transactional mail sharing the same key. Bulk mail must never be the
 * reason a password reset is throttled.
 */
const PAUSE_BETWEEN_BATCHES_MS = 250

/** Pauses in a row, on rate limits or provider errors, before the issue is failed. */
const MAX_PAUSES = 30

/** The issue, pauses in a row, and a count carried from the run before. */
type SendIssueInput = {
  countAfter?: null | string
  counted?: null | number
  issueId: string
  pauses?: number
}
type SendIssueOutput = {
  attempted: number
  failed: number
  status: string
}

/**
 * A subscriber's unsubscribe token, minted where it has none: one made by
 * hand or imported. Written straight to the row, past the hooks, and only
 * while it still has none, so two sends at once keep the one token both
 * mail; undefined for a row that is gone.
 */
const mintUnsubscribeToken = async (
  payload: Payload,
  id: number | string,
): Promise<string | undefined> => {
  type Row = { unsubscribeToken?: null | string } | null
  const minted = (await payload.db.updateOne({
    collection: SUBSCRIBERS_SLUG,
    data: { unsubscribeToken: createToken() },
    options: { atomic: true },
    where: {
      and: [{ id: { equals: id } }, { unsubscribeToken: { exists: false } }],
    },
  })) as Row
  if (minted?.unsubscribeToken) return minted.unsubscribeToken
  const stored = (await payload.db.findOne({
    collection: SUBSCRIBERS_SLUG,
    select: { unsubscribeToken: true },
    where: { id: { equals: id } },
  })) as Row
  return stored?.unsubscribeToken ?? undefined
}

/**
 * Deliver one issue to every confirmed subscriber of its tags.
 *
 * The job is resumable and must stay so: it will be interrupted by
 * timeouts, deploys, rate limits, a dropped connection halfway through the
 * list. Recipients are ordered by id, never by a timestamp, so a subscriber
 * edited mid-send does not move and chunk membership stays reproducible
 * for the idempotency key. `lastRecipientId` is the keyset cursor; each
 * invocation does a bounded amount of work, leaves `status: 'sending'` and
 * queues the job that carries on from the cursor.
 *
 * The content is taken from the source when the job first runs, not when
 * the issue was created, so a correction made inside the cancel window is
 * what goes out; from then on the issue holds the message as sent.
 */
export const sendIssueTask = (
  options: ResolvedSubscriptionOptions,
): TaskConfig<{ input: SendIssueInput; output: SendIssueOutput }> => ({
  slug: SEND_ISSUE_TASK,
  inputSchema: [
    { name: 'issueId', type: 'text', required: true },
    { name: 'pauses', type: 'number' },
    { name: 'counted', type: 'number' },
    { name: 'countAfter', type: 'text' },
  ],
  outputSchema: [
    { name: 'attempted', type: 'number' },
    { name: 'failed', type: 'number' },
    { name: 'status', type: 'text' },
  ],
  // Payload would re-run the handler from the top, and an automatic retry
  // loop on a misconfigured key would burn the daily send quota. Failures
  // land on `status: 'failed'` with `lastError` set, and a human re-runs.
  retries: 0,
  // One run per issue at a time: a re-claimed lease and the continuation it
  // queued would each walk the list from the cursor and count it twice.
  // Never superseding, since the continuation waits while its parent runs.
  concurrency: { key: ({ input }) => `send-issue:${input.issueId}` },
  // A throw the handler did not answer itself leaves the issue failed, not
  // sending.
  onFail: async ({ input, req }) => {
    await req.payload
      .update({
        collection: ISSUES_SLUG,
        id: (input as SendIssueInput).issueId,
        data: {
          status: 'failed',
          lastError: 'the send stopped on an error; the job log has it',
        },
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => undefined)
  },
  handler: async ({ input, req }) => {
    const { payload } = req
    const startedAt = Date.now()

    // Progress writes do not join the job's transaction (`req` is not
    // threaded), which inverts the usual rule on purpose: a later throw
    // would roll the cursor back, but the mail has already left, and the
    // re-run would mail everyone a second time. Progress tracking for an
    // operation with irreversible external side effects must be durable
    // independently of the operation.
    const patchIssue = (data: Record<string, unknown>) =>
      payload.update({
        collection: ISSUES_SLUG,
        id: input.issueId,
        data,
        depth: 0,
        overrideAccess: true,
      })

    // The next run, from the cursor, once the cron reaches `waitUntil`.
    const continueLater = (
      pauses: number,
      afterSeconds = 0,
      count: Pick<SendIssueInput, 'countAfter' | 'counted'> = {},
    ) =>
      payload.jobs.queue({
        input: { issueId: input.issueId, pauses, ...count },
        overrideAccess: true,
        task: SEND_ISSUE_TASK,
        waitUntil: new Date(Date.now() + afterSeconds * 1000),
      } as never)

    const fail = async (
      message: string,
    ): Promise<{ output: SendIssueOutput }> => {
      await patchIssue({ status: 'failed', lastError: message.slice(0, 500) })

      payload.logger.error({
        msg: 'Issue send failed',
        issueId: input.issueId,
        error: message,
      })

      return { output: { attempted: 0, failed: 0, status: 'failed' } }
    }

    // A cancelled issue leaves no record; the job it queued finds nothing
    // and is done.
    const found = await payload.find({
      collection: ISSUES_SLUG,
      where: { id: { equals: input.issueId } },
      depth: 0,
      limit: 1,
      pagination: false,
      overrideAccess: true,
      req,
    })
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    const issue = found.docs[0] as Issue | undefined

    if (!issue) {
      payload.logger.info({
        msg: 'Issue send skipped - the issue was cancelled',
        issueId: input.issueId,
      })
      return { output: { attempted: 0, failed: 0, status: 'cancelled' } }
    }

    if (issue.status === 'sent') {
      return { output: { attempted: 0, failed: 0, status: 'sent' } }
    }

    if (!hasBulkTransport(payload)) {
      return fail(
        'no bulk transport: give the messaging module a bulk mailer, or a mail sink in development',
      )
    }

    const tagIds = (issue.tags ?? []).flatMap((tag) => idOf(tag) ?? [])
    if (tagIds.length === 0) return fail('issue has no tags')

    // The content is taken once, on the first run.
    let snapshot = issue.content as IssueSnapshot | null | undefined

    if (!snapshot || Object.keys(snapshot).length === 0) {
      const taken = await takeSnapshot({ issue, options, payload, req })
      if ('error' in taken) return fail(taken.error)
      snapshot = taken.snapshot

      await patchIssue({
        content: snapshot,
        startedAt: new Date().toISOString(),
        status: 'sending',
      })
    } else if (issue.status !== 'sending') {
      await patchIssue({ status: 'sending' })
    }

    // Counted before the first mail, deciding each person as the send
    // will, so a finished issue reports N of N; a shortfall is someone who
    // left mid-send or whom the provider refused. A list too long to count
    // within the budget is counted across runs, the next one carrying on.
    let recipientCount = issue.recipientCount ?? null

    if (recipientCount === null) {
      const counted = await countRecipientsUntil({
        after: input.countAfter,
        asOf: issue.createdAt,
        payload,
        req,
        tagIds,
        total: input.counted ?? 0,
        until: startedAt + WALL_CLOCK_BUDGET_MS,
      })
      if (!counted.done) {
        await continueLater(input.pauses ?? 0, 0, {
          countAfter: counted.after,
          counted: counted.total,
        })
        return { output: { attempted: 0, failed: 0, status: 'sending' } }
      }
      recipientCount = counted.total
      await patchIssue({ recipientCount })
    }

    const sender = await senderIdentity(payload, options.replyTo)
    if (!sender) {
      return fail('no sender: set EMAIL_FROM_ADDRESS or the site contact email')
    }

    // A mailing's links and its List-Id need the app's address.
    const site = payload.config.serverURL
    if (!site) return fail('no site address: set serverURL')

    const defaultLocale = defaultLocaleOf(payload)
    const listId = new URL(site).hostname

    let lastId: string | null = issue.lastRecipientId ?? null
    let sentCount = issue.sentCount ?? 0
    let failed = issue.failedCount ?? 0
    let attemptedThisRun = 0
    let exhausted = false
    // Pauses with no chunk accepted between them.
    let pausesInRow = input.pauses ?? 0

    while (Date.now() - startedAt < WALL_CLOCK_BUDGET_MS) {
      const page = (await payload.find({
        collection: SUBSCRIBERS_SLUG,
        where: candidateSubscribersWhere(tagIds, lastId),
        // `id > lastId` only makes sense against an id-ordered scan.
        sort: 'id',
        limit: batchMaxOf(payload),
        pagination: false,
        depth: 0,
        // Only what building a message needs: an issue walks every
        // subscriber, and the bearer tokens stay out of memory unless
        // required.
        select: {
          account: true,
          email: true,
          preferredLocale: true,
          subscriptions: true,
          unsubscribeToken: true,
        },
        overrideAccess: true,
        // The unsubscribe token is hidden from every read but the ones that
        // mail it.
        showHiddenFields: true,
        req,
        // The selected fields as the plugin's type: an app with no generated
        // types gets the fallback rather than unknowns.
      })) as { docs: Recipient[] }

      if (page.docs.length === 0) {
        // Nothing left behind the cursor: what "finished" means, because
        // the snapshot count and reality diverge as people unsubscribe.
        exhausted = true
        break
      }

      // Each subscriber's own subscriptions decide; whoever subscribed after
      // the issue was made waits for the next one, a resumed send included.
      // A memorialized account is skipped here as well as by its suppression,
      // which staff may remove without knowing what it was for.
      const mailable = await mailableAmong({
        asOf: issue.createdAt,
        candidates: page.docs,
        payload,
        req,
        tagIds,
      })

      const messages: BatchMessage[] = []

      for (const { accounts, subscriber } of mailable) {
        // Every mail carries a working unsubscribe link, so a row without
        // its token gets one now.
        const unsubscribeToken =
          subscriber.unsubscribeToken ??
          (await mintUnsubscribeToken(payload, subscriber.id))
        if (!unsubscribeToken) continue

        // The language chosen for the mailings, else an account's own.
        const locale = mailLocale(
          payload,
          subscriber.preferredLocale,
          ...accounts.map((account) => account.preferredLocale),
        )
        const content = snapshot[locale] ?? snapshot[defaultLocale]
        if (!content) continue

        const unsubscribeUrl =
          `${payload.config.serverURL}/api/${SUBSCRIBERS_SLUG}/unsubscribe` +
          `?token=${encodeURIComponent(unsubscribeToken)}&locale=${locale}`

        // Rendered per recipient: the footer names them and carries their
        // own unsubscribe link, in both parts.
        const { html, text } = await renderIssueMessage({
          content,
          email: subscriber.email,
          locale,
          options,
          payload,
          preferencesUrl: `${payload.config.serverURL}/${locale}${options.accountPath}`,
          unsubscribeUrl,
        })

        messages.push({
          html,
          subject: content.subject,
          tags: [{ name: 'issue', value: String(input.issueId) }],
          text,
          to: subscriber.email,
          unsubscribeUrl,
        })
      }

      // Captured from the page rather than from `messages`: skipped
      // recipients must still move the cursor, or the job re-reads the
      // same page forever.
      const pageLastId = String(page.docs[page.docs.length - 1]!.id)

      if (messages.length > 0) {
        const result = await deliverBatch(payload, {
          from: sender.from,
          // Keyed on the first recipient of the chunk, not a chunk index:
          // under keyset paging the chunk beginning at a given id always
          // holds the same first member, so the key stays bound to the
          // same people across retries.
          idempotencyKey: `issue-${input.issueId}-from-${page.docs[0]!.id}`,
          listId,
          messages,
          replyTo: sender.replyTo,
        })

        if (result.retryAfterSeconds !== undefined) {
          // Rate limited or a transport failure: stop without advancing
          // the cursor and leave status `sending`; the next run resumes this
          // exact chunk with the same idempotency key.
          const pauses = pausesInRow + 1
          if (pauses > MAX_PAUSES) {
            return fail(
              `the provider refused ${MAX_PAUSES} times in a row: ${result.error ?? 'retryable'}`,
            )
          }
          await patchIssue({
            lastError: `paused: ${result.error ?? 'retryable'}`,
          })
          await continueLater(pauses, result.retryAfterSeconds)

          return {
            output: { attempted: attemptedThisRun, failed, status: 'sending' },
          }
        }

        if (result.error) return fail(result.error)

        pausesInRow = 0
        failed += messages.length - result.accepted.length
      }

      lastId = pageLastId
      sentCount += messages.length
      attemptedThisRun += page.docs.length

      await patchIssue({
        failedCount: failed,
        lastRecipientId: lastId,
        sentCount,
      })

      await wait(PAUSE_BETWEEN_BATCHES_MS)
    }

    // Set only when a keyset query behind the cursor came back empty, never
    // inferred from `sentCount >= recipientCount`.
    const done = exhausted

    await patchIssue({
      failedCount: failed,
      lastRecipientId: lastId,
      sentCount,
      status: done ? 'sent' : 'sending',
      ...(done ? { sentAt: new Date().toISOString() } : {}),
    })
    if (!done) await continueLater(0)

    return {
      output: {
        attempted: attemptedThisRun,
        failed,
        status: done ? 'sent' : 'sending',
      },
    }
  },
})

/**
 * The sender identity, on the same rule as transactional mail: the
 * messaging module's `mail.sender` over the site's name and contact
 * address, because deliverability is infrastructure and an editor cannot
 * know which domains are verified. The `replyTo` option names where
 * replies and the mailto unsubscribe go; the sender's address otherwise.
 */
const senderIdentity = async (
  payload: Parameters<typeof renderIssueMessage>[0]['payload'],
  replyTo: string,
): Promise<{ from: string; replyTo: string } | undefined> => {
  const { address, name } = await emailSender(payload)

  if (!address) return undefined

  return {
    from: `${name || 'Newsletter'} <${address}>`,
    replyTo: replyTo || address,
  }
}
