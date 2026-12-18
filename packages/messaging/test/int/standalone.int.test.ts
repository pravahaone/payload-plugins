import { readdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'

import { recorded } from '../../dev/adapters'
import config from '../../dev/standalone.config'
import {
  deliverBatch,
  deliverEmail,
  deliverQueuedMail,
  resolveEmailSender,
  runTaskAfterResponse,
  hasBulkTransport,
  sendSms,
  buildSiteEmailContext,
  isSmsConfigured,
} from '../../src/delivery'
import { DELIVER_EMAIL_TASK } from '../../src/delivery/mail-queue'
import { NEUTRAL_THEME } from '../../src/email/theme'
import { getMessagingOptions } from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: it wraps
 * the site's own adapter with the sender the site named, describes the
 * site from the site's option, writes the sink, and refuses a text message
 * with nobody to send it through, and registers nothing with a platform
 * that is not there.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = getMessagingOptions(payload).mail.sink!
  rmSync(sink, { force: true, recursive: true })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('messagingPlugin() without pravaha()', () => {
  it('boots with no Pravaha registry on the config, holding the options it was given', () => {
    expect(
      (payload.config.custom as { pravaha?: unknown } | undefined)?.pravaha,
    ).toBeUndefined()
    const options = getMessagingOptions(payload)
    expect(options.site).toMatchObject({
      identity: undefined,
      name: 'Example Organization',
    })
    expect(payload.config.serverURL).toBe('https://example.com')
    expect(options.site.look(new Date())).toBe(NEUTRAL_THEME)
    expect(options.mail.sender).toEqual({
      address: 'notices@example.com',
      name: 'Example Organization',
    })
  })

  it('sends through the app’s adapter with the app’s sender filled in, and writes the sink', async () => {
    recorded.mail.length = 0
    await deliverEmail(payload, {
      subject: 'Hello',
      text: 'A line.',
      to: 'someone@real.tld',
    })
    expect(recorded.mail).toHaveLength(1)
    expect(recorded.mail[0]!.from).toBe(
      'Example Organization <notices@example.com>',
    )
    expect(await resolveEmailSender(payload)).toEqual({
      address: 'notices@example.com',
      name: 'Example Organization',
    })
    const files = readdirSync(sink)
    expect(files).toHaveLength(1)
    expect(
      (
        JSON.parse(readFileSync(join(sink, files[0]!), 'utf8')) as {
          to: string
        }
      ).to,
    ).toBe('someone@real.tld')
  })

  it('keeps a message’s own sender', async () => {
    recorded.mail.length = 0
    await payload.sendEmail({
      from: 'Someone Else <else@example.com>',
      subject: 'Hello',
      text: 'A line.',
      to: 'someone@real.tld',
    })
    expect(recorded.mail[0]!.from).toBe('Someone Else <else@example.com>')
  })

  it('never hands a reserved domain to the adapter', async () => {
    recorded.mail.length = 0
    await deliverEmail(payload, {
      subject: 'Hello',
      text: 'A line.',
      to: 'nobody@example.com',
    })
    expect(recorded.mail).toHaveLength(0)
  })

  it('screens a message sent past deliverEmail, as a form’s notification is', async () => {
    recorded.mail.length = 0
    const before = readdirSync(sink).length
    await payload.sendEmail({
      cc: 'office@example.test',
      html: '<p>A form was sent.</p>',
      subject: 'A form',
      to: 'nobody@example.test, someone@real.tld',
    })
    expect(recorded.mail).toHaveLength(1)
    expect(recorded.mail[0]!.to).toEqual(['someone@real.tld'])
    expect(recorded.mail[0]!.cc).toBeUndefined()
    await payload.sendEmail({
      subject: 'A form',
      text: 'A line.',
      to: 'office@example.test',
    })
    expect(recorded.mail).toHaveLength(1)
    expect(readdirSync(sink)).toHaveLength(before + 2)
  })

  it('describes the site from the option, with the kit’s own theme', async () => {
    const context = await buildSiteEmailContext(payload, 'fr')
    expect(context.site).toEqual({
      locale: 'fr',
      name: 'Example Organization',
      url: 'https://example.com',
    })
    expect(context.theme.colors).toBeDefined()
  })

  it('reads the site’s name with the sending request, inside its transaction', async () => {
    const { site } = getMessagingOptions(payload)
    const seen: unknown[] = []
    const kept = { identity: site.identity, name: site.name }
    site.name = undefined
    site.identity = async (_payload, _locale, req) => {
      seen.push(req)
      return { name: 'Read Within' }
    }
    try {
      const req = await createPayloadRequest({ payload })
      const context = await buildSiteEmailContext(payload, 'en', req)
      expect(context.site.name).toBe('Read Within')
      expect(seen).toEqual([req])
    } finally {
      Object.assign(site, kept)
    }
  })

  it('lets the sink stand in for a bulk mailer', async () => {
    expect(hasBulkTransport(payload)).toBe(true)
    const result = await deliverBatch(payload, {
      from: 'Example Organization <notices@example.com>',
      idempotencyKey: 'k-1',
      listId: 'example.com',
      messages: [
        {
          html: '<p>hi</p>',
          subject: 'Issue',
          text: 'hi',
          to: 'reader@real.tld',
          unsubscribeUrl: 'https://example.com/u?t=1',
        },
      ],
      replyTo: 'notices@example.com',
    })
    expect(result).toEqual({ accepted: ['reader@real.tld'] })
  })

  it('refuses a text message with no SMS plugin, rather than pretending', async () => {
    expect(isSmsConfigured(payload)).toBe(false)
    await expect(
      sendSms(payload, { body: 'Your code is 123456', to: '+15551234567' }),
    ).rejects.toThrow(/no SMS gateway/)
  })
})

describe('a message written inside a write', () => {
  const queued = async () =>
    (
      await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        overrideAccess: true,
        where: { taskSlug: { equals: DELIVER_EMAIL_TASK } },
      })
    ).docs

  /** A request in a transaction of its own, as a hook's `req` is. */
  const writing = async () => {
    const req = await createPayloadRequest({ payload })
    await initTransaction(req)
    return req
  }

  it('is sent once the write commits, never with the response waiting on it', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const asked: (() => Promise<void>)[] = []
    const previous = mail.afterResponse
    mail.afterResponse = (task) => {
      asked.push(task)
    }
    try {
      const req = await writing()
      for (const to of ['first@real.tld', 'second@real.tld']) {
        await deliverEmail(
          payload,
          { subject: 'Confirmed', text: 'Your place is held.', to },
          { req },
        )
      }
      expect(recorded.mail).toHaveLength(0)
      // One run asked for per request, however many messages it wrote.
      expect(asked).toHaveLength(1)
      // Uncommitted, the queued messages are invisible to the run.
      expect(await queued()).toHaveLength(0)
      await commitTransaction(req)
      expect(await queued()).toHaveLength(2)

      await asked[0]!()
      expect(recorded.mail.map((message) => message.to)).toEqual([
        'first@real.tld',
        'second@real.tld',
      ])
      expect(recorded.mail[0]!.from).toBe(
        'Example Organization <notices@example.com>',
      )
      // Sent, and gone from the queue.
      expect(await queued()).toHaveLength(0)
    } finally {
      mail.afterResponse = previous
    }
  })

  /** Messages queued by a script, with no response to follow. */
  const backlog = async (count: number, subject: string) => {
    const req = await writing()
    for (let index = 0; index < count; index += 1) {
      await deliverEmail(
        payload,
        { subject, text: 'A line.', to: `backlog-${index}@real.tld` },
        { req },
      )
    }
    await commitTransaction(req)
  }

  it('sends what a request queued after its response, whatever else waits', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    try {
      mail.afterResponse = () => {
        throw new Error('`after` was called outside a request scope.')
      }
      await backlog(60, 'Older')
      const asked: (() => Promise<void>)[] = []
      mail.afterResponse = (task) => {
        asked.push(task)
      }
      const req = await writing()
      await deliverEmail(
        payload,
        { subject: 'Yours', text: 'A line.', to: 'own@real.tld' },
        { req },
      )
      await commitTransaction(req)
      await asked[0]!()
      expect(recorded.mail.map((message) => message.to)).toContain(
        'own@real.tld',
      )
    } finally {
      mail.afterResponse = previous
      await deliverQueuedMail(payload)
    }
  })

  it('sends what a task run after the response queued, once its write commits', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    // As Next's `after` runs them: a task asked for from inside a running
    // one starts at once, beside it, and not when it ends.
    const running: Promise<void>[] = []
    mail.afterResponse = (task) => {
      running.push(task())
    }
    try {
      await runTaskAfterResponse(
        payload,
        async () => {
          const req = await writing()
          await deliverEmail(
            payload,
            { subject: 'Later', text: 'A line.', to: 'later@real.tld' },
            { req },
          )
          // The mail is asked for here, while the write is still open.
          await new Promise((resolve) => setTimeout(resolve, 300))
          await commitTransaction(req)
        },
        'the task failed',
      )
      while (running.length > 0) await running.shift()
      expect(recorded.mail.map((message) => message.to)).toEqual([
        'later@real.tld',
      ])
    } finally {
      mail.afterResponse = previous
      await deliverQueuedMail(payload)
    }
  })

  it('sends the whole queue when asked at once, however long', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    mail.afterResponse = () => {
      throw new Error('`after` was called outside a request scope.')
    }
    try {
      await backlog(260, 'Many')
      await deliverQueuedMail(payload)
      expect(recorded.mail).toHaveLength(260)
      expect(await queued()).toHaveLength(0)
    } finally {
      mail.afterResponse = previous
    }
  })

  it('stops once its time budget is spent, leaving the rest queued for the next run', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    mail.afterResponse = () => {
      throw new Error('`after` was called outside a request scope.')
    }
    const now = Date.now.bind(Date)
    // A provider slow enough that one pass of fifty spends the budget.
    const clock = vi
      .spyOn(Date, 'now')
      .mockImplementation(
        () => now() + (recorded.mail.length >= 50 ? 61_000 : 0),
      )
    try {
      await backlog(60, 'Slow')
      await deliverQueuedMail(payload)
      expect(recorded.mail).toHaveLength(50)
      clock.mockRestore()
      recorded.mail.length = 0
      await deliverQueuedMail(payload)
      expect(recorded.mail).toHaveLength(10)
      expect(await queued()).toHaveLength(0)
    } finally {
      clock.mockRestore()
      mail.afterResponse = previous
    }
  })

  it('is never sent for a write rolled back', async () => {
    recorded.mail.length = 0
    const req = await writing()
    await deliverEmail(
      payload,
      { subject: 'Promoted', text: 'A place opened.', to: 'third@real.tld' },
      { req },
    )
    await killTransaction(req)
    await deliverQueuedMail(payload)
    expect(recorded.mail).toHaveLength(0)
    expect(await queued()).toHaveLength(0)
  })

  it('waits for the scheduled run where there is no response to follow', async () => {
    recorded.mail.length = 0
    const mail = getMessagingOptions(payload).mail
    const previous = mail.afterResponse
    mail.afterResponse = () => {
      throw new Error('`after` was called outside a request scope.')
    }
    try {
      const req = await writing()
      await deliverEmail(
        payload,
        { subject: 'Seeded', text: 'A line.', to: 'fourth@real.tld' },
        { req },
      )
      await commitTransaction(req)
      expect(recorded.mail).toHaveLength(0)
      await payload.jobs.run({ allQueues: true, overrideAccess: true })
      expect(recorded.mail.map((message) => message.to)).toEqual([
        'fourth@real.tld',
      ])
    } finally {
      mail.afterResponse = previous
    }
  })

  it('is sent at once when the request is in no transaction', async () => {
    recorded.mail.length = 0
    const req = await createPayloadRequest({ payload })
    await deliverEmail(
      payload,
      { subject: 'Now', text: 'A line.', to: 'fifth@real.tld' },
      { req },
    )
    expect(recorded.mail.map((message) => message.to)).toEqual([
      'fifth@real.tld',
    ])
    expect(await queued()).toHaveLength(0)
  })
})

