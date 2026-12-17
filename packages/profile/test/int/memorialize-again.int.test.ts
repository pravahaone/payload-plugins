import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { getAuth } from '../../src/auth'
import { getAnswer } from '../answer'

/**
 * When the journal write of a memorialize fails once, the staff member
 * presses again. The account then has no open session: whoever holds the
 * dead person's device does not stay signed in.
 */

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('memorialize after a failed first try', () => {
  it('ends the open sessions when staff press again', async () => {
    const auth = getAuth(payload)
    const email = `remembered-${stamp}@example.test`
    const password = 'int-test-password-1'
    await auth.api.signUpEmail({
      body: { email, name: 'Remembered', password },
    })
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: person.id,
      overrideAccess: true,
    })
    await auth.api.signInEmail({ body: { email, password } })
    const sessions = async () =>
      (
        await payload.count({
          collection: 'sessions' as never,
          overrideAccess: true,
          where: { user: { equals: person.id } },
        })
      ).totalDocs
    // Precondition: the device holds a live session.
    expect(await sessions()).toBeGreaterThan(0)

    const steward = await payload.create({
      collection: 'users',
      data: {
        email: `steward-${stamp}${STAFF_DOMAIN}`,
        password,
      } as never,
      overrideAccess: true,
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/:id/memorialize',
    )!
    const press = async () => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: {},
        routeParams: { id: String(person.id) },
        user: { ...steward, collection: 'users' },
      })
      return await getAnswer(endpoint.handler(req)).catch(
        (error: Error) => error,
      )
    }

    // The journal write fails once (a dropped connection, say).
    const create = payload.create.bind(payload)
    const spy = vi
      .spyOn(payload, 'create')
      .mockImplementationOnce(((args: { collection: string }) =>
        args.collection === 'user-journal'
          ? Promise.reject(new Error('journal write failed'))
          : create(args as never)) as never)
    let first: unknown
    try {
      first = await press()
    } finally {
      spy.mockRestore()
    }
    // Precondition: the first press failed at the journal, after the date
    // was written.
    expect(String(first)).toMatch(/journal write failed/)
    const marked = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: person.id,
      overrideAccess: true,
    })) as { memorializedAt?: string | null }
    expect(marked.memorializedAt).toBeTruthy()

    // Staff press again.
    const again = (await press()) as Response
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual({ ok: true, alreadyMemorialized: true })

    const journal = await payload.count({
      collection: 'user-journal',
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: person.id } },
          { event: { equals: 'memorialized' } },
        ],
      },
    })
    expect({ journal: journal.totalDocs, sessions: await sessions() }).toEqual({
      journal: 1,
      sessions: 0,
    })
  })
})
