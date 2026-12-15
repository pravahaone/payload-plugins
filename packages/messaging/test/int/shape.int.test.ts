import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import { recorded } from '../../dev/adapters'
import config from '../../dev/payload.config'
import {
  getBatchMax,
  deliverBatch,
  sendSms,
  isSmsConfigured,
} from '../../src/delivery'
import { getMessagingOptions } from '../../src/options'

/**
 * The plugin with every delivery it offers, in a site that is not Pravaha:
 * the options held on the config, a mailing routed through the bulk mailer
 * with the platform's guards in front, and a text message through the SMS
 * plugin the site installed. The platform's part is core's suite's.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('messagingPlugin() with a bulk mailer and a gateway', () => {
  it('holds the options it was given', () => {
    const options = getMessagingOptions(payload)
    expect(options.mail.bulk?.name).toBe('recording')
  })

  it('routes a mailing through the bulk mailer, the reserved domains kept back and counted', async () => {
    recorded.batches.length = 0
    expect(getBatchMax(payload)).toBe(3)
    const message = (to: string) => ({
      html: '<p>hi</p>',
      subject: 'Issue',
      text: 'hi',
      to,
      unsubscribeUrl: 'https://example.com/u?t=1',
    })
    const result = await deliverBatch(payload, {
      from: 'Example Organization <hello@example.com>',
      idempotencyKey: 'issue-1-from-a',
      listId: 'example.com',
      messages: [message('a@real.tld'), message('b@example.org')],
      replyTo: 'hello@example.com',
    })
    expect(result.accepted.sort()).toEqual(['a@real.tld', 'b@example.org'])
    expect(recorded.batches).toHaveLength(1)
    expect(recorded.batches[0]!.messages.map((m) => m.to)).toEqual([
      'a@real.tld',
    ])
  })

  it('sends a text message through the SMS plugin the app installed, which fills the sender', async () => {
    expect(isSmsConfigured(payload)).toBe(true)
    recorded.sms.length = 0
    await sendSms(payload, { body: 'Your code is 123456', to: '+15551234567' })
    expect(recorded.sms).toHaveLength(1)
    expect(recorded.sms[0]!.from).toBe('+15550000000')
  })
})