describe('a message that marks its document once sent', () => {
  const notice = async () =>
    (await payload.create({
      collection: 'notices' as never,
      data: {} as never,
      overrideAccess: true,
    })) as unknown as { id: number | string }

  const getSent = async (id: number | string) =>
    (
      (await payload.findByID({
        collection: 'notices' as never,
        depth: 0,
        id,
        overrideAccess: true,
      })) as unknown as { noticeSent?: boolean | null }
    ).noticeSent

  const getMark = (id: number | string) => ({
    collection: 'notices' as never,
    field: 'noticeSent',
    id,
  })

  /** Queue one message about `id` in a write that commits, with no response to follow. */
  const queueAbout = async (id: number | string, to: string) => {
    const req = await createPayloadRequest({ payload })
    await initTransaction(req)
    await deliverEmail(
      payload,
      { subject: 'Your receipt', text: 'A line.', to },
      { req, sentMark: getMark(id) },
    )
    await commitTransaction(req)
  }

  it('is not marked while it waits, nor when the provider refuses it, and is marked once the job sends it', async () => {
    const mail = getMessagingOptions(payload).mail
    const previousAfter = mail.afterResponse
    mail.afterResponse = undefined
    const previousSend = payload.sendEmail
    try {
      const refused = await notice()
      payload.sendEmail = (async () => {
        throw new Error('The mail provider is down.')
      }) as never
      await queueAbout(refused.id, 'refused@real.tld')
      expect(await getSent(refused.id)).toBe(false)
      await deliverQueuedMail(payload)
      expect(await getSent(refused.id)).toBe(false)

      payload.sendEmail = previousSend
      recorded.mail.length = 0
      const taken = await notice()
      await queueAbout(taken.id, 'taken@real.tld')
      expect(await getSent(taken.id)).toBe(false)
      await deliverQueuedMail(payload)
      expect(recorded.mail.map((message) => message.to)).toEqual([
        'taken@real.tld',
      ])
      expect(await getSent(taken.id)).toBe(true)
    } finally {
      payload.sendEmail = previousSend
      mail.afterResponse = previousAfter
    }
  })

  it('is marked at once when it is sent at once', async () => {
    const sent = await notice()
    await deliverEmail(
      payload,
      { subject: 'Your receipt', text: 'A line.', to: 'now@real.tld' },
      {
        req: await createPayloadRequest({ payload }),
        sentMark: getMark(sent.id),
      },
    )
    expect(await getSent(sent.id)).toBe(true)
  })

  it('is sent once, and its job done, when its document is gone before the mark', async () => {
    const mail = getMessagingOptions(payload).mail
    const previousAfter = mail.afterResponse
    mail.afterResponse = undefined
    const logged = vi.spyOn(payload.logger, 'error')
    try {
      recorded.mail.length = 0
      const gone = await notice()
      await queueAbout(gone.id, 'gone@real.tld')
      await payload.delete({
        collection: 'notices' as never,
        id: gone.id,
        overrideAccess: true,
      })
      await deliverQueuedMail(payload)
      await deliverQueuedMail(payload)
      expect(recorded.mail.map((message) => message.to)).toEqual([
        'gone@real.tld',
      ])
      const { docs } = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        overrideAccess: true,
        where: { taskSlug: { equals: DELIVER_EMAIL_TASK } },
      })
      expect(
        docs.filter(
          (job) => (job.input as { to?: string }).to === 'gone@real.tld',
        ),
      ).toEqual([])
      expect(logged).toHaveBeenCalledWith(
        expect.objectContaining({ id: String(gone.id) }),
      )
    } finally {
      logged.mockRestore()
      mail.afterResponse = previousAfter
    }
  })
})

