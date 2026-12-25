import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getProfileOptions } from '../../src/options'
import { getAnswer } from '../answer'

/**
 * The text that verifies a phone number names how long its code stays
 * valid, which is the app's `sms.codeExpiresIn` in whole minutes.
 */

let payload: Payload
let member: { id: number | string }
const NUMBER = `+1312555${String(Math.floor(Math.random() * 9000) + 1000)}`

beforeAll(async () => {
  payload = await getPayload({ config })
  member = await payload.create({
    collection: 'users',
    data: {
      email: `code-life-${Date.now().toString(36)}@example.test`,
      emailVerified: true,
      password: 'int-test-password-1',
      phones: [{ number: NUMBER }],
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.delete({
    collection: 'users',
    id: member.id,
    overrideAccess: true,
  })
  await payload.db.destroy?.()
})

describe('the text that verifies a phone number', () => {
  it('names the life the app gives its code, rounded down to whole minutes', async () => {
    const sms = getProfileOptions(payload).sms
    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { body: string; to: string }) => Promise<void>
    }
    site.sendSMS = async ({ body }) => {
      texts.push(body)
    }
    sms.codeExpiresIn = 630
    try {
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/request-phone-verification',
      )!
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { number: NUMBER },
        user: { collection: 'users', id: member.id },
      })
      expect((await getAnswer(endpoint.handler(req))).status).toBe(200)
      expect(texts).toHaveLength(1)
      expect(texts[0]).toContain('It expires in 10 minutes.')
    } finally {
      sms.codeExpiresIn = 300
      delete site.sendSMS
    }
  })
})
