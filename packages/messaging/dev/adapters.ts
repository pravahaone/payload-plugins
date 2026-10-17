import type { SMSAdapter, SMSMessage } from '@elghaied/payload-plugin-sms'

import type { EmailAdapter, SendEmailOptions } from 'payload'

import type { BatchRequest, BatchResult, BulkMailer } from '../src'

/**
 * What each adapter of the test apps was given, recorded for the suites to
 * read.
 */
export const recorded = {
  batches: [] as BatchRequest[],
  mail: [] as SendEmailOptions[],
  sms: [] as SMSMessage[],
}

/**
 * Returns a transactional adapter that records instead of sending; its
 * defaults are placeholders the plugin overrides.
 */
export const recordingEmailAdapter = (): EmailAdapter => () => ({
  defaultFromAddress: 'placeholder@example.test',
  defaultFromName: 'Placeholder',
  name: 'recording',
  sendEmail: async (message) => {
    recorded.mail.push(message)
    return message
  },
})

/** Returns a bulk mailer that accepts every message, three at a time. */
export const recordingBulk = (): BulkMailer => ({
  batchMax: 3,
  name: 'recording',
  sendBatch: async (request): Promise<BatchResult> => {
    recorded.batches.push(request)
    return { accepted: request.messages.map((message) => message.to) }
  },
})

/** Returns an SMS gateway that records instead of sending. */
export const recordingSms = (): SMSAdapter => ({
  defaultFrom: '+15550000000',
  name: 'recording',
  send: async (message) => {
    recorded.sms.push(message)
    return {
      body: message.body,
      from: message.from,
      id: `rec-${recorded.sms.length}`,
      provider: 'recording',
      raw: message,
      sentAt: new Date(),
      status: 'sent',
      to: message.to,
    }
  },
})