describe('a mail job that failed for good', () => {
  it('keeps only who it was for and its subject, and is deleted once kept long enough', async () => {
    const { deleteFailedMail, deliverEmailTask } =
      await import('../../src/jobs/deliver-email')
    const req = await createPayloadRequest({ payload })
    const job = (await payload.jobs.queue({
      input: {
        html: '<p>A reset link</p>',
        subject: 'Failing',
        text: 'A reset link',
        to: 'failing@real.tld',
      },
      overrideAccess: true,
      task: DELIVER_EMAIL_TASK as never,
    } as never)) as { id: number | string; input: unknown }
    const input = { ...(job.input as Record<string, unknown>) }

    // An attempt that may still be retried keeps the message.
    await deliverEmailTask.onFail!({
      input,
      job,
      req,
      taskStatus: { totalTried: 2 } as never,
    } as never)
    expect(input.html).toBe('<p>A reset link</p>')

    // The last attempt: as many tries as the task allows retries.
    await deliverEmailTask.onFail!({
      input,
      job,
      req,
      taskStatus: {
        totalTried: (deliverEmailTask.retries as { attempts: number }).attempts,
      } as never,
    } as never)
    expect(input).toEqual({ subject: 'Failing', to: 'failing@real.tld' })
    const kept = await payload.findByID({
      collection: 'payload-jobs',
      depth: 0,
      id: job.id,
      overrideAccess: true,
    })
    expect(kept.input).toEqual({ subject: 'Failing', to: 'failing@real.tld' })

    await payload.db.updateOne({
      collection: 'payload-jobs',
      data: { hasError: true, processing: false },
      id: job.id,
    })
    await deleteFailedMail(req)
    expect(
      await payload.count({
        collection: 'payload-jobs',
        overrideAccess: true,
        where: { id: { equals: job.id } },
      }),
    ).toMatchObject({ totalDocs: 1 })
    await deleteFailedMail(req, Date.now() + 31 * 86_400_000)
    expect(
      await payload.count({
        collection: 'payload-jobs',
        overrideAccess: true,
        where: { id: { equals: job.id } },
      }),
    ).toMatchObject({ totalDocs: 0 })
  })
})
