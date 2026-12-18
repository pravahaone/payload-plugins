import { createRequire } from 'node:module'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  type Payload,
} from 'payload'

import config from '../../dev/standalone.config'
import { deliverEmail, deliverQueuedMail } from '../../src/delivery'
import { getMessagingOptions } from '../../src/options'

// Payload's own pino, which builds `payload.logger` from the config.
const { pino } = createRequire(fileURLToPath(import.meta.resolve('payload')))(
  'pino',
) as {
  pino: (options: object, destination: Writable) => Payload['logger']
}

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a queued message the provider refuses', () => {
  it('keeps its text and its recipient out of the error log on a retried attempt', async () => {
    const mail = getMessagingOptions(payload).mail
    const previous = {
      afterResponse: mail.afterResponse,
      logger: payload.logger,
      sendEmail: payload.sendEmail,
    }
    mail.afterResponse = undefined
    payload.sendEmail = (() =>
      Promise.reject(new Error('provider down'))) as never
    // The app's logger as Payload builds it, `pino(options, destination)`,
    // writing here instead of to the console.
    let written = ''
    const options =
      (payload.config.logger as undefined | { options?: object })?.options ?? {}
    payload.logger = pino(
      options,
      new Writable({
        write(chunk, _encoding, done) {
          written += String(chunk)
          done()
        },
      }),
    )
    try {
      const req = await createPayloadRequest({ payload })
      await initTransaction(req)
      await deliverEmail(
        payload,
        {
          subject: 'Reset your password',
          text: 'Open https://example.com/reset?token=SECRET-TOKEN-123',
          to: 'someone@real.tld',
        },
        { req },
      )
      await commitTransaction(req)
      await deliverQueuedMail(payload)
      expect(written).toContain('Error running task')
      expect(written).not.toContain('SECRET-TOKEN-123')
      expect(written).not.toContain('someone@real.tld')
    } finally {
      Object.assign(mail, { afterResponse: previous.afterResponse })
      payload.logger = previous.logger
      payload.sendEmail = previous.sendEmail
    }
  })
})
