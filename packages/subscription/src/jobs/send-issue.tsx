import {
  createPayloadRequest,
  isolateObjectProperty,
  type TaskConfig,
  type TypedLocale,
} from 'payload'
import { wait } from 'payload/shared'

import {
  getBatchMax,
  deliverBatch,
  resolveEmailSender,
  formatMailbox,
  hasBulkTransport,
  type BatchMessage,
} from '@pravahaone/payload-messaging/server'
import { getId } from '@pravahaone/shared'
import {
  getDefaultLocale,
  lockRow,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  createIssueRenderer,
  takeSnapshot,
  type IssueSnapshot,
  type renderIssueMessage,
} from '../issues/get-issue-content'
import {
  buildCandidateSubscribersWhere,
  countRecipientsUntil,
  getMailableCandidates,
  createReaderCheck,
  type RecipientCandidate,
  type RecipientLimits,
} from '../issues/recipients'
import { isSubscribedToTag } from '../lib/eligibility'
import { getPostalAddressLines } from '../lib/postal-address'
import { createUnsubscribeToken } from '../lib/tokens'
import type { ResolvedSubscriptionOptions } from '../options'
import { ISSUES_SLUG, SUBSCRIBERS_SLUG } from '../slugs'
import { resolveMailLocale } from '../subscribers/accounts'
import type { Issue, Subscriber } from '../types'

/** A candidate recipient with the language their mail comes in. */
type Recipient = RecipientCandidate & Pick<Subscriber, 'preferredLocale'>

export const SEND_ISSUE_TASK = 'subscriptionSendIssue'

/**
 * How long one run sends before it queues the next to carry on, so it stays
 * within a host's time limit.
 */
const WALL_CLOCK_BUDGET_MS = 60_000

/**
 * The pause between batch calls. Resend allows 10 requests a second per team
 * and a call carries up to 100 messages, so this pace leaves room for other
 * mail on the same key: bulk mail must never slow a password reset.
 */
const PAUSE_BETWEEN_BATCHES_MS = 250

