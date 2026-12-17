import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import { hashToken } from '@pravahaone/shared/payload'

import config from '../../dev/payload.config'
import { updateEmailRows } from '../../src/account/user-emails'
import { getAnswer } from '../answer'

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the mail an undo of an address change sends', () => {
  it('says the password was removed when the app sends mail after the response', async () => {
    const mail = getMessagingOptions(payload).mail
    const sink = mkdtempSync(join(tmpdir(), 'undo-reset-'))
    const later: (() => Promise<void> | void)[] = []
    const saved = { afterResponse: mail.afterResponse, sink: mail.sink }
    Object.assign(mail, {
      afterResponse: (task: () => Promise<void> | void) => later.push(task),
      sink,
    })
    try {
      const first = `undo-first-${stamp}@example.test`
      const person = await payload.create({
        collection: 'users',
        data: {
          email: first,
          emailVerified: true,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'users',
        id: person.id,
        data: {
          email: `undo-second-${stamp}@example.test`,
          emailVerified: true,
        } as never,
        overrideAccess: true,
      })
      const token = `undo-${stamp}`
      await updateEmailRows({
        mutate: (rows) =>
          rows.map((row) =>
            row.address === first
              ? { ...row, revertTokenHash: hashToken(token) }
              : row,
          ),
        payload,
        userId: person.id,
      })
      const endpoint = payload.collections.users!.config.endpoints
        ? (payload.collections.users!.config.endpoints || []).find(
            (candidate) => candidate.path === '/revert-email',
          )
        : undefined
      const req = await createPayloadRequest({ payload })
      Object.assign(req, { data: { token } })
      expect((await getAnswer(endpoint!.handler(req))).status).toBe(200)

      // The response is sent; the app now runs what it deferred.
      for (const task of later.splice(0)) await task()

      const subjects = readdirSync(sink)
        .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
        .filter((sent: { to: string }) => sent.to === first)
        .map((sent: { subject: string }) => sent.subject)
      expect(subjects).toContain('Set a new password')
      expect(subjects).not.toContain('Reset your password')
    } finally {
      Object.assign(mail, saved)
    }
  })
})