/**
 * The most pauses in a row, on rate limits or provider errors, before the
 * issue fails.
 */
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
 * The `subscriptionSendIssue` task, which sends one issue to every confirmed
 * subscriber of its tags.
 *
 * A run can be cut short at any point (a timeout, a deploy, a rate limit) and
 * the next carries on. Recipients are read in id order, never by a
 * timestamp, so an edited subscriber does not move and each batch stays the
 * same for its idempotency key. Each run does a bounded amount of work,
 * leaves the issue `sending` and queues the run that carries on from
 * `lastRecipientId`.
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
  // No retries: Payload would run the handler again from the start, and
  // retrying a misconfigured key would use up the daily send quota. A failure
  // leaves the issue `failed` with `lastError`, for a person to resume.
  retries: 0,
  // One run per issue at a time: a re-claimed lease and the continuation it
  // queued would each read the list from the cursor and count it twice.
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

    // Progress writes do not join the job's transaction (no `req`): a later
    // throw would roll the cursor back, though the mail has already left,
    // and the next run would mail everyone a second time.
    const patchIssue = (data: Record<string, unknown>) =>
      payload.update({
        collection: ISSUES_SLUG,
        id: input.issueId,
        data,
        depth: 0,
        overrideAccess: true,
      })

    // The move to `sending`, under the issue's row lock and on the row read
    // again, as the cancel endpoint takes it: false where a cancel came
    // first and put the issue in the trash.
    const startSending = async (data: Record<string, unknown>) => {
      const claim = await createPayloadRequest({ payload })
      return withTransaction(claim, async () => {
        await lockRow(claim, { collection: ISSUES_SLUG, id: input.issueId })
        const current = await payload.findOne({
          collection: ISSUES_SLUG,
          where: { id: { equals: input.issueId } },
          depth: 0,
          overrideAccess: true,
          req: claim,
        })
        if (!current) return false
        await payload.update({
          collection: ISSUES_SLUG,
          id: input.issueId,
          data,
          depth: 0,
          overrideAccess: true,
          req: claim,
        })
        return true
      })
    }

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

    // A cancelled issue is in the trash, which this read leaves out, so the
    // job it queued finds nothing and is done. Read as the plugin's type: an
    // app with no generated types gets the fallback, not an untyped document.
    const issue = (await payload.findOne({
      collection: ISSUES_SLUG,
      where: { id: { equals: input.issueId } },
      depth: 0,
      overrideAccess: true,
      req,
    })) as Issue | null

    const cancelled = (): { output: SendIssueOutput } => {
      payload.logger.info({
        msg: 'Issue send skipped - the issue was cancelled',
        issueId: input.issueId,
      })
      return { output: { attempted: 0, failed: 0, status: 'cancelled' } }
    }

    if (!issue) return cancelled()

    if (issue.status === 'sent') {
      return { output: { attempted: 0, failed: 0, status: 'sent' } }
    }

    // Failed, not left scheduled: only a failed issue can be resumed.
    if (options.disabled) {
      return fail(
        'the subscription plugin is disabled; resume the issue once it is enabled',
      )
    }

    if (!hasBulkTransport(payload)) {
      return fail(
        'no bulk transport: give the messaging module a bulk mailer, or a mail sink in development',
      )
    }

    const tagIds = (issue.tags ?? []).flatMap((tag) => getId(tag) ?? [])
    if (tagIds.length === 0) return fail('issue has no tags')

    // The content is taken once, on the first run.
    let snapshot = issue.content as IssueSnapshot | null | undefined

    if (!snapshot || Object.keys(snapshot).length === 0) {
      const taken = await takeSnapshot({ issue, options, payload, req })
      if ('error' in taken) return fail(taken.error)
      // Its source has nothing to send now: the issue is deleted.
      if ('declined' in taken) {
        await payload.delete({
          collection: ISSUES_SLUG,
          id: issue.id,
          overrideAccess: true,
          req,
        })
        payload.logger.info({
          msg: 'Issue dropped - its source has nothing to send',
          issueId: issue.id,
        })
        return { output: { attempted: 0, failed: 0, status: 'cancelled' } }
      }
      snapshot = taken.snapshot

      const started = await startSending({
        content: snapshot,
        startedAt: new Date().toISOString(),
        status: 'sending',
      })
      if (!started) return cancelled()
    } else if (issue.status !== 'sending') {
      if (!(await startSending({ status: 'sending' }))) return cancelled()
    }

    // Whom the issue leaves out: those it names, and, for a source only
    // its readers get, whoever may not read it.
    const limits: RecipientLimits = {
      except: issue.except as RecipientLimits['except'],
      mayRead: issue.source
        ? await createReaderCheck({
            options,
            payload,
            source: {
              collection: issue.source.relationTo,
              id: getId(issue.source.value)!,
            },
          })
        : undefined,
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
        limits,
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

    const postalAddress = await getPostalAddressLines(payload, req)

    // A mailing's links and its List-Id need the app's address.
    const site = payload.config.serverURL
    if (!site) return fail('no site address: set serverURL')

    const defaultLocale = getDefaultLocale(payload)
    const listId = new URL(site).hostname

    // The issue's tags by language, for the footer that names them.
    const tagsIn = new Map<
      string,
      Promise<{ id: number | string; slug?: string; title?: string }[]>
    >()
    const getTags = (locale: string) => {
      if (!tagsIn.has(locale)) {
        tagsIn.set(
          locale,
          payload
            .find({
              collection: options.slugMap.tags,
              where: { id: { in: tagIds } },
              depth: 0,
              limit: tagIds.length,
              locale: locale as TypedLocale,
              overrideAccess: true,
              pagination: false,
              req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
            })
            .then(({ docs }) => docs as never),
        )
      }
      return tagsIn.get(locale)!
    }

    const renderFor = createIssueRenderer({ options, payload, postalAddress })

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
        where: buildCandidateSubscribersWhere(tagIds, lastId),
        // `id > lastId` only makes sense against an id-ordered scan.
        sort: 'id',
        limit: getBatchMax(payload),
        pagination: false,
        depth: 0,
        // Only what building a message needs: an issue walks every
        // subscriber.
        select: {
          account: true,
          email: true,
          preferredLocale: true,
          subscriptions: true,
        },
        overrideAccess: true,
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
      const mailable = await getMailableCandidates({
        asOf: issue.createdAt,
        candidates: page.docs,
        limits,
        payload,
        req,
        tagIds,
      })

      const messages: BatchMessage[] = []

      for (const { accounts, subscriber } of mailable) {
        // The language chosen for the mailings, else an account's own.
        const locale = resolveMailLocale(
          payload,
          subscriber.preferredLocale,
          ...accounts.map((account) => account.preferredLocale),
        )
        const content = snapshot[locale] ?? snapshot[defaultLocale]
        if (!content) continue

        const unsubscribeUrl =
          `${payload.config.serverURL}/api/${SUBSCRIBERS_SLUG}/unsubscribe` +
          `?token=${encodeURIComponent(createUnsubscribeToken(payload.secret, subscriber.id))}&locale=${locale}`

        // The issue's topics they hold, each with the link that ends it.
        const topics = (await getTags(locale)).flatMap((tag) =>
          tag.slug &&
          isSubscribedToTag(subscriber.subscriptions, tag.id, issue.createdAt)
            ? [{ id: tag.id, name: tag.title || tag.slug }]
            : [],
        )

        // The footer names the reader and carries their own unsubscribe
        // links, in both parts.
        const { html, text } = await renderFor({
          content,
          email: subscriber.email,
          locale,
          topics,
          unsubscribeUrl,
        })

        messages.push({
          html,
          // ui-string: what a refusal is logged by, never shown, not the address
          label: `subscriber ${subscriber.id}`,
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
          // Keyed on the cursor, which moves only once a chunk is accepted:
          // a reader who leaves between a lost answer and its retry would
          // change the chunk's first member, and the rest would be mailed
          // twice.
          idempotencyKey: `issue-${input.issueId}-after-${lastId ?? 'start'}`,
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
        if (result.warning) {
          payload.logger.warn({
            msg: result.warning,
            issueId: input.issueId,
          })
        }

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
 * Returns the sender and the reply-to address by the same rule as other mail:
 * the messaging plugin's `mail.sender` over the app's name and contact
 * address, since an editor cannot know which domains are verified. Undefined
 * where there is no address; replies go to the sender where `replyTo` is
 * empty.
 */
const senderIdentity = async (
  payload: Parameters<typeof renderIssueMessage>[0]['payload'],
  replyTo: string,
): Promise<{ from: string; replyTo: string } | undefined> => {
  const { address, name } = await resolveEmailSender(payload)

  if (!address) return undefined

  return {
    from: formatMailbox(name || 'Newsletter', address),
    replyTo: replyTo || address,
  }
}
